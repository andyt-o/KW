// HTTP tests for draft 7 grant rules: guests never grant, only moderators grant non-viewer roles (including join request approvals), the owner role is never granted, and omitted role ids resolve through default slots.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();
const GUEST_COOKIE = "waytogether_map_access";
const ALL_KEYS = [
  "canView",
  "canPropose",
  "canEditPlan",
  "canEditStops",
  "canEditRoutes",
  "canEditMedia",
  "canChat",
  "canAcceptProposals",
  "canModerate",
  "canRemoveMembers",
  "canInvite",
  "canViewAuditLog",
];

interface RoleItem {
  id: string;
  name: string;
}

interface World {
  h: Harness;
  owner: Session;
  mapId: string;
  roles: Record<string, string>;
  inviter: Session;
  moderator: Session;
  editor: Session;
}

function items<T>(body: Json): T[] {
  return body.items as T[];
}

function permissionsWith(keys: string[]): Record<string, boolean> {
  return Object.fromEntries(ALL_KEYS.map((key) => [key, keys.includes(key)]));
}

async function createRole(w: World, name: string, keys: string[]): Promise<string> {
  const reply = await call(w.h, "POST", `/maps/${w.mapId}/roles`, {
    body: { name, permissions: permissionsWith(keys) },
    cookies: w.owner.cookies,
  });
  expect(reply.status).toBe(201);
  return reply.body.id as string;
}

async function joinAsViewer(w: World, member: Session): Promise<void> {
  const invitation = await call(w.h, "POST", `/maps/${w.mapId}/invitations`, {
    body: { kind: "view_only", roleId: w.roles.Viewer, expiresAt: FUTURE },
    cookies: w.owner.cookies,
  });
  expect(invitation.status).toBe(201);
  const accepted = await call(w.h, "POST", `/invitations/${invitation.body.token as string}/acceptances`, { cookies: member.cookies });
  expect(accepted.status).toBe(200);
}

async function setRole(w: World, actor: Session, userId: string, roleId: string): Promise<Json> {
  return (await call(w.h, "PATCH", `/maps/${w.mapId}/members/${userId}`, { body: { roleId }, cookies: actor.cookies })).body;
}

async function roleIdOfInvitation(w: World, invitationId: string): Promise<string> {
  const row = await w.h.db.one<{ map_role_id: string }>("SELECT map_role_id FROM invitations WHERE id = $1", [invitationId]);
  return row?.map_role_id ?? "";
}

async function roleIdNamed(w: World, name: string): Promise<string> {
  const row = await w.h.db.one<{ id: string }>("SELECT id FROM map_roles WHERE map_id = $1 AND name = $2", [w.mapId, name]);
  return row?.id ?? "";
}

async function openJoinRequest(w: World, roleId: string, candidate: Session): Promise<string> {
  const invitation = await call(w.h, "POST", `/maps/${w.mapId}/invitations`, {
    body: { kind: "open", roleId, expiresAt: FUTURE },
    cookies: w.owner.cookies,
  });
  expect(invitation.status).toBe(201);
  const accepted = await call(w.h, "POST", `/invitations/${invitation.body.token as string}/acceptances`, { cookies: candidate.cookies });
  expect(accepted.status).toBe(202);
  expect(accepted.body.status).toBe("pending_approval");
  return accepted.body.joinRequestId as string;
}

async function setupWorld(h: Harness): Promise<World> {
  const owner = await createUser(h, "grant-owner@example.com", "grant_owner");
  const created = await call(h, "POST", "/maps", { body: { name: "Grants" }, cookies: owner.cookies });
  expect(created.status).toBe(201);
  const mapId = created.body.id as string;
  const rolesReply = await call(h, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies });
  const roles = Object.fromEntries(items<RoleItem>(rolesReply.body).map((role) => [role.name, role.id]));
  const inviter = await createUser(h, "grant-inviter@example.com", "grant_inviter");
  const moderator = await createUser(h, "grant-mod@example.com", "grant_mod");
  const editor = await createUser(h, "grant-editor@example.com", "grant_editor");
  const world: World = { h, owner, mapId, roles, inviter, moderator, editor };
  const inviterRole = await createRole(world, "Inviter", ["canView", "canInvite"]);
  const moderatorRole = await createRole(world, "Moderator", ["canView", "canInvite", "canModerate"]);
  for (const member of [inviter, moderator, editor]) {
    await joinAsViewer(world, member);
  }
  await setRole(world, owner, inviter.userId, inviterRole);
  await setRole(world, owner, moderator.userId, moderatorRole);
  await setRole(world, owner, editor.userId, roles.Editor);
  return world;
}

