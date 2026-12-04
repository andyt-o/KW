# Wayfinder MVP Progress

This document summarizes the current state of the Wayfinder MVP so agents can quickly understand what is implemented and how the pieces fit together.

## Active work: web UI refactor (priority, in progress)

Other agents: do not edit the files listed below until this section is removed. Hand requests to the refactor through this section instead.

- Source: `docs/ui_refactor/Wayfinder-agent-blueprint.md` (renamed from `WayTogether-agent-blueprint.md`) and the reference images in `docs/ui_refactor/`. The images still say "WayTogether"; the product name is Wayfinder, and the paid plan is Wayfinder Plus.
- English strings: `src/lib/i18n/en.ts` now spreads one file per refactor area (`en-shell.ts`, `en-workspace.ts`, `en-collab.ts`, `en-manage.ts`, `en-public.ts`, `en-account.ts`). Each agent adds keys only to its own file. Do not edit `en.ts` directly.
- Locks, by agent (paths under `apps/web/`):
  - Orchestrator: `progress.md` (this section), `docs/ui_refactor/` (shared brief: `REFACTOR-BRIEF.md`), `art/raw/refactor/` (Codex CLI image jobs).
  - foundation: `src/styles/**`, `src/lib/theme/**`, `src/lib/ui/**` (except `icon-types.ts`), `src/lib/shell/**`, `src/App.svelte`, `src/lib/i18n/en-shell.ts`, `.kiro/specs/styling.md`.
  - icons-and-art: `src/lib/icons/**` (new SVG icon set replacing Lucide), `src/lib/ui/icon-types.ts`, `src/lib/stickers/**`, `src/assets/art/**`, `public/icons/**`, `scripts/process-art.mjs`, `scripts/list-icons.py`, `docs/icons.md`.
  - workspace: `src/pages/MapView.svelte`, `src/pages/MapPlan.svelte`, `src/pages/MapOverview.svelte`, `src/lib/map/**`, `src/lib/workspace/**` (new), `src/lib/plan/stops.ts`, `src/lib/i18n/en-workspace.ts`.
  - collab: `src/pages/MapRoutes.svelte`, `MapPolls.svelte`, `MapPoll.svelte`, `MapChat.svelte`, `src/lib/maps/**`, `src/lib/i18n/en-collab.ts`.
  - manage: `src/pages/MapMembers.svelte`, `MapRoles.svelte`, `MapSettings.svelte`, `MapTrash.svelte`, `MapAudit.svelte`, `src/lib/i18n/en-manage.ts`.
  - public: `src/pages/Landing.svelte`, `SignIn.svelte`, `SignUp.svelte`, `GuestSignIn.svelte`, `Invite.svelte`, `Discover.svelte`, `Maps.svelte`, `Privacy.svelte`, `Terms.svelte`, `NotBuilt.svelte`, `NotFound.svelte`, `src/lib/i18n/en-public.ts`.
  - account: `src/pages/Account.svelte`, `Offers.svelte`, `Billing.svelte`, `BillingCheckout.svelte`, `BillingReturn.svelte`, `src/lib/billing/**`, `src/lib/i18n/en-account.ts`.
  - design-spec: `docs/ui_refactor/page-specs.md` (read-only everywhere else).
  - testing: `e2e/**`, `playwright.config.ts`, Daytona sandbox `ce7103f8-b7d2-42b4-a4e7-9c3407f7e1c6`.
- Status log:
  - Phase 0 (done): blueprint renamed, i18n split, locks recorded.
  - Phase 1 (running): Codex image jobs, foundation, icons-and-art.
  - Icons ready: src/lib/icons/index.ts exports 112 icons.
  - Phase 2 (pending): workspace, collab, manage, public, account.
  - Phase 3 (pending): testing on Daytona, then fixes.

## Current Architecture

