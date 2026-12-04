// Signs the short-lived place candidate token that POST /places accepts; used by geocode results and verified AI place proposals.
import { signPayload } from "../common/signed-payload";
import type { GeocodeResult } from "../providers/base";

export const PLACE_PROVIDER_NAME = "nominatim";
export const CANDIDATE_TTL_SECONDS = 15 * 60;

export function signPlaceCandidate(result: GeocodeResult, secret: string, nowMs: number = Date.now()): string {
  return signPayload(
    {
      provider: PLACE_PROVIDER_NAME,
      providerPlaceId: result.providerPlaceId,
      name: result.name,
      formatted: result.formatted,
      countryCode: result.countryCode,
      latitude: result.latitude,
      longitude: result.longitude,
      exp: Math.floor(nowMs / 1000) + CANDIDATE_TTL_SECONDS,
    },
    secret,
  );
}
