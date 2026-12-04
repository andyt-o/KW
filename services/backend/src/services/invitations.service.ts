// Invitation links, join requests, and guest sign-in: create, preview, accept, approve, decline, and guest sessions.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { CallerService, IssuedToken } from "../auth/caller.service";
import { verifyPassword } from "../auth/password";
import { hashToken, newToken } from "../auth/tokens";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { RateLimiter } from "../common/rate-limit";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { recordAudit } from "./audit";
import { MapAccessService } from "./map-access.service";
import { MapsService, PageQuery } from "./maps.service";
import { countsTowardGuestCap, hasAnyFlagBeyondView, permissionsOf, RoleRow } from "./records";
import { assertBaseFlag, assertCanGrantRole, assertNotGuest } from "./grant-policy";

export type InvitationKind = "single_use" | "open" | "view_only";

export const GUEST_ELEVATED_LIMIT = 5;
const RATE_WINDOW_MS = 60_000;
const INVITATION_PATH = "#/invite/";

export interface CreateInvitationInput {
  kind: InvitationKind;
  roleId?: string;
  expiresAt: string;
}

interface InvitationRow {
  id: string;
  map_id: string;
  kind: InvitationKind;
  map_role_id: string;
  token_hash: string;
  created_at: string;
  expires_at: string;
  revoked_at: string | null;
  used_count: number;
}

interface JoinRequestRow {
  id: string;
  invitation_id: string;
  user_id: string;
  status: string;
  created_at: string;
  decided_at: string | null;
  map_role_id: string;
  kind: InvitationKind;
  map_id: string;
}

export interface GuestJoinStatus {
  body: {
    status: "joined" | "pending_approval" | "declined" | "expired";
    mapId: string;
    guestName: string | null;
    joinRequestId: string;
  };
  cookie: IssuedToken | null;
}

interface GuestJoinStatusRow {
  id: string;
  user_id: string;
  status: string;
  map_id: string;
  expires_at: string;
}

export interface GuestJoinOutcome {
  pending: boolean;
  body: Record<string, unknown> | null;
  cookie: IssuedToken | null;
}

