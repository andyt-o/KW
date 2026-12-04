// Ownership offers: an owner offers a map to one account member; a decline passes it to the next editor in line, and the last recipient may trash it.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { isoAfterDays, nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { recordAudit } from "./audit";
import { effectiveStatus } from "./lifecycle";
import { MapAccessService } from "./map-access.service";
import { PageQuery } from "./maps.service";
import { permissionsOf, RoleRow } from "./records";

const OFFER_DAYS = 7;

interface OfferRow {
  id: string;
  map_id: string;
  map_name: string;
  recipient_user_id: string;
  position: number;
  status: string;
  offered_at: string;
  expires_at: string;
  decided_at: string | null;
}

interface LineCandidateRow extends RoleRow {
  user_id: string;
  joined_at: string;
}

@Injectable()
export class OwnershipService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: MapAccessService,
  ) {}

  async createOffer(caller: Caller, mapId: string, recipientUserId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    this.access.assertOwner(access);
    if (recipientUserId === access.userId) {
      throw errors.validation("You already own this map.");
    }
    const recipient = await this.db.one<{ email: string | null }>("SELECT email FROM users WHERE id = $1", [recipientUserId]);
    if (!recipient || recipient.email === null) {
      throw errors.validation("Only account members can receive an offer.");
    }
    if (!(await this.access.membershipOf(mapId, recipientUserId))) {
      throw errors.validation("The recipient must be a member of the map.");
    }
    const now = nowIso();
    const pending = await this.db.one<{ id: string }>(
      "SELECT id FROM ownership_offers WHERE map_id = $1 AND status = 'pending' AND expires_at > $2",
      [mapId, now],
    );
    if (pending) {
      throw errors.conflict("OFFER_PENDING", "Another ownership offer for this map is still pending.");
    }
    const accepted = await this.db.one<{ id: string }>(
      "SELECT id FROM ownership_offers WHERE map_id = $1 AND status = 'accepted'",
      [mapId],
    );
    if (accepted) {
      throw errors.conflict("OFFER_ALREADY_ACCEPTED", "An ownership offer for this map has already been accepted.");
    }
    const next = await this.db.one<{ next: number | string }>(
      "SELECT COALESCE(MAX(position), 0) + 1 AS next FROM ownership_offers WHERE map_id = $1",
      [mapId],
    );
    const offerId = newId();
    await this.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO ownership_offers (id, map_id, recipient_user_id, position, status, offered_at, expires_at)
         VALUES ($1, $2, $3, $4, 'pending', $5, $6)`,
        [offerId, mapId, recipientUserId, Number(next?.next ?? 1), now, isoAfterDays(OFFER_DAYS, new Date(now))],
      );
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "ownership.offered",
        targetType: "ownership_offer",
        targetId: offerId,
      });
    });
    return offerView(await this.offerRow(offerId));
  }

  async listMyOffers(userId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<OfferRow>(
      `${OFFER_SELECT} WHERE o.recipient_user_id = $1 AND o.status = 'pending' AND m.deleted_at IS NULL
       ORDER BY o.offered_at, o.id LIMIT $2 OFFSET $3`,
      [userId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(offerView), nextCursor: page.nextCursor };
  }

  async acceptOffer(userId: string, offerId: string): Promise<Record<string, unknown>> {
    const offer = await this.recipientOffer(userId, offerId);
    assertOpen(offer);
    const ownerRoleId = await this.roleIdNamed(offer.map_id, "Owner");
    const editorRoleId = await this.roleIdNamed(offer.map_id, "Editor");
    const map = await this.db.one<{ owner_user_id: string }>("SELECT owner_user_id FROM maps WHERE id = $1", [offer.map_id]);
    const previousOwnerId = map?.owner_user_id ?? null;
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      const changed = await tx.run(
        "UPDATE ownership_offers SET status = 'accepted', decided_at = $1 WHERE id = $2 AND status = 'pending'",
        [now, offerId],
      );
      if (changed === 0) {
        throw errors.conflict("OFFER_NOT_PENDING", "This offer has already been decided.");
      }
      await tx.run("UPDATE maps SET owner_user_id = $1 WHERE id = $2", [userId, offer.map_id]);
      await this.setMembership(tx, offer.map_id, userId, ownerRoleId, now);
      if (previousOwnerId !== null) {
        await this.setMembership(tx, offer.map_id, previousOwnerId, editorRoleId, now);
      }
      await recordAudit(tx, {
        mapId: offer.map_id,
        actorUserId: userId,
        actorLabel: null,
        action: "ownership.accepted",
        targetType: "ownership_offer",
        targetId: offerId,
      });
    });
    return offerView(await this.offerRow(offerId));
  }

  async declineOffer(userId: string, offerId: string, deleteMap: boolean): Promise<Record<string, unknown>> {
    const offer = await this.recipientOffer(userId, offerId);
    assertOpen(offer);
    const nextRecipient = await this.nextInLine(offer.map_id);
    if (deleteMap && nextRecipient !== null) {
      throw errors.conflict("OFFER_NOT_LAST_IN_LINE", "Only the last person in line can delete the map.");
    }
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      const changed = await tx.run(
        "UPDATE ownership_offers SET status = 'declined', decided_at = $1 WHERE id = $2 AND status = 'pending'",
        [now, offerId],
      );
      if (changed === 0) {
        throw errors.conflict("OFFER_NOT_PENDING", "This offer has already been decided.");
      }
      if (nextRecipient !== null) {
        await tx.run(
          `INSERT INTO ownership_offers (id, map_id, recipient_user_id, position, status, offered_at, expires_at)
           VALUES ($1, $2, $3, $4, 'pending', $5, $6)`,
          [newId(), offer.map_id, nextRecipient, offer.position + 1, now, isoAfterDays(OFFER_DAYS, new Date(now))],
        );
      }
      if (deleteMap) {
        await tx.run("UPDATE maps SET deleted_at = $1 WHERE id = $2 AND deleted_at IS NULL", [now, offer.map_id]);
      }
      await recordAudit(tx, {
        mapId: offer.map_id,
        actorUserId: userId,
        actorLabel: null,
        action: deleteMap ? "ownership.declined_map_trashed" : nextRecipient ? "ownership.passed" : "ownership.declined",
        targetType: "ownership_offer",
        targetId: offerId,
        detail: nextRecipient ? { nextRecipientUserId: nextRecipient } : {},
      });
    });
    return offerView(await this.offerRow(offerId));
  }

  /** Next editor in line (24.13.4): see requirements 24.13 Draft 8 notes. */
  private async nextInLine(mapId: string): Promise<string | null> {
    const candidates = await this.db.all<LineCandidateRow>(
      `SELECT mm.user_id, mm.joined_at, r.*
       FROM map_members mm
       JOIN map_roles r ON r.id = mm.map_role_id AND r.map_id = mm.map_id
       JOIN users u ON u.id = mm.user_id
       JOIN maps m ON m.id = mm.map_id
       WHERE mm.map_id = $1 AND mm.removed_at IS NULL AND u.email IS NOT NULL AND mm.user_id <> m.owner_user_id
         AND mm.user_id NOT IN (SELECT recipient_user_id FROM ownership_offers WHERE map_id = $1)
       ORDER BY mm.joined_at, mm.user_id`,
      [mapId],
    );
    const editor = candidates.find((row) => permissionsOf(row).canEditPlan);
    return editor ? editor.user_id : null;
  }

  private async setMembership(tx: Database, mapId: string, userId: string, roleId: string, now: string): Promise<void> {
    const updated = await tx.run(
      "UPDATE map_members SET map_role_id = $1, removed_at = NULL WHERE map_id = $2 AND user_id = $3",
      [roleId, mapId, userId],
    );
    if (updated === 0) {
      await tx.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, $3, $4)", [
        mapId,
        userId,
        roleId,
        now,
      ]);
    }
  }

  private async recipientOffer(userId: string, offerId: string): Promise<OfferRow> {
    const offer = await this.db.one<OfferRow>(`${OFFER_SELECT} WHERE o.id = $1`, [offerId]);
    if (!offer || offer.recipient_user_id !== userId) {
      throw errors.notFound("The offer was not found.");
    }
    return offer;
  }

  private async offerRow(offerId: string): Promise<OfferRow> {
    const offer = await this.db.one<OfferRow>(`${OFFER_SELECT} WHERE o.id = $1`, [offerId]);
    if (!offer) {
      throw errors.notFound("The offer was not found.");
    }
    return offer;
  }

  private async roleIdNamed(mapId: string, name: string): Promise<string> {
    const role = await this.db.one<{ id: string }>("SELECT id FROM map_roles WHERE map_id = $1 AND name = $2", [mapId, name]);
    if (!role) {
      throw errors.conflict("ROLE_MISSING", `The map has no role named ${name}.`);
    }
    return role.id;
  }
}

const OFFER_SELECT = `SELECT o.id, o.map_id, m.name AS map_name, o.recipient_user_id, o.position, o.status,
  o.offered_at, o.expires_at, o.decided_at
  FROM ownership_offers o JOIN maps m ON m.id = o.map_id`;

function assertOpen(offer: OfferRow): void {
  if (offer.status !== "pending") {
    throw errors.conflict("OFFER_NOT_PENDING", "This offer has already been decided.");
  }
  if (effectiveStatus(offer.status, offer.expires_at) === "expired") {
    throw errors.conflict("OFFER_EXPIRED", "This offer has expired.");
  }
}

function offerView(row: OfferRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    mapName: row.map_name,
    position: row.position,
    status: effectiveStatus(row.status, row.expires_at),
    offeredAt: row.offered_at,
    expiresAt: row.expires_at,
    decidedAt: row.decided_at,
  };
}