- Monorepo managed with `pnpm` (`apps/web`, `services/backend`), with shared contracts in `packages/contracts/` and database schemas in `databases/`.
- `services/ai/` is a FastAPI service with LangGraph and LangChain workflows, called only by the backend. `apps/android/` is a Gradle project (phase 2, started early by user request). `apps/ios/` is a phase 3 client.
- Resolved MVP decisions (sessions, guest caps, permissions, trash restore, provider fallbacks, and i18n) are recorded in `.kiro/specs/wayfinder-trip-planner/requirements.md` section 26, with section 24.27 for schema changes before production and 24.28 for localization. Open questions are in section 25.

## Contracts (`packages/contracts/`)

- `openapi.yaml` defines the HTTP API, including `POST /maps/{mapId}/ai-assists` (`createMapAiAssist`, needs `canEditStops`) and `POST /discover/ai-assists` (`createDiscoverAiAssist`, any account holder). Guests get 403, signed-out callers 401.
- `openapi.yaml` defines Billing: `POST /billing/checkout-sessions` (hosted), `POST /billing/embedded-checkout-sessions`, `GET /billing/checkout-sessions/{sessionId}`, `POST /billing/portal-sessions`, `GET /billing/subscription`, and `POST /webhooks/stripe`. Billing schemas are inline in `openapi.yaml`, with no files in `schemas/`.
- AI assist error codes: 402 `AGENT_ALLOWANCE_EXHAUSTED`, 429 `AGENT_RUN_LIMIT` and `BUDGET_EXCEEDED`, 503 `MODEL_UNAVAILABLE` and `PROVIDER_UNAVAILABLE`.
- `ai-service.yaml` is the internal backend-to-AI contract: `GET /health`, `POST /v1/map-assists`, `POST /v1/discover-assists`, with `X-Service-Token`, optional `X-OpenRouter-Key` (BYOK, one request), and `X-Request-Id`.
- `schemas/ai-*.json` hold internal AI payloads. `schemas/assist-*.json` hold the public assist payloads, which carry no `providerRef`, model, token, or cost fields.
- `schemas/` holds JSON Schema definitions for accounts, maps, roles, permissions, stops, places, route options, promotions, polls, proposals, comments, chat messages, invitations, join/access requests, ownership offers, trash items, audit entries, uploads, preferences, and errors.

## Databases (`databases/`)

- `databases/postgres/migrations/0001_initial.sql`: the full PostgreSQL schema with PostGIS. It includes the billing tables (`billing_subscriptions`, `stripe_webhook_events`), `map_roles.default_slot` with its partial unique index, uploads limited to `width >= 1` and `height >= 1`, `agent_runs` with nullable `map_id`, `kind`, `key_source`, and the monthly allowance index, and a nullable GeoJSON text column `route_options.geometry_json`. No production database exists yet, so this file is edited in place until the first production deploy (requirements 24.27). The file has not been run against a PostgreSQL server yet.
- `databases/sqlite/0001_initial.sql`: SQLite schema for local development and unit tests. Its `agent_runs` table matches the PostgreSQL `agent_runs` table.

## Backend (`services/backend/`)

- NestJS 11 on Fastify (`src/main.ts`, `src/app.module.ts`, `src/app.setup.ts`).
- Database abstraction (`src/db/database.ts`) with `postgres.database.ts` (`pg` pool) and `sqlite.database.ts`.
- Auth and security:
  - Email/password accounts with `crypto.scrypt` + per-user salt (`src/auth/password.ts`), session cookies (`src/auth/cookies.ts`), CSRF guard (`src/common/csrf.guard.ts`), and caller resolution (`src/auth/caller.service.ts`, `src/auth/access.guard.ts`).
  - Consistent error formatting via `src/common/error.filter.ts` and `src/common/errors.ts`.
  - CSRF guard accepts `X-Wayfinder-Client` values `web`, `ios`, and `android` on POST, PUT, PATCH, and DELETE (`src/api/sessions.spec.ts`).