@Injectable()
export class InvitationsService {
  private readonly limiter = new RateLimiter();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
    private readonly maps: MapsService,
    private readonly callers: CallerService,
  ) {}

  async listInvitations(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canInvite");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<InvitationRow & { role_name: string }>(
      `SELECT i.*, r.name AS role_name FROM invitations i
       JOIN map_roles r ON r.id = i.map_role_id
       WHERE i.map_id = $1 ORDER BY i.created_at, i.id LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(invitationView), nextCursor: page.nextCursor };
  }

  async createInvitation(caller: Caller, mapId: string, input: CreateInvitationInput): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    assertNotGuest(await this.access.isGuest(access.userId), "GUEST_CANNOT_INVITE", "Guests cannot invite. Convert to an account first.");
    assertBaseFlag(access, "canInvite");
    const roleId =
      input.roleId ?? (await this.maps.defaultRoleId(mapId, access.permissions?.canModerate === true ? "proposer" : "viewer"));
    await this.maps.assertRoleOnMap(mapId, roleId);
    assertCanGrantRole(access, await this.access.roleOf(roleId, mapId));
    const expiresAt = new Date(input.expiresAt);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      throw errors.validation("The invitation must expire in the future.");
    }
    const id = newId();
    const token = newToken();
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO invitations (id, map_id, kind, map_role_id, token_hash, created_at, expires_at, used_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 0)`,
        [id, mapId, input.kind, roleId, hashToken(token), now, expiresAt.toISOString()],
      );
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "invitation.created",
        targetType: "invitation",
        targetId: id,
        detail: { kind: input.kind },
      });
    });
    const row = await this.db.one<InvitationRow & { role_name: string }>(
      `SELECT i.*, r.name AS role_name FROM invitations i JOIN map_roles r ON r.id = i.map_role_id WHERE i.id = $1`,
      [id],
    );
    if (!row) {
      throw errors.notFound("The invitation was not found.");
    }
    return {
      ...invitationView(row),
      token,
      url: `${this.config.webBaseUrl}/${INVITATION_PATH}${token}`,
    };
  }

  async revokeInvitation(caller: Caller, mapId: string, invitationId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canInvite");
    const row = await this.db.one<{ id: string }>("SELECT id FROM invitations WHERE id = $1 AND map_id = $2", [
      invitationId,
      mapId,
    ]);
    if (!row) {
      throw errors.notFound("The invitation was not found.");
    }
    await this.db.transaction(async (tx) => {
      await tx.run("UPDATE invitations SET revoked_at = $1 WHERE id = $2 AND revoked_at IS NULL", [nowIso(), invitationId]);
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "invitation.revoked",
        targetType: "invitation",
        targetId: invitationId,
      });
    });
  }

  async preview(token: string): Promise<Record<string, unknown>> {
    const invitation = await this.usableInvitation(token);
    const role = await this.access.roleOf(invitation.map_role_id, invitation.map_id);
    const map = await this.access.loadMap(invitation.map_id);
    return { mapName: map.name, kind: invitation.kind, roleName: role.name, expiresAt: invitation.expires_at };
  }

  async acceptInvitation(caller: Caller, token: string): Promise<Record<string, unknown>> {
    if (caller.userId === null) {
      throw errors.unauthenticated();
    }
    const userId = caller.userId;
    const invitation = await this.usableInvitation(token);
    const role = await this.access.roleOf(invitation.map_role_id, invitation.map_id);
    if (await this.access.membershipOf(invitation.map_id, userId)) {
      throw errors.conflict("ALREADY_MEMBER", "You are already a member of this map.");
    }
    if (await this.pendingRequestFor(invitation.id, userId)) {
      throw errors.conflict("ALREADY_PENDING", "Your join request is already waiting for approval.");
    }
    if (needsApproval(invitation.kind, role)) {
      const joinRequestId = await this.db.transaction((tx) => this.openJoinRequest(tx, invitation, userId));
      return { status: "pending_approval", mapId: invitation.map_id, joinRequestId };
    }
    await this.db.transaction(async (tx) => {
      await this.addMember(tx, invitation.map_id, userId, invitation.map_role_id, null, userId);
      await consumeSingleUse(tx, invitation);
    });
    return { status: "joined", mapId: invitation.map_id, joinRequestId: null };
  }

  async joinAsGuest(token: string): Promise<GuestJoinOutcome> {
    const invitation = await this.usableInvitation(token);
    const role = await this.access.roleOf(invitation.map_role_id, invitation.map_id);
    const joined = await this.db.transaction(async (tx) => {
      const guestUserId = await createGuestUser(tx);
      if (needsApproval(invitation.kind, role)) {
        await this.openJoinRequest(tx, invitation, guestUserId);
        return null;
      }
      const guestName = await this.addGuest(tx, invitation.map_id, guestUserId, role, invitation.map_role_id, null);
      await consumeSingleUse(tx, invitation);
      return { guestUserId, guestName };
    });
    if (joined === null) {
      return { pending: true, body: null, cookie: null };
    }
    const cookie = await this.callers.createMapToken(invitation.map_id, joined.guestUserId);
    return {
      pending: false,
      body: { status: "joined", mapId: invitation.map_id, guestName: joined.guestName, joinRequestId: null },
      cookie,
    };
  }

  async listJoinRequests(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canInvite");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<JoinRequestRow & { display_name: string | null; username: string | null }>(
      `SELECT jr.id, jr.invitation_id, jr.user_id, jr.status, jr.created_at, jr.decided_at,
              u.display_name, u.username
       FROM join_requests jr
       JOIN invitations i ON i.id = jr.invitation_id
       JOIN users u ON u.id = jr.user_id
       WHERE i.map_id = $1 ORDER BY jr.created_at, jr.id LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return {
      items: page.items.map((row) => ({
        id: row.id,
        invitationId: row.invitation_id,
        userId: row.user_id,
        label: row.display_name ?? row.username ?? "Guest",
        status: row.status,
        createdAt: row.created_at,
        decidedAt: row.decided_at,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async approveJoinRequest(caller: Caller, mapId: string, requestId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    assertNotGuest(
      await this.access.isGuest(access.userId),
      "GUEST_CANNOT_GRANT_PERMISSION",
      "Guests cannot approve requests. Convert to an account first.",
    );
    assertBaseFlag(access, "canInvite");
    const request = await this.pendingRequest(mapId, requestId);
    const role = await this.access.roleOf(request.map_role_id, mapId);
    assertCanGrantRole(access, role);
    const guest = await this.access.isGuest(request.user_id);
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      if (guest) {
        await this.addGuest(tx, mapId, request.user_id, role, request.map_role_id, access.userId);
      } else {
        await this.addMember(tx, mapId, request.user_id, request.map_role_id, null, access.userId);
      }
      await tx.run("UPDATE join_requests SET status = 'approved', decided_at = $1 WHERE id = $2", [now, requestId]);
    });
    return requestView({ ...request, status: "approved", decided_at: now });
  }

  async declineJoinRequest(caller: Caller, mapId: string, requestId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canInvite");
    const request = await this.pendingRequest(mapId, requestId);
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await tx.run("UPDATE join_requests SET status = 'declined', decided_at = $1 WHERE id = $2", [now, requestId]);
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "join_request.declined",
        targetType: "join_request",
        targetId: requestId,
      });
    });
    return requestView({ ...request, status: "declined", decided_at: now });
  }

  async createGuestSession(
    mapId: string,
    guestName: string,
    password: string,
    clientKey: string,
  ): Promise<{ mapId: string; guestName: string; cookie: IssuedToken }> {
    await this.access.loadMap(mapId);
    const key = `guest:${mapId}:${guestName}:${clientKey}`;
    const retry = this.limiter.check(key, this.config.rateLimitAuthPerMinute, RATE_WINDOW_MS);
    if (retry !== null) {
      throw errors.rateLimited(retry);
    }
    const member = await this.db.one<{ user_id: string; guest_password_hash: string | null }>(
      "SELECT user_id, guest_password_hash FROM map_members WHERE map_id = $1 AND guest_name = $2 AND removed_at IS NULL",
      [mapId, guestName],
    );
    if (!member?.guest_password_hash || !(await verifyPassword(password, member.guest_password_hash))) {
      throw errors.invalidCredentials();
    }
    this.limiter.reset(key);
    const cookie = await this.callers.createMapToken(mapId, member.user_id);
    return { mapId, guestName, cookie };
  }

  async guestJoinStatus(token: string, joinRequestId: string): Promise<GuestJoinStatus> {
    const row = await this.db.one<GuestJoinStatusRow>(
      `SELECT jr.id, jr.user_id, jr.status, i.map_id, i.expires_at
       FROM join_requests jr JOIN invitations i ON i.id = jr.invitation_id
       WHERE jr.id = $1 AND i.token_hash = $2`,
      [joinRequestId, hashToken(token)],
    );
    if (!row) {
      throw errors.notFound("The join request was not found.");
    }
    if (row.status === "approved") {
      const member = await this.db.one<{ guest_name: string | null }>(
        "SELECT guest_name FROM map_members WHERE map_id = $1 AND user_id = $2 AND removed_at IS NULL",
        [row.map_id, row.user_id],
      );
      const cookie = await this.callers.createMapToken(row.map_id, row.user_id);
      return {
        body: { status: "joined", mapId: row.map_id, guestName: member?.guest_name ?? null, joinRequestId: row.id },
        cookie,
      };
    }
    const status = guestStatusOf(row, nowIso());
    return { body: { status, mapId: row.map_id, guestName: null, joinRequestId: row.id }, cookie: null };
  }

  private async usableInvitation(token: string): Promise<InvitationRow> {
    const invitation = await this.db.one<InvitationRow>("SELECT * FROM invitations WHERE token_hash = $1", [hashToken(token)]);
    const now = nowIso();
    if (
      !invitation ||
      invitation.revoked_at !== null ||
      invitation.expires_at <= now ||
      (invitation.kind === "single_use" && invitation.used_count >= 1)
    ) {
      throw errors.notFound("The invitation is not valid.");
    }
    await this.access.loadMap(invitation.map_id);
    return invitation;
  }

  private async pendingRequestFor(invitationId: string, userId: string): Promise<boolean> {
    const row = await this.db.one<{ id: string }>(
      "SELECT id FROM join_requests WHERE invitation_id = $1 AND user_id = $2 AND status = 'pending'",
      [invitationId, userId],
    );
    return row !== undefined;
  }

  private async openJoinRequest(tx: Database, invitation: InvitationRow, userId: string): Promise<string> {
    const id = newId();
    await tx.run(
      "INSERT INTO join_requests (id, invitation_id, user_id, status, created_at) VALUES ($1, $2, $3, 'pending', $4)",
      [id, invitation.id, userId, nowIso()],
    );
    await consumeSingleUse(tx, invitation);
    await recordAudit(tx, {
      mapId: invitation.map_id,
      actorUserId: userId,
      actorLabel: null,
      action: "join_request.created",
      targetType: "join_request",
      targetId: id,
    });
    return id;
  }

  private async pendingRequest(mapId: string, requestId: string): Promise<JoinRequestRow> {
    const row = await this.db.one<JoinRequestRow>(
      `SELECT jr.id, jr.invitation_id, jr.user_id, jr.status, jr.created_at, jr.decided_at,
              i.map_role_id, i.kind, i.map_id
       FROM join_requests jr JOIN invitations i ON i.id = jr.invitation_id
       WHERE jr.id = $1 AND i.map_id = $2`,
      [requestId, mapId],
    );
    if (!row) {
      throw errors.notFound("The join request was not found.");
    }
    if (row.status !== "pending") {
      throw errors.conflict("REQUEST_NOT_PENDING", "This join request has already been decided.");
    }
    return row;
  }

  private async addMember(
    tx: Database,
    mapId: string,
    userId: string,
    roleId: string,
    guestName: string | null,
    actorUserId: string | null,
  ): Promise<void> {
    await tx.run(
      "INSERT INTO map_members (map_id, user_id, map_role_id, guest_name, joined_at) VALUES ($1, $2, $3, $4, $5)",
      [mapId, userId, roleId, guestName, nowIso()],
    );
    await recordAudit(tx, {
      mapId,
      actorUserId,
      actorLabel: null,
      action: "member.joined",
      targetType: "user",
      targetId: userId,
    });
  }

  private async addGuest(
    tx: Database,
    mapId: string,
    guestUserId: string,
    role: RoleRow,
    roleId: string,
    actorUserId: string | null,
  ): Promise<string> {
    if (countsTowardGuestCap(permissionsOf(role))) {
      const row = await tx.one<{ total: number | string }>(
        `SELECT COUNT(*) AS total FROM map_members m
         JOIN map_roles r ON r.id = m.map_role_id AND r.map_id = m.map_id
         WHERE m.map_id = $1 AND m.guest_name IS NOT NULL AND m.removed_at IS NULL
           AND (r.can_propose OR r.can_edit_plan OR r.can_edit_stops OR r.can_edit_routes OR r.can_edit_media)`,
        [mapId],
      );
      if (Number(row?.total ?? 0) >= GUEST_ELEVATED_LIMIT) {
        throw errors.conflict("GUEST_LIMIT_REACHED", "This map already has the maximum number of elevated guests.");
      }
    }
    const guestName = await nextGuestName(tx, mapId);
    await this.addMember(tx, mapId, guestUserId, roleId, guestName, actorUserId);
    return guestName;
  }
}

function guestStatusOf(row: GuestJoinStatusRow, now: string): "pending_approval" | "declined" | "expired" {
  if (row.status === "declined") {
    return "declined";
  }
  if (row.status === "expired" || row.expires_at <= now) {
    return "expired";
  }
  return "pending_approval";
}

function needsApproval(kind: InvitationKind, role: RoleRow): boolean {
  return kind !== "view_only" && hasAnyFlagBeyondView(permissionsOf(role));
}

async function consumeSingleUse(tx: Database, invitation: InvitationRow): Promise<void> {
  if (invitation.kind === "single_use") {
    await tx.run("UPDATE invitations SET used_count = used_count + 1 WHERE id = $1", [invitation.id]);
  }
}

async function createGuestUser(tx: Database): Promise<string> {
  const id = newId();
  const now = nowIso();
  await tx.run("INSERT INTO users (id, created_at, updated_at) VALUES ($1, $2, $2)", [id, now]);
  return id;
}

async function nextGuestName(tx: Database, mapId: string): Promise<string> {
  const rows = await tx.all<{ guest_name: string }>(
    "SELECT guest_name FROM map_members WHERE map_id = $1 AND guest_name IS NOT NULL",
    [mapId],
  );
  const taken = new Set(rows.map((row) => row.guest_name));
  let number = 1;
  while (taken.has(`Guest ${String(number)}`)) {
    number += 1;
  }
  return `Guest ${String(number)}`;
}

function invitationView(row: InvitationRow & { role_name: string }): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    kind: row.kind,
    role: { id: row.map_role_id, name: row.role_name },
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    usedCount: row.used_count,
  };
}

function requestView(row: JoinRequestRow): Record<string, unknown> {
  return {
    id: row.id,
    invitationId: row.invitation_id,
    userId: row.user_id,
    label: null,
    status: row.status,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

