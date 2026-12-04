// Trash helpers: schedules purge dates from the owner's plan tier and removes items, releasing chat storage.
import { newId } from "../common/ids";
import { isoAfterDays, nowIso } from "../common/time";
import type { Database } from "../db/database";

export const FREE_TRASH_DAYS = 3;
export const PAID_TRASH_DAYS = 30;

interface ExpiredRow {
  id: string;
  map_id: string;
  item_type: string;
  size_bytes: number;
}

export function trashDaysFor(planTier: string): number {
  return planTier === "paid" ? PAID_TRASH_DAYS : FREE_TRASH_DAYS;
}

export async function ownerPlanTier(db: Database, mapId: string): Promise<string> {
  const row = await db.one<{ plan_tier: string }>(
    "SELECT u.plan_tier FROM maps m JOIN users u ON u.id = m.owner_user_id WHERE m.id = $1",
    [mapId],
  );
  return row?.plan_tier ?? "free";
}

export async function moveToTrash(
  db: Database,
  mapId: string,
  itemType: string,
  itemRef: string,
  payload: Record<string, unknown>,
  planTier: string,
  sizeBytes?: number,
): Promise<void> {
  const days = trashDaysFor(planTier);
  const bytes = Buffer.from(JSON.stringify(payload), "utf8");
  const now = nowIso();
  await db.run(
    `INSERT INTO trash_items (id, map_id, item_type, item_ref, payload, size_bytes, trashed_at, purge_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [newId(), mapId, itemType, itemRef, bytes, sizeBytes ?? bytes.length, now, isoAfterDays(days, new Date(now))],
  );
}

export async function purgeExpired(db: Database, mapId: string): Promise<void> {
  await purgeRows(db, "map_id = $1 AND purge_at <= $2", [mapId, nowIso()]);
}

export async function purgeRows(db: Database, where: string, params: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    const rows = await tx.all<ExpiredRow>(
      `SELECT id, map_id, item_type, size_bytes FROM trash_items WHERE ${where}`,
      params,
    );
    for (const row of rows) {
      await tx.run("DELETE FROM trash_items WHERE id = $1", [row.id]);
      if (row.item_type === "chat_message") {
        await tx.run("UPDATE maps SET storage_bytes_used = storage_bytes_used - $1 WHERE id = $2", [
          row.size_bytes,
          row.map_id,
        ]);
      }
    }
  });
}
