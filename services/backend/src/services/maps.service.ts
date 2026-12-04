// Map lifecycle, roles, and members: creation with default roles, settings, role rules, membership changes, guest passwords.
import { Inject, Injectable } from "@nestjs/common";
import { Caller, PermissionKey } from "../auth/access";
import { hashPassword } from "../auth/password";
import { APP_CONFIG } from "../config/config.module";
import { AppConfig } from "../config/config";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { MapAccess, MapAccessService } from "./map-access.service";
import { recordAudit } from "./audit";
import {
  ALL_PERMISSIONS,
  DefaultRoleSlot,
  MapRow,
  MemberRow,
  Permissions,
  ROLE_COLUMNS,
  RoleRow,
  mapView,
  permissionsOf,
  roleView,
} from "./records";
import { assertModerator, assertNotGuest, assertCanGrantRole } from "./grant-policy";
import { PERMISSION_KEYS } from "../auth/access";

export interface PageQuery {
  limit: number;
  cursor?: string;
}

export type MapListView = "all" | "recent";

export interface MapInput {
  name: string;
  visibility?: "private" | "public";
  defaultTheme?: "notebook" | "professional";
}

export interface MapUpdate {
  name?: string;
  visibility?: "private" | "public";
  defaultTheme?: "notebook" | "professional";
  chatWindowDays?: number | null;
  chatMessageCount?: number | null;
}

export type PermissionInput = Permissions;

interface OwnershipOfferRow {
  id: string;
  map_id: string;
  map_name: string;
  position: number;
  status: string;
  offered_at: string;
  expires_at: string;
  decided_at: string | null;
}

const DEFAULT_ROLES: { name: string; slot: DefaultRoleSlot; permissions: Permissions }[] = [
  { name: "Owner", slot: "owner", permissions: ALL_PERMISSIONS },
  {
    name: "Editor",
    slot: "editor",
    permissions: permissionsFromKeys([
      "canView",
      "canPropose",
      "canEditPlan",
      "canEditStops",
      "canEditRoutes",
      "canEditMedia",
      "canChat",
      "canAcceptProposals",
      "canViewAuditLog",
    ]),
  },
  { name: "Proposer", slot: "proposer", permissions: permissionsFromKeys(["canView", "canPropose", "canChat"]) },
  { name: "Viewer", slot: "viewer", permissions: permissionsFromKeys(["canView"]) },
];

function permissionsFromKeys(keys: PermissionKey[]): Permissions {
  return Object.fromEntries(PERMISSION_KEYS.map((key) => [key, keys.includes(key)])) as Permissions;
}

