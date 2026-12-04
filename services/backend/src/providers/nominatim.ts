// Nominatim geocoder adapter with a shared queue that keeps requests at or below one per second.
import { errors } from "../common/errors";
import type { Geocoder, GeocodeQuery, GeocodeResult } from "./base";

const MIN_INTERVAL_MS = 1000;
const REQUEST_TIMEOUT_MS = 8000;

interface NominatimHit {
  place_id: number | string;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  address?: { country_code?: string };
}

export class NominatimGeocoder implements Geocoder {
  private tail: Promise<void> = Promise.resolve();
  private lastStart = 0;

  constructor(
    private readonly baseUrl: string,
    private readonly userAgent: string,
  ) {}

  search(query: GeocodeQuery): Promise<GeocodeResult[]> {
    const next = this.tail.then(() => this.request(query));
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async request(query: GeocodeQuery): Promise<GeocodeResult[]> {
    await this.waitForSlot();
    const url = new URL("/search", this.baseUrl);
    url.searchParams.set("format", "jsonv2");
    url.searchParams.set("addressdetails", "1");
    url.searchParams.set("limit", "8");
    url.searchParams.set("q", query.q);
    if (query.lang) {
      url.searchParams.set("accept-language", query.lang);
    }
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "User-Agent": this.userAgent, Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw errors.providerUnavailable();
    }
    if (!response.ok) {
      throw errors.providerUnavailable();
    }
    const hits: unknown = await response.json();
    if (!Array.isArray(hits)) {
      throw errors.providerUnavailable();
    }
    return (hits as NominatimHit[]).map(toResult).filter((item): item is GeocodeResult => item !== null);
  }

  private async waitForSlot(): Promise<void> {
    const wait = this.lastStart + MIN_INTERVAL_MS - Date.now();
    if (wait > 0) {
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
    this.lastStart = Date.now();
  }
}

function toResult(hit: NominatimHit): GeocodeResult | null {
  const latitude = Number(hit.lat);
  const longitude = Number(hit.lon);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }
  return {
    providerPlaceId: String(hit.place_id),
    name: hit.name && hit.name.length > 0 ? hit.name : hit.display_name.split(",")[0] ?? hit.display_name,
    formatted: hit.display_name,
    countryCode: hit.address?.country_code?.toUpperCase() ?? null,
    latitude,
    longitude,
  };
}
