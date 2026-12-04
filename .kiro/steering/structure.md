---
inclusion: always
---

# Project Structure

This is a monorepo. Each top-level area has one owner agent (see `AGENTS.md`).

## Areas

- `apps/web/`: Svelte client. `src/pages/` holds routes, `src/lib/` holds shared modules (currently `map/` and `theme/`), `src/styles/` holds `base.css` and the theme files in `src/styles/themes/`, and `src/main.ts` and `src/App.svelte` are the entry point. Owner: `typescript-web`.
- `services/backend/`: NestJS service on Fastify. Controllers, services, providers, and database access live under `src/`, in modules `src/api/`, `src/services/`, `src/providers/`, and `src/db/`. Owner: `typescript-api`.
- `services/ai/`: deferred Python microservice. Holds only a README until the LLM endpoint starts. Owner: `typescript-api` until a Python agent exists.
- `packages/contracts/`: `openapi.yaml` is the HTTP contract, and `schemas/` holds shared JSON Schema files. Owner: `architect`.
- `databases/postgres/`: `migrations/` (schema files, edited in place until the first production deploy, then numbered append-only migrations) and `seeds/` (development data only). Owner: `database`.
- `apps/android/`: Compose client, phase 2. Holds only a README for now. Modules will be split into `feature-<name>` and `core-<name>`. Owner: `kotlin-android`.
- `apps/ios/`: SwiftUI client, phase 3. Holds only a README for now. Feature code will go in `Sources/`, tests in `Tests/`. Owner: `swift-ios`.
- `docs/`: reference material: the dependency plan, page plan, provider catalog, and key status.

`services/api/` is an empty leftover from the earlier stack. Do not add code there; the backend is `services/backend/`.

## Release order

1. Web client in `apps/web/` against `services/backend/` (current).
2. Android client, reusing the same API and contracts.
3. iOS client, reusing the same API and contracts.

Mobile work does not start before the web client is deployed.

## Dependency direction

```
apps/web ──► packages/contracts ◄── services/backend ──► databases/postgres
apps/android ──► packages/contracts        apps/ios ──► packages/contracts
```

- Clients depend on contracts, not on the backend's code.
- The backend depends on contracts and on the database schema. It is the only caller of map providers and of `services/ai/`.
- Nothing depends on `apps/*`.
- The web app is Svelte, not React, and the backend is NestJS, not Python. Older notes that say otherwise are out of date.

## Naming

- Directories: lowercase kebab-case (`map-view`), except language conventions that differ (Swift and Kotlin packages follow their own rules).
- Migrations: `NNNN_short_description.sql`, zero-padded and monotonic, for example `0007_add_saved_places.sql`.
- Contract paths: plural nouns (`/places`, `/routes`, `/geocode`).
- Svelte components and pages: `PascalCase.svelte` (`Landing.svelte`, `TripPlan.svelte`).