- Collaboration:
  - Hocuspocus server (`src/collab/collab.server.ts`) with Yjs document persistence and token-based auth (`src/collab/collab-token.service.ts`).
- Maps list: `GET /maps` accepts `view=all` (default) or `view=recent` through `MapListQueryDto` (`src/api/dto/map.dto.ts`). `recent` returns maps with `map_members.last_accessed_at` set, newest first (`src/services/maps.service.ts`). Tests in `src/api/maps.spec.ts`.
- Controllers (`src/api/`):
  - `accounts.controller.ts`, `maps.controller.ts`, `plan.controller.ts`, `access.controller.ts`, `invitations.controller.ts`, `polls.controller.ts`, `proposals.controller.ts`, `social.controller.ts`, `uploads.controller.ts`, `billing.controller.ts`, `ai-assists.controller.ts`.
- AI assists:
  - `src/providers/ai-service.ts` and `ai-service.contract.ts`: internal client for the AI service. Sends `X-Service-Token` and `X-Request-Id`, never a BYOK key yet. Timeout from `AI_SERVICE_TIMEOUT_MS` (default 75000).
  - `src/services/map-assist.service.ts`: builds map context from up to 50 stops with coordinates rounded to 3 decimals, strips `providerRef`, and adds a `candidateToken` for `POST /places` when the geocoder confirms the place.
  - `src/services/discover-assist.service.ts`: sends up to 100 public map summaries as candidates and joins the ranked results back to public map summaries.
  - `src/services/ai-runs.service.ts`: daily run limit from `agent_quotas.runs_per_day`, monthly allowance on Wayfinder-key cost, and an `agent_runs` row per run. Free accounts are refused with 402 except when `NODE_ENV=development`.
  - Settings: `AI_SERVICE_URL`, `AI_SERVICE_SECRET` (assists return 503 when unset), `AI_SERVICE_TIMEOUT_MS`, `RATE_LIMIT_LLM_PER_MINUTE`.
  - Tests: `src/api/ai-assists.spec.ts` with a fake AI client. The backend suite has 154 passing tests.
  - `scripts/ai-live-check.mjs` (`pnpm --filter @wayfinder/backend ai:live-check`): live end-to-end check. It signs up, creates a public map with two stops, marks it as showcased in SQLite when `AI_LIVE_SEED_SQLITE` is set, and calls both assist endpoints. It passes all 5 steps locally.
  - `tsconfig.json` enables `esModuleInterop`, which fixes the `stripe_1.default is not a constructor` crash at startup when `STRIPE_SECRET_KEY` is set.
- Billing (`src/services/billing.service.ts`, `src/api/billing.controller.ts`, `src/api/dto/billing.dto.ts`):
  - Stripe client created in `createStripeClient` with API version `2026-11-18.endive` (`STRIPE_API_VERSION`), and `app.module.ts` uses that factory.
  - Hosted checkout (`POST /billing/checkout-sessions`) returns to `${WEB_BASE_URL}/#/billing`. The portal return URL uses the same path.
  - Embedded checkout (`POST /billing/embedded-checkout-sessions`, 201) uses `ui_mode: embedded_page` with `return_url` `${WEB_BASE_URL}/#/billing/return?session_id={CHECKOUT_SESSION_ID}`. It reuses the caller's open embedded session when one exists. Otherwise it expires the caller's other open sessions and creates a new one.
  - Embedded checkout returns 409 `CHECKOUT_IN_PROGRESS` when a completed checkout's live subscription is not yet recorded, and 409 `SUBSCRIPTION_EXISTS` for active or trialing subscriptions.
  - Embedded checkout returns 503 `BILLING_UNAVAILABLE` when `STRIPE_PUBLISHABLE_KEY` is missing or does not match `STRIPE_MODE`. A mismatched publishable key does not stop startup. A mismatched secret key still does.
  - Status (`GET /billing/checkout-sessions/{sessionId}`) returns `status`, `paymentStatus`, and `planTier` from the database. It writes nothing and returns 404 `NOT_FOUND` for another account's session. A malformed `sessionId` returns 422 from the validation pipe.
  - The webhook handles `checkout.session.completed` for both hosted and embedded subscription sessions.
  - Tests: `src/services/billing.spec.ts` (mocked Stripe client) and `src/config/config.spec.ts`.
