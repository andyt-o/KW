// Proposals: members with canPropose or canEditPlan queue Yjs updates; canAcceptProposals applies, declines, or the proposer withdraws them.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { CollabServer } from "../collab/collab.server";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { isoAfterDays, nowIso } from "../common/time";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { DATABASE, Database } from "../db/database";
import { recordAudit } from "./audit";
import { effectiveStatus, statusFilterClause, userLabel } from "./lifecycle";
import { MapAccess, MapAccessService } from "./map-access.service";
import { PageQuery } from "./maps.service";
import { ownerPlanTier, trashDaysFor } from "./trash";

export type ProposalStatusFilter = "pending" | "accepted" | "declined" | "withdrawn" | "expired";

export interface UpdateSink {
  applyUpdates(mapId: string, updates: Uint8Array[]): Promise<void>;
}

export interface ProposalInput {
  updateBase64: string;
  targetElementId?: string | null;
}

interface ProposalRow {
  id: string;
  map_id: string;
  proposed_by: string | null;
  status: string;
  created_at: string;
  decided_at: string | null;
  decided_by: string | null;
  expires_at: string;
}

interface UpdateRow {
  seq: number | string;
  update_data: Uint8Array;
  target_element_id: string | null;
}

@Injectable()
export class ProposalsService {
  private readonly decisionChains = new Map<string, Promise<void>>();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly access: MapAccessService,
    @Inject(CollabServer) private readonly collab: UpdateSink,
  ) {}

  async listProposals(
    caller: Caller,
    mapId: string,
    status: ProposalStatusFilter,
    query: PageQuery,
  ): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canAcceptProposals");
    const offset = decodeOffset(query.cursor);
    const filter = statusFilterClause(status, nowIso());
    const rows = await this.db.all<ProposalRow>(
      `SELECT id, map_id, proposed_by, status, created_at, decided_at, decided_by, expires_at
       FROM proposals WHERE map_id = $1 AND ${filter.sql}
       ORDER BY created_at, id LIMIT $3 OFFSET $4`,
      [mapId, filter.value, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    const items = await Promise.all(page.items.map((row) => this.proposalView(row)));
    return { items, nextCursor: page.nextCursor };
  }

  async createProposal(caller: Caller, mapId: string, input: ProposalInput): Promise<Record<string, unknown>> {
    const access = await this.authorizeProposer(caller, mapId);
    const userId = callerUserId(access);
    const update = decodeUpdate(input.updateBase64, this.config.proposalMaxBytes);
    const tier = await ownerPlanTier(this.db, mapId);
    const now = nowIso();
    const proposalId = newId();
    await this.db.transaction(async (tx) => {
      await tx.run(
        "INSERT INTO proposals (id, map_id, proposed_by, status, created_at, expires_at) VALUES ($1, $2, $3, 'pending', $4, $5)",
        [proposalId, mapId, userId, now, isoAfterDays(trashDaysFor(tier), new Date(now))],
      );
      await tx.run(
        "INSERT INTO proposal_updates (proposal_id, seq, update_data, target_element_id) VALUES ($1, 1, $2, $3)",
        [proposalId, update, input.targetElementId ?? null],
      );
      await recordAudit(tx, {
        mapId,
        actorUserId: userId,
        actorLabel: null,
        action: "proposal.created",
        targetType: "proposal",
        targetId: proposalId,
      });
    });
    return this.proposalView(await this.proposalRow(mapId, proposalId));
  }

  async acceptProposal(caller: Caller, mapId: string, proposalId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canAcceptProposals");
    await this.decideSerialized(proposalId, async () => {
      const proposal = await this.proposalRow(mapId, proposalId);
      assertPending(proposal);
      const updates = await this.updatesOf(proposalId);
      await this.collab.applyUpdates(
        mapId,
        updates.map((row) => row.update_data),
      );
      const now = nowIso();
      await this.db.transaction(async (tx) => {
        await decide(tx, proposalId, "accepted", access.userId, now);
        await recordAudit(tx, {
          mapId,
          actorUserId: access.userId,
          actorLabel: null,
          action: "proposal.accepted",
          targetType: "proposal",
          targetId: proposalId,
        });
      });
    });
    return this.proposalView(await this.proposalRow(mapId, proposalId));
  }

  async declineProposal(caller: Caller, mapId: string, proposalId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canAcceptProposals");
    await this.decideSerialized(proposalId, async () => {
      assertPending(await this.proposalRow(mapId, proposalId));
      await this.db.transaction(async (tx) => {
        await decide(tx, proposalId, "declined", access.userId, nowIso());
        await recordAudit(tx, {
          mapId,
          actorUserId: access.userId,
          actorLabel: null,
          action: "proposal.declined",
          targetType: "proposal",
          targetId: proposalId,
        });
      });
    });
    return this.proposalView(await this.proposalRow(mapId, proposalId));
  }

  async withdrawProposal(caller: Caller, mapId: string, proposalId: string): Promise<Record<string, unknown>> {
    const access = await this.access.authorize(caller, mapId, "canView");
    if (access.userId === null) {
      throw errors.forbidden("Only the proposer can withdraw this proposal.");
    }
    const userId = access.userId;
    await this.decideSerialized(proposalId, async () => {
      const proposal = await this.proposalRow(mapId, proposalId);
      if (proposal.proposed_by !== userId) {
        throw errors.forbidden("Only the proposer can withdraw this proposal.");
      }
      assertPending(proposal);
      await this.db.transaction(async (tx) => {
        await decide(tx, proposalId, "withdrawn", userId, nowIso());
        await recordAudit(tx, {
          mapId,
          actorUserId: userId,
          actorLabel: null,
          action: "proposal.withdrawn",
          targetType: "proposal",
          targetId: proposalId,
        });
      });
    });
    return this.proposalView(await this.proposalRow(mapId, proposalId));
  }

  private decideSerialized(proposalId: string, work: () => Promise<void>): Promise<void> {
    const previous = this.decisionChains.get(proposalId) ?? Promise.resolve();
    const result = previous.then(work);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    this.decisionChains.set(proposalId, settled);
    void settled.then(() => {
      if (this.decisionChains.get(proposalId) === settled) {
        this.decisionChains.delete(proposalId);
      }
    });
    return result;
  }

  private async authorizeProposer(caller: Caller, mapId: string): Promise<MapAccess> {
    const access = await this.access.authorize(caller, mapId, "canView");
    if (!access.permissions?.canPropose && !access.permissions?.canEditPlan) {
      throw errors.forbidden("Your role does not allow proposing changes.");
    }
    return access;
  }

  private async proposalRow(mapId: string, proposalId: string): Promise<ProposalRow> {
    const row = await this.db.one<ProposalRow>(
      `SELECT id, map_id, proposed_by, status, created_at, decided_at, decided_by, expires_at
       FROM proposals WHERE id = $1 AND map_id = $2`,
      [proposalId, mapId],
    );
    if (!row) {
      throw errors.notFound("The proposal was not found.");
    }
    return row;
  }

  private async updatesOf(proposalId: string): Promise<UpdateRow[]> {
    return this.db.all<UpdateRow>(
      "SELECT seq, update_data, target_element_id FROM proposal_updates WHERE proposal_id = $1 ORDER BY seq",
      [proposalId],
    );
  }

  private async proposalView(row: ProposalRow): Promise<Record<string, unknown>> {
    const updates = await this.updatesOf(row.id);
    return {
      id: row.id,
      mapId: row.map_id,
      status: effectiveStatus(row.status, row.expires_at),
      proposedBy: await this.labelRef(row.proposed_by),
      decidedBy: await this.labelRef(row.decided_by),
      createdAt: row.created_at,
      decidedAt: row.decided_at,
      expiresAt: row.expires_at,
      updates: updates.map((update) => ({
        seq: Number(update.seq),
        updateBase64: Buffer.from(update.update_data).toString("base64"),
        targetElementId: update.target_element_id,
      })),
    };
  }

  private async labelRef(userId: string | null): Promise<{ userId: string; label: string } | null> {
    if (userId === null) {
      return null;
    }
    return { userId, label: await userLabel(this.db, userId) };
  }
}

