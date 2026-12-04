// Ranks public maps for a signed-in user's interests: builds candidates from the discover data and maps the AI ranking to public map views.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { clip, dominantCountry, toAiInterests, InterestsInput } from "./ai-assist-mapping";
import { DATABASE, Database } from "../db/database";
import type { AiDiscoverCandidate } from "../providers/ai-service.contract";
import { AI_SERVICE, AiService } from "../providers/ai-service";
import { AiRunsService } from "./ai-runs.service";
import { mapView, MapRow } from "./records";

const MAX_CANDIDATES = 100;
const MAX_STOP_NAMES = 50;

interface CandidateStopRow {
  map_id: string;
  label: string | null;
  place_name: string | null;
  place_address: unknown;
}

interface Candidate {
  row: MapRow;
  summary: AiDiscoverCandidate;
}

export interface DiscoverAssistBody {
  interests?: InterestsInput;
}

@Injectable()
export class DiscoverAssistService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(AI_SERVICE) private readonly ai: AiService,
    private readonly runs: AiRunsService,
  ) {}

  async run(caller: Caller, body: DiscoverAssistBody): Promise<{ results: Record<string, unknown>[]; usage: Record<string, unknown> }> {
    const account = await this.runs.requireAccountHolder(caller);
    const interests = toAiInterests(body.interests ?? {});
    const candidates = await this.candidates();

    const result = await this.runs.run({
      account,
      kind: "discover_assist",
      mapId: null,
      invoke: (requestId) =>
        this.ai.runDiscoverAssist(requestId, {
          requestId,
          interests,
          candidates: candidates.map((candidate) => candidate.summary),
        }),
    });

    const rowsById = new Map<string, MapRow>(candidates.map((candidate): [string, MapRow] => [candidate.summary.mapId, candidate.row]));
    const best = new Map<string, { row: MapRow; score: number; reason: string }>();
    for (const item of result.results) {
      const row = rowsById.get(item.mapId);
      if (row === undefined) {
        continue;
      }
      const score = Math.min(1, Math.max(0, item.score));
      const current = best.get(item.mapId);
      if (current === undefined || score > current.score) {
        best.set(item.mapId, { row, score, reason: clip(item.reason, 500) });
      }
    }
    const results = [...best.values()]
      .sort((a, b) => b.score - a.score)
      .map((ranked) => ({
        map: mapView(ranked.row, null, this.config.defaultQuotaBytes, null),
        score: ranked.score,
        reason: ranked.reason,
      }));
    return {
      results,
      usage: { toolCalls: result.usage.toolCalls, webSearches: result.usage.webSearches, keySource: result.usage.keySource },
    };
  }

  private async candidates(): Promise<Candidate[]> {
    const rows = await this.db.all<MapRow>(
      `SELECT * FROM maps WHERE deleted_at IS NULL AND visibility = 'public' AND showcased_at IS NOT NULL
       ORDER BY created_at, id LIMIT ${String(MAX_CANDIDATES)}`,
    );
    if (rows.length === 0) {
      return [];
    }
    const placeholders = rows.map((_, index) => `$${String(index + 1)}`).join(", ");
    const stops = await this.db.all<CandidateStopRow>(
      `SELECT s.map_id, s.label, p.name AS place_name, p.address AS place_address
       FROM stops s LEFT JOIN places p ON p.id = s.place_id
       WHERE s.map_id IN (${placeholders})
       ORDER BY s.map_id, s.created_at, s.id`,
      rows.map((row) => row.id),
    );
    const stopsByMap = new Map<string, CandidateStopRow[]>();
    for (const stop of stops) {
      const list = stopsByMap.get(stop.map_id) ?? [];
      list.push(stop);
      stopsByMap.set(stop.map_id, list);
    }
    return rows.map((row) => {
      const mapStops = stopsByMap.get(row.id) ?? [];
      return {
        row,
        summary: {
          mapId: row.id,
          title: clip(row.name, 200),
          description: null,
          countryCode: dominantCountry(mapStops.map((stop) => stop.place_address)),
          stopNames: mapStops
            .map((stop) => (stop.place_name ?? stop.label ?? "").trim())
            .filter((name) => name.length > 0)
            .slice(0, MAX_STOP_NAMES)
            .map((name) => clip(name, 200)),
          tags: [],
        },
      };
    });
  }
}