- Providers (`src/providers/`):
  - `nominatim.ts` (geocoding) and `osrm.ts` (routing) behind `base.ts`. `providers.module.ts` binds them outside test.
  - `fixtures.ts`: offline geocoder and router, bound only when `NODE_ENV=test`. Results are fixed for Lisbon-area places and derived from a hash for other queries. The router returns a straight line for walk (1.4 m/s) and vehicle (13.9 m/s) only.

## AI service (`services/ai/`)

- Python 3.12, managed with uv. `uv.lock` pins 68 packages, including langgraph 1.2.25, langchain 1.5.2, langchain-openrouter 0.3.0, mcp 1.30.0, langchain-mcp-adapters 0.3.2, and fastapi 0.165.1. hatchling builds the package.
- `src/wayfinder_ai/main.py`: FastAPI app. Checks the service token with `hmac.compare_digest` and maps all errors to the shared error shape.
- `src/wayfinder_ai/config.py`: settings from env, `services/ai/.env`, and the root `.env`. Default model `nvidia/nemotron-3.5-super-vl:free`. `OPENROUTER_STRUCTURED_METHOD` defaults to `json_mode` and `OPENROUTER_REASONING_EFFORT` to `low`. Per-call completion caps: compose 2000, discover 1500, agent turn 800. Run caps: `AI_MAX_TOOL_CALLS` 8, `AI_MAX_WEB_SEARCHES` 2, `AI_MAX_COMPLETION_TOKENS` 4000, `AI_RUN_TIMEOUT_SECONDS` 60.
- `src/wayfinder_ai/llm.py`: `ChatOpenRouter` client for the BYOK key on each request; the Wayfinder-key client is cached by settings (`functools.lru_cache`). JSON-mode structured output with one retry, usage and cost records.
- `src/wayfinder_ai/graph/map_assist.py`: LangGraph flow, compiled once at import (`GRAPH`); the per-request context travels in the run config. Provider gather and web fallback come first, then one compose call when evidence exists, and a tool loop of at most 2 turns when it does not. The verify step geocodes web results before marking them `verified`.
- `src/wayfinder_ai/graph/discover_assist.py`: ranks only backend-supplied candidates, drops unknown ids, and clamps scores to 0..1.
- `src/wayfinder_ai/mcp_toolkit/`: FastMCP stdio server and the only code that reads provider keys. Tools: `geocode_place` (Vietmap for VN, Geoapify, Nominatim), `search_places` (Foursquare, Geoapify fallback), `route_estimate` (OSRM, Geoapify), `flight_prices` (Travelpayouts), `web_search` (OpenRouter web plugin, `url_citation` title, URL, and excerpt only). Host allowlist, no redirects, size caps, and output sanitising.
- `src/wayfinder_ai/mcp_client.py`: loads the MCP tools through `langchain-mcp-adapters` once at startup and passes the subprocess only the provider env vars it needs.
- `scripts/check_offline.py`: no-network checks (health, token rejection, validation, missing model key, MCP tool list).
- `tests/`: `pytest -q`, 98 offline tests with a fake chat model and fake MCP tools (`tests/fakes.py`, fixtures in `tests/conftest.py`). Covers service-token rejection, BYOK key selection and secrecy in responses and logs, `keySource` `wayfinder` and `byok`, response shapes of both assist endpoints, sanitizer cases, and error mapping. Config is in `pyproject.toml`.
- `scripts/bench.py`: offline benchmark of 19 cases (ops/sec, p50, p95). Options `--iterations`, `--only`, `--json`, `--profile`.
- `scripts/smoke_model.py` (`--quick`, `--with-map`, `--map-timeout-ok`) and `scripts/smoke_tools.py` (`--only <tool>`): live checks that exit 1 on any failure.
- Live status: all five MCP tools pass. On Nemotron, `/v1/map-assists` returns 5 proposals in about 10 s and `/v1/discover-assists` returns results in about 13 s.

