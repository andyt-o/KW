// Runs the map-scoped AI assist: permission check, map context from the database, place verification, and public suggestion views.
import { Inject, Injectable, Logger } from "@nestjs/common";
import { Caller } from "../auth/access";
import { AppConfig } from "../config/config";
import { APP_CONFIG } from "../config/config.module";
import { clip, dominantCountry, httpsUrl, IntentInput, publicUsage, round3, sourcesView, stopFor, toAiIntent } from "./ai-assist-mapping";
import { DATABASE, Database } from "../db/database";
import { GEOCODER, Geocoder, GeocodeResult } from "../providers/base";
import type { AiMapContext, AiPlaceProposal, AiPromotion, AiStop, AiTransport } from "../providers/ai-service.contract";
import { AI_SERVICE, AiService } from "../providers/ai-service";
import { MapAccessService } from "./map-access.service";
import { AiRunsService } from "./ai-runs.service";
import { signPlaceCandidate } from "./place-candidate";
import type { MapRow } from "./records";

const MAX_STOPS = 50;
const MAX_PROPOSALS = 20;
const MAX_PLACE_LOOKUPS = 5;

interface StopContextRow {
  place_name: string | null;
  place_address: unknown;
  scheduled_at: string | null;
  timezone: string | null;
  latitude: number;
  longitude: number;
}

interface AddressRow {
  place_address: unknown;
}

@Injectable()
export class MapAssistService {
  private readonly logger = new Logger("AiAssist");

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
    @Inject(AI_SERVICE) private readonly ai: AiService,
    private readonly access: MapAccessService,
    private readonly runs: AiRunsService,
  ) {}

  async run(caller: Caller, mapId: string, body: { intent: IntentInput }): Promise<Record<string, unknown>> {
    const account = await this.runs.requireAccountHolder(caller);
    const access = await this.access.authorize(caller, mapId, "canEditStops", true);
    const intent = toAiIntent(body.intent);
    const context = await this.mapContext(access.map);

    const result = await this.runs.run({
      account,
      kind: "map_assist",
      mapId,
      invoke: (requestId) => this.ai.runMapAssist(requestId, { requestId, map: context, intent }),
    });
    const isPlaces = intent.kind === "suggest_places";
    const isPromotions = intent.kind === "find_promotions";
    return {
      proposals: isPlaces ? await this.verifiedProposals(result.proposals) : [],
      promotions: isPromotions ? result.promotions.slice(0, MAX_PROPOSALS).map(promotionView) : [],
      transport: !isPlaces && !isPromotions ? result.transport.slice(0, MAX_PROPOSALS).map(transportView) : [],
      usage: publicUsage(result.usage),
    };
  }

  private async mapContext(map: MapRow): Promise<AiMapContext> {
    const lat = this.latitudeSql();
    const lng = this.longitudeSql();
    const stops = await this.db.all<StopContextRow>(
      `SELECT p.name AS place_name, p.address AS place_address, s.scheduled_at, s.timezone,
              ${lat} AS latitude, ${lng} AS longitude
       FROM stops s JOIN places p ON p.id = s.place_id
       WHERE s.map_id = $1 AND ${lat} IS NOT NULL
       ORDER BY (s.scheduled_at IS NULL), s.scheduled_at, s.created_at, s.id
       LIMIT ${String(MAX_STOPS)}`,
      [map.id],
    );
    const addresses = await this.db.all<AddressRow>(
      "SELECT p.address AS place_address FROM stops s JOIN places p ON p.id = s.place_id WHERE s.map_id = $1",
      [map.id],
    );
    const stopContext: AiStop[] = [];
    for (const stop of stops) {
      if (stop.place_name !== null && stop.place_name.trim().length > 0) {
        stopContext.push(stopFor(stop.place_name.trim(), stop.latitude, stop.longitude, stop.scheduled_at, stop.timezone));
      }
    }
    return {
      mapId: map.id,
      title: clip(map.name, 200),
      countryCode: dominantCountry(addresses.map((row) => row.place_address)),
      stops: stopContext,
    };
  }

  private async verifiedProposals(proposals: AiPlaceProposal[]): Promise<Record<string, unknown>[]> {
    let lookups = 0;
    const views: Record<string, unknown>[] = [];
    for (const proposal of proposals.slice(0, MAX_PROPOSALS)) {
      const place = proposal.place;
      let match: GeocodeResult | null = null;
      if (proposal.verified && place.providerRef !== null && lookups < MAX_PLACE_LOOKUPS) {
        lookups += 1;
        match = await this.confirmPlace(place.name, place.address, place.providerRef);
      }
      views.push({
        kind: "add_stop",
        place: {
          name: clip(place.name, 200),
          address: place.address === null ? null : clip(place.address, 300),
          latitude: match ? match.latitude : round3(place.latitude),
          longitude: match ? match.longitude : round3(place.longitude),
          category: place.category === null ? null : clip(place.category, 60),
          candidateToken: match ? signPlaceCandidate(match, this.config.appSecret) : null,
        },
        rationale: clip(proposal.rationale, 500),
        verified: match !== null,
        sources: sourcesView(proposal.sources),
      });
    }
    return views;
  }

  private async confirmPlace(name: string, address: string | null, providerRef: string): Promise<GeocodeResult | null> {
    const query = [name, address].filter((part): part is string => part !== null && part.trim().length > 0).join(", ");
    try {
      const results = await this.geocoder.search({ q: query });
      return results.find((result) => result.providerPlaceId === providerRef) ?? null;
    } catch {
      this.logger.warn(JSON.stringify({ event: "ai_place_lookup_failed" }));
      return null;
    }
  }

  private latitudeSql(): string {
    return this.db.dialect === "postgres" ? "ST_Y(p.location::geometry)" : "p.latitude";
  }

  private longitudeSql(): string {
    return this.db.dialect === "postgres" ? "ST_X(p.location::geometry)" : "p.longitude";
  }
}

function promotionView(promotion: AiPromotion): Record<string, unknown> {
  return {
    title: clip(promotion.title, 200),
    url: httpsUrl(promotion.url),
    validFrom: promotion.validFrom,
    validTo: promotion.validTo,
    placeName: clip(promotion.placeName, 200),
    sourceType: promotion.sourceType,
    verified: false,
    sources: sourcesView(promotion.sources),
  };
}

function transportView(transport: AiTransport): Record<string, unknown> {
  return {
    mode: transport.mode,
    fromName: clip(transport.fromName, 200),
    toName: clip(transport.toName, 200),
    durationSeconds: transport.durationSeconds,
    distanceMeters: transport.distanceMeters,
    summary: clip(transport.summary, 500),
    verified: false,
    sources: sourcesView(transport.sources),
  };
}
