# Mapping APIs in Use

APIs that Wayfinder has accounts or keys for. Keys are stored in `.env` and listed by variable name in `docs/map-provider-keys.md`. Quotas were read from each provider's console on the dates in `docs/map-provider-keys.md`, and they change, so check the console before relying on them.

## Open source (default)

* **OpenStreetMap, MapLibre, OSRM, Nominatim**
  * Quota: none for open source. Public endpoints are rate-limited.
  * Account required: no.
  * Key: none.
  * Use: default renderer (MapLibre GL JS) and fallback for geocoding and routing.
  * Notes: limited point-of-interest detail in some regions.

## Hosted providers

* **Mapbox**
  * Quota (monthly, card-free): 5,000 web map loads, 10,000 temporary geocoding, 10,000 Directions, 10,000 Matrix elements, 5,000 Search Box, 5,000 static images, 20,000 tile requests, 100 mobile users.
  * Account required: yes. Active.
  * Key: `MAPBOX_PUBLIC_TOKEN`. Public `pk.` token, browser-safe, still counts against the quota.
  * Notes: strong global vector tiles and routing. Commercial, not open source.

* **MapTiler**
  * Quota (monthly): 100,000 API requests, 5,000 map sessions, 1,000 search sessions, 2,000 3D sessions, 1 key, 5 GB storage.
  * Account required: yes. Active.
  * Key: `MAPTILER_API_KEY`.
  * Notes: OSM-based hosted tiles, geocoding, and routing. Keep calls on the backend unless browser use is decided.

* **Geoapify**
  * Quota: 3,000 credits per day (about 90,000 per month), 5 requests per second, soft limits.
  * Account required: yes. Active.
  * Key: `GEOAPIFY_API_KEY`.
  * Notes: OSM-based geocoding and routing. Keep calls on the backend.

* **Vietmap**
  * Quota: 60,000 transactions in one pool that does not refill. Daily caps: 200 per day for most APIs, 5,000 per day for Tile, and 100 per day for TSP, VRP, Matrix, Isochrone, and Place.
  * Account required: yes. Trial project, both keys active.
  * Keys: `VIETMAP_API_KEY` (default consumer) and `VIETMAP_TILE_KEY` (public tile consumer).
  * Notes: detailed ward and alley (*hẻm*) addressing and traffic data in Vietnam. Backend use only, per the Vietmap console. The 200-per-day cap is low for user-facing search, so cache results.

## Travel and location APIs

Backend use only.

* **Travelpayouts**
  * Quota: no numeric quota shown in the console. Program data may need program connections.
  * Key: `TRAVELPAYOUTS_TOKEN`.

* **OpenSky**
  * Quota: 4,000 credits per day (Standard).
  * Key: `OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET`.
  * Notes: access tokens expire after 30 minutes. Refresh them in memory and do not store them in the database.

* **Aviationstack**
  * Quota: 100 requests per month (Free).
  * Key: `AVIATIONSTACK_API_KEY`.

* **Foursquare**
  * Quota: sandbox account, no numeric call quota shown.
  * Key: `FOURSQUARE_API_KEY`.

No key needed, and no quota shown in our checks: adsb.lol, Open-Meteo, Frankfurter, countries.dev.

Not yet issued:

* **Ticketmaster**: if approved, 5,000 calls per day at 5 requests per second. Key: `TICKETMASTER_API_KEY`.
* **AirLabs**: waitlisted. Key: `AIRLABS_API_KEY`.
* **OpenTripMap**: if registered, 5,000 requests per day and 10 per second on Free. Key: `OPENTRIPMAP_API_KEY`.
* **HERE**: needs billing details. Key: `HERE_API_KEY`.
* **REST Countries**: decision pending.

## AI model provider

* **OpenRouter**
  * Quota: pay per token from account credit. Wayfinder's own key covers up to $1.00 per paid user per month (`docs/plans.md`).
  * Key: `OPENROUTER_API_KEY`. Used only by `services/ai`, through the backend. BYOK keys are per user and never go in `.env`.
  * Web search: enabled through the web plugin or the `:online` suffix. OpenRouter runs the search, using native search for Anthropic, OpenAI, and Perplexity models, and Exa for most others. Verify the current engine list before relying on it.

## Routing by region

Route each request by ISO 3166-1 alpha-2 country code:

* `VN`: Vietmap
* All other regions: Mapbox, MapTiler, Geoapify, or OSM, chosen by the backend adapter

Adding a regional provider means adding its key to `.env.example` and a row in this file first.

## AI service

* Web search: OpenRouter web plugin, called from `services/ai` (`packages/contracts/ai-service.yaml`).
  * Engine: default by model. Anthropic, OpenAI, and Perplexity models use their native search. Other models use Exa, Gemini included, unless `"engine": "native"` is set.
  * `max_results`: 5.
  * Domain filters: none initially (`include_domains` and `exclude_domains` unset). Test each engine before adding filters.
  * Per-request cap: 2 web searches (`AI_MAX_WEB_SEARCHES`).

## Unlimited free tiers (requirements 24.29.13)

A provider that describes its API as unlimited for free use is provided free to every user, with no plan gating. Provider terms and section 10 limits still apply. As of draft 11, no listed provider is confirmed as unlimited.

- Open, public endpoints with no quota (not unlimited, rate limited): OpenStreetMap tiles, MapLibre, OSRM, and Nominatim.
- No quota shown, verify with the provider before relying on it: adsb.lol, Open-Meteo, Frankfurter, and countries.dev.
- No numeric quota stated: Travelpayouts and Foursquare.
- Numeric quota, so not unlimited: Mapbox, MapTiler, Geoapify, Vietmap, OpenSky, Aviationstack, Ticketmaster, and OpenTripMap.
- Pay per token: OpenRouter.
