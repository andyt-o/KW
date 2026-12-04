// Appends one row to audit_log; called inside the same transaction as the change it records.
import { newId } from "../common/ids";
import { nowIso } from "../common/time";
import type { Database } from "../db/database";

export interface AuditEvent {
  mapId: string | null;
  actorUserId: string | null;
  actorLabel: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  detail?: Record<string, unknown>;
}

export async function recordAudit(db: Database, event: AuditEvent): Promise<void> {
  await db.run(
    `INSERT INTO audit_log (id, map_id, actor_user_id, actor_label, action, target_type, target_id, detail, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      newId(),
      event.mapId,
      event.actorUserId,
      event.actorLabel,
      event.action,
      event.targetType ?? null,
      event.targetId ?? null,
      JSON.stringify(event.detail ?? {}),
      nowIso(),
    ],
  );
}
