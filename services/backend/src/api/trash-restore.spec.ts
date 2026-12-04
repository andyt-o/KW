// HTTP tests for trash restore: per-type permissions of requirements 24.24.7 and the 404, 409 and 422 responses.
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
const PURGE_AT = new Date(Date.now() + 30 * 86_400_000).toISOString();
interface World {
  h: Harness;
  owner: Session;
  mapId: string;
  roles: Record<string, string>;
  editor: Session;
  viewer: Session;
  proposer: Session;
  other: Session;
}

async function joinWith(w: World, roleId: string, member: Session): Promise<void> {
  const invitation = await call(w.h, "POST", `/maps/${w.mapId}/invitations`, {
    body: { kind: "view_only", roleId, expiresAt: FUTURE },
    cookies: w.owner.cookies,
  });
  expect(invitation.status).toBe(201);
  const accepted = await call(w.h, "POST", `/invitations/${invitation.body.token as string}/acceptances`, { cookies: member.cookies });
  expect(accepted.status).toBe(200);
}

async function seedTrash(h: Harness, mapId: string, itemType: string, itemRef: string, payload: unknown): Promise<string> {
  const id = randomUUID();
  const bytes = Buffer.from(JSON.stringify(payload), "utf8");
  await h.db.run(
    `INSERT INTO trash_items (id, map_id, item_type, item_ref, payload, size_bytes, trashed_at, purge_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, mapId, itemType, itemRef, bytes, bytes.length, new Date().toISOString(), PURGE_AT],
  );
  return id;
}

function stopPayload(mapId: string, stopId: string, routeOptions: unknown[] = []): Json {
  return {
    stop: {
      id: stopId,
      mapId,
      placeId: null,
      label: "Harbour",
      scheduledAt: null,
      timezone: null,
      section: null,
      createdAt: new Date().toISOString(),
    },
    routeOptions,
  };
}

async function restore(h: Harness, mapId: string, trashId: string, session: Session): Promise<{ status: number; body: Json }> {
  return call(h, "POST", `/maps/${mapId}/trash/${trashId}/restore`, { cookies: session.cookies });
}

async function setupWorld(h: Harness): Promise<World> {
  const owner = await createUser(h, "trash-owner@example.com", "trash_owner");
  const created = await call(h, "POST", "/maps", { body: { name: "Trash" }, cookies: owner.cookies });
  expect(created.status).toBe(201);
  const mapId = created.body.id as string;
  const rolesReply = await call(h, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies });
  const roles = Object.fromEntries((rolesReply.body.items as { id: string; name: string }[]).map((role) => [role.name, role.id]));
  const editor = await createUser(h, "trash-editor@example.com", "trash_editor");
  const viewer = await createUser(h, "trash-viewer@example.com", "trash_viewer");
  const proposer = await createUser(h, "trash-proposer@example.com", "trash_proposer");
  const other = await createUser(h, "trash-other@example.com", "trash_other");
  const world: World = { h, owner, mapId, roles, editor, viewer, proposer, other };
  await joinWith(world, roles.Editor, editor);
  await joinWith(world, roles.Viewer, viewer);
  await joinWith(world, roles.Proposer, proposer);
  await joinWith(world, roles.Proposer, other);
  return world;
}

describe("trash restore", () => {
  let h: Harness;
  let w: World;

  beforeEach(async () => {
    h = await createHarness();
    w = await setupWorld(h);
  });

  afterEach(async () => {
    await h.close();
  });

  it("restores a stop for an editor and removes it from trash", async () => {
    const stopId = randomUUID();
    const trashId = await seedTrash(h, w.mapId, "stop", stopId, stopPayload(w.mapId, stopId));

    const reply = await restore(h, w.mapId, trashId, w.editor);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ itemType: "stop", itemRef: stopId });

    const stop = await h.db.one<{ label: string }>("SELECT label FROM stops WHERE id = $1 AND map_id = $2", [stopId, w.mapId]);
    expect(stop?.label).toBe("Harbour");
    const left = await h.db.one<{ id: string }>("SELECT id FROM trash_items WHERE id = $1", [trashId]);
    expect(left).toBeUndefined();
  });

  it("refuses a stop restore from a viewer with 403", async () => {
    const stopId = randomUUID();
    const trashId = await seedTrash(h, w.mapId, "stop", stopId, stopPayload(w.mapId, stopId));

    const reply = await restore(h, w.mapId, trashId, w.viewer);
    expect(reply.status).toBe(403);
    expect(reply.body.error).toMatchObject({ code: "FORBIDDEN" });
  });

  it("returns 404 for an unknown or already restored trash item", async () => {
    const unknown = await restore(h, w.mapId, randomUUID(), w.editor);
    expect(unknown.status).toBe(404);

    const stopId = randomUUID();
    const trashId = await seedTrash(h, w.mapId, "stop", stopId, stopPayload(w.mapId, stopId));
    expect((await restore(h, w.mapId, trashId, w.editor)).status).toBe(200);
    const again = await restore(h, w.mapId, trashId, w.editor);
    expect(again.status).toBe(404);
  });

  it("returns 422 NOT_RESTORABLE for poll and proposal items", async () => {
    for (const itemType of ["poll", "proposal"]) {
      const trashId = await seedTrash(h, w.mapId, itemType, randomUUID(), {});
      const reply = await restore(h, w.mapId, trashId, w.owner);
      expect(reply.status).toBe(422);
      expect(reply.body.error).toMatchObject({ code: "NOT_RESTORABLE" });
    }
  });

  it("returns 409 PARENT_NOT_FOUND when a route option's stop is gone", async () => {
    const trashId = await seedTrash(h, w.mapId, "route_option", randomUUID(), {
      id: randomUUID(),
      map_id: w.mapId,
      from_stop_id: randomUUID(),
      to_stop_id: randomUUID(),
      mode: "walk",
      duration_s: 600,
      distance_m: 800,
      provider: "fake",
      fetched_at: new Date().toISOString(),
      is_preferred: 0,
    });
    const reply = await restore(h, w.mapId, trashId, w.editor);
    expect(reply.status).toBe(409);
    expect(reply.body.error).toMatchObject({ code: "PARENT_NOT_FOUND" });
  });

  it("lets a proposer restore their own chat message but not another member's", async () => {
    const ownId = randomUUID();
    const ownTrash = await seedTrash(h, w.mapId, "chat_message", ownId, {
      id: ownId,
      mapId: w.mapId,
      senderUserId: w.proposer.userId,
      body: "hello",
      createdAt: new Date().toISOString(),
      bytes: 5,
    });
    expect((await restore(h, w.mapId, ownTrash, w.proposer)).status).toBe(200);

    const otherId = randomUUID();
    const otherTrash = await seedTrash(h, w.mapId, "chat_message", otherId, {
      id: otherId,
      mapId: w.mapId,
      senderUserId: w.other.userId,
      body: "not yours",
      createdAt: new Date().toISOString(),
      bytes: 9,
    });
    const refused = await restore(h, w.mapId, otherTrash, w.proposer);
    expect(refused.status).toBe(403);

    const moderated = await restore(h, w.mapId, otherTrash, w.owner);
    expect(moderated.status).toBe(200);
  });

  it("lets a viewer restore their own comment", async () => {
    const commentId = randomUUID();
    const trashId = await seedTrash(h, w.mapId, "comment", commentId, {
      id: commentId,
      mapId: w.mapId,
      userId: w.viewer.userId,
      body: "a note",
      createdAt: new Date().toISOString(),
    });
    const reply = await restore(h, w.mapId, trashId, w.viewer);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ itemType: "comment", itemRef: commentId });
  });
});
