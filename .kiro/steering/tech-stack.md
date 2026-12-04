---
inclusion: always
---

# Tech Stack

The planned dependency set lives in `docs/dependency-plan.md`. The manifests in the repo are the current truth for what is declared. If they disagree with this file, they win; update this file.

## Workspace

- One pnpm workspace at the root: `pnpm-workspace.yaml` lists `apps/web` and `services/backend`. `packages/*` joins when `packages/contracts` gets a `package.json`.
- Node.js 22 or newer, pnpm 10 or newer. The root `package.json` holds shared dev tools only (`typescript`, `eslint`, `prettier`) and the workspace-wide `lint`, `typecheck`, `build`, and `test` scripts, which delegate with `pnpm -r --if-present`.
- Declare a caret range on the current major in each manifest, and check the latest stable release before adding a dependency. Record major upgrades in `docs/dependency-plan.md`.

## Web: `apps/web/` (`@wayfinder/web`)

- Svelte 5 with Vite and TypeScript in `strict` mode (`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`).
- Client-side hash routing (for example `#/trips`), so no server rewrite rules are needed on Cloudflare Pages. The router library is still open; decide it before the second page.
- Rich-text plan: ProseMirror (`prosemirror-model`, `-state`, `-view`, `-transform`, `-keymap`, `-commands`, `-history`, `-schema-basic`) bound to Yjs through `y-prosemirror`.
- Shared state: `yjs`, `@hocuspocus/provider` as the sync client, and `y-indexeddb` for optional offline persistence.
- Maps: MapLibre GL JS, `@types/geojson`, optional `pmtiles` and `@turf/turf`. MapLibre v6 requires WebGL2; keep a v5 fallback behind one wrapper module (see `docs/pages.md`).
- Fonts through Fontsource (Fraunces, Inter, Caveat), icons through Lucide Svelte components, per `.kiro/specs/styling.md`.
- Tooling: ESLint with `eslint-plugin-svelte`, Prettier with `prettier-plugin-svelte`, `svelte-check` for type checks, Vitest for unit tests, Playwright for end-to-end tests, `fast-check` for property-based tests.

## Backend: `services/backend/` (`@wayfinder/backend`)

- NestJS 11 on the Fastify adapter, in TypeScript with CommonJS modules.
- `@nestjs/config` for settings, `@nestjs/throttler` for rate limits, `@fastify/helmet` for security headers, `class-validator` and `class-transformer` for request validation.
- Collaboration server: `@hocuspocus/server` with `@hocuspocus/extension-database` persisting documents through raw SQL, plus `yjs`.
- Database access: raw SQL through the `pg` driver and its pool. No ORM.
- Passwords: `crypto.scrypt` with `crypto.randomBytes` salts and `crypto.timingSafeEqual`, from Node's built-in `crypto`.
- Tooling: `@nestjs/cli`, `@nestjs/testing`, Vitest, ESLint, Prettier.

## Contracts: `packages/contracts/`

- OpenAPI 3.1 for the HTTP API in `openapi.yaml`, and JSON Schema in `schemas/` for shared payloads.
- Clients and the backend derive types from these files. Do not hand-write DTOs that duplicate them.

## Data: `databases/`

- PostgreSQL with the PostGIS extension is the primary and only relational store. Production runs on Neon; development uses SQLite, and test suites use both (see below).
- Development and unit tests run on SQLite. Spatial queries and anything that depends on PostGIS run on PostgreSQL only. SQLite has no PostGIS `geography` or GiST indexes.
- Schema changes are edited in place in `databases/postgres/migrations/` until the first production deploy (requirements 24.27). From that deploy, each change is a new numbered SQL migration with a rollback, applied by a migration runner chosen by the architect.

## AI: `services/ai/` (deferred)

- A Python microservice for the future LLM assessment endpoint. It is withheld until that work starts; the folder holds only a README. Only `services/backend/` may call it.

## Mobile (later phases)

- Android (phase 2): Kotlin 2.x, Jetpack Compose, Gradle Kotlin DSL, Hilt, coroutines and Flow, MapLibre Android SDK, JUnit 5, MockK, ktlint, Detekt.
- iOS (phase 3): Swift 5.9 or newer, SwiftUI, Swift Package Manager, MapLibre Native, XCTest, SwiftLint, Xcode 15 or newer.

## Shared commands

Each package exposes the same script names so agents can work across them without guessing:

- `lint`: static style and correctness checks.
- `typecheck`: type checks where the language has them.
- `build`: produce the artifact.
- `test`: run the test suite (only when tests exist for the change).

Run them through pnpm filters from the root, for example `pnpm --filter @wayfinder/web typecheck` or `pnpm --filter @wayfinder/backend build`.