## Web Client (`apps/web/`)

- Svelte 5 with runes, Vite, and strict TypeScript (`src/main.ts`, `src/App.svelte`).
- Client-side hash router (`src/lib/router/router.svelte.ts`, `src/lib/router/routes.ts`, `src/lib/router/match.ts`).
- API client (`src/lib/api/client.ts`) with generated types (`src/lib/api/generated.ts`).
- Map view (`src/pages/MapView.svelte`, route `#/maps/:mapId/map`):
  - MapLibre GL JS wrapper (`src/lib/map/maplibre.ts`) loads v6 on WebGL2, the v5 fallback on WebGL1, and reports unavailable when neither renders. A 20-second style timeout also reports unavailable.
  - Stops with a place render as one marker each and the map fits them to view. Route options with geometry render in two line layers, solid and dashed (`src/lib/map/collections.ts`).
  - The frame reports `data-map-state`, `data-marker-count`, and `data-route-count`. The unavailable state shows a notice and keeps the lists working.
  - Lists below the map show stops, route options, and offers linked to the stops' places.
  - Basemap tiles come from the backend style. In test mode the backend serves an offline style with no tile imagery, so the canvas shows a flat background.
- Map e2e (`apps/web/e2e/map.spec.ts`): three tests check markers and pixels, the route line count, and the unavailable state without WebGL. Each test fails on any uncaught page error and on any message naming `effect_update_depth_exceeded`. Screenshots: `docs/images/map-markers.jpg` and `docs/images/map-routes.jpg`.
- `src/lib/map/webgl.ts`: WebGL capability checks used by the wrapper.
- Collaborative plan: Yjs + Hocuspocus client (`src/lib/plan/collab.ts`) and stops state (`src/lib/plan/stops.ts`).
- Theming and i18n:
  - Design tokens (`src/lib/theme/tokens.ts`), `notebook.css` and `professional.css` themes, English strings (`src/lib/i18n/en.ts`, the MessageKey source).
  - Locales (`src/lib/i18n/`): 13 locales (en, es, fr, zh-CN, pt-BR, de, ru, ar, hi, bn, ja, id, tr), with native names in `registry.ts`. Each non-English catalog is `src/lib/i18n/locales/<tag>.ts`, loaded with a dynamic import when selected. Keys a locale lacks fall back to English one by one.
  - `t()` in `index.ts` keeps its signature. `format.ts` picks plural forms with Intl.PluralRules for `error.RATE_LIMITED`, `poll.tallyLabel`, and `poll.votes`, and formats numeric placeholders with Intl.NumberFormat.
  - `locale.svelte.ts` holds the active locale as runes state and sets `lang` and `dir` on the document root. Arabic is the only RTL locale.
  - `registry.ts` exports `matchLocale(tag)` (a supported locale or null), `resolveLocale(tag)` (the match or `en`), `resolveSystemLocale(languages)` (the first supported entry in the list or `en`), and `nativeNameOf(locale)`.
  - The default locale is `system` (`SYSTEM_LOCALE`, `DEFAULT_PREFERENCES.locale` in `src/lib/preferences/preferences.ts`). `locale.svelte.ts` resolves it from `navigator.languages`, falling back to `navigator.language`, and exposes the resolved tag as `locale.system`.
  - `preferences.svelte.ts` re-resolves `system` on the `languagechange` event from `watchSystemMedia()`, and removes the listener on teardown. Signed-out visitors and reset use the same default.
  - Account settings has a language select (`Account.svelte`, `pref-language`). Its first option is `system`, labeled `prefs.languageSystem` with the resolved language's native name, followed by the 13 locales.
  - Each of the 12 non-English catalogs covers all 638 English keys. `src/lib/i18n/locales.test.ts` checks completeness. The translations are machine drafts pending native review (requirements 24.28.10).
  - Font stacks in `notebook.css` end in system fonts. RTL-sensitive CSS in the shell, Notice, Popover, Checkbox, base.css skip link, MapView, and MapAudit uses logical properties.