function callerUserId(access: MapAccess): string {
  if (access.userId === null) {
    throw errors.unauthenticated();
  }
  return access.userId;
}

function assertPending(proposal: ProposalRow): void {
  if (proposal.status !== "pending") {
    throw errors.conflict("PROPOSAL_NOT_PENDING", "This proposal has already been decided.");
  }
  if (effectiveStatus(proposal.status, proposal.expires_at) === "expired") {
    throw errors.conflict("PROPOSAL_EXPIRED", "This proposal has expired.");
  }
}

async function decide(
  tx: Database,
  proposalId: string,
  status: "accepted" | "declined" | "withdrawn",
  actorUserId: string | null,
  now: string,
): Promise<void> {
  const changed = await tx.run(
    "UPDATE proposals SET status = $1, decided_at = $2, decided_by = $3 WHERE id = $4 AND status = 'pending'",
    [status, now, actorUserId, proposalId],
  );
  if (changed === 0) {
    throw errors.conflict("PROPOSAL_NOT_PENDING", "This proposal has already been decided.");
  }
}

function decodeUpdate(updateBase64: string, maxBytes: number): Buffer {
  const bytes = Buffer.from(updateBase64, "base64");
  if (bytes.length === 0) {
    throw errors.validation("The proposal update is empty.");
  }
  if (bytes.length > maxBytes) {
    throw errors.tooLarge("The proposal is larger than the allowed size.");
  }
  return bytes;
}
