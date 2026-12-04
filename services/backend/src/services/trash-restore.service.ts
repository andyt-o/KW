// Restores one trash item by type with the permission rules of requirements 24.24.7, and removes it from trash.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { APP_CONFIG } from "../config/config.module";
import { AppConfig } from "../config/config";
import { errors, WayTogetherError } from "../common/errors";
import { DATABASE, Database, isUniqueViolation } from "../db/database";
import { recordAudit } from "./audit";
import { MapAccess, MapAccessService } from "./map-access.service";

export interface RestoredItem {
  itemType: string;
  itemRef: string;
}

interface TrashItemRow {
  id: string;
  map_id: string;
  item_type: string;
  item_ref: string;
  payload: Uint8Array;
  size_bytes: number;
}

interface StopPayload {
  stop: {
    id: string;
    mapId: string;
    placeId: string | null;
    label: string | null;
    scheduledAt: string | null;
    timezone: string | null;
    section: string | null;
    createdAt: string;
  };
  routeOptions: RouteOptionPayload[];
}

interface RouteOptionPayload {
  id: string;
  map_id: string;
  from_stop_id: string;
  to_stop_id: string;
  mode: string;
  duration_s: number | null;
  distance_m: number | null;
  provider: string;
  fetched_at: string;
  is_preferred: number | boolean;
  geometry_json?: string | null;
}

interface ChatPayload {
  id: string;
  mapId: string;
  senderUserId: string | null;
  body: string;
  createdAt: string;
  bytes: number;
}

interface CommentPayload {
  id: string;
  mapId: string;
  userId: string | null;
  body: string;
  createdAt: string;
}

interface UploadRow {
  id: string;
  bytes: number;
}

