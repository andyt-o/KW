// Plan content: stops, places, geocoding candidates, promotions, route options, and map styles.
import { Inject, Injectable } from "@nestjs/common";
import { Caller } from "../auth/access";
import { APP_CONFIG } from "../config/config.module";
import { AppConfig } from "../config/config";
import { listMapStyles as selectMapStyles } from "../config/map-styles";
import { buildTestMapStyle, TestMapStyle } from "../config/test-map-style";
import { errors } from "../common/errors";
import { newId } from "../common/ids";
import { decodeOffset, Page, pageFrom } from "../common/pagination";
import { RateLimiter } from "../common/rate-limit";
import { verifyPayload } from "../common/signed-payload";
import { nowIso } from "../common/time";
import { DATABASE, Database } from "../db/database";
import { GEOCODER, Geocoder, GeocodeResult, RouteProfile, ROUTER, Router, RouteResult } from "../providers/base";
import { recordAudit } from "./audit";
import { MapAccessService } from "./map-access.service";
import { PageQuery } from "./maps.service";
import { signPlaceCandidate } from "./place-candidate";
import { moveToTrash, ownerPlanTier } from "./trash";

export type RouteMode = "walk" | "vehicle" | "bus" | "train" | "plane";

export interface StopInput {
  placeId?: string | null;
  label?: string | null;
  scheduledAt?: string | null;
  timezone?: string | null;
  section?: string | null;
}

export interface RouteOptionsInput {
  fromStopId: string;
  toStopId: string;
  modes: RouteMode[];
}

interface StopRow {
  id: string;
  map_id: string;
  place_id: string | null;
  label: string | null;
  scheduled_at: string | null;
  timezone: string | null;
  section: string | null;
  created_at: string;
  place_name: string | null;
  place_address: unknown;
  place_latitude: number | null;
  place_longitude: number | null;
}

interface PlaceRow {
  id: string;
  name: string;
  address: unknown;
  latitude: number;
  longitude: number;
}

interface PromotionRow {
  id: string;
  place_id: string;
  title: string;
  url: string | null;
  valid_from: string | null;
  valid_to: string | null;
  source_type: string;
  source_ref: string | null;
}

interface RouteOptionRow {
  id: string;
  map_id: string;
  from_stop_id: string;
  to_stop_id: string;
  mode: RouteMode;
  duration_s: number | null;
  distance_m: number | null;
  is_preferred: boolean | number;
  fetched_at: string;
  geometry_json: string | null;
}

type CandidatePayload = {
  provider: string;
  providerPlaceId: string;
  name: string;
  formatted: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
  exp: number;
};

const GEOCODE_WINDOW_MS = 60_000;
const MODE_PROFILES: Partial<Record<RouteMode, RouteProfile>> = { walk: "walk", vehicle: "vehicle" };
const NO_ESTIMATE_PROVIDER = "none";

