// Provider ports for geocoding and routing, plus the injection tokens the backend uses to reach them.
export const GEOCODER = "GEOCODER";
export const ROUTER = "ROUTER";

export interface GeocodeQuery {
  q: string;
  lang?: string;
  biasLat?: number;
  biasLng?: number;
}

export interface GeocodeResult {
  providerPlaceId: string;
  name: string;
  formatted: string;
  countryCode: string | null;
  latitude: number;
  longitude: number;
}

export interface Geocoder {
  search(query: GeocodeQuery): Promise<GeocodeResult[]>;
}

export type RouteProfile = "vehicle" | "walk";

export interface RouteResult {
  durationSeconds: number;
  distanceMeters: number;
  geometry: { type: "LineString"; coordinates: [number, number][] };
}

export interface Router {
  readonly provider: string;
  route(profile: RouteProfile, from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }): Promise<RouteResult>;
}