describe("grant rules", () => {
  let h: Harness;
  let w: World;

  beforeEach(async () => {
    h = await createHarness();
    w = await setupWorld(h);
  });

  afterEach(async () => {
    await h.close();
  });

  it("refuses invitations and role changes from a guest even when its role carries invite and moderate flags", async () => {
    const invitation = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "view_only", roleId: w.roles.Viewer, expiresAt: FUTURE },
      cookies: w.owner.cookies,
    });
    const joined = await call(h, "POST", `/invitations/${invitation.body.token as string}/guest-joins`);
    expect(joined.status).toBe(201);
    const guestCookies = { [GUEST_COOKIE]: joined.cookies[GUEST_COOKIE] ?? "" };
    await h.db.run("UPDATE map_roles SET can_invite = 1, can_moderate = 1 WHERE id = $1", [w.roles.Viewer]);

    const refused = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "view_only", roleId: w.roles.Viewer, expiresAt: FUTURE },
      cookies: guestCookies,
    });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toMatchObject({ code: "GUEST_CANNOT_INVITE" });

    const roleRefused = await call(h, "PATCH", `/maps/${w.mapId}/members/${w.inviter.userId}`, {
      body: { roleId: w.roles.Viewer },
      cookies: guestCookies,
    });
    expect(roleRefused.status).toBe(403);
    expect(roleRefused.body.error).toMatchObject({ code: "GUEST_CANNOT_GRANT_PERMISSION" });
  });

  it("refuses a non-moderator invitation with an editor role and allows a viewer role", async () => {
    const editorInvite = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "open", roleId: w.roles.Editor, expiresAt: FUTURE },
      cookies: w.inviter.cookies,
    });
    expect(editorInvite.status).toBe(403);
    expect(editorInvite.body.error).toMatchObject({ code: "PERMISSION_GRANT_REQUIRES_MODERATOR" });

    const viewerInvite = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "open", roleId: w.roles.Viewer, expiresAt: FUTURE },
      cookies: w.inviter.cookies,
    });
    expect(viewerInvite.status).toBe(201);
  });

  it("defaults an omitted roleId to Proposer for a moderator and Viewer for a non-moderator", async () => {
    const byModerator = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "open", expiresAt: FUTURE },
      cookies: w.moderator.cookies,
    });
    expect(byModerator.status).toBe(201);
    expect(await roleIdOfInvitation(w, byModerator.body.id as string)).toBe(w.roles.Proposer);

    const byInviter = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "open", expiresAt: FUTURE },
      cookies: w.inviter.cookies,
    });
    expect(byInviter.status).toBe(201);
    expect(await roleIdOfInvitation(w, byInviter.body.id as string)).toBe(w.roles.Viewer);
  });

  it("never grants the owner role, through invitations or role changes", async () => {
    const ownerInvite = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "open", roleId: w.roles.Owner, expiresAt: FUTURE },
      cookies: w.owner.cookies,
    });
    expect(ownerInvite.status).toBe(403);
    expect(ownerInvite.body.error).toMatchObject({ code: "OWNER_ROLE_NOT_GRANTABLE" });

    const moderatorChange = await setRole(w, w.moderator, w.editor.userId, w.roles.Owner);
    expect(moderatorChange).toMatchObject({ error: { code: "OWNER_ROLE_NOT_GRANTABLE" } });
  });

  it("lets only moderators change member roles", async () => {
    const refused = await call(h, "PATCH", `/maps/${w.mapId}/members/${w.editor.userId}`, {
      body: { roleId: w.roles.Viewer },
      cookies: w.inviter.cookies,
    });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toMatchObject({ code: "PERMISSION_GRANT_REQUIRES_MODERATOR" });

    const allowed = await call(h, "PATCH", `/maps/${w.mapId}/members/${w.editor.userId}`, {
      body: { roleId: w.roles.Viewer },
      cookies: w.moderator.cookies,
    });
    expect(allowed.status).toBe(200);
  });

  it("requires canModerate to approve a join request for a role above viewer", async () => {
    const candidate = await createUser(h, "grant-joiner@example.com", "grant_joiner");
    const joinRequestId = await openJoinRequest(w, w.roles.Editor, candidate);
    const approvePath = `/maps/${w.mapId}/join-requests/${joinRequestId}/approve`;

    const refused = await call(h, "POST", approvePath, { cookies: w.inviter.cookies });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toMatchObject({ code: "PERMISSION_GRANT_REQUIRES_MODERATOR" });
    const stillPending = await h.db.one<{ status: string }>("SELECT status FROM join_requests WHERE id = $1", [joinRequestId]);
    expect(stillPending?.status).toBe("pending");

    const allowed = await call(h, "POST", approvePath, { cookies: w.moderator.cookies });
    expect(allowed.status).toBe(200);
    expect(allowed.body.status).toBe("approved");
    const member = await h.db.one<{ map_role_id: string }>(
      "SELECT map_role_id FROM map_members WHERE map_id = $1 AND user_id = $2 AND removed_at IS NULL",
      [w.mapId, candidate.userId],
    );
    expect(member?.map_role_id).toBe(w.roles.Editor);
  });

  it("refuses join request approval from a guest, even when the guest's role carries moderate", async () => {
    const moderatorRoleId = await roleIdNamed(w, "Moderator");
    const invitation = await call(h, "POST", `/maps/${w.mapId}/invitations`, {
      body: { kind: "view_only", roleId: moderatorRoleId, expiresAt: FUTURE },
      cookies: w.owner.cookies,
    });
    expect(invitation.status).toBe(201);
    const joined = await call(h, "POST", `/invitations/${invitation.body.token as string}/guest-joins`);
    expect(joined.status).toBe(201);
    const guestCookies = { [GUEST_COOKIE]: joined.cookies[GUEST_COOKIE] ?? "" };

    const candidate = await createUser(h, "grant-guest-target@example.com", "grant_guest_target");
    const joinRequestId = await openJoinRequest(w, w.roles.Editor, candidate);
    const refused = await call(h, "POST", `/maps/${w.mapId}/join-requests/${joinRequestId}/approve`, { cookies: guestCookies });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toMatchObject({ code: "GUEST_CANNOT_GRANT_PERMISSION" });
    const stillPending = await h.db.one<{ status: string }>("SELECT status FROM join_requests WHERE id = $1", [joinRequestId]);
    expect(stillPending?.status).toBe("pending");
  });

  it("requires ownership transfer to change the owner's role", async () => {
    const reply = await call(h, "PATCH", `/maps/${w.mapId}/members/${w.owner.userId}`, {
      body: { roleId: w.roles.Editor },
      cookies: w.owner.cookies,
    });
    expect(reply.status).toBe(409);
    expect(reply.body.error).toMatchObject({ code: "OWNERSHIP_TRANSFER_REQUIRED" });
  });
});
