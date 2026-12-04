// HTTP tests for proposal create, list, accept, decline and tiebreak seed commitments.
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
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

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function emptyUpdateBase64(): string {
  return Buffer.from(Y.encodeStateAsUpdate(new Y.Doc())).toString("base64");
}

async function createMap(h: Harness, owner: Session, name: string): Promise<string> {
  const reply = await call(h, "POST", "/maps", { body: { name }, cookies: owner.cookies });
  expect(reply.status).toBe(201);
  return reply.body.id as string;
}

async function joinAsRole(h: Harness, owner: Session, mapId: string, roleName: string, member: Session): Promise<void> {
  const roles = items<RoleItem>((await call(h, "GET", `/maps/${mapId}/roles`, { cookies: owner.cookies })).body);
  const roleId = roles.find((role) => role.name === roleName)?.id ?? "";
  const created = await call(h, "POST", `/maps/${mapId}/invitations`, {
    body: { kind: "view_only", roleId, expiresAt: FUTURE },
    cookies: owner.cookies,
  });
  expect(created.status).toBe(201);
  const accepted = await call(h, "POST", `/invitations/${created.body.token as string}/acceptances`, { cookies: member.cookies });
  expect(accepted.status).toBe(200);
}

describe("proposals", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("lets a proposer create a proposal that lists as pending and only editors accept it", async () => {
    const owner = await createUser(h, "prop-owner@example.com", "prop_owner");
    const mapId = await createMap(h, owner, "Proposals");
    const proposer = await createUser(h, "prop-proposer@example.com", "prop_proposer");
    const editor = await createUser(h, "prop-editor@example.com", "prop_editor");
    const viewer = await createUser(h, "prop-viewer@example.com", "prop_viewer");
    await joinAsRole(h, owner, mapId, "Proposer", proposer);
    await joinAsRole(h, owner, mapId, "Editor", editor);
    await joinAsRole(h, owner, mapId, "Viewer", viewer);

    const created = await call(h, "POST", `/maps/${mapId}/proposals`, {
      body: { updateBase64: emptyUpdateBase64() },
      cookies: proposer.cookies,
    });
    expect(created.status).toBe(201);
    const proposalId = created.body.id as string;

    const pending = await call(h, "GET", `/maps/${mapId}/proposals`, { cookies: owner.cookies });
    expect(pending.status).toBe(200);
    expect(items<{ id: string }>(pending.body).map((item) => item.id)).toContain(proposalId);

    const viewerAccept = await call(h, "POST", `/maps/${mapId}/proposals/${proposalId}/accept`, { cookies: viewer.cookies });
    expect(viewerAccept.status).toBe(403);

    const declined = await call(h, "POST", `/maps/${mapId}/proposals/${proposalId}/decline`, { cookies: editor.cookies });
    expect(declined.status).toBe(200);
    expect(declined.body.status).toBe("declined");

    const afterDecline = await call(h, "POST", `/maps/${mapId}/proposals/${proposalId}/accept`, { cookies: editor.cookies });
    expect(afterDecline.status).toBe(409);
  });

  it("accepts a pending proposal as an editor and marks it accepted", async () => {
    const owner = await createUser(h, "prop-owner3@example.com", "prop_owner3");
    const mapId = await createMap(h, owner, "Accept");
    const proposer = await createUser(h, "prop-proposer3@example.com", "prop_proposer3");
    const editor = await createUser(h, "prop-editor3@example.com", "prop_editor3");
    await joinAsRole(h, owner, mapId, "Proposer", proposer);
    await joinAsRole(h, owner, mapId, "Editor", editor);

    const created = await call(h, "POST", `/maps/${mapId}/proposals`, {
      body: { updateBase64: emptyUpdateBase64() },
      cookies: proposer.cookies,
    });
    expect(created.status).toBe(201);
    const proposalId = created.body.id as string;

    const accepted = await call(h, "POST", `/maps/${mapId}/proposals/${proposalId}/accept`, { cookies: editor.cookies });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe("accepted");
  });

  it("rejects a proposal update that is not valid base64 with 422", async () => {
    const owner = await createUser(h, "prop-owner2@example.com", "prop_owner2");
    const mapId = await createMap(h, owner, "Bad base64");

    const reply = await call(h, "POST", `/maps/${mapId}/proposals`, {
      body: { updateBase64: "not base64!!" },
      cookies: owner.cookies,
    });
    expect(reply.status).toBe(422);
  });
});

describe("tiebreaks", () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createHarness();
  });

  afterEach(async () => {
    await h.close();
  });

  it("returns a seed whose SHA-256 equals the commitment and a result among the candidates", async () => {
    const owner = await createUser(h, "tie-owner@example.com", "tie_owner");
    const mapId = await createMap(h, owner, "Tiebreak");
    const poll = await call(h, "POST", `/maps/${mapId}/polls`, {
      body: {
        question: "Pick one",
        options: [
          { label: "A", allowGuests: false, roleIds: [] },
          { label: "B", allowGuests: false, roleIds: [] },
          { label: "C", allowGuests: false, roleIds: [] },
        ],
      },
      cookies: owner.cookies,
    });
    expect(poll.status).toBe(201);
    const pollId = poll.body.id as string;
    const optionIds = (poll.body.options as { id: string }[]).map((option) => option.id);

    const draw = await call(h, "POST", `/polls/${pollId}/tiebreaks`, {
      body: { method: "random_pick", optionIds },
      cookies: owner.cookies,
    });
    expect(draw.status).toBe(201);
    expect(draw.body).not.toHaveProperty("seedRevealed");
    expect(draw.body.seedCommitment).toMatch(/^[0-9a-f]{64}$/);
    const stored = await h.db.one<{ seed_revealed: string }>("SELECT seed_revealed FROM tiebreaks WHERE seed_commitment = $1", [
      draw.body.seedCommitment as string,
    ]);
    expect(stored).toBeDefined();
    expect(sha256Hex(stored?.seed_revealed ?? "")).toBe(draw.body.seedCommitment);
    expect(optionIds).toContain(draw.body.resultOptionId);
  });

  it("rejects a coin tiebreak with more than two candidates", async () => {
    const owner = await createUser(h, "tie-owner2@example.com", "tie_owner2");
    const mapId = await createMap(h, owner, "Coin limit");
    const poll = await call(h, "POST", `/maps/${mapId}/polls`, {
      body: {
        question: "Coin?",
        options: [
          { label: "A", allowGuests: false, roleIds: [] },
          { label: "B", allowGuests: false, roleIds: [] },
          { label: "C", allowGuests: false, roleIds: [] },
        ],
      },
      cookies: owner.cookies,
    });
    const pollId = poll.body.id as string;

    const reply = await call(h, "POST", `/polls/${pollId}/tiebreaks`, { body: { method: "coin" }, cookies: owner.cookies });
    expect(reply.status).toBe(422);
  });
});
