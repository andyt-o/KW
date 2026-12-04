---
inclusion: always
---

# Product

## What Wayfinder is

Wayfinder is a group trip planner. A group of people plans a trip together: they share one plan, add places and dates to it, compare transport and commute options, and see promotions linked to the places they are considering. Several members edit the same plan at the same time.

The web client in `apps/web/` is the first release. Android (phase 2) and iOS (phase 3) reuse the same backend API afterwards.

## Authority

- Requirements: `.kiro/specs/wayfinder-trip-planner/requirements.md` (draft 10).
- Visual design and preferences: `.kiro/specs/styling.md` (draft 2).
- Routes and page status: `docs/pages.md`.
- Providers, keys, and free tiers: `docs/api_list.md` and `docs/map-provider-keys.md`.

If this file and a spec disagree, the spec wins. Update this file to match, not the other way round.

## Core capabilities

- **Accounts and groups:** email and password sign-up (salted scrypt hashes), sign-in and sign-out, and one role per member: owner, editor, or viewer.
- **Shared plan:** a collaborative rich-text plan (ProseMirror over Yjs) with live presence, cursors, and offline edits that sync as a diff on reconnect.
- **Stops and annotations:** pins, notes, icons, stickers, images, and text labels on the plan. Dated stops appear in date order, undated stops in an "unscheduled" list.
- **Maps and places:** stops as markers on MapLibre GL JS, address and place search geocoded through the backend.
- **Route options:** walking, vehicle, bus, train, and plane options with duration and distance, a preferred option, and map overlays. Provider coverage by region is tracked in `docs/api_list.md`.
- **Promotions:** offers linked to places, with validity dates and a recorded source (external API, user feed, or future LLM search).
- **Localization:** 13 web languages with English fallback, plural forms, and right-to-left Arabic (requirements 24.28).
- **Future (not first release):** the LLM assessment endpoint, served by the deferred Python service in `services/ai/` and called only through the backend.

## Provider strategy

- Keep the map, geocoding, and routing provider behind a backend adapter so clients never depend on one vendor. The backend is the only caller of providers.
- Default to open-source providers (OpenStreetMap, MapLibre, OSRM, Nominatim) for development and as a fallback.
- Choose commercial providers per region from `docs/api_list.md`: Vietmap for `VN`, others by backend selection.
- Never return provider keys to a client, except a browser-safe key where the decision is recorded in the requirements.

## Principles

- Users' location data is sensitive: request it only after a user action that needs it, round coordinates to the precision the feature needs, and never log coordinates tied to an identity.
- Offline or poor-network use degrades with a clear message and keeps local edits, rather than crashing.
- Collect only the data listed in requirements section 12.
