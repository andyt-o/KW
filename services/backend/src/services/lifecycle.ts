// Shared helpers for request rows (proposals, access requests, offers): effective status after expiry, and display labels.
import { nowIso } from "../common/time";
import type { Database } from "../db/database";

export function effectiveStatus(status: string, expiresAt: string, now: string = nowIso()): string {
  return status === "pending" && expiresAt <= now ? "expired" : status;
}

export function statusFilterClause(status: string, now: string): { sql: string; value: string } {
  if (status === "pending") {
    return { sql: "status = 'pending' AND expires_at > $2", value: now };
  }
  if (status === "expired") {
    return { sql: "(status = 'expired' OR (status = 'pending' AND expires_at <= $2))", value: now };
  }
  return { sql: "status = $2", value: status };
}

export function labelFor(displayName: string | null, username: string | null): string {
  return displayName ?? username ?? "Guest";
}

export async function userLabel(db: Database, userId: string): Promise<string> {
  const row = await db.one<{ display_name: string | null; username: string | null }>(
    "SELECT display_name, username FROM users WHERE id = $1",
    [userId],
  );
  return labelFor(row?.display_name ?? null, row?.username ?? null);
}