@Injectable()
export class PlanService {
  private readonly limiter = new RateLimiter();

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(GEOCODER) private readonly geocoder: Geocoder,
    @Inject(ROUTER) private readonly router: Router,
    private readonly access: MapAccessService,
  ) {}

  async listStops(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canView");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<StopRow>(
      `SELECT s.id, s.map_id, s.place_id, s.label, s.scheduled_at, s.timezone, s.section, s.created_at,
              p.name AS place_name, p.address AS place_address,
              ${this.latitudeSql()} AS place_latitude, ${this.longitudeSql()} AS place_longitude
       FROM stops s LEFT JOIN places p ON p.id = s.place_id
       WHERE s.map_id = $1
       ORDER BY (s.scheduled_at IS NULL), s.scheduled_at, s.created_at, s.id
       LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map(stopView), nextCursor: page.nextCursor };
  }

  async createStop(caller: Caller, mapId: string, input: StopInput): Promise<Record<string, unknown>> {
    await this.access.authorize(caller, mapId, "canEditStops");
    const label = input.label ?? null;
    if (input.placeId === undefined || input.placeId === null) {
      if (label === null || label.trim() === "") {
        throw errors.validation("A stop needs a place or a label.");
      }
    }
    if (input.placeId) {
      await this.assertPlaceExists(input.placeId);
    }
    const id = newId();
    await this.db.run(
      `INSERT INTO stops (id, map_id, place_id, label, scheduled_at, timezone, section, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        id,
        mapId,
        input.placeId ?? null,
        label,
        normalizeInstant(input.scheduledAt),
        input.timezone ?? null,
        input.section ?? null,
        nowIso(),
      ],
    );
    return this.stopById(mapId, id);
  }

  async updateStop(caller: Caller, mapId: string, stopId: string, patch: StopInput): Promise<Record<string, unknown>> {
    await this.access.authorize(caller, mapId, "canEditStops");
    const current = await this.stopRow(mapId, stopId);
    const next = {
      placeId: "placeId" in patch ? patch.placeId ?? null : current.place_id,
      label: "label" in patch ? patch.label ?? null : current.label,
    };
    if (next.placeId === null && (next.label === null || next.label.trim() === "")) {
      throw errors.validation("A stop needs a place or a label.");
    }
    if (next.placeId) {
      await this.assertPlaceExists(next.placeId);
    }
    const assignments: string[] = [];
    const values: (string | null)[] = [];
    const set = (column: string, value: string | null): void => {
      values.push(value);
      assignments.push(`${column} = $${String(values.length)}`);
    };
    set("place_id", next.placeId);
    set("label", next.label);
    if ("scheduledAt" in patch) {
      set("scheduled_at", normalizeInstant(patch.scheduledAt));
    }
    if ("timezone" in patch) {
      set("timezone", patch.timezone ?? null);
    }
    if ("section" in patch) {
      set("section", patch.section ?? null);
    }
    values.push(stopId, mapId);
    await this.db.run(
      `UPDATE stops SET ${assignments.join(", ")} WHERE id = $${String(values.length - 1)} AND map_id = $${String(values.length)}`,
      values,
    );
    return this.stopById(mapId, stopId);
  }

  async deleteStop(caller: Caller, mapId: string, stopId: string): Promise<void> {
    const access = await this.access.authorize(caller, mapId, "canEditStops");
    const stop = await this.stopRow(mapId, stopId);
    await this.db.transaction(async (tx) => {
      const routes = await tx.all<RouteOptionRow>(
        "SELECT * FROM route_options WHERE map_id = $1 AND (from_stop_id = $2 OR to_stop_id = $2)",
        [mapId, stopId],
      );
      const tier = await ownerPlanTier(tx, mapId);
      await moveToTrash(tx, mapId, "stop", stopId, { stop: stopPayload(stop), routeOptions: routes }, tier);
      await tx.run("DELETE FROM stops WHERE id = $1 AND map_id = $2", [stopId, mapId]);
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "stop.deleted",
        targetType: "stop",
        targetId: stopId,
      });
    });
  }

  async geocode(userId: string, q: string, lang: string | undefined, biasLat?: number, biasLng?: number): Promise<{ results: Record<string, unknown>[] }> {
    const retry = this.limiter.check(`geocode:${userId}`, this.config.rateLimitGeocodePerMinute, GEOCODE_WINDOW_MS);
    if (retry !== null) {
      throw errors.rateLimited(retry);
    }
    const results = await this.geocoder.search({
      q,
      lang,
      biasLat: biasLat === undefined ? undefined : roundCoordinate(biasLat),
      biasLng: biasLng === undefined ? undefined : roundCoordinate(biasLng),
    });
    return { results: results.map((result) => this.candidateView(result)) };
  }

  async createPlace(candidateToken: string): Promise<{ place: Record<string, unknown>; created: boolean }> {
    const payload = verifyPayload(candidateToken, this.config.appSecret);
    const candidate = toCandidate(payload);
    if (!candidate || candidate.exp * 1000 <= Date.now()) {
      throw errors.validation("The place candidate is invalid or has expired. Search again.");
    }
    const existing = await this.placeByProviderId(candidate.provider, candidate.providerPlaceId);
    if (existing) {
      return { place: placeView(existing), created: false };
    }
    const id = newId();
    await this.insertPlace(id, candidate);
    const place = await this.placeById(id);
    return { place: placeView(place), created: true };
  }

  async listPromotions(placeId: string, query: PageQuery & { activeOnly: boolean }): Promise<Page<Record<string, unknown>>> {
    const place = await this.db.one<{ id: string }>("SELECT id FROM places WHERE id = $1", [placeId]);
    if (!place) {
      throw errors.notFound("The place was not found.");
    }
    const offset = decodeOffset(query.cursor);
    const rows = query.activeOnly
      ? await this.db.all<PromotionRow>(
          `SELECT * FROM promotions
           WHERE place_id = $1
             AND (valid_from IS NULL OR valid_from <= $2)
             AND (valid_to IS NULL OR valid_to >= $3)
           ORDER BY id LIMIT $4 OFFSET $5`,
          [placeId, nowIso(), nowIso(), query.limit + 1, offset],
        )
      : await this.db.all<PromotionRow>(
          `SELECT * FROM promotions WHERE place_id = $1 ORDER BY id LIMIT $2 OFFSET $3`,
          [placeId, query.limit + 1, offset],
        );
    const page = pageFrom(rows, query.limit, offset);
    return {
      items: page.items.map((row) => ({
        id: row.id,
        placeId: row.place_id,
        title: row.title,
        url: row.url,
        validFrom: row.valid_from,
        validTo: row.valid_to,
        source: { type: row.source_type, reference: row.source_ref },
      })),
      nextCursor: page.nextCursor,
    };
  }

  async listRouteOptions(caller: Caller, mapId: string, query: PageQuery): Promise<Page<Record<string, unknown>>> {
    await this.access.authorize(caller, mapId, "canView");
    const offset = decodeOffset(query.cursor);
    const rows = await this.db.all<RouteOptionRow>(
      `SELECT id, map_id, from_stop_id, to_stop_id, mode, duration_s, distance_m, is_preferred, fetched_at, geometry_json
       FROM route_options WHERE map_id = $1 ORDER BY fetched_at, id LIMIT $2 OFFSET $3`,
      [mapId, query.limit + 1, offset],
    );
    const page = pageFrom(rows, query.limit, offset);
    return { items: page.items.map((row) => routeView(row, parseStoredGeometry(row.geometry_json))), nextCursor: page.nextCursor };
  }

  async createRouteOptions(caller: Caller, mapId: string, input: RouteOptionsInput): Promise<{ items: Record<string, unknown>[] }> {
    const access = await this.access.authorize(caller, mapId, "canEditRoutes");
    if (input.fromStopId === input.toStopId) {
      throw errors.validation("A route needs two different stops.");
    }
    const from = await this.coordinatesOf(mapId, input.fromStopId);
    const to = await this.coordinatesOf(mapId, input.toStopId);
    const computed: { mode: RouteMode; result: RouteResult | null }[] = [];
    for (const mode of input.modes) {
      const profile = MODE_PROFILES[mode];
      computed.push({ mode, result: profile ? await this.router.route(profile, from, to) : null });
    }
    const fetchedAt = nowIso();
    const items = await this.db.transaction(async (tx) => {
      const created: Record<string, unknown>[] = [];
      for (const { mode, result } of computed) {
        await tx.run(
          "DELETE FROM route_options WHERE map_id = $1 AND from_stop_id = $2 AND to_stop_id = $3 AND mode = $4",
          [mapId, input.fromStopId, input.toStopId, mode],
        );
        const id = newId();
        const duration = result?.durationSeconds ?? null;
        const distance = result?.distanceMeters ?? null;
        const provider = result ? this.router.provider : NO_ESTIMATE_PROVIDER;
        const geometry = result?.geometry ?? null;
        const geometryJson = geometry === null ? null : JSON.stringify(geometry);
        await tx.run(
          `INSERT INTO route_options (id, map_id, from_stop_id, to_stop_id, mode, duration_s, distance_m, provider, fetched_at, is_preferred, geometry_json)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [id, mapId, input.fromStopId, input.toStopId, mode, duration, distance, provider, fetchedAt, false, geometryJson],
        );
        created.push(
          routeView(
            {
              id,
              map_id: mapId,
              from_stop_id: input.fromStopId,
              to_stop_id: input.toStopId,
              mode,
              duration_s: duration,
              distance_m: distance,
              is_preferred: false,
              fetched_at: fetchedAt,
              geometry_json: geometryJson,
            },
            geometry,
          ),
        );
      }
      await recordAudit(tx, {
        mapId,
        actorUserId: access.userId,
        actorLabel: null,
        action: "route_options.created",
        targetType: "stop",
        targetId: input.fromStopId,
        detail: { modes: input.modes },
      });
      return created;
    });
    return { items };
  }

  async setPreferredRoute(caller: Caller, mapId: string, routeOptionId: string, isPreferred: boolean): Promise<Record<string, unknown>> {
    await this.access.authorize(caller, mapId, "canEditRoutes");
    const row = await this.db.one<RouteOptionRow>("SELECT * FROM route_options WHERE id = $1 AND map_id = $2", [
      routeOptionId,
      mapId,
    ]);
    if (!row) {
      throw errors.notFound("The route option was not found.");
    }
    await this.db.transaction(async (tx) => {
      if (isPreferred) {
        await tx.run(
          `UPDATE route_options SET is_preferred = $1
           WHERE map_id = $2 AND from_stop_id = $3 AND to_stop_id = $4 AND id <> $5`,
          [false, mapId, row.from_stop_id, row.to_stop_id, routeOptionId],
        );
      }
      await tx.run("UPDATE route_options SET is_preferred = $1 WHERE id = $2", [isPreferred, routeOptionId]);
    });
    return routeView({ ...row, is_preferred: isPreferred }, null);
  }

  listMapStyles(): { items: { id: string; name: string; styleUrl: string }[] } {
    return { items: selectMapStyles(this.config).map((style) => ({ id: style.id, name: style.name, styleUrl: style.styleUrl })) };
  }

  testMapStyle(): TestMapStyle {
    if (this.config.nodeEnv !== "test") {
      throw errors.notFound("The map style was not found.");
    }
    return buildTestMapStyle();
  }

  private latitudeSql(): string {
    return this.db.dialect === "postgres" ? "ST_Y(p.location::geometry)" : "p.latitude";
  }

  private longitudeSql(): string {
    return this.db.dialect === "postgres" ? "ST_X(p.location::geometry)" : "p.longitude";
  }

  private async stopRow(mapId: string, stopId: string): Promise<StopRow> {
    const row = await this.db.one<StopRow>(
      `SELECT s.id, s.map_id, s.place_id, s.label, s.scheduled_at, s.timezone, s.section, s.created_at,
              p.name AS place_name, p.address AS place_address,
              ${this.latitudeSql()} AS place_latitude, ${this.longitudeSql()} AS place_longitude
       FROM stops s LEFT JOIN places p ON p.id = s.place_id
       WHERE s.id = $1 AND s.map_id = $2`,
      [stopId, mapId],
    );
    if (!row) {
      throw errors.notFound("The stop was not found.");
    }
    return row;
  }

  private async stopById(mapId: string, stopId: string): Promise<Record<string, unknown>> {
    return stopView(await this.stopRow(mapId, stopId));
  }

  private async assertPlaceExists(placeId: string): Promise<void> {
    const row = await this.db.one<{ id: string }>("SELECT id FROM places WHERE id = $1", [placeId]);
    if (!row) {
      throw errors.validation("The place does not exist. Add it with a geocode candidate first.");
    }
  }

  private async coordinatesOf(mapId: string, stopId: string): Promise<{ latitude: number; longitude: number }> {
    const stop = await this.db.one<{ place_latitude: number | null; place_longitude: number | null }>(
      `SELECT ${this.latitudeSql()} AS place_latitude, ${this.longitudeSql()} AS place_longitude
       FROM stops s JOIN places p ON p.id = s.place_id WHERE s.id = $1 AND s.map_id = $2`,
      [stopId, mapId],
    );
    if (!stop) {
      throw errors.validation("Each route needs a stop on this map that has a place.");
    }
    if (stop.place_latitude === null || stop.place_longitude === null) {
      throw errors.validation("The stop's place has no coordinates.");
    }
    return { latitude: stop.place_latitude, longitude: stop.place_longitude };
  }

  private async placeByProviderId(provider: string, providerPlaceId: string): Promise<PlaceRow | undefined> {
    return this.db.one<PlaceRow>(
      `SELECT id, name, address, ${this.latitudeSql()} AS latitude, ${this.longitudeSql()} AS longitude
       FROM places p WHERE p.provider = $1 AND p.provider_place_id = $2`,
      [provider, providerPlaceId],
    );
  }

  private async placeById(id: string): Promise<PlaceRow> {
    const row = await this.db.one<PlaceRow>(
      `SELECT id, name, address, ${this.latitudeSql()} AS latitude, ${this.longitudeSql()} AS longitude
       FROM places p WHERE p.id = $1`,
      [id],
    );
    if (!row) {
      throw errors.notFound("The place was not found.");
    }
    return row;
  }

  private async insertPlace(id: string, candidate: CandidatePayload): Promise<void> {
    const address = JSON.stringify({ formatted: candidate.formatted, countryCode: candidate.countryCode });
    const fetchedAt = nowIso();
    if (this.db.dialect === "postgres") {
      await this.db.run(
        `INSERT INTO places (id, provider, provider_place_id, name, address, location, fetched_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, ST_SetSRID(ST_MakePoint($7, $6), 4326)::geography, $8)`,
        [id, candidate.provider, candidate.providerPlaceId, candidate.name, address, candidate.latitude, candidate.longitude, fetchedAt],
      );
      return;
    }
    await this.db.run(
      `INSERT INTO places (id, provider, provider_place_id, name, address, latitude, longitude, fetched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, candidate.provider, candidate.providerPlaceId, candidate.name, address, candidate.latitude, candidate.longitude, fetchedAt],
    );
  }

  private candidateView(result: GeocodeResult): Record<string, unknown> {
    return {
      candidateToken: signPlaceCandidate(result, this.config.appSecret),
      name: result.name,
      address: { formatted: result.formatted, countryCode: result.countryCode },
      latitude: result.latitude,
      longitude: result.longitude,
    };
  }
}

function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeInstant(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw errors.validation("The date and time is not valid.");
  }
  return date.toISOString();
}

function toCandidate(payload: Record<string, unknown> | null): CandidatePayload | null {
  if (!payload) {
    return null;
  }
  const { provider, providerPlaceId, name, formatted, countryCode, latitude, longitude, exp } = payload;
  if (
    typeof provider !== "string" ||
    typeof providerPlaceId !== "string" ||
    typeof name !== "string" ||
    typeof formatted !== "string" ||
    (countryCode !== null && typeof countryCode !== "string") ||
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    typeof exp !== "number"
  ) {
    return null;
  }
  return { provider, providerPlaceId, name, formatted, countryCode, latitude, longitude, exp };
}

function addressView(value: unknown): { formatted: string; countryCode: string | null } {
  const parsed: unknown = typeof value === "string" ? JSON.parse(value) : value;
  if (typeof parsed !== "object" || parsed === null) {
    return { formatted: "", countryCode: null };
  }
  const record = parsed as Record<string, unknown>;
  return {
    formatted: typeof record.formatted === "string" ? record.formatted : "",
    countryCode: typeof record.countryCode === "string" ? record.countryCode : null,
  };
}

function placeView(row: PlaceRow): Record<string, unknown> {
  return {
    id: row.id,
    name: row.name,
    address: addressView(row.address),
    latitude: row.latitude,
    longitude: row.longitude,
  };
}

function stopView(row: StopRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    place:
      row.place_id && row.place_latitude !== null && row.place_longitude !== null
        ? {
            id: row.place_id,
            name: row.place_name ?? "",
            address: addressView(row.place_address),
            latitude: row.place_latitude,
            longitude: row.place_longitude,
          }
        : null,
    label: row.label,
    scheduledAt: row.scheduled_at,
    timezone: row.timezone,
    section: row.section,
    createdAt: row.created_at,
  };
}

