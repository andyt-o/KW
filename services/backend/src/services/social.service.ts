// Map chat, public comments, audit log, and trash: the member-facing social and housekeeping features of a map.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, decodeChatKey, encodeChatKey, Page, pageFrom } from "../common/pagination";
import { isoBeforeMinutes, nowIso } from "../common/time";
import { APP_CONFIG } from "../config/config.module";
import { AppConfig } from "../config/config";
import { DATABASE, Database } from "../db/database";
import { recordAudit } from "./audit";
import { MapAccessService } from "./map-access.service";
import { MapRow } from "./records";
import { PageQuery } from "./maps.service";
import { moveToTrash, ownerPlanTier, purgeExpired, purgeRows } from "./trash";

export interface ChatQuery {
  limit: number;
  after?: string;
  before?: string;
}

interface ChatRow {
  id: string;
  map_id: string;
  sender_user_id: string | null;
  body: string;
  pinned: boolean | number;
  created_at: string;
  bytes: number;
  display_name: string | null;
  username: string | null;
}

interface CommentRow {
  id: string;
  map_id: string;
  user_id: string | null;
  body: string;
  moderation_state: string;
  created_at: string;
  display_name: string | null;
  username: string | null;
}

interface TrashRow {
  id: string;
  map_id: string;
  item_type: string;
  item_ref: string;
  size_bytes: number;
  trashed_at: string;
  purge_at: string;
}

const CHAT_SELECT = `SELECT m.id, m.map_id, m.sender_user_id, m.body, m.pinned, m.created_at, m.bytes,
  u.display_name, u.username FROM chat_messages m LEFT JOIN users u ON u.id = m.sender_user_id`;
const COMMENT_SELECT = `SELECT c.id, c.map_id, c.user_id, c.body, c.moderation_state, c.created_at,
  u.display_name, u.username FROM map_comments c LEFT JOIN users u ON u.id = c.user_id`;

