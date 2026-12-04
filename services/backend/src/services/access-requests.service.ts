// Access requests on public maps: account users request a role that grants more than view; members with canInvite approve or decline.
import { Inject, Injectable } from "@nestjs/common";
import { Caller, requireUser } from "../auth/access";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { isoAfterDays, nowIso } from "../common/time";
import { DATABASE, Database, isUniqueViolation } from "../db/database";
import { recordAudit } from "./audit";
import { effectiveStatus, labelFor, statusFilterClause } from "./lifecycle";
import { MapAccessService } from "./map-access.service";
import { PageQuery } from "./maps.service";
import { hasAnyFlagBeyondView, isRequestableRole, permissionsOf, roleView, RoleRow } from "./records";
import { assertBaseFlag, assertCanGrantRole, assertNotGuest } from "./grant-policy";

const REQUEST_DAYS = 7;

interface RequestRow {
  id: string;
  map_id: string;
  user_id: string;
  requested_map_role_id: string;
  status: string;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
  role_name: string;
  display_name: string | null;
  username: string | null;
}

const REQUEST_SELECT = `SELECT ar.id, ar.map_id, ar.user_id, ar.requested_map_role_id, ar.status, ar.created_at,
  ar.expires_at, ar.decided_at, r.name AS role_name, u.display_name, u.username
  FROM access_requests ar
  JOIN map_roles r ON r.id = ar.requested_map_role_id AND r.map_id = ar.map_id
  JOIN users u ON u.id = ar.user_id`;

