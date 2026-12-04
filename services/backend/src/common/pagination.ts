// Opaque cursors for list endpoints: offset cursors for lists, keyset cursors for chat.
import { errors } from "./errors";

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function encodeOffset(offset: number): string {
  return Buffer.from(String(offset), "utf8").toString("base64url");
}

export function decodeOffset(cursor: string | undefined): number {
  if (cursor === undefined || cursor === "") {
    return 0;
  }
  const value = Number(Buffer.from(cursor, "base64url").toString("utf8"));
  if (!Number.isInteger(value) || value < 0) {
    throw errors.validation("The cursor is not valid.");
  }
  return value;
}

export function pageFrom<T>(rows: T[], limit: number, offset: number): Page<T> {
  const items = rows.slice(0, limit);
  return {
    items,
    nextCursor: rows.length > limit ? encodeOffset(offset + limit) : null,
  };
}

export interface ChatKey {
  createdAt: string;
  id: string;
}

export function encodeChatKey(key: ChatKey): string {
  return Buffer.from(`${key.createdAt}|${key.id}`, "utf8").toString("base64url");
}

export function decodeChatKey(cursor: string): ChatKey {
  const [createdAt, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (!createdAt || !id || Number.isNaN(Date.parse(createdAt))) {
    throw errors.validation("The cursor is not valid.");
  }
  return { createdAt, id };
}