@Injectable()
export class MapsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
  ) {}

  async listForUser(userId: string, query: PageQuery, view: MapListView = "all"): Promise<Page<Record<string, unknown>>> {
    const offset = decodeOffset(query.cursor);
    const rows =
      view === "recent"
        ? await this.db.all<MapRow>(
            `SELECT m.* FROM maps m JOIN map_members mm ON mm.map_id = m.id AND mm.user_id = $1 AND mm.removed_at IS NULL
             WHERE m.deleted_at IS NULL AND mm.last_accessed_at IS NOT NULL
             ORDER BY mm.last_accessed_at DESC, m.id LIMIT $2 OFFSET $3`,
            [userId, query.limit + 1, offset],
          )
        : await this.db.all<MapRow>(
            `SELECT m.* FROM maps m JOIN map_members mm ON mm.map_id = m.id AND mm.user_id = $1 AND mm.removed_at IS NULL
             WHERE m.deleted_at IS NULL ORDER BY m.created_at, m.id LIMIT $2 OFFSET $3`,
            [userId, query.limit + 1, offset],
          );
    const page = pageFrom(rows, query.limit, offset);
    return { items: await Promise.all(page.items.map((map) => this.viewFor(map, userId))), nextCursor: page.nextCursor };
  }

  async listMyOwnershipOffers(userId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<OwnershipOfferRow>(
      `SELECT o.id, o.map_id, m.name AS map_name, o.position, o.status, o.offered_at, o.expires_at, o.decided_at
       FROM ownership_offers o JOIN maps m ON m.id = o.map_id
       WHERE o.recipient_user_id = $1 AND o.status = 'pending' AND m.deleted_at IS NULL
       ORDER BY o.offered_at, o.id LIMIT $2 OFFSET $3`,
      [userId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return {
      items: page.items.map((row) => ({
        id: row.id,
        mapId: row.map_id,
        mapName: row.map_name,
        position: row.position,
        status: row.status,
        offeredAt: row.offered_at,
        expiresAt: row.expires_at,
        decidedAt: row.decided_at,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async discover(query: PageQuery): Promise<Page<Record<string, unknown>>> {
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<MapRow>(
      `SELECT * FROM maps WHERE deleted_at IS NULL AND visibility = 'public' AND showcased_at IS NOT NULL
       ORDER BY created_at, id LIMIT $1 OFFSET $2`,
      [query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map((map) => mapView(map, null, this.config.defaultQuotaBytes, null)), nextCursor: page.nextCursor };
  }

  async create(userId: string, input: MapInput): Promise<Record<string, unknown>> {
    const mapId = newId();
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO maps (id, name, owner_user_id, default_theme, storage_bytes_used, visibility, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6)`,
        [mapId, input.name, userId, input.defaultTheme ?? "notebook", input.visibility ?? "private", now],
      );
      let ownerRoleId = "";
      for (const role of DEFAULT_ROLES) {
        const roleId = await insertRole(tx, mapId, role.name, role.permissions, role.slot);
        if (role.slot === "owner") {
          ownerRoleId = roleId;
        }
      }
      await tx.run(
        "INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, $3, $4)",
        [mapId, userId, ownerRoleId, now],
      );
      await recordAudit(tx, {
        mapId,
        actorUserId: userId,
        actorLabel: null,
        action: "map.created",
        targetType: "map",
        targetId: mapId,
      });
    });
    const map = await this.access.loadMap(mapId);
    return this.viewFor(map, userId);
  }

  async get(caller: Caller, mapId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView", true);
    return viewFromAccess(access, this.config.defaultQuotaBytes);
  }

  async update(caller: Caller, mapId: string, patch: MapUpdate): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canModerate");
    const assignments: string[] = [];
    const values: (string | number | null)[] = [];
    const set = (column: string, value: string | number | null): void => {
      values.push(value);
      assignments.push(`${column} = $${String(values.length)}`);
    };
    if (patch.name !== undefined) set("name", patch.name);
    if (patch.visibility !== undefined) set("visibility", patch.visibility);
    if (patch.defaultTheme !== undefined) set("default_theme", patch.defaultTheme);
    if (patch.chatWindowDays !== undefined) set("chat_window_days", patch.chatWindowDays);
    if (patch.chatMessageCount !== undefined) set("chat_message_count", patch.chatMessageCount);
    if (assignments.length > 0) {
      values.push(mapId);
      await this.db.run(`UPDATE maps SET ${assignments.join(", ")} WHERE id = $${String(values.length)}`, values);
      await recordAudit(this.db, {
        mapId,
        actorUserId: caller.userId,
        actorLabel: null,
        action: "map.updated",
        targetType: "map",
        targetId: mapId,
        detail: { fields: Object.keys(patch) },
      });
    }
    const updated = await this.access.loadMap(mapId);
    return viewFromAccess({ ...access, map: updated }, this.config.defaultQuotaBytes);
  }

  async remove(caller: Caller, mapId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canView");
    this.access.assertOwner(access);
    await this.db.run("UPDATE maps SET deleted_at = $1 WHERE id = $2", [nowIso(), mapId]);
  }

  async listRoles(caller: Caller, mapId: string): Promise<{ items: Record<string, unknown>[] }> {
    await this.access.authorize(caller, mapId, "canView");
    const rows = await this.db.all<RoleRow>("SELECT * FROM map_roles WHERE map_id = $1 ORDER BY name", [mapId]);
    return { items: rows.map((row) => roleView(row)) };
  }

  async createRole(caller: Caller, mapId: string, name: string, permissions: PermissionInput): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    this.access.assertOwner(access);
    await this.assertRoleNameFree(mapId, name, null);
    const roleId = await this.db.transaction((tx) => insertRole(tx, mapId, name, permissions));
    return roleView(await this.access.roleOf(roleId, mapId));
  }

  async updateRole(
    caller: Caller,
    mapId: string,
    roleId: string,
    patch: { name?: string; permissions?: PermissionInput },
  ): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    this.access.assertOwner(access);
    const current = await this.access.roleOf(roleId, mapId);
    if (patch.name !== undefined) {
      await this.assertRoleNameFree(mapId, patch.name, roleId);
    }
    const next: Permissions = patch.permissions ?? permissionsOf(current);
    await this.assertRoleRequirements(mapId, roleId, next);
    const assignments = ROLE_COLUMNS.map((column, index) => `${column} = $${String(index + 2)}`).join(", ");
    await this.db.run(`UPDATE map_roles SET name = $1, ${assignments} WHERE id = $${String(ROLE_COLUMNS.length + 2)} AND map_id = $${String(ROLE_COLUMNS.length + 3)}`, [
      patch.name ?? current.name,
      ...PERMISSION_KEYS.map((key) => next[key]),
      roleId,
      mapId,
    ]);
    return roleView(await this.access.roleOf(roleId, mapId));
  }

  async deleteRole(caller: Caller, mapId: string, roleId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canView");
    this.access.assertOwner(access);
    await this.access.roleOf(roleId, mapId);
    const inUse = await this.db.one<{ id: string }>(
      `SELECT user_id AS id FROM map_members WHERE map_role_id = $1 AND map_id = $2 AND removed_at IS NULL
       UNION ALL SELECT id FROM invitations WHERE map_role_id = $1 AND map_id = $2`,
      [roleId, mapId],
    );
    if (inUse) {
      throw errors.conflict("ROLE_IN_USE", "The role is still assigned to members or invitations.");
    }
    await this.assertRoleRequirements(mapId, roleId, null);
    await this.db.run("DELETE FROM map_roles WHERE id = $1 AND map_id = $2", [roleId, mapId]);
  }

  async listMembers(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canView");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<MemberView>(
      `SELECT mm.user_id, mm.guest_name, mm.guest_password_hash, mm.joined_at, u.username, u.display_name, u.profile_icon,
              r.id AS role_id, r.name AS role_name
       FROM map_members mm JOIN users u ON u.id = mm.user_id JOIN map_roles r ON r.id = mm.map_role_id AND r.map_id = mm.map_id
       WHERE mm.map_id = $1 AND mm.removed_at IS NULL ORDER BY mm.joined_at, mm.user_id LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(memberView), nextCursor: page.nextCursor };
  }

  async changeMemberRole(caller: Caller, mapId: string, userId: string, roleId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    assertNotGuest(
      await this.access.isGuest(access.userId),
      "GUEST_CANNOT_GRANT_PERMISSION",
      "Guests cannot change roles. Convert to an account first.",
    );
    assertModerator(access);
    await this.assertRoleOnMap(mapId, roleId);
    assertCanGrantRole(access, await this.access.roleOf(roleId, mapId));
    const member = await this.requireMember(mapId, userId);
    if (access.map.owner_user_id === userId) {
      throw errors.conflict("OWNERSHIP_TRANSFER_REQUIRED", "The owner's role changes only through an ownership transfer.");
    }
    await this.db.run("UPDATE map_members SET map_role_id = $1 WHERE map_id = $2 AND user_id = $3", [roleId, mapId, userId]);
    await recordAudit(this.db, {
      mapId,
      actorUserId: caller.userId,
      actorLabel: null,
      action: "member.role_changed",
      targetType: "user",
      targetId: userId,
      detail: { roleId, previousRoleId: member.map_role_id },
    });
    return this.memberOf(mapId, userId);
  }

  async removeMember(caller: Caller, mapId: string, userId: string): Promise<void> {
    const isSelf = caller.userId === userId;
    const access = await this.access.authorize(caller, mapId, isSelf ? "canView" : "canRemoveMembers");
    if (access.map.owner_user_id === userId) {
      throw errors.conflict("OWNERSHIP_TRANSFER_REQUIRED", "The owner cannot leave the map without transferring ownership.");
    }
    await this.requireMember(mapId, userId);
    await this.db.run("DELETE FROM map_members WHERE map_id = $1 AND user_id = $2", [mapId, userId]);
    await recordAudit(this.db, {
      mapId,
      actorUserId: caller.userId,
      actorLabel: null,
      action: isSelf ? "member.left" : "member.removed",
      targetType: "user",
      targetId: userId,
    });
  }

  async setGuestPassword(caller: Caller, mapId: string, password: string | null): Promise<void> {
    await this.access.authorize(caller, mapId, "canView");
    const member = caller.userId ? await this.access.membershipOf(mapId, caller.userId) : null;
    if (caller.source !== "map" || !member || member.guest_name === null) {
      throw errors.forbidden("Only a guest signed in through this map can set a guest password.");
    }
    const hash = password === null ? null : await hashPassword(password);
    await this.db.run("UPDATE map_members SET guest_password_hash = $1 WHERE map_id = $2 AND user_id = $3", [
      hash,
      mapId,
      member.user_id,
    ]);
  }

  async defaultRoleId(mapId: string, slot: DefaultRoleSlot): Promise<string> {
    const row = await this.db.one<{ id: string }>("SELECT id FROM map_roles WHERE map_id = $1 AND default_slot = $2", [
      mapId,
      slot,
    ]);
    if (!row) {
      throw errors.conflict("DEFAULT_ROLE_MISSING", "The map has no default role for this slot.");
    }
    return row.id;
  }

  async assertRoleOnMap(mapId: string, roleId: string): Promise<void> {
    const row = await this.db.one<{ id: string }>("SELECT id FROM map_roles WHERE id = $1 AND map_id = $2", [roleId, mapId]);
    if (!row) {
      throw errors.validation("The role does not belong to this map.");
    }
  }

  async viewFor(map: MapRow, userId: string | null): Promise<Record<string, unknown>> {
    const membership = userId ? await this.access.membershipOf(map.id, userId) : null;
    const role = membership ? await this.access.roleOf(membership.map_role_id, map.id) : null;
    const isOwner = userId !== null && map.owner_user_id === userId;
    const permissions = isOwner ? ALL_PERMISSIONS : role ? permissionsOf(role) : null;
    return mapView(
      map,
      role && permissions ? { id: role.id, name: role.name, permissions } : null,
      this.config.defaultQuotaBytes,
      membership?.last_accessed_at ?? null,
    );
  }

  private async assertRoleNameFree(mapId: string, name: string, exceptRoleId: string | null): Promise<void> {
    const taken = await this.db.one<{ id: string }>(
      "SELECT id FROM map_roles WHERE map_id = $1 AND name = $2 AND ($3 IS NULL OR id <> $3)",
      [mapId, name, exceptRoleId],
    );
    if (taken) {
      throw errors.conflict("ROLE_NAME_TAKEN", "A role with this name already exists on the map.");
    }
  }

  private async assertRoleRequirements(mapId: string, roleId: string, next: Permissions | null): Promise<void> {
    const roles = await this.db.all<RoleRow>("SELECT * FROM map_roles WHERE map_id = $1", [mapId]);
    const remaining = roles
      .filter((role) => role.id !== roleId || next !== null)
      .map((role) => (role.id === roleId && next ? next : permissionsOf(role)));
    const canInvite = remaining.some((permissions) => permissions.canInvite);
    const canModerate = remaining.some((permissions) => permissions.canModerate);
    if (!canInvite || !canModerate) {
      throw errors.conflict("ROLE_REQUIRED", "The map needs at least one role that can invite and one that can moderate.");
    }
  }

  private async requireMember(mapId: string, userId: string): Promise<MemberRow> {
    const member = await this.access.membershipOf(mapId, userId);
    if (!member) {
      throw errors.notFound("The member was not found.");
    }
    return member;
  }

  private async memberOf(mapId: string, userId: string): Promise<Record<string, unknown>> {
    const row = await this.db.one<MemberView>(
      `SELECT mm.user_id, mm.guest_name, mm.guest_password_hash, mm.joined_at, u.username, u.display_name, u.profile_icon,
              r.id AS role_id, r.name AS role_name
       FROM map_members mm JOIN users u ON u.id = mm.user_id JOIN map_roles r ON r.id = mm.map_role_id AND r.map_id = mm.map_id
       WHERE mm.map_id = $1 AND mm.user_id = $2`,
      [mapId, userId],
    );
    if (!row) {
      throw errors.notFound("The member was not found.");
    }
    return memberView(row);
  }
}

interface MemberView {
  user_id: string;
  guest_name: string | null;
  guest_password_hash: string | null;
  joined_at: string;
  username: string | null;
  display_name: string | null;
  profile_icon: string | null;
  role_id: string;
  role_name: string;
}

function memberView(row: MemberView): Record<string, unknown> {
  return {
    userId: row.user_id,
    kind: row.guest_name === null ? "account" : "guest",
    label: row.guest_name ?? row.display_name ?? row.username ?? "Member",
    username: row.username,
    profileIcon: row.profile_icon,
    role: { id: row.role_id, name: row.role_name },
    joinedAt: row.joined_at,
    hasGuestPassword: row.guest_password_hash !== null,
  };
}

export function viewFromAccess(access: MapAccess, quotaBytes: number): Record<string, unknown> {
  const role = access.role && access.permissions ? { id: access.role.id, name: access.role.name, permissions: access.permissions } : null;
  return mapView(access.map, role, quotaBytes, access.membership?.last_accessed_at ?? null);
}

export async function insertRole(
  tx: Database,
  mapId: string,
  name: string,
  permissions: Permissions,
  slot: DefaultRoleSlot | null = null,
): Promise<string> {
  const id = newId();
  const columns = ["id", "map_id", "name", "default_slot", ...ROLE_COLUMNS];
  const placeholders = columns.map((_column, index) => `$${String(index + 1)}`).join(", ");
  await tx.run(`INSERT INTO map_roles (${columns.join(", ")}) VALUES (${placeholders})`, [
    id,
    mapId,
    name,
    slot,
    ...PERMISSION_KEYS.map((key) => permissions[key]),
  ]);
  return id;
}
