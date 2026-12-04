---
name: map-provider-adapter
description: Add or change a map provider adapter (geocoding, reverse geocoding, routing, tiles) in services/backend/src/providers. Use when integrating an external mapping API such as Nominatim, OSRM, MapTiler, Geoapify, Vietmap, or Mapbox.
---

# Map Provider Adapter

## Authority

- `docs/api_list.md` lists each provider, its free tier, account requirement, and regional restrictions. Route by region there: `VN` uses Vietmap, all other regions use Mapbox, MapTiler, Geoapify, or OSM.
- `docs/map-provider-keys.md` lists the environment variable name and where each key may run.
- `.kiro/specs/waytogether-trip-planner/requirements.md` section 6 defines what clients may receive.

## When to use

Connecting a new provider, switching providers for a region, or adding a fallback.

## Steps

1. **Check the provider entry.** Read its row in `docs/api_list.md`. Stop and ask the architect if the provider is restricted for the target region or needs an unapproved billing account.
2. **Define a port.** In `src/providers/base.ts`, define or reuse a TypeScript interface such as `Geocoder`, `ReverseGeocoder`, or `Router`. Clients never see provider types.
3. **Implement the adapter.** Create `src/providers/<provider>.ts`. Use `fetch` with an `AbortSignal.timeout` and bounded retries.
4. **Normalize results.** Convert provider responses into WayTogether domain models from `packages/contracts/`. Strip provider-specific fields the contract does not define.
5. **Select by region.** Add the selection rule in `src/providers/registry.ts`, with an open-source fallback when the commercial provider is unavailable.
6. **Configure secrets.** Read the key through `@nestjs/config`. Keep the variable name in `.env.example` with an empty value.
7. **Handle limits.** Respect rate limits, count provider calls against the requesting user (requirements 10.4), and cache only where the provider's terms allow it. Log the provider name, never the key or raw user coordinates tied to an identity.
8. **Check.** Call the adapter from an integration test against the real provider in a staging key, and confirm a provider failure returns a WayTogether error, not a raw traceback.

## Checks

- The adapter's public interface has no provider types.
- Timeouts and error mapping are explicit. A provider failure returns a WayTogether error.
- Provider keys stay in the backend; none is returned to a client except the browser-safe token the requirements allow.
- The provider's terms for caching and storage are noted in the module docstring.