function stopPayload(row: StopRow): Record<string, unknown> {
  return {
    id: row.id,
    mapId: row.map_id,
    placeId: row.place_id,
    label: row.label,
    scheduledAt: row.scheduled_at,
    timezone: row.timezone,
    section: row.section,
    createdAt: row.created_at,
  };
}

function parseStoredGeometry(value: string | null): RouteResult["geometry"] | null {
  if (value === null) {
    return null;
  }
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== "object" || parsed === null || (parsed as { type?: unknown }).type !== "LineString") {
    throw new Error("Stored route geometry is not a LineString.");
  }
  return parsed as RouteResult["geometry"];
}

function routeView(row: RouteOptionRow, geometry: RouteResult["geometry"] | null): Record<string, unknown> {
  const hasEstimate = row.duration_s !== null;
  return {
    id: row.id,
    mapId: row.map_id,
    fromStopId: row.from_stop_id,
    toStopId: row.to_stop_id,
    mode: row.mode,
    status: hasEstimate ? "ok" : "no_estimate",
    durationSeconds: row.duration_s,
    distanceMeters: row.distance_m,
    isPreferred: row.is_preferred === true || row.is_preferred === 1,
    geometry: hasEstimate ? geometry : null,
    fetchedAt: row.fetched_at,
  };
}
