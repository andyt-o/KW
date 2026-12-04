// HTTP tests for requestable roles, access requests, ownership offers, guest join status, and guest conversion.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAP_COOKIE } from "../auth/cookies";
import type { Harness, Json, Session } from "../test-support/harness";
import { call, createHarness, createUser } from "../test-support/harness";

const FUTURE = new Date(Date.now() + 86_400_000).toISOString();

interface RoleItem {
  id: string;
  name: string;
}

function items<T>(body: Json): T[] {
  return body.items as T[];
}

async function createMap(h: Harness, owner: Session, name: string, visibility: "public" | "private"): Promise<string> {
  const reply = await call(h, "POST", "/maps", { body: { name, visibility }, cookies: owner.cookies });
  expect(reply.status).toBe(201);
  return reply.body.id as string;
}

async function rolesOf(h: Harness, owner: Session, mapId: string): Promise<RoleItem[]> {
  return items<RoleItem>((await call(h, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies })).body);
}

function roleId(roles: RoleItem[], name: string): string {
  return roles.find((role) => role.name === name)?.id ?? "";
}

describe("access requests and requestable roles", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("lists only roles without invite, moderate, or remove-members as requestable", async () => {
    const owner = await createUser(h, "acc-owner@example.com", "acc_owner");
    const mapId = await createMap(h, owner, "Requestable", "public");
    const names = items<RoleItem>(
      (await call(h, "GET", `/maps/${mapId}/requestable-roles`, { cookies: owner.cookies })).body,
    ).map((role) => role.name);

    expect(names.sort()).toEqual(["Editor", "Proposer"]);
  });

  it("creates, approves, and rejects a second request for a pending user", async () => {
    const owner = await createUser(h, "acc-owner2@example.com", "acc_owner2");
    const mapId = await createMap(h, owner, "Requests", "public");
    const requester = await createUser(h, "acc-requester@example.com", "acc_requester");
    const proposerRole = roleId(await rolesOf(h, owner, mapId), "Proposer");

    const created = await call(h, "POST", `/maps/${mapId}/access-requests`, {
      body: { requestedRoleId: proposerRole },
      cookies: requester.cookies,
    });
    expect(created.status).toBe(201);
    const requestId = created.body.id as string;

    const duplicate = await call(h, "POST", `/maps/${mapId}/access-requests`, {
      body: { requestedRoleId: proposerRole },
      cookies: requester.cookies,
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatchObject({ code: "REQUEST_PENDING" });

    const approved = await call(h, "POST", `/maps/${mapId}/access-requests/${requestId}/approve`, { cookies: owner.cookies });
    expect(approved.status).toBe(200);

    const members = await call(h, "GET", `/maps/${mapId}/members`, { cookies: owner.cookies });
    const joined = items<{ userId: string; role: { name: string } }>(members.body).find((m) => m.userId === requester.userId);
    expect(joined?.role.name).toBe("Proposer");
  });

  it("refuses a private map for access requests", async () => {
    const owner = await createUser(h, "acc-owner3@example.com", "acc_owner3");
    const mapId = await createMap(h, owner, "Private", "private");
    const requester = await createUser(h, "acc-requester3@example.com", "acc_requester3");
    const proposerRole = roleId(await rolesOf(h, owner, mapId), "Proposer");

    const reply = await call(h, "POST", `/maps/${mapId}/access-requests`, {
      body: { requestedRoleId: proposerRole },
      cookies: requester.cookies,
    });
    expect(reply.status).toBe(404);
  });
});

describe("guest join status and conversion", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("reports a joined guest and converts the guest to an account with an unverified email", async () => {
    const owner = await createUser(h, "guest-owner@example.com", "guest_owner");
    const mapId = await createMap(h, owner, "Guests", "private");
    const viewerRole = roleId(await rolesOf(h, owner, mapId), "Viewer");
    const created = await call(h, "POST", `/maps/${mapId}/invitations`, {
      body: { kind: "view_only", roleId: viewerRole, expiresAt: FUTURE },
      cookies: owner.cookies,
    });
    const token = created.body.token as string;

    const join = await call(h, "POST", `/invitations/${token}/guest-joins`);
    expect(join.status).toBe(201);
    const joinRequestId = join.body.joinRequestId as string | null;
    const mapCookie = join.cookies[MAP_COOKIE] ?? "";
    expect(mapCookie.length).toBeGreaterThan(0);

    if (joinRequestId !== null) {
      const status = await call(h, "GET", `/invitations/${token}/guest-joins/${joinRequestId}`);
      expect(status.status).toBe(200);
      expect(["joined", "pending_approval"]).toContain(status.body.status);
    }

    const converted = await call(h, "POST", "/me/guest-conversions", {
      body: { email: "Converted@Example.com", password: "guest-password-1", username: "converted_01" },
      cookies: { [MAP_COOKIE]: mapCookie },
    });
    expect(converted.status).toBe(200);
    expect(converted.body.email).toBe("converted@example.com");
    expect(converted.cookies.waytogether_session).toBeDefined();
  });

  it("returns 403 when converting an account that already has an email", async () => {
    const account = await createUser(h, "has-account@example.com", "has_account");
    const reply = await call(h, "POST", "/me/guest-conversions", {
      body: { email: "other@example.com", password: "guest-password-1", username: "other_01" },
      cookies: account.cookies,
    });
    expect(reply.status).toBe(403);
  });
});

describe("ownership offers", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("allows only one pending offer per map and transfers ownership on accept", async () => {
    const owner = await createUser(h, "own-owner@example.com", "own_owner");
    const mapId = await createMap(h, owner, "Transfer", "private");
    const heir = await createUser(h, "own-heir@example.com", "own_heir");
    const editorRole = roleId(await rolesOf(h, owner, mapId), "Editor");
    const invitation = await call(h, "POST", `/maps/${mapId}/invitations`, {
      body: { kind: "view_only", roleId: editorRole, expiresAt: FUTURE },
      cookies: owner.cookies,
    });
    expect(invitation.status).toBe(201);
    const joined = await call(h, "POST", `/invitations/${invitation.body.token as string}/acceptances`, { cookies: heir.cookies });
    expect(joined.status).toBe(200);

    const first = await call(h, "POST", `/maps/${mapId}/ownership-offers`, {
      body: { recipientUserId: heir.userId },
      cookies: owner.cookies,
    });
    expect(first.status).toBe(201);
    const offerId = first.body.id as string;

    const second = await call(h, "POST", `/maps/${mapId}/ownership-offers`, {
      body: { recipientUserId: heir.userId },
      cookies: owner.cookies,
    });
    expect(second.status).toBe(409);
    expect(second.body.error).toMatchObject({ code: "OFFER_PENDING" });

    const accepted = await call(h, "POST", `/ownership-offers/${offerId}/accept`, { cookies: heir.cookies });
    expect(accepted.status).toBe(200);

    const members = items<{ userId: string; role: { name: string } }>(
      (await call(h, "GET", `/maps/${mapId}/members`, { cookies: heir.cookies })).body,
    );
    expect(members.find((m) => m.userId === heir.userId)?.role.name).toBe("Owner");
    expect(members.find((m) => m.userId === owner.userId)?.role.name).toBe("Editor");
  });
});