@Injectable()
export class AccessRequestsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: MapAccessService,
  ) {}

  async requestableRoles(caller: Caller, mapId: string): Promise<{ items: Record<string, unknown>[] }> {
    const map = await this.access.loadMap(mapId);
    await this.assertCanSeeMap(caller, map.visibility, mapId);
    const roles = await this.db.all<RoleRow>("SELECT * FROM map_roles WHERE map_id = $1 ORDER BY name", [mapId]);
    return { items: roles.filter((role) => isRequestableRole(permissionsOf(role))).map(roleView) };
  }

  async listRequests(caller: Caller, mapId: string, status: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canInvite");
    const offset = decodeOffset(query.cursor);
    const filter = statusFilterClause(status, nowIso());
    const rows = await this.db.all<RequestRow>(
      `${REQUEST_SELECT} WHERE ar.map_id = $1 AND ${filter.sql}
       ORDER BY ar.created_at, ar.id LIMIT $3 OFFSET $4`,
      [mapId, filter.value, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(requestView), nextCursor: page.nextCursor };
  }

  async createRequest(caller: Caller, mapId: string, requestedRoleId: string): Promise<Record<string, unknown>> {
    const userId = requireUser(caller);
    if (await this.access.isGuest(userId)) {
      throw errors.forbidden("Guests cannot request access. Convert to an account first.");
    }
    const map = await this.access.loadMap(mapId);
    const membership = await this.access.membershipOf(mapId, userId);
    if (map.visibility !== "public" && !membership) {
      throw errors.notFound("The map was not found.");
    }
    if (membership && hasAnyFlagBeyondView(permissionsOf(await this.access.roleOf(membership.map_role_id, mapId)))) {
      throw errors.conflict("ALREADY_MEMBER", "You are already a member of this map.");
    }
    const role = await this.access.roleOf(requestedRoleId, mapId);
    if (!isRequestableRole(permissionsOf(role))) {
      throw errors.validation("That role cannot be requested.");
    }
    const requestId = newId();
    const now = nowIso();
    try {
      await this.db.transaction(async (tx) => {
        await tx.run(
          `INSERT INTO access_requests (id, map_id, user_id, requested_map_role_id, status, created_at, expires_at)
           VALUES ($1, $2, $3, $4, 'pending', $5, $6)`,
          [requestId, mapId, userId, requestedRoleId, now, isoAfterDays(REQUEST_DAYS, new Date(now))],
        );
        await recordAudit(tx, {
          mapId,
          actorUserId: userId,
          actorLabel: null,
          action: "access_request.created",
          targetType: "access_request",
          targetId: requestId,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw errors.conflict("REQUEST_PENDING", "You already have a pending request for this map.");
      }
      throw error;
    }
    return requestView(await this.requestRow(mapId, requestId));
  }

  async approveRequest(caller: Caller, mapId: string, requestId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    assertNotGuest(
      await this.access.isGuest(access.userId),
      "GUEST_CANNOT_GRANT_PERMISSION",
      "Guests cannot approve requests. Convert to an account first.",
    );
    assertBaseFlag(access, "canInvite");
    const request = await this.requestRow(mapId, requestId);
    assertOpen(request);
    assertCanGrantRole(access, await this.access.roleOf(request.requested_map_role_id, mapId));
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await decide(tx, requestId, "approved", access.userId, now);
      const updated = await tx.run(
        "UPDATE map_members SET map_role_id = $1, removed_at = NULL WHERE map_id = $2 AND user_id = $3",
        [request.requested_map_role_id, mapId, request.user_id],
      );
      if (updated === 0) {
        await tx.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, $3, $4)", [
          mapId,
          request.user_id,
          request.requested_map_role_id,
          now,
        ]);
      }
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "access_request.approved",
        targetType: "access_request",
        targetId: requestId,
      });
    });
    return requestView(await this.requestRow(mapId, requestId));
  }

  async declineRequest(caller: Caller, mapId: string, requestId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canInvite");
    const request = await this.requestRow(mapId, requestId);
    assertOpen(request);
    await this.db.transaction(async (tx) => {
      await decide(tx, requestId, "declined", access.userId, nowIso());
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "access_request.declined",
        targetType: "access_request",
        targetId: requestId,
      });
    });
    return requestView(await this.requestRow(mapId, requestId));
  }

  async withdrawRequest(caller: Caller, mapId: string, requestId: string): Promise<Record<string, unknown>> {
    const userId = requireUser(caller);
    await this.access.loadMap(mapId);
    const request = await this.requestRow(mapId, requestId);
    if (request.user_id !== userId) {
      throw errors.forbidden("Only the requester can withdraw this request.");
    }
    assertOpen(request);
    await this.db.transaction(async (tx) => {
      await decide(tx, requestId, "withdrawn", userId, nowIso());
    });
    return requestView(await this.requestRow(mapId, requestId));
  }

  private async assertCanSeeMap(caller: Caller, visibility: string, mapId: string): Promise<void> {
    if (visibility === "public") {
      return;
    }
    if (caller.userId === null || !(await this.access.membershipOf(mapId, caller.userId))) {
      throw errors.notFound("The map was not found.");
    }
  }

  private async requestRow(mapId: string, requestId: string): Promise<RequestRow> {
    const row = await this.db.one<RequestRow>(`${REQUEST_SELECT} WHERE ar.id = $1 AND ar.map_id = $2`, [requestId, mapId]);
    if (!row) {
      throw errors.notFound("The access request was not found.");
    }
    return row;
  }
}

function assertOpen(request: RequestRow): void {
  if (request.status !== "pending") {
    throw errors.conflict("REQUEST_NOT_PENDING", "This request has already been decided.");
  }
  if (effectiveStatus(request.status, request.expires_at) === "expired") {
    throw errors.conflict("REQUEST_EXPIRED", "This request has expired.");
  }
}

async function decide(
  tx: Database,
  requestId: string,
  status: "approved" | "declined" | "withdrawn",
  actorUserId: string | null,
  now: string,
): Promise<void> {
  const changed = await tx.run(
    "UPDATE access_requests SET status = $1, decided_at = $2, decided_by = $3 WHERE id = $4 AND status = 'pending'",
    [status, now, actorUserId, requestId],
  );
  if (changed === 0) {
    throw errors.conflict("REQUEST_NOT_PENDING", "This request has already been decided.");
  }
}

function requestView(row: RequestRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    userId: row.user_id,
    label: labelFor(row.display_name, row.username),
    requestedRole: { id: row.requested_map_role_id, name: row.role_name },
    status: effectiveStatus(row.status, row.expires_at),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
  };
}