@Injectable()
export class TrashRestoreService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
  ) {}

  async restore(caller: Caller, mapId: string, trashItemId: string): Promise<RestoredItem> {
    const access = await this.access.authorize(caller, mapId, "canView");
    const item = await this.db.one<TrashItemRow>(
      "SELECT id, map_id, item_type, item_ref, payload, size_bytes FROM trash_items WHERE id = $1 AND map_id = $2",
      [trashItemId, mapId],
    );
    if (!item) {
      throw errors.notFound("The trash item was not found.");
    }
    switch (item.item_type) {
      case "stop":
        assertPermission(access, "canEditStops");
        await this.restoreStop(mapId, item);
        break;
      case "route_option":
        assertPermission(access, "canEditRoutes");
        await this.restoreRouteOption(mapId, item);
        break;
      case "upload":
        assertPermission(access, "canEditMedia");
        await this.restoreUpload(mapId, item);
        break;
      case "chat_message":
        await this.restoreChat(access, mapId, item);
        break;
      case "comment":
        await this.restoreComment(access, mapId, item);
        break;
      default:
        throw notRestorable();
    }
    await recordAudit(this.db, {
      mapId,
      actorUserId: caller.userId,
      actorLabel: null,
      action: "trash.restored",
      targetType: item.item_type,
      targetId: item.item_ref,
    });
    return { itemType: item.item_type, itemRef: item.item_ref };
  }

  private async restoreStop(mapId: string, item: TrashItemRow): Promise<void> {
    const payload = payloadOf(item) as StopPayload;
    const stop = payload.stop;
    const placeId = await this.existingPlaceId(stop.placeId);
    await this.db.transaction(async (tx) => {
      await insertRow(
        tx,
        "INSERT INTO stops (id, map_id, place_id, label, scheduled_at, timezone, section, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        [stop.id, mapId, placeId, stop.label, stop.scheduledAt, stop.timezone, stop.section, stop.createdAt],
      );
      for (const route of payload.routeOptions) {
        const other = route.from_stop_id === stop.id ? route.to_stop_id : route.from_stop_id;
        const endpoint = await tx.one<{ id: string }>("SELECT id FROM stops WHERE id = $1 AND map_id = $2", [other, mapId]);
        if (endpoint) {
          await insertRouteRow(tx, mapId, route);
        }
      }
      await this.removeFromTrash(tx, mapId, item);
    });
  }

  private async restoreRouteOption(mapId: string, item: TrashItemRow): Promise<void> {
    const route = payloadOf(item) as RouteOptionPayload;
    const endpoints = await this.db.all<{ id: string }>("SELECT id FROM stops WHERE map_id = $1 AND id IN ($2, $3)", [
      mapId,
      route.from_stop_id,
      route.to_stop_id,
    ]);
    if (new Set(endpoints.map((row) => row.id)).size < 2) {
      throw new WayTogetherError(409, "PARENT_NOT_FOUND", "A stop of this route is no longer on the map.");
    }
    await this.db.transaction(async (tx) => {
      await insertRouteRow(tx, mapId, route);
      await this.removeFromTrash(tx, mapId, item);
    });
  }

  private async restoreUpload(mapId: string, item: TrashItemRow): Promise<void> {
    const upload = await this.db.one<UploadRow>(
      "SELECT id, bytes FROM uploads WHERE id = $1 AND map_id = $2 AND trashed_at IS NOT NULL",
      [item.item_ref, mapId],
    );
    if (!upload) {
      throw errors.notFound("The trash item was not found.");
    }
    await this.db.transaction(async (tx) => {
      const quota = this.config.defaultQuotaBytes;
      const changed = await tx.run(
        "UPDATE maps SET storage_bytes_used = storage_bytes_used + $1 WHERE id = $2 AND storage_bytes_used + $1 <= $3",
        [upload.bytes, mapId, quota],
      );
      if (changed === 0) {
        throw errors.conflict("QUOTA_FULL", "This map has no storage left for restored images.");
      }
      await tx.run("UPDATE uploads SET trashed_at = NULL WHERE id = $1", [upload.id]);
      await this.removeFromTrash(tx, mapId, item);
    });
  }

  private async restoreChat(access: MapAccess, mapId: string, item: TrashItemRow): Promise<void> {
    const message = payloadOf(item) as ChatPayload;
    const isOwnMessage = message.senderUserId !== null && message.senderUserId === access.userId;
    if (!(isOwnMessage && access.permissions?.canChat === true)) {
      assertPermission(access, "canModerate");
    }
    await this.db.transaction(async (tx) => {
      const sender = message.senderUserId === null ? null : await this.existingUserId(tx, message.senderUserId);
      await insertRow(
        tx,
        "INSERT INTO chat_messages (id, map_id, sender_user_id, body, pinned, created_at, bytes) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [message.id, mapId, sender, message.body, false, message.createdAt, message.bytes],
      );
      await this.removeFromTrash(tx, mapId, item);
    });
  }

  private async restoreComment(access: MapAccess, mapId: string, item: TrashItemRow): Promise<void> {
    const comment = payloadOf(item) as CommentPayload;
    const isAuthor = comment.userId !== null && comment.userId === access.userId;
    if (!isAuthor) {
      assertPermission(access, "canModerate");
    }
    await this.db.transaction(async (tx) => {
      const author = comment.userId === null ? null : await this.existingUserId(tx, comment.userId);
      await insertRow(
        tx,
        "INSERT INTO map_comments (id, map_id, user_id, body, moderation_state, created_at) VALUES ($1, $2, $3, $4, 'visible', $5)",
        [comment.id, mapId, author, comment.body, comment.createdAt],
      );
      await this.removeFromTrash(tx, mapId, item);
    });
  }

  private async existingPlaceId(placeId: string | null): Promise<string | null> {
    if (placeId === null) {
      return null;
    }
    const row = await this.db.one<{ id: string }>("SELECT id FROM places WHERE id = $1", [placeId]);
    return row ? placeId : null;
  }

  private async existingUserId(tx: Database, userId: string): Promise<string | null> {
    const row = await tx.one<{ id: string }>("SELECT id FROM users WHERE id = $1", [userId]);
    return row ? userId : null;
  }

  private async removeFromTrash(tx: Database, mapId: string, item: TrashItemRow): Promise<void> {
    await tx.run("DELETE FROM trash_items WHERE id = $1 AND map_id = $2", [item.id, mapId]);
  }

}

function assertPermission(access: MapAccess, permission: "canEditStops" | "canEditRoutes" | "canEditMedia" | "canModerate"): void {
  if (access.permissions?.[permission] !== true) {
    throw errors.forbidden();
  }
}

function notRestorable(): WayTogetherError {
  return new WayTogetherError(422, "NOT_RESTORABLE", "This kind of item cannot be restored.");
}

function payloadOf(item: TrashItemRow): unknown {
  return JSON.parse(Buffer.from(item.payload).toString("utf8"));
}

async function insertRow(tx: Database, sql: string, params: (string | number | boolean | null)[]): Promise<void> {
  try {
    await tx.run(sql, params);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw errors.conflict("ALREADY_EXISTS", "This item already exists on the map.");
    }
    throw error;
  }
}

async function insertRouteRow(tx: Database, mapId: string, route: RouteOptionPayload): Promise<void> {
  await insertRow(
    tx,
    `INSERT INTO route_options (id, map_id, from_stop_id, to_stop_id, mode, duration_s, distance_m, provider, fetched_at, is_preferred, geometry_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      route.id,
      mapId,
      route.from_stop_id,
      route.to_stop_id,
      route.mode,
      route.duration_s,
      route.distance_m,
      route.provider,
      route.fetched_at,
      route.is_preferred === true || route.is_preferred === 1 ? 1 : 0,
      route.geometry_json ?? null,
    ],
  );
}
