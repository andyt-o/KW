// HTTP tests for map creation, default roles, invitations, guest naming and cap, polls, and role enforcement on stops.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

interface RoleItem {
  id: string;
  name: string;
  permissions: Record<string, boolean>;
}

interface MemberItem {
  userId: string;
  kind: string;
  label: string;
}

function items<T>(body: Json): T[] {
  return body.items as T[];
}

async function createMap(h: Harness, owner: Session, name: string): Promise<string> {
  const reply = await call(h, "POST", "/maps", { body: { name }, cookies: owner.cookies });
  expect(reply.status).toBe(201);
  return reply.body.id as string;
}

async function listRoles(h: Harness, owner: Session, mapId: string): Promise<RoleItem[]> {
  const reply = await call(h, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies });
  return items<RoleItem>(reply.body);
}

function roleNamed(roles: RoleItem[], name: string): string {
  const role = roles.find((item) => item.name === name);
  if (!role) {
    throw new Error(`missing role ${name}`);
  }
  return role.id;
}

async function createInvitation(h: Harness, owner: Session, mapId: string, kind: string, roleId: string): Promise<string> {
  const reply = await call(h, "POST", `/maps/${mapId}/invitations`, {
    body: { kind, roleId, expiresAt: FUTURE },
    cookies: owner.cookies,
  });
  expect(reply.status).toBe(201);
  return reply.body.token as string;
}

async function listMembers(h: Harness, owner: Session, mapId: string): Promise<MemberItem[]> {
  const reply = await call(h, "GET", `/maps/${mapId}/members`, { cookies: owner.cookies });
  return items<MemberItem>(reply.body);
}

