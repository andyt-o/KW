// Tiebreaks: draws one tied poll option from a seed. Only the SHA-256 commitment is returned; the seed stays stored until the draw resolves.
import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { recordAudit } from "./audit";
import { MapAccessService } from "./map-access.service";

export const TIEBREAK_METHODS = ["coin", "dice", "random_pick"] as const;
export type TiebreakMethod = (typeof TIEBREAK_METHODS)[number];

const MAX_CANDIDATES: Record<TiebreakMethod, number> = { coin: 2, dice: 6, random_pick: 1000 };

export interface TiebreakInput {
  method: TiebreakMethod;
  optionIds?: string[];
}

interface PollRow {
  id: string;
  map_id: string;
}

interface OptionVotesRow {
  id: string;
  votes: number | string;
}

@Injectable()
export class TiebreakService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: MapAccessService,
  ) {}

  async createTiebreak(caller: Caller, pollId: string, input: TiebreakInput): Promise<Record<string, unknown>> {
    const poll = await this.db.one<PollRow>("SELECT id, map_id FROM polls WHERE id = $1", [pollId]);
    if (!poll) {
      throw errors.notFound("The poll was not found.");
    }
    const access = await this.access.authorize(caller, poll.map_id, "canModerate");
    const candidates = await this.candidatesFor(pollId, input.optionIds);
    if (candidates.length < 2) {
      throw errors.validation("A tiebreak needs at least two options.");
    }
    if (candidates.length > MAX_CANDIDATES[input.method]) {
      throw errors.validation(`A ${input.method} tiebreak allows at most ${String(MAX_CANDIDATES[input.method])} options.`);
    }
    const seed = randomBytes(32).toString("hex");
    const commitment = sha256Hex(seed);
    const resultOptionId = candidates[drawIndex(seed, candidates)] ?? "";
    const tiebreakId = newId();
    const now = nowIso();
    await this.db.transaction(async (tx) => {
      await tx.run(
        `INSERT INTO tiebreaks (id, poll_id, method, seed_commitment, seed_revealed, result, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          tiebreakId,
          pollId,
          input.method,
          commitment,
          seed,
          JSON.stringify({ candidateOptionIds: candidates, resultOptionId }),
          now,
        ],
      );
      await recordAudit(tx, {
        mapId: poll.map_id,
        actorUserId: access.userId,
        actorLabel: null,
        action: "tiebreak.created",
        targetType: "poll",
        targetId: pollId,
      });
    });
    return {
      id: tiebreakId,
      pollId,
      method: input.method,
      seedCommitment: commitment,
      resultOptionId,
      createdAt: now,
    };
  }

  private async candidatesFor(pollId: string, optionIds: string[] | undefined): Promise<string[]> {
    const rows = await this.db.all<OptionVotesRow>(
      `SELECT o.id, COUNT(v.user_id) AS votes
       FROM poll_options o
       LEFT JOIN votes v ON v.option_id = o.id AND v.poll_id = o.poll_id
       WHERE o.poll_id = $1
       GROUP BY o.id`,
      [pollId],
    );
    if (optionIds !== undefined && optionIds.length > 0) {
      const known = new Set(rows.map((row) => row.id));
      for (const optionId of optionIds) {
        if (!known.has(optionId)) {
          throw errors.validation("An option does not belong to this poll.");
        }
      }
      return [...new Set(optionIds)].sort();
    }
    const counts = rows.map((row) => ({ id: row.id, votes: Number(row.votes) }));
    const top = Math.max(0, ...counts.map((count) => count.votes));
    return counts
      .filter((count) => count.votes === top)
      .map((count) => count.id)
      .sort();
  }
}

function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function drawIndex(seed: string, candidates: string[]): number {
  const digest = createHash("sha256").update(`${seed}|${candidates.join(",")}`, "utf8").digest();
  return digest.readUInt32BE(0) % candidates.length;
}