- Artwork (`apps/web/art/`, `apps/web/scripts/`):
  - Logo mark `src/assets/art/logo-mark.webp` beside the wordmark in `src/lib/shell/TopBar.svelte` (28 px) and in the Landing hero (144 px).
  - Sticker catalog `src/lib/stickers/catalog.ts` (ten stickers, `src/assets/art/stickers/*.webp`) and `src/lib/stickers/Sticker.svelte`, shown only in the notebook theme with `showStickers` on. Reduced motion removes the tilt.
  - Favicon and app icons in `public/icons/` (`favicon-32.png`, `apple-touch-icon-180.png`, `icon-192.png`, `icon-512.png`), linked from `index.html`, with `public/manifest.webmanifest`.
  - `art/raw/` holds the Codex CLI originals (git-ignored). `art:process <id|all>` (`scripts/process-art.mjs`, Chromium canvas) converts them into the shipped files. The generated-artwork list is in `docs/icons.md`.
- Pages (`src/pages/`):
  - Auth and onboarding: `Landing.svelte`, `SignIn.svelte`, `SignUp.svelte`, `GuestSignIn.svelte`, `Invite.svelte`, `Account.svelte`.
  - Discovery and legal: `Maps.svelte`, `Discover.svelte`, `Offers.svelte`, `Privacy.svelte`, `Terms.svelte`, `NotBuilt.svelte`, `NotFound.svelte`.
  - Map workspace: `MapView.svelte`, `MapOverview.svelte`, `MapPlan.svelte`, `MapRoutes.svelte`, `MapChat.svelte`, `MapPolls.svelte`, `MapPoll.svelte`, `MapMembers.svelte`, `MapRoles.svelte`, `MapSettings.svelte`, `MapAudit.svelte`, `MapTrash.svelte`.
  - Billing: `Billing.svelte` (`#/billing`), `BillingCheckout.svelte` (`#/billing/checkout`), and `BillingReturn.svelte` (`#/billing/return?session_id=...`). The Account page has a Subscription section and the TopBar account menu has a Subscription item, both linking to `#/billing`.
- Billing helpers (`src/lib/billing/`):
  - `plan-limits.ts`: plan limits per tier, from `docs/plans.md`.
  - `stripe-loader.ts`: loads `https://js.stripe.com/endive/stripe.js` once and validates the publishable key. Tests in `stripe-loader.test.ts`.
  - `checkout-return.ts`: validates the session ID and polls the checkout status and tier up to 5 times, 2 seconds apart. Tests in `checkout-return.test.ts`.
  - `src/lib/api/billing.ts`: typed calls for the subscription, portal, embedded checkout, and checkout status.
- No Content Security Policy exists in the web app yet (`index.html`, `vite.config.ts`, and no `_headers` file). Stripe needs `script-src`, `frame-src`, and `connect-src` entries for `js.stripe.com`, `api.stripe.com`, and `hooks.stripe.com` once hosting headers are added.

## CI (`.github/workflows/ai.yml`)

- Runs on pushes and pull requests to `main`, weekly (Monday 06:00 UTC), and on manual dispatch with `model` and `run_timeout_seconds` inputs. The model can also be set with the repository variable `OPENROUTER_MODEL`.
- `ai-offline`: `uv sync --locked`, ruff check and format, `scripts/check_offline.py`, `uv run pytest -q`, and a 20-iteration `scripts/bench.py` smoke run with no thresholds. Needs no secrets.
- `ai-live`: `smoke_tools.py` and `smoke_model.py --quick --with-map`. Needs the secrets `OPENROUTER_API_KEY`, `GEOAPIFY_API_KEY`, `VIETMAP_API_KEY`, `FOURSQUARE_API_KEY`, and `TRAVELPAYOUTS_TOKEN`.
- `backend-ai-e2e`: builds the backend, starts the AI service and the backend (development mode, SQLite) with per-run masked secrets, runs `ai:live-check`, and uploads both service logs.
- The live jobs are skipped for pull requests from forks.