describe("maps", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("creates default Owner, Editor, Proposer, and Viewer roles with the expected flags", async () => {
    const owner = await createUser(h, "owner1@example.com", "owner_01");
    const mapId = await createMap(h, owner, "Lisbon");
    const roles = await listRoles(h, owner, mapId);

    expect(roles.map((role) => role.name).sort()).toEqual(["Editor", "Owner", "Proposer", "Viewer"]);

    const ownerRole = roles.find((role) => role.name === "Owner");
    expect(Object.values(ownerRole?.permissions ?? {}).every((flag) => flag)).toBe(true);

    const viewer = roles.find((role) => role.name === "Viewer");
    expect(viewer?.permissions.canView).toBe(true);
    expect(viewer?.permissions.canPropose).toBe(false);
    expect(viewer?.permissions.canAcceptProposals).toBe(false);
    expect(viewer?.permissions.canInvite).toBe(false);
  });

  it("rejects moving a member to a role that belongs to another map with 422", async () => {
    const owner = await createUser(h, "owner2@example.com", "owner_02");
    const mapA = await createMap(h, owner, "Map A");
    const mapB = await createMap(h, owner, "Map B");
    const rolesA = await listRoles(h, owner, mapA);
    const rolesB = await listRoles(h, owner, mapB);

    const member = await createUser(h, "member2@example.com", "member_02");
    const token = await createInvitation(h, owner, mapA, "view_only", roleNamed(rolesA, "Viewer"));
    const accepted = await call(h, "POST", `/invitations/${token}/acceptances`, { cookies: member.cookies });
    expect([200, 202]).toContain(accepted.status);

    const moved = await call(h, "PATCH", `/maps/${mapA}/members/${member.userId}`, {
      body: { roleId: roleNamed(rolesB, "Owner") },
      cookies: owner.cookies,
    });
    expect(moved.status).toBe(422);
    expect(moved.body.error).toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("names guests Guest 1, Guest 2, and reuses a freed number", async () => {
    const owner = await createUser(h, "owner3@example.com", "owner_03");
    const mapId = await createMap(h, owner, "Guests");
    const viewer = roleNamed(await listRoles(h, owner, mapId), "Viewer");
    const token = await createInvitation(h, owner, mapId, "view_only", viewer);

    const first = await call(h, "POST", `/invitations/${token}/guest-joins`);
    const second = await call(h, "POST", `/invitations/${token}/guest-joins`);
    expect(first.status).toBe(201);
    expect(first.body.guestName).toBe("Guest 1");
    expect(second.body.guestName).toBe("Guest 2");

    const members = await listMembers(h, owner, mapId);
    const guestOne = members.find((member) => member.label === "Guest 1");
    expect(guestOne?.kind).toBe("guest");

    const removed = await call(h, "DELETE", `/maps/${mapId}/members/${guestOne?.userId ?? ""}`, { cookies: owner.cookies });
    expect(removed.status).toBe(204);

    const reused = await call(h, "POST", `/invitations/${token}/guest-joins`);
    expect(reused.body.guestName).toBe("Guest 1");
  });

  it("caps elevated guests at five and returns 409 GUEST_LIMIT_REACHED on the sixth", async () => {
    const owner = await createUser(h, "owner4@example.com", "owner_04");
    const mapId = await createMap(h, owner, "Cap");
    const helper = await call(h, "POST", `/maps/${mapId}/roles`, {
      body: {
        name: "Helper",
        permissions: {
          canView: true,
          canPropose: true,
          canEditPlan: false,
          canEditStops: false,
          canEditRoutes: false,
          canEditMedia: false,
          canChat: false,
          canAcceptProposals: false,
          canModerate: false,
          canRemoveMembers: false,
          canInvite: false,
          canViewAuditLog: false,
        },
      },
      cookies: owner.cookies,
    });
    expect(helper.status).toBe(201);
    const token = await createInvitation(h, owner, mapId, "view_only", helper.body.id as string);

    for (let index = 0; index < 5; index += 1) {
      const joined = await call(h, "POST", `/invitations/${token}/guest-joins`);
      expect(joined.status).toBe(201);
    }
    const sixth = await call(h, "POST", `/invitations/${token}/guest-joins`);
    expect(sixth.status).toBe(409);
    expect(sixth.body.error).toMatchObject({ code: "GUEST_LIMIT_REACHED" });
  });

  it("lets only roles on the option list vote, and lets the owner vote any option", async () => {
    const owner = await createUser(h, "owner5@example.com", "owner_05");
    const mapId = await createMap(h, owner, "Polls");
    const roles = await listRoles(h, owner, mapId);
    const member = await createUser(h, "viewer5@example.com", "viewer_05");
    const token = await createInvitation(h, owner, mapId, "view_only", roleNamed(roles, "Viewer"));
    expect((await call(h, "POST", `/invitations/${token}/acceptances`, { cookies: member.cookies })).status).toBe(200);

    const created = await call(h, "POST", `/maps/${mapId}/polls`, {
      body: {
        question: "Where to eat?",
        options: [
          { label: "Cafe", allowGuests: false, roleIds: [] },
          { label: "Editors only", allowGuests: false, roleIds: [roleNamed(roles, "Editor")] },
        ],
      },
      cookies: owner.cookies,
    });
    expect(created.status).toBe(201);
    const pollId = created.body.id as string;
    const options = created.body.options as { id: string; label: string }[];
    const cafe = options.find((option) => option.label === "Cafe")?.id ?? "";
    const restricted = options.find((option) => option.label === "Editors only")?.id ?? "";

    const blocked = await call(h, "PUT", `/polls/${pollId}/votes/me`, { body: { optionId: restricted }, cookies: member.cookies });
    expect(blocked.status).toBe(403);

    const allowed = await call(h, "PUT", `/polls/${pollId}/votes/me`, { body: { optionId: cafe }, cookies: member.cookies });
    expect(allowed.status).toBe(200);
    expect(allowed.body.myOptionId).toBe(cafe);

    const ownerVote = await call(h, "PUT", `/polls/${pollId}/votes/me`, { body: { optionId: restricted }, cookies: owner.cookies });
    expect(ownerVote.status).toBe(200);
    expect(ownerVote.body.myOptionId).toBe(restricted);
  });

  it("stops a viewer from creating a stop and lets the owner create one", async () => {
    const owner = await createUser(h, "owner6@example.com", "owner_06");
    const mapId = await createMap(h, owner, "Stops");
    const viewer = await createUser(h, "viewer6@example.com", "viewer_06");
    const token = await createInvitation(h, owner, mapId, "view_only", roleNamed(await listRoles(h, owner, mapId), "Viewer"));
    expect((await call(h, "POST", `/invitations/${token}/acceptances`, { cookies: viewer.cookies })).status).toBe(200);

    const denied = await call(h, "POST", `/maps/${mapId}/stops`, { body: { label: "Viewer stop" }, cookies: viewer.cookies });
    expect(denied.status).toBe(403);
    expect(denied.body.error).toMatchObject({ code: "FORBIDDEN" });

    const allowed = await call(h, "POST", `/maps/${mapId}/stops`, { body: { label: "Owner stop" }, cookies: owner.cookies });
    expect(allowed.status).toBe(201);
  });
});

describe("maps list view", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("lists every map for view=all and the default, and only recently opened maps for view=recent", async () => {
    const owner = await createUser(h, "list-view@example.com", "list_view");
    const mapA = await createMap(h, owner, "Map A");
    const mapB = await createMap(h, owner, "Map B");

    const none = await call(h, "GET", "/maps?view=recent", { cookies: owner.cookies });
    expect(none.status).toBe(200);
    expect(items<{ id: string }>(none.body)).toEqual([]);

    const opened = await call(h, "GET", `/maps/${mapB}`, { cookies: owner.cookies });
    expect(opened.status).toBe(200);

    const recent = await call(h, "GET", "/maps?view=recent", { cookies: owner.cookies });
    expect(recent.status).toBe(200);
    expect(items<{ id: string }>(recent.body).map((map) => map.id)).toEqual([mapB]);

    const all = await call(h, "GET", "/maps?view=all", { cookies: owner.cookies });
    expect(all.status).toBe(200);
    expect(items<{ id: string }>(all.body).map((map) => map.id).sort()).toEqual([mapA, mapB].sort());

    const defaulted = await call(h, "GET", "/maps", { cookies: owner.cookies });
    expect(items<{ id: string }>(defaulted.body)).toHaveLength(2);
  });

  it("rejects a view value outside the contract enum with 422", async () => {
    const owner = await createUser(h, "list-bad-view@example.com", "list_bad_view");
    await createMap(h, owner, "Map C");

    const reply = await call(h, "GET", "/maps?view=starred", { cookies: owner.cookies });
    expect(reply.status).toBe(422);
    expect(reply.body).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
  });
});
