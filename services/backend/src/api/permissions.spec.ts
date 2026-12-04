// HTTP tests for draft 6 default role flags, proposer gating, chat moderation, and trash access.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

interface RoleItem {
  id: string;
  name: string;
  permissions: Record<string, boolean>;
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

async function joinAsRole(h: Harness, owner: Session, mapId: string, roleName: string, member: Session): Promise<void> {
  const roleId = roleNamed(await listRoles(h, owner, mapId), roleName);
  const created = await call(h, "POST", `/maps/${mapId}/invitations`, {
    body: { kind: "view_only", roleId, expiresAt: FUTURE },
    cookies: owner.cookies,
  });
  expect(created.status).toBe(201);
  const accepted = await call(h, "POST", `/invitations/${created.body.token as string}/acceptances`, { cookies: member.cookies });
  expect(accepted.status).toBe(200);
}

describe("permissions", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("gives Editor every edit flag and the proposer role only propose and chat beyond view", async () => {
    const owner = await createUser(h, "perm-owner@example.com", "perm_owner");
    const mapId = await createMap(h, owner, "Flags");
    const roles = await listRoles(h, owner, mapId);

    const editor = roles.find((role) => role.name === "Editor")?.permissions ?? {};
    expect(editor).toMatchObject({
      canView: true,
      canPropose: true,
      canEditPlan: true,
      canEditStops: true,
      canEditRoutes: true,
      canEditMedia: true,
      canChat: true,
      canAcceptProposals: true,
      canViewAuditLog: true,
      canModerate: false,
      canRemoveMembers: false,
      canInvite: false,
    });
    expect(editor).not.toHaveProperty("canRemoveContent");

    const proposer = roles.find((role) => role.name === "Proposer")?.permissions ?? {};
    expect(proposer).toMatchObject({ canView: true, canPropose: true, canChat: true, canEditStops: false, canEditPlan: false });
    expect(proposer.canAcceptProposals).toBe(false);
  });

  it("returns 403 on stop creation for a proposer, who can still propose", async () => {
    const owner = await createUser(h, "perm-owner2@example.com", "perm_owner2");
    const mapId = await createMap(h, owner, "Proposer gate");
    const proposer = await createUser(h, "perm-proposer@example.com", "perm_proposer");
    await joinAsRole(h, owner, mapId, "Proposer", proposer);

    const stop = await call(h, "POST", `/maps/${mapId}/stops`, { body: { label: "Blocked" }, cookies: proposer.cookies });
    expect(stop.status).toBe(403);

    const update = Buffer.from(new Uint8Array([0, 0])).toString("base64");
    const proposal = await call(h, "POST", `/maps/${mapId}/proposals`, {
      body: { updateBase64: update },
      cookies: proposer.cookies,
    });
    expect(proposal.status).toBe(201);
  });

  it("requires canModerate to delete another member's chat message", async () => {
    const owner = await createUser(h, "perm-owner3@example.com", "perm_owner3");
    const mapId = await createMap(h, owner, "Chat");
    const editor = await createUser(h, "perm-editor@example.com", "perm_editor");
    await joinAsRole(h, owner, mapId, "Editor", editor);

    const posted = await call(h, "POST", `/maps/${mapId}/chat/messages`, { body: { body: "hello" }, cookies: owner.cookies });
    expect(posted.status).toBe(201);
    const messageId = posted.body.id as string;

    const denied = await call(h, "DELETE", `/maps/${mapId}/chat/messages/${messageId}`, { cookies: editor.cookies });
    expect(denied.status).toBe(403);

    const allowed = await call(h, "DELETE", `/maps/${mapId}/chat/messages/${messageId}`, { cookies: owner.cookies });
    expect(allowed.status).toBe(204);
  });

  it("lets a viewer list the trash but blocks an editor from emptying it", async () => {
    const owner = await createUser(h, "perm-owner4@example.com", "perm_owner4");
    const mapId = await createMap(h, owner, "Trash");
    const editor = await createUser(h, "perm-editor4@example.com", "perm_editor4");
    await joinAsRole(h, owner, mapId, "Editor", editor);

    const listed = await call(h, "GET", `/maps/${mapId}/trash`, { cookies: editor.cookies });
    expect(listed.status).toBe(200);

    const emptied = await call(h, "DELETE", `/maps/${mapId}/trash`, { cookies: editor.cookies });
    expect(emptied.status).toBe(403);
  });
});