## CI (`.github/workflows/ci.yml`)

- Runs on pushes and pull requests to `main` and on manual dispatch. Cancels in-progress runs per ref, uses `contents: read`, and needs no secrets.
- `checks`: pnpm 10 and Node 22, `pnpm install --frozen-lockfile`, then the root `lint`, `typecheck`, `test`, and `build` scripts. Loads `databases/sqlite/0001_initial.sql` into an in-memory SQLite database and fails if `PRAGMA foreign_key_check` reports rows.
- `postgres`: applies `databases/postgres/migrations/*.sql` in order with `psql -v ON_ERROR_STOP=1` against a `postgis/postgis:16-3.4` service container.
- `e2e`: runs after `checks`. Installs Chromium for Playwright and runs `pnpm --filter @wayfinder/web test:e2e` with `NODE_ENV=test`, so the backend serves its offline test map style on SQLite. Uploads `docs/images/*.jpg` and `apps/web/playwright-report` as artifacts on every run.

## Android Client (`apps/android/`)

- Gradle Kotlin DSL root: `settings.gradle.kts` (seven modules), `build.gradle.kts` (ktlint and Detekt applied to every subproject), `gradle/libs.versions.toml` (version catalog), `gradle.properties`, `.editorconfig`, and `config/detekt/detekt.yml`.
- Gradle wrapper (`gradlew`, `gradle-wrapper.jar`) is not committed. `gradle/wrapper/gradle-wrapper.properties` pins Gradle 9.9.3. The wrapper is generated with `gradle wrapper`, as described in `apps/android/README.md`.
- Not compiled or tested yet. The Gradle distribution could not be downloaded in the development sandbox, so the first compile happens in CI.
- `core-designsystem/`: Material 3 theme from the Notebook and Professional palettes (`Palettes.kt`, `WayfinderTheme.kt`, `ThemeId.kt`), with dark values and dynamic colour on API 31 and later. `ContrastTest` checks the listed text pairs against WCAG AA 4.5:1.
- `core-network/`: Ktor client with the OkHttp engine, an in-memory cookie session, and the `X-Wayfinder-Client: android` header (`HttpClientFactory.kt`). `WayfinderApi.kt` covers sign-in, sign-up, sign-out, current user, terms, maps, one map, stops, and map styles. Wire models are hand-written in `ApiModels.kt`. The base URL comes from the Gradle property `wayfinder.apiBaseUrl`. Tests use Ktor `MockEngine` (`WayfinderApiTest.kt`).
- `feature-auth/`: sign-in and sign-up (`AuthScreen.kt`, `AuthViewModel.kt`). Sign-up loads the current terms and submits `acceptedTermsVersion`. Submit stays disabled until the terms checkbox is ticked.
- `feature-maps/`: maps list and overview in a `NavigableListDetailPaneScaffold` (`MapsScreen.kt`, `MapsViewModel.kt`).
- `feature-plan/`: read-only plan with dated stops in date order and an unscheduled list (`PlanScreen.kt`, `PlanViewModel.kt`).
- `feature-mapview/`: MapLibre Android map with one circle pin per stop that has a place (`MapLibreView.kt`, `MapViewScreen.kt`, `MapViewViewModel.kt`). The first style from `GET /map-styles` is used.
- `app/`: Hilt application (`WayfinderApp.kt`), launcher activity (`MainActivity.kt`), adaptive root navigation with a navigation suite that shows on the top-level tabs (`WayfinderRoot.kt`), and the account tab with sign-out (`AccountScreen.kt`, `AccountViewModel.kt`). Manifest and strings are in `app/src/main/`.
- Tests: JUnit 5 and MockK for the feature modules and `core-network`. JUnit 4 with Robolectric for `app`: `AccountViewModelTest`, `AuthComposeTest` (sign-up submit gating), and `AuthScreenshotTest` (Roborazzi captures at four window sizes into `app/build/outputs/roborazzi/`).
- Known gaps: the `android` client value is accepted by the backend CSRF guard, but the contract enum must list it before the client can sign in. Location, the rich-text plan, and persistent sessions are not implemented.