@Injectable()
export class SocialService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
  ) {}

  async listChat(caller: Caller, mapId: string, query: ChatQuery): Promise<Record<string, unknown>> {
    await this.access.authorize(caller, mapId, "canView");
    const { after, before } = query;
    let rows: ChatRow[];
    if (after !== undefined) {
      const key = decodeChatKey(after);
      rows = await this.db.all<ChatRow>(
        `${CHAT_SELECT} WHERE m.map_id = $1 AND (m.created_at > $2 OR (m.created_at = $2 AND m.id > $3))
         ORDER BY m.created_at, m.id LIMIT $4`,
        [mapId, key.createdAt, key.id, query.limit],
      );
    } else if (before !== undefined) {
      const key = decodeChatKey(before);
      const older = await this.db.all<ChatRow>(
        `${CHAT_SELECT} WHERE m.map_id = $1 AND (m.created_at < $2 OR (m.created_at = $2 AND m.id < $3))
         ORDER BY m.created_at DESC, m.id DESC LIMIT $4`,
        [mapId, key.createdAt, key.id, query.limit],
      );
      rows = older.reverse();
    } else {
      const latest = await this.db.all<ChatRow>(
        `${CHAT_SELECT} WHERE m.map_id = $1 ORDER BY m.created_at DESC, m.id DESC LIMIT $2`,
        [mapId, query.limit],
      );
      rows = latest.reverse();
    }
    const first = rows.at(0);
    const last = rows.at(-1);
    return {
      items: rows.map(chatView),
      olderCursor: first && rows.length === query.limit ? encodeChatKey({ createdAt: first.created_at, id: first.id }) : null,
      newestCursor: last ? encodeChatKey({ createdAt: last.created_at, id: last.id }) : null,
    };
  }

  async postChat(caller: Caller, mapId: string, body: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canChat");
    const bytes = Buffer.byteLength(body, "utf8");
    const id = newId();
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      const map = await tx.one<MapRow>("SELECT * FROM maps WHERE id = $1", [mapId]);
      if (!map) {
        throw errors.notFound("The map was not found.");
      }
      if (map.storage_bytes_used + bytes > this.config.defaultQuotaBytes) {
        throw errors.conflict("QUOTA_FULL", "This map has no storage left for new messages.");
      }
      await tx.run(
        "INSERT INTO chat_messages (id, map_id, sender_user_id, body, pinned, created_at, bytes) VALUES ($1, $2, $3, $4, $5, $6, $7)",
        [id, mapId, access.userId, body, false, now, bytes],
      );
      await tx.run("UPDATE maps SET storage_bytes_used = storage_bytes_used + $1 WHERE id = $2", [bytes, mapId]);
      await this.prune(tx, map, now);
    });
    return this.messageById(id);
  }

  async deleteChat(caller: Caller, mapId: string, messageId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canChat");
    const message = await this.messageRow(mapId, messageId);
    if (message.sender_user_id !== access.userId) {
      await this.access.authorize(caller, mapId, "canModerate");
    }
    await this.db.transaction(async (tx) => {
      const tier = await ownerPlanTier(tx, mapId);
      await moveToTrash(tx, mapId, "chat_message", messageId, chatPayload(message), tier, message.bytes);
      await tx.run("DELETE FROM chat_messages WHERE id = $1 AND map_id = $2", [messageId, mapId]);
    });
  }

  async setPinned(caller: Caller, mapId: string, messageId: string, pinned: boolean): Promise<Record<string, unknown>> {
    await this.access.authorize(caller, mapId, "canChat");
    await this.messageRow(mapId, messageId);
    await this.db.run("UPDATE chat_messages SET pinned = $1 WHERE id = $2 AND map_id = $3", [pinned, messageId, mapId]);
    return this.messageById(messageId);
  }

  async listComments(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    const access = await this.access.authorize(caller, mapId, "canView", true);
    const canModerate = access.isOwner || access.permissions?.canModerate === true;
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<CommentRow>(
      `${COMMENT_SELECT} WHERE c.map_id = $1 AND ($2 OR c.moderation_state = 'visible')
       ORDER BY c.created_at, c.id LIMIT $3 OFFSET $4`,
      [mapId, canModerate, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(commentView), nextCursor: page.nextCursor };
  }

  async createComment(caller: Caller, mapId: string, body: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView", true);
    if (access.map.visibility !== "public") {
      throw errors.notFound("The map was not found.");
    }
    const id = newId();
    await this.db.run(
      "INSERT INTO map_comments (id, map_id, user_id, body, moderation_state, created_at) VALUES ($1, $2, $3, $4, 'visible', $5)",
      [id, mapId, access.userId, body, nowIso()],
    );
    return this.commentById(id);
  }

  async deleteOwnComment(caller: Caller, mapId: string, commentId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canView", true);
    const comment = await this.commentRow(mapId, commentId);
    if (comment.user_id === null || comment.user_id !== access.userId) {
      throw errors.forbidden("Only the author can delete this comment.");
    }
    await this.db.transaction(async (tx) => {
      const tier = await ownerPlanTier(tx, mapId);
      await moveToTrash(tx, mapId, "comment", commentId, commentPayload(comment), tier);
      await tx.run("DELETE FROM map_comments WHERE id = $1 AND map_id = $2", [commentId, mapId]);
    });
  }

  async setCommentHidden(caller: Caller, mapId: string, commentId: string, hidden: boolean): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canModerate");
    await this.commentRow(mapId, commentId);
    const state = hidden ? "hidden" : "visible";
    await this.db.transaction(async (tx) => {
      await tx.run("UPDATE map_comments SET moderation_state = $1 WHERE id = $2 AND map_id = $3", [state, commentId, mapId]);
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: hidden ? "comment.hidden" : "comment.unhidden",
        targetType: "comment",
        targetId: commentId,
      });
    });
    return this.commentById(commentId);
  }

  async listAuditLog(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canViewAuditLog");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<{
      id: string;
      map_id: string | null;
      action: string;
      actor_user_id: string | null;
      actor_label: string | null;
      target_type: string | null;
      target_id: string | null;
      detail: string | null;
      created_at: string;
    }>(
      "SELECT * FROM audit_log WHERE map_id = $1 ORDER BY created_at, id LIMIT $2 OFFSET $3",
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return {
      items: page.items.map((row) => ({
        id: row.id,
        mapId: row.map_id,
        action: row.action,
        actorUserId: row.actor_user_id,
        actorLabel: row.actor_label,
        targetType: row.target_type,
        targetId: row.target_id,
        detail: row.detail ? (JSON.parse(row.detail) as Record<string, unknown>) : {},
        createdAt: row.created_at,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async listTrash(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canView");
    await purgeExpired(this.db, mapId);
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<TrashRow>(
      "SELECT id, map_id, item_type, item_ref, size_bytes, trashed_at, purge_at FROM trash_items WHERE map_id = $1 ORDER BY trashed_at, id LIMIT $2 OFFSET $3",
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return {
      items: page.items.map((row) => ({
        id: row.id,
        mapId: row.map_id,
        itemType: row.item_type,
        itemRef: row.item_ref,
        sizeBytes: row.size_bytes,
        trashedAt: row.trashed_at,
        purgeAt: row.purge_at,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async emptyTrash(caller: Caller, mapId: string): Promise<void> {
    await this.access.authorize(caller, mapId, "canModerate");
    await purgeRows(this.db, "map_id = $1", [mapId]);
  }

  async deleteTrashItem(caller: Caller, mapId: string, trashItemId: string): Promise<void> {
    await this.access.authorize(caller, mapId, "canModerate");
    const row = await this.db.one<{ id: string }>("SELECT id FROM trash_items WHERE id = $1 AND map_id = $2", [
      trashItemId,
      mapId,
    ]);
    if (!row) {
      throw errors.notFound("The trash item was not found.");
    }
    await purgeRows(this.db, "id = $1 AND map_id = $2", [trashItemId, mapId]);
  }

  private async prune(tx: Database, map: MapRow, now: string): Promise<void> {
    if (map.chat_window_days !== null) {
      const cutoff = isoBeforeMinutes(map.chat_window_days * 24 * 60, new Date(now));
      const expired = await tx.all<{ id: string; bytes: number }>(
        "SELECT id, bytes FROM chat_messages WHERE map_id = $1 AND pinned = $2 AND created_at < $3",
        [map.id, false, cutoff],
      );
      await this.removeChatRows(tx, map.id, expired);
    }
    if (map.chat_message_count !== null) {
      const unpinned = await tx.all<{ id: string; bytes: number }>(
        "SELECT id, bytes FROM chat_messages WHERE map_id = $1 AND pinned = $2 ORDER BY created_at DESC, id DESC",
        [map.id, false],
      );
      await this.removeChatRows(tx, map.id, unpinned.slice(map.chat_message_count));
    }
  }

  private async removeChatRows(tx: Database, mapId: string, rows: { id: string; bytes: number }[]): Promise<void> {
    let freed = 0;
    for (const row of rows) {
      await tx.run("DELETE FROM chat_messages WHERE id = $1 AND map_id = $2", [row.id, mapId]);
      freed += row.bytes;
    }
    if (freed > 0) {
      await tx.run("UPDATE maps SET storage_bytes_used = storage_bytes_used - $1 WHERE id = $2", [freed, mapId]);
    }
  }

  private async messageRow(mapId: string, messageId: string): Promise<ChatRow> {
    const row = await this.db.one<ChatRow>(`${CHAT_SELECT} WHERE m.id = $1 AND m.map_id = $2`, [messageId, mapId]);
    if (!row) {
      throw errors.notFound("The message was not found.");
    }
    return row;
  }

  private async messageById(messageId: string): Promise<Record<string, unknown>> {
    const row = await this.db.one<ChatRow>(`${CHAT_SELECT} WHERE m.id = $1`, [messageId]);
    if (!row) {
      throw errors.notFound("The message was not found.");
    }
    return chatView(row);
  }

  private async commentRow(mapId: string, commentId: string): Promise<CommentRow> {
    const row = await this.db.one<CommentRow>(`${COMMENT_SELECT} WHERE c.id = $1 AND c.map_id = $2`, [commentId, mapId]);
    if (!row) {
      throw errors.notFound("The comment was not found.");
    }
    return row;
  }

  private async commentById(commentId: string): Promise<Record<string, unknown>> {
    const row = await this.db.one<CommentRow>(`${COMMENT_SELECT} WHERE c.id = $1`, [commentId]);
    if (!row) {
      throw errors.notFound("The comment was not found.");
    }
    return commentView(row);
  }
}

function labelOf(displayName: string | null, username: string | null): string {
  return displayName ?? username ?? "Member";
}

function chatView(row: ChatRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    sender: row.sender_user_id ? { userId: row.sender_user_id, label: labelOf(row.display_name, row.username) } : null,
    body: row.body,
    pinned: row.pinned === true || row.pinned === 1,
    createdAt: row.created_at,
  };
}

function commentView(row: CommentRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    author: row.user_id ? { userId: row.user_id, label: labelOf(row.display_name, row.username) } : null,
    body: row.body,
    hidden: row.moderation_state === "hidden",
    createdAt: row.created_at,
  };
}

function chatPayload(row: ChatRow): Record<string, unknown> {
  return { id: row.id, mapId: row.map_id, senderUserId: row.sender_user_id, body: row.body, createdAt: row.created_at, bytes: row.bytes };
}

function commentPayload(row: CommentRow): Record<string, unknown> {
  return { id: row.id, mapId: row.map_id, userId: row.user_id, body: row.body, createdAt: row.created_at };
}
