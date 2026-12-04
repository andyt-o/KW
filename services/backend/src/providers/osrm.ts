// OSRM router adapter for the vehicle and foot profiles; other transport modes are not offered by this provider.
import { errors } from "../common/errors";
import type { RouteProfile, Router, RouteResult } from "./base";

const REQUEST_TIMEOUT_MS = 10000;
const OSRM_PROFILES: Record<RouteProfile, string> = { vehicle: "car", walk: "foot" };

interface OsrmResponse {
  code: string;
  routes?: { duration: number; distance: number; geometry: { type: "LineString"; coordinates: [number, number][] } }[];
}

export class OsrmRouter implements Router {
  readonly provider = "osrm";

  constructor(private readonly baseUrl: string) {}

  async route(
    profile: RouteProfile,
    from: { latitude: number; longitude: number },
    to: { latitude: number; longitude: number },
  ): Promise<RouteResult> {
    const path = `/route/v1/${OSRM_PROFILES[profile]}/${String(from.longitude)},${String(from.latitude)};${String(to.longitude)},${String(to.latitude)}`;
    const url = new URL(path, this.baseUrl);
    url.searchParams.set("overview", "full");
    url.searchParams.set("geometries", "geojson");
    let response: Response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw errors.providerUnavailable();
    }
    if (!response.ok) {
      throw errors.providerUnavailable();
    }
    const body = (await response.json()) as OsrmResponse;
    const route = body.routes?.[0];
    if (body.code !== "Ok" || !route) {
      throw errors.providerUnavailable();
    }
    return {
      durationSeconds: Math.round(route.duration),
      distanceMeters: Math.round(route.distance),
      geometry: route.geometry,
    };
  }
}
