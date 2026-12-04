// Gatekeeps and meters every AI assist run: account check, rate limit, daily and monthly quota, run rows, and error mapping.
import { Inject, Injectable, Logger } from "@nestjs/common";
import { Caller } from "../auth/access";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { errors, WayTogetherError } from "../common/errors";
import { newId } from "../common/ids";
import { RateLimiter } from "../common/rate-limit";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import type { AiFailure, AiUsage } from "../providers/ai-service.contract";
import { AiServiceError } from "../providers/ai-service.contract";
import { AI_SERVICE, AiService } from "../providers/ai-service";

export type AssistKind = "map_assist" | "discover_assist";
export type PlanTier = "free" | "paid";

export interface AccountHolder {
  userId: string;
  planTier: PlanTier;
}

export interface AssistRunInput<T extends { usage: AiUsage }> {
  account: AccountHolder;
  kind: AssistKind;
  mapId: string | null;
  invoke: (requestId: string) => Promise<T>;
}

interface UserRow {
  plan_tier: PlanTier;
  email: string | null;
}

interface QuotaRow {
  runs_per_day: number;
  monthly_model_allowance_micro_usd: number;
}

interface CountRow {
  total: number | string;
}

const LLM_WINDOW_MS = 60_000;
const DAY_MS = 86_400_000;

@Injectable()
export class AiRunsService {
  private readonly logger = new Logger("AiAssist");
  private readonly limiter = new RateLimiter();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AI_SERVICE) private readonly ai: AiService,
  ) {}

  async requireAccountHolder(caller: Caller): Promise<AccountHolder> {
    if (caller.userId === null) {
      throw errors.unauthenticated();
    }
    const user = await this.db.one<UserRow>("SELECT plan_tier, email FROM users WHERE id = $1 AND deleted_at IS NULL", [caller.userId]);
    if (!user || user.email === null) {
      throw errors.forbidden("Sign in with an account to use the assistant.");
    }
    return { userId: caller.userId, planTier: user.plan_tier };
  }

  async run<T extends { usage: AiUsage }>(input: AssistRunInput<T>): Promise<T> {
    if (!this.ai.configured) {
      throw new WayTogetherError(503, "MODEL_UNAVAILABLE", "The assistant is not configured.");
    }
    const retry = this.limiter.check(`llm:${input.account.userId}`, this.config.rateLimitLlmPerMinute, LLM_WINDOW_MS);
    if (retry !== null) {
      throw errors.rateLimited(retry);
    }
    const runId = newId();
    await this.db.transaction(async (tx) => {
      await this.assertQuota(tx, input.account);
      await tx.run(
        `INSERT INTO agent_runs (id, map_id, kind, key_source, api_client_id, requested_by, status, model, started_at)
         VALUES ($1, $2, $3, 'waytogether', NULL, $4, 'running', '', $5)`,
        [runId, input.mapId, input.kind, input.account.userId, nowIso()],
      );
    });

    let result: T;
    try {
      result = await input.invoke(runId);
    } catch (error) {
      if (!(error instanceof AiServiceError)) {
        await this.markFailed(runId, input.kind, "INTERNAL_ERROR", "unexpected");
        throw error;
      }
      const publicError = publicAiError(error.failure);
      await this.markFailed(runId, input.kind, publicError.code, error.failure);
      throw publicError;
    }
    await this.db.run(
      `UPDATE agent_runs SET status = 'succeeded', model = $1, prompt_tokens = $2, completion_tokens = $3,
         tool_calls = $4, search_calls = $5, cost_micro_usd = $6, finished_at = $7
       WHERE id = $8`,
      [
        result.usage.model,
        result.usage.promptTokens,
        result.usage.completionTokens,
        result.usage.toolCalls,
        result.usage.webSearches,
        result.usage.costMicroUsd,
        nowIso(),
        runId,
      ],
    );
    return result;
  }

  private async assertQuota(tx: Database, account: AccountHolder): Promise<void> {
    const quota = await tx.one<QuotaRow>(
      "SELECT runs_per_day, monthly_model_allowance_micro_usd FROM agent_quotas WHERE plan_tier = $1",
      [account.planTier],
    );
    if (!quota) {
      throw new Error(`agent_quotas has no row for plan tier ${account.planTier}.`);
    }
    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
    const runsToday = await tx.one<CountRow>(
      "SELECT COUNT(*) AS total FROM agent_runs WHERE requested_by = $1 AND started_at >= $2",
      [account.userId, dayStart],
    );
    if (Number(runsToday?.total ?? 0) >= quota.runs_per_day) {
      const nextDay = new Date(new Date(dayStart).getTime() + DAY_MS);
      const retry = Math.max(1, Math.ceil((nextDay.getTime() - now.getTime()) / 1000));
      throw new WayTogetherError(429, "AGENT_RUN_LIMIT", "You have used today's assistant runs. Try again tomorrow.", retry);
    }
    if (this.config.nodeEnv === "development") {
      return;
    }
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const spent = await tx.one<CountRow>(
      `SELECT COALESCE(SUM(cost_micro_usd), 0) AS total FROM agent_runs
       WHERE requested_by = $1 AND key_source = 'waytogether' AND started_at >= $2`,
      [account.userId, monthStart],
    );
    if (Number(spent?.total ?? 0) >= quota.monthly_model_allowance_micro_usd) {
      throw new WayTogetherError(402, "AGENT_ALLOWANCE_EXHAUSTED", "Your monthly assistant allowance is used up.");
    }
  }

  private async markFailed(runId: string, kind: AssistKind, code: string, failure: AiFailure | "unexpected"): Promise<void> {
    await this.db.run("UPDATE agent_runs SET status = 'failed', error_code = $1, finished_at = $2 WHERE id = $3", [
      code,
      nowIso(),
      runId,
    ]);
    const event = JSON.stringify({ event: "ai_run_failed", runId, kind, failure, code });
    if (code === "INTERNAL_ERROR" || code === "MODEL_UNAVAILABLE") {
      this.logger.error(event);
    } else {
      this.logger.warn(event);
    }
  }
}

export function publicAiError(failure: AiFailure): WayTogetherError {
  switch (failure) {
    case "budget_exceeded":
      return new WayTogetherError(429, "BUDGET_EXCEEDED", "The assistant reached its limit for this request. Try a narrower request.");
    case "model_unavailable":
    case "unauthorized":
      return new WayTogetherError(503, "MODEL_UNAVAILABLE", "The assistant model is unavailable. Try again later.");
    case "provider_unavailable":
      return new WayTogetherError(503, "PROVIDER_UNAVAILABLE", "The assistant provider did not respond. Try again later.");
    case "byok_rejected":
    case "validation":
    case "bad_response":
      return new WayTogetherError(500, "INTERNAL_ERROR", "Something went wrong. Try again.");
  }
}
