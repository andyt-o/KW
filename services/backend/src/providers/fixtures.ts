// Offline geocoder and router fixtures, bound by providers.module.ts only when NODE_ENV=test so tests never call Nominatim or OSRM.
import { createHash } from "node:crypto";
import type { GeocodeQuery, GeocodeResult, Geocoder, RouteProfile, RouteResult, Router } from "./base";

export const FIXTURE_PROVIDER = "fixture";

const LISBON_CENTER = { latitude: 38.7223, longitude: -9.1393 };
const UNKNOWN_SPREAD_DEGREES = 0.1;
const EARTH_RADIUS_METERS = 6_371_008.8;
const SPEED_METERS_PER_SECOND: Record<RouteProfile, number> = { walk: 1.4, vehicle: 13.9 };

interface FixturePlace {
  name: string;
  countryCode: string;
  latitude: number;
  longitude: number;
}

const FIXED_PLACES = new Map<string, FixturePlace>([
  ["lisbon", { name: "Lisbon", countryCode: "PT", latitude: 38.7223, longitude: -9.1393 }],
  ["belem tower", { name: "Belém Tower", countryCode: "PT", latitude: 38.6916, longitude: -9.216 }],
  ["alfama", { name: "Alfama", countryCode: "PT", latitude: 38.7113, longitude: -9.129 }],
  ["sintra", { name: "Sintra", countryCode: "PT", latitude: 38.7969, longitude: -9.3907 }],
]);

export class FixtureGeocoder implements Geocoder {
  search(query: GeocodeQuery): Promise<GeocodeResult[]> {
    const key = normalizeQuery(query.q);
    const place = FIXED_PLACES.get(key);
    if (place) {
      return Promise.resolve([
        {
          providerPlaceId: `${FIXTURE_PROVIDER}:${key.replace(/ /g, "-")}`,
          name: place.name,
          formatted: `${place.name}, Portugal`,
          countryCode: place.countryCode,
          latitude: place.latitude,
          longitude: place.longitude,
        },
      ]);
    }
    return Promise.resolve([unknownQueryResult(key, query.q.trim())]);
  }
}

export class FixtureRouter implements Router {
  readonly provider = FIXTURE_PROVIDER;

  route(profile: RouteProfile, from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): Promise<RouteResult> {
    const distanceMeters = Math.round(haversineMeters(from, to));
    const durationSeconds = Math.round(distanceMeters / SPEED_METERS_PER_SECOND[profile]);
    return Promise.resolve({
      durationSeconds,
      distanceMeters,
      geometry: {
        type: "LineString",
        coordinates: [
          [from.longitude, from.latitude],
          [to.longitude, to.latitude],
        ],
      },
    });
  }
}

function normalizeQuery(q: string): string {
  return q
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function unknownQueryResult(key: string, name: string): GeocodeResult {
  const digest = createHash("sha256").update(key).digest();
  const latitudeUnit = digest.readUInt32BE(0) / 0xffffffff;
  const longitudeUnit = digest.readUInt32BE(4) / 0xffffffff;
  return {
    providerPlaceId: `${FIXTURE_PROVIDER}:${digest.subarray(0, 8).toString("hex")}`,
    name,
    formatted: `${name}, Lisbon, Portugal`,
    countryCode: "PT",
    latitude: roundCoordinate(LISBON_CENTER.latitude + (latitudeUnit - 0.5) * 2 * UNKNOWN_SPREAD_DEGREES),
    longitude: roundCoordinate(LISBON_CENTER.longitude + (longitudeUnit - 0.5) * 2 * UNKNOWN_SPREAD_DEGREES),
  };
}

function roundCoordinate(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function haversineMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.latitude)) * Math.cos(toRadians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
