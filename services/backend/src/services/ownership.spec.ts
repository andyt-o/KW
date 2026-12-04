// Tests ownership offers against SQLite: decline passes to the next editor in line, deleteMap rules, and accept transfers ownership.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Caller } from "../auth/access";
import type { Database } from "../db/database";
import { SqliteDatabase } from "../db/sqlite.database";
import { MapAccessService } from "./map-access.service";
import { OwnershipService } from "./ownership.service";

const MAP_ID = "33333333-3333-4333-8333-333333333333";
const OWNER_ID = "cccccccc-0000-4000-8000-000000000001";
const EDITOR_1_ID = "cccccccc-0000-4000-8000-000000000002";
const VIEWER_ID = "cccccccc-0000-4000-8000-000000000003";
const EDITOR_2_ID = "cccccccc-0000-4000-8000-000000000004";
const GUEST_ID = "cccccccc-0000-4000-8000-000000000005";
const NOW = "2025-01-01T00:00:00.000Z";
const PAGE = { limit: 20, cursor: undefined };

function caller(userId: string): Caller {
  return { userId, source: "session", boundMapId: null };
}

async function outcomeOf(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    (value) => value,
    (error: unknown) => error,
  );
}

async function seed(db: Database): Promise<void> {
  const users: [string, string][] = [
    [OWNER_ID, "owner"],
    [EDITOR_1_ID, "editor1"],
    [VIEWER_ID, "viewer"],
    [EDITOR_2_ID, "editor2"],
  ];
  for (const [id, name] of users) {
    await db.run("INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)", [
      id,
      name,
      `${name}@o.test`,
      NOW,
    ]);
  }
  await db.run("INSERT INTO users (id, username, created_at, updated_at) VALUES ($1, 'guest', $2, $2)", [GUEST_ID, NOW]);
  await db.run("INSERT INTO maps (id, name, owner_user_id, created_at) VALUES ($1, 'Trip', $2, $3)", [MAP_ID, OWNER_ID, NOW]);
  await db.run(
    `INSERT INTO map_roles (id, map_id, name, can_view, can_edit_plan) VALUES
       ('owner-role', $1, 'Owner', 1, 1),
       ('editor-role', $1, 'Editor', 1, 1),
       ('viewer-role', $1, 'Viewer', 1, 0)`,
    [MAP_ID],
  );
  const members: [string, string, string][] = [
    [EDITOR_1_ID, "editor-role", "2025-01-02T00:00:00.000Z"],
    [VIEWER_ID, "viewer-role", "2025-01-03T00:00:00.000Z"],
    [EDITOR_2_ID, "editor-role", "2025-01-04T00:00:00.000Z"],
    [GUEST_ID, "editor-role", "2025-01-01T12:00:00.000Z"],
  ];
  for (const [userId, roleId, joinedAt] of members) {
    await db.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, $3, $4)", [
      MAP_ID,
      userId,
      roleId,
      joinedAt,
    ]);
  }
}

async function offersFor(db: Database): Promise<{ recipient_user_id: string; position: number; status: string }[]> {
  return db.all(
    "SELECT recipient_user_id, position, status FROM ownership_offers WHERE map_id = $1 ORDER BY position",
    [MAP_ID],
  );
}

describe("OwnershipService", () => {
  let db: Database;
  let service: OwnershipService;

  beforeEach(async () => {
    db = SqliteDatabase.open(":memory:");
    await seed(db);
    service = new OwnershipService(db, new MapAccessService(db));
  });

  afterEach(async () => {
    await db.close();
  });

  it("passes a declined offer to the next editor in line, skipping the viewer and the guest", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);

    const declined = await service.declineOffer(EDITOR_1_ID, await firstOfferId(db, EDITOR_1_ID), false);

    expect(declined).toMatchObject({ status: "declined" });
    expect(await offersFor(db)).toEqual([
      { recipient_user_id: EDITOR_1_ID, position: 1, status: "declined" },
      { recipient_user_id: EDITOR_2_ID, position: 2, status: "pending" },
    ]);
  });

  it("refuses deleteMap on a decline that still has someone next in line", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);

    expect(await outcomeOf(service.declineOffer(EDITOR_1_ID, await firstOfferId(db, EDITOR_1_ID), true))).toMatchObject({
      code: "OFFER_NOT_LAST_IN_LINE",
    });
    expect(await mapDeletedAt(db)).toBeNull();
  });

  it("trashes the map when the last person in line declines with deleteMap", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);
    await service.declineOffer(EDITOR_1_ID, await firstOfferId(db, EDITOR_1_ID), false);
    const lastOfferId = await firstOfferId(db, EDITOR_2_ID);

    await service.declineOffer(EDITOR_2_ID, lastOfferId, true);

    expect(await mapDeletedAt(db)).not.toBeNull();
    expect((await offersFor(db)).map((offer) => offer.status)).toEqual(["declined", "declined"]);
  });

  it("transfers ownership on accept and keeps the old owner as an editor", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);

    const accepted = await service.acceptOffer(EDITOR_1_ID, await firstOfferId(db, EDITOR_1_ID));

    expect(accepted).toMatchObject({ status: "accepted" });
    const map = await db.one<{ owner_user_id: string }>("SELECT owner_user_id FROM maps WHERE id = $1", [MAP_ID]);
    expect(map?.owner_user_id).toBe(EDITOR_1_ID);
    const previous = await db.one<{ role: string; removed_at: string | null }>(
      `SELECT r.name AS role, mm.removed_at FROM map_members mm
       JOIN map_roles r ON r.id = mm.map_role_id AND r.map_id = mm.map_id
       WHERE mm.map_id = $1 AND mm.user_id = $2`,
      [MAP_ID, OWNER_ID],
    );
    expect(previous).toEqual({ role: "Editor", removed_at: null });
    const heir = await db.one<{ role: string; removed_at: string | null }>(
      `SELECT r.name AS role, mm.removed_at FROM map_members mm
       JOIN map_roles r ON r.id = mm.map_role_id AND r.map_id = mm.map_id
       WHERE mm.map_id = $1 AND mm.user_id = $2`,
      [MAP_ID, EDITOR_1_ID],
    );
    expect(heir).toEqual({ role: "Owner", removed_at: null });
  });

  it("refuses a second offer once an offer for the map has been accepted", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);
    await service.acceptOffer(EDITOR_1_ID, await firstOfferId(db, EDITOR_1_ID));

    expect(await outcomeOf(service.createOffer(caller(EDITOR_1_ID), MAP_ID, EDITOR_2_ID))).toMatchObject({
      code: "OFFER_ALREADY_ACCEPTED",
    });
  });

  it("lists only pending offers for the recipient", async () => {
    await service.createOffer(caller(OWNER_ID), MAP_ID, EDITOR_1_ID);

    const inbox = await service.listMyOffers(EDITOR_1_ID, PAGE);
    expect(inbox.items).toHaveLength(1);
    expect(await service.listMyOffers(VIEWER_ID, PAGE)).toMatchObject({ items: [] });
  });
});

async function firstOfferId(db: Database, recipientId: string): Promise<string> {
  const row = await db.one<{ id: string }>(
    "SELECT id FROM ownership_offers WHERE map_id = $1 AND recipient_user_id = $2 ORDER BY position DESC LIMIT 1",
    [MAP_ID, recipientId],
  );
  if (!row) {
    throw new Error("offer missing");
  }
  return row.id;
}

async function mapDeletedAt(db: Database): Promise<string | null> {
  const row = await db.one<{ deleted_at: string | null }>("SELECT deleted_at FROM maps WHERE id = $1", [MAP_ID]);
  return row?.deleted_at ?? null;
}
