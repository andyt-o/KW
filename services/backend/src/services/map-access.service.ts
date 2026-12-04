// Single enforcement point for map membership and permissions; every map-scoped route and service calls authorize.
import { Inject, Injectable } from "@nestjs/common";
import { PermissionKey, Caller } from "../auth/access";
import { errors } from "../common/errors";
import { isoBeforeMinutes, nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { ALL_PERMISSIONS, MapRow, MemberRow, Permissions, RoleRow, permissionsOf } from "./records";

export interface MapAccess {
  map: MapRow;
  userId: string | null;
  isOwner: boolean;
  role: RoleRow | null;
  permissions: Permissions | null;
  membership: MemberRow | null;
}

const TOUCH_INTERVAL_MINUTES = 5;

@Injectable()
export class MapAccessService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async loadMap(mapId: string): Promise<MapRow> {
    const map = await this.db.one<MapRow>("SELECT * FROM maps WHERE id = $1 AND deleted_at IS NULL", [mapId]);
    if (!map) {
      throw errors.notFound("The map was not found.");
    }
    return map;
  }

  async authorize(caller: Caller, mapId: string, permission: PermissionKey, publicRead = false): Promise<MapAccess> {
    const map = await this.loadMap(mapId);
    if (caller.boundMapId !== null && caller.boundMapId !== mapId) {
      throw errors.forbidden("This access link belongs to another map.");
    }
    const userId = caller.userId;
    const isOwner = userId !== null && map.owner_user_id === userId;
    const membership = userId !== null ? await this.membershipOf(mapId, userId) : null;

    if (isOwner || membership) {
      const role = membership ? await this.roleOf(membership.map_role_id, mapId) : null;
      const permissions = isOwner ? ALL_PERMISSIONS : role ? permissionsOf(role) : null;
      if (!permissions) {
        throw errors.notFound("The map was not found.");
      }
      if (!permissions[permission]) {
        throw errors.forbidden();
      }
      if (membership) {
        await this.touch(mapId, membership);
      }
      return { map, userId, isOwner, role, permissions, membership };
    }

    if (publicRead && map.visibility === "public") {
      if (permission !== "canView") {
        throw errors.forbidden("Join the map to do this.");
      }
      return { map, userId, isOwner: false, role: null, permissions: null, membership: null };
    }
    throw errors.notFound("The map was not found.");
  }

  async isGuest(userId: string | null): Promise<boolean> {
    if (userId === null) {
      return false;
    }
    const row = await this.db.one<{ id: string }>("SELECT id FROM users WHERE id = $1 AND username IS NULL AND email IS NULL", [
      userId,
    ]);
    return row !== undefined;
  }

  assertOwner(access: MapAccess): void {
    if (!access.isOwner) {
      throw errors.forbidden("Only the map owner can do this.");
    }
  }

  async membershipOf(mapId: string, userId: string): Promise<MemberRow | null> {
    const row = await this.db.one<MemberRow>(
      "SELECT * FROM map_members WHERE map_id = $1 AND user_id = $2 AND removed_at IS NULL",
      [mapId, userId],
    );
    return row ?? null;
  }

  async roleOf(roleId: string, mapId: string): Promise<RoleRow> {
    const role = await this.db.one<RoleRow>("SELECT * FROM map_roles WHERE id = $1 AND map_id = $2", [roleId, mapId]);
    if (!role) {
      throw errors.notFound("The role was not found.");
    }
    return role;
  }

  private async touch(mapId: string, membership: MemberRow): Promise<void> {
    const now = nowIso();
    const cutoff = isoBeforeMinutes(TOUCH_INTERVAL_MINUTES, new Date(now));
    await this.db.run(
      `UPDATE map_members SET last_accessed_at = $1
       WHERE map_id = $2 AND user_id = $3 AND (last_accessed_at IS NULL OR last_accessed_at < $4)`,
      [now, mapId, membership.user_id, cutoff],
    );
  }
}