## CI (`.github/workflows/android.yml`)

- Runs on pushes and pull requests that touch `apps/android/**`, `packages/contracts/**`, or the workflow file, and on manual dispatch.
- Job on `ubuntu-latest` with JDK 21 and Android platform 36. It generates the Gradle wrapper with setup-gradle at 9.9.3, then runs `ktlintCheck detekt lint`, `testDebugUnitTest`, `recordRoborazziDebug`, and `assembleDebug`.
- Uploads the Roborazzi output and build reports as the `android-screenshots-and-reports` artifact.
- No emulator job yet.

## iOS Client (`apps/ios/`)

- XcodeGen spec (`apps/ios/project.yml`), generated Xcode project not committed. Targets: `Wayfinder` (iOS 17.0, SDK 26), `WayfinderAppTests`, `WayfinderUITests`.
- Local SwiftPM package (`apps/ios/Package.swift`) with `WayfinderCore` (`Sources/Core/Networking/`) and `DesignSystem` (`Sources/Core/UI/`).
- API client (`APIClient.swift`) for sign-up, sign-in, sign-out, current user, terms, maps list, one map, stops, and map styles. It sends `X-Wayfinder-Client: ios` on non-GET requests and uses the system cookie store for the session.
- Palette (`Palette.swift`) for the Notebook and Professional light values from `styling.md`. Dark values are not set yet, so dark mirrors light.
- `GlassSurface.swift`: Liquid Glass on iOS 26, Material below, and a solid fill when Reduce Transparency or Increase Contrast is on.
- App screens: sign-in and sign-up (`Sources/Auth/`), sidebar map list with sign-out (`Sources/Maps/Views/MapsListView.swift`), map overview with links (`MapOverviewView.swift`), read-only plan with dated and unscheduled stops (`Sources/Plan/`), and the MapLibre canvas with stop markers and a glass count chip (`Sources/Map/`).
- Layout: `NavigationSplitView` in `RootView.swift`, which collapses to a stack on iPhone.
- Map rendering uses MapLibre Native 7.1.0 (`MapCanvasView.swift`). The style URL comes from `GET /map-styles`.
- Strings are in `Sources/App/Localizable.xcstrings`, English only.
- Tests: Core XCTest suites (`Tests/CoreTests/APIClientTests.swift`), app view-model tests (`Tests/AppTests/`), and an XCUITest smoke test with a screenshot (`Tests/UITests/SmokeUITests.swift`).
- CI: `.github/workflows/ios.yml` runs SwiftLint, Core tests, and app tests on iPhone 17 Pro and iPad Pro 13-inch (iOS 26.5), plus iPhone SE (3rd generation) on iOS 26.2.
- `codemagic.yaml` (repository root): iOS 17 tests on Codemagic. The repo is connected; no build has run yet.
- Not built or run yet. No Swift toolchain is available on the development machine or the Linux sandbox.

## Open items across areas

- Daytona sandbox `78519e93-91f0-408d-9185-47580a0aaa39` (2 CPU, 4 GiB) runs lint, typecheck, build, and tests for the backend, web, and AI service. Local runs use the default `PORT=3000`, which the Vite proxy targets. Local Stripe webhooks: `stripe listen --forward-to localhost:3000/v1/webhooks/stripe` with the account secret key, whose signing secret is `STRIPE_WEBHOOK_SECRET`.
