// Tests proposal decisions against SQLite with a recording update sink: accept and decline cannot interleave, and a failed apply leaves the proposal pending.
import * as Y from "yjs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Caller } from "../auth/access";
import type { AppConfig } from "../config/config";
import { parseConfig } from "../config/config";
import { SqliteDatabase } from "../db/sqlite.database";
import type { Database } from "../db/database";
import { MapAccessService } from "./map-access.service";
import type { UpdateSink } from "./proposals.service";
import { ProposalsService } from "./proposals.service";

const MAP_ID = "22222222-2222-4222-8222-222222222222";
const OWNER_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const PROPOSER_ID = "bbbbbbbb-0000-4000-8000-000000000002";
const NOW = "2025-01-01T00:00:00.000Z";

class RecordingSink implements UpdateSink {
  calls = 0;
  gate: Promise<void> | null = null;
  fail = false;

  async applyUpdates(): Promise<void> {
    this.calls += 1;
    if (this.gate) {
      await this.gate;
    }
    if (this.fail) {
      throw new Error("apply failed");
    }
  }
}

function caller(userId: string): Caller {
  return { userId, source: "session", boundMapId: null };
}

function updateBase64(text: string): string {
  const doc = new Y.Doc();
  doc.getText("plan").insert(0, text);
  return Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64");
}

async function outcomeOf(work: Promise<unknown>): Promise<unknown> {
  return work.then(
    (value: unknown) => value,
    (error: unknown) => error,
  );
}

describe("ProposalsService decisions", () => {
  let db: Database;
  let sink: RecordingSink;
  let service: ProposalsService;
  let proposalId: string;

  beforeEach(async () => {
    const config: AppConfig = parseConfig((key) => (key === "NODE_ENV" ? "test" : undefined));
    db = SqliteDatabase.open(":memory:");
    await seed(db);
    sink = new RecordingSink();
    service = new ProposalsService(db, config, new MapAccessService(db), sink);
    const created = await service.createProposal(caller(PROPOSER_ID), MAP_ID, { updateBase64: updateBase64("draft") });
    proposalId = String(created.id);
  });

  afterEach(async () => {
    await db.close();
  });

  it("applies the update and marks the proposal accepted", async () => {
    const accepted = await service.acceptProposal(caller(OWNER_ID), MAP_ID, proposalId);

    expect(sink.calls).toBe(1);
    expect(accepted.status).toBe("accepted");
  });

  it("refuses a decline that arrives while an accept is applying, and applies the update once", async () => {
    let release: () => void = () => undefined;
    sink.gate = new Promise<void>((open) => {
      release = open;
    });
    const accepting = outcomeOf(service.acceptProposal(caller(OWNER_ID), MAP_ID, proposalId));
    await waitUntil(() => sink.calls === 1);

    const declining = outcomeOf(service.declineProposal(caller(OWNER_ID), MAP_ID, proposalId));
    release();

    expect(await accepting).toMatchObject({ status: "accepted" });
    expect(await declining).toMatchObject({ code: "PROPOSAL_NOT_PENDING" });
    expect(sink.calls).toBe(1);
    expect(await statusOf(db, proposalId)).toBe("accepted");
  });

  it("refuses an accept after a decline and never applies the update", async () => {
    await service.declineProposal(caller(OWNER_ID), MAP_ID, proposalId);

    expect(await outcomeOf(service.acceptProposal(caller(OWNER_ID), MAP_ID, proposalId))).toMatchObject({
      code: "PROPOSAL_NOT_PENDING",
    });
    expect(sink.calls).toBe(0);
    expect(await statusOf(db, proposalId)).toBe("declined");
  });

  it("leaves the proposal pending when applying the update fails, so it can still be declined", async () => {
    sink.fail = true;

    expect(await outcomeOf(service.acceptProposal(caller(OWNER_ID), MAP_ID, proposalId))).toMatchObject({
      message: "apply failed",
    });
    expect(await statusOf(db, proposalId)).toBe("pending");

    const declined = await service.declineProposal(caller(OWNER_ID), MAP_ID, proposalId);
    expect(declined.status).toBe("declined");
  });
});

async function waitUntil(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) {
      throw new Error("condition not reached");
    }
    await new Promise((done) => setTimeout(done, 5));
  }
}

async function statusOf(db: Database, proposalId: string): Promise<string | undefined> {
  const row = await db.one<{ status: string }>("SELECT status FROM proposals WHERE id = $1", [proposalId]);
  return row?.status;
}

async function seed(db: Database): Promise<void> {
  await db.run("INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, 'owner', 'owner@p.test', $2, $2)", [
    OWNER_ID,
    NOW,
  ]);
  await db.run(
    "INSERT INTO users (id, username, email, created_at, updated_at) VALUES ($1, 'proposer', 'proposer@p.test', $2, $2)",
    [PROPOSER_ID, NOW],
  );
  await db.run("INSERT INTO maps (id, name, owner_user_id, created_at) VALUES ($1, 'Proposals', $2, $3)", [MAP_ID, OWNER_ID, NOW]);
  await db.run(
    `INSERT INTO map_roles (id, map_id, name, can_view, can_propose, can_edit_plan, can_accept_proposals)
     VALUES ('proposer-role', $1, 'Proposer', 1, 1, 0, 0)`,
    [MAP_ID],
  );
  await db.run("INSERT INTO map_members (map_id, user_id, map_role_id, joined_at) VALUES ($1, $2, 'proposer-role', $3)", [
    MAP_ID,
    PROPOSER_ID,
    NOW,
  ]);
}
