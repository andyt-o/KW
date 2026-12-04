# Requirements: Wayfinder Group Trip Planner

Status: draft 11. Draft 11 adds section 24.29 (read-only share links, print pages, QR codes, the data-saver map mode, free promotions, and the rule for providers with unlimited free tiers). It promotes 18.8 and 18.9 into the first release in part and resolves 18.8.3. Draft 10 adds section 24.27 (schema changes before the first production deploy) and section 24.28 (localization, with the `system` default in 24.28.12), supersedes 14.4 in part, and resolves 16.4. Draft 9 adds embedded Stripe Checkout, the checkout outcome endpoint, and the subscriptions, checkout, and return pages (24.23.11 to 24.23.21). Draft 8 records backend decisions for ownership offers (24.13.8 to 24.13.11), proposal decision ordering (24.7.5), and the test map style and collaboration socket (24.24.13 and 24.24.14). Draft 7 adds section 24.24 (guests and grants, trash restore, uploads, and map test hooks) and marks superseded lines in 3.6, 24.9.2, 24.17.7, 24.21.6, and 24.22.11. Draft 6 adds section 24.22 (permissions by area and MVP scope) and marks superseded lines in 24.3, 24.4, and 24.6. Draft 5 adds section 24.21 (public maps, comments, and access requests) and amends 24.17 (roles and voting). Draft 4 (section 24) records account, guest, permission, quota, and log decisions and supersedes 3.8 and the conflicting parts of 12.7 and 12.9. Sections 24.16 to 24.20 supersede the guest, role, attribution, and deletion parts of 24.3, 24.4, and 24.12. Draft 3 added differentiating features (sections 18 to 20) and notifications (section 21). Items marked "Open question" need a decision before design starts.

## 1. Purpose

Wayfinder is a group trip-planning application. A group of people plans a trip together: they share a plan, add places and dates to it, compare transport and commute options, and see promotions connected to the places they are considering. Several users edit the same plan at the same time.

In a later phase, an LLM-backed HTTP endpoint will search for local places and transport options and assess them for the group.

## 2. Glossary

- Trip: a shared plan owned by one user and edited by the members of its group.
- Group: the set of users who have access to a trip, with a role for each.
- Plan: the collaborative document for a trip. It is a rich-text document with an annotation layer on top (section 5).
- Annotation: a visual item placed on the plan, such as a pin, note, icon, sticker, image, or text label. Stops are pin annotations.
- Stop: a place in the plan, with an optional date and time.
- Place: a location from a map provider or from user input, with coordinates.
- Route option: a travel or commute option between two stops, with mode, duration, and distance.
- Promotion: an offer linked to a place (section 8).
- Backend: the NestJS service in `services/backend/`. It is the only caller of map providers.
- Client: the Svelte web app in `apps/web/`.

## 3. Accounts and groups

- 3.1 Users sign up with an email address and a password. Passwords are stored as salted scrypt hashes.
- 3.2 Users sign in and sign out. Sessions expire after a defined period (value to be set).
- 3.3 A user creates a trip. The creator becomes its owner.
- 3.4 The owner invites other users to a trip. An invitation is accepted by signing in with the invited address.
- 3.5 Each group member has one role: owner, editor, or viewer.
  - Owners manage members, the trip, and deletion.
  - Editors change the plan.
  - Viewers read the plan and cannot change it.
- 3.6 An owner can remove a member or change a member's role. Removal takes effect on the member's next request. [Role changes superseded by 24.24.3 and 24.24.4: canModerate, not owner only.]
- 3.7 Profiles (registered users):
  - A registered user has a profile with a display name and a profile icon.
  - The profile icon is picked from a default icon set. The full icon catalog is to be imported later; the set is a list the client reads, not hardcoded art.
  - Users can change their icon at any time. Other members see the icon wherever the user appears (plan presence, cursors, comments, votes).
- 3.8 Guest accounts: superseded by section 24.3. A guest is a lightweight account with a random username and an optional password. Guests can join by invitation and can propose changes, but they cannot edit the plan directly.
## 4. Shared plan (collaboration)

- 4.1 Members edit the same plan at the same time. Changes from all members converge without a manual merge.
- 4.2 A member sees other members' edits within a few seconds while connected.
- 4.3 A member sees other members' cursors and presence, with a name label.
- 4.4 The plan is stored on the backend so that a member who reconnects receives the current state.
- 4.5 Viewers receive live updates but cannot send changes. The backend rejects their edits.
- 4.6 Offline editing (decided):
  - The client keeps a local copy of the plan and lets the member edit while offline.
  - On reconnect, local changes sync to the server as a diff against the current server version, in the way a version control merge works.
  - If the server copy changed heavily while the member was offline, the member gets a merge view to resolve the conflicting parts.
  - The exact threshold for "changed heavily" is to be set during design.

## 5. Plan model and annotations (decided)

- 5.1 The plan is a rich-text document. Members can format text (headings, bold, italic, lists, and similar) using ProseMirror.
- 5.2 Members add annotations on top of the document. Annotation types are:
  - pin
  - note (post-it style)
  - icon
  - sticker
  - image
  - text label
- 5.3 An annotation has a position on the plan. It can also link to a place and, for stops, to a date and optional start time.
- 5.4 An editor adds a stop by creating a pin annotation with a name, a place, an optional date, and an optional start time.
- 5.5 Stops with a date appear in date order in a day view. Stops without a date appear in an "unscheduled" list.
- 5.6 An editor moves, reorders, or removes an annotation. Changes sync to all members.
- 5.7 Members can see the plan's stops as markers on the map (section 6).
- 5.8 Open question: confirm that the phrase "plan and date" in the original brief means a plan with dated stops, as drafted here.

## 6. Maps and places

- 6.1 The client shows a map of the trip's stops as markers, on the MapLibre GL JS renderer.
- 6.2 A member searches for an address or place name. The backend geocodes it through a configured provider and returns candidates.
- 6.3 A member selects a candidate to add it as a place on a stop.
- 6.4 Map tiles and geocoding use the providers configured in `.env`. The backend never returns provider keys to a client, except where a key is intentionally browser-safe (Mapbox public token) and the decision is recorded.
- 6.5 Coordinates stored for a place match the precision of the provider result. Coordinates sent to the backend from a client are rounded to a defined precision (value to be set).

## 7. Travel and commute options

- 7.1 A member requests route options between two stops. The backend returns options for each mode, with duration and distance.
- 7.2 Supported modes (decided): walking, vehicle, bus, train, and plane. More modes (for example bicycle) can be added later without changing the data model.
- 7.3 Route options are shown on the map as overlays and in a list.
- 7.4 Members can mark a route option as preferred. The preference syncs to all members.
- 7.5 Route results come from a configured routing provider through the backend adapter.
- 7.6 Open question: which providers cover bus, train, and plane for the target regions? Plane routes are likely not a routing-provider job and may need a different data source. Provider coverage is listed in `docs/api_list.md`.

## 8. Promotions

- 8.1 A place can have zero or more promotions linked to it.
- 8.2 A member sees active promotions for places in the plan.
- 8.3 Promotions are shown with their validity dates and source.
- 8.4 Promotion sources (decided). A promotion can come from:
  - external APIs
  - a user feed, where members submit promotions
  - LLM web search (only after the future endpoint in section 9 exists)
- 8.5 Each promotion records which source produced it. Promotions from LLM web search carry the source URLs (see 9.4).
- 8.6 Open question: how are user-feed promotions reviewed before other members see them? Options are no review, owner approval, or automatic checks. This decision affects the data model and the privacy scope.

## 9. Future LLM assessment endpoint

Out of scope for the first release. Recorded here so the design leaves room for it.

- 9.1 A future HTTP endpoint accepts a query about a destination and returns an assessment of local places, transport options, and promotions.
- 9.2 The endpoint is served through the backend. The backend calls the Python service in `services/ai/`, which runs web search and the LLM. Clients never call the Python service directly.
- 9.3 The endpoint has its own rate limit and a cost cap (values to be set).
- 9.4 Results carry their sources.
- 9.5 Implementation status (draft, AI service built ahead of the public endpoint). The internal contract is `packages/contracts/ai-service.yaml`. It defines `GET /health`, `POST /v1/map-assists`, and `POST /v1/discover-assists`. The backend sends `X-Service-Token` on every call. The optional `X-OpenRouter-Key` header carries a user's BYOK key for one request, and the service keeps it in memory only.
- 9.6 Map assists cover three intents: `suggest_places`, `find_promotions`, and `find_transport`. Provider search terms are built in code from typed fields, never written by the model. The model chooses only from evidence items the service collected. A place found by web search counts as verified only after the geocoder confirms its coordinates. Promotions from web search are stored with `sourceType` `llm_search` and `verified` false, and they keep their source URLs (9.4).
- 9.7 Discover assists rank only the candidate maps the backend sends. Unknown map ids are dropped, duplicates are removed, and scores are clamped to 0 to 1.
- 9.8 Each run has hard caps, enforced in code: tool calls (`AI_MAX_TOOL_CALLS`, default 8), web searches (`AI_MAX_WEB_SEARCHES`, default 2), completion tokens (`AI_MAX_COMPLETION_TOKENS`, default 4000), and runtime (`AI_RUN_TIMEOUT_SECONDS`, default 60). A run that hits a cap returns `BUDGET_EXCEEDED`.
- 9.9 Web search runs only with the Wayfinder OpenRouter key. A BYOK run does not search the web, because the tool server never receives the user's key.
- 9.10 A rejected BYOK key returns `BYOK_KEY_REJECTED` (403). A provider or model failure returns `MODEL_UNAVAILABLE` (503) for a service-side configuration problem, or `PROVIDER_UNAVAILABLE` (503) for a rate limit or outage.
- 9.11 [Superseded by 9.21.] The default model is `baidu/ernie-5.5-flash-preview:free`, set by `OPENROUTER_MODEL`. Free-tier models can return rate-limit errors, so a production model must be chosen by test results.
- 9.12 Public map assist: `POST /maps/{mapId}/ai-assists` (operationId `createMapAiAssist`). A signed-in account holder with canEditStops (9.15) sends one typed intent: `kind`, `category`, `city`, `country`, `near`, `dates`, and `note`, as in `ai-map-assist-request.json`. The backend builds the map context from its own data, with stop coordinates rounded to 3 decimal places. The response lists proposals, promotions, and transport, each with its sources (9.4), and a public usage subset (9.16). No response carries `providerRef`. Guests get 403 FORBIDDEN, and signed-out callers get 401 UNAUTHENTICATED.
- 9.13 Suggestions are not saved. The client saves a suggested place with `POST /places`, then adds it as a stop with `POST /maps/{mapId}/stops`, and does both only after the user confirms. Place proposals carry a `candidateToken` for `POST /places`. Promotion and transport suggestions have no save endpoint yet (section 25).
- 9.14 Public discover assist: `POST /discover/ai-assists` (operationId `createDiscoverAiAssist`). A signed-in account holder sends `interests` (`destination`, `countryCode`, `themes`, and `note`). The backend picks up to 100 candidates from public maps (24.21.1) and returns `results` sorted by score, highest first. Each result holds the map as `GET /discover` serves it (role null, no storage fields, 24.22.12), a score from 0 to 1, and a reason. Guests and signed-out callers are refused as in 9.12.
- 9.15 Permission flag. A map assist needs `canEditStops` (24.22.1). That flag applies a suggested place as a stop, and stops have no proposal path (24.22.3), so viewers and proposers cannot start a map assist. A discover assist needs only a signed-in account, because public maps are readable without membership (24.21.3). A non-member gets 404 on a private map and 403 on a public map.
- 9.16 Runs per day and metering. Each run writes one `agent_runs` row for the requester: status, model, token counts, tool calls, search calls, cost, and error code, with no prompt or response text. The daily count comes from `agent_quotas.runs_per_day`, which is 50 on both tiers (docs/plans.md). It counts every run the requester starts in the current UTC day, BYOK runs included. A run over the limit returns 429 AGENT_RUN_LIMIT with Retry-After. Clients see only `toolCalls`, `webSearches`, and `keySource`. Model, token counts, and cost stay on the server. Discover runs count too, but see the `agent_runs` gap in section 25.
- 9.17 Monthly allowance. On Wayfinder's key, the cost in `agent_runs.cost_micro_usd` for the requester in the current calendar month is compared with `agent_quotas.monthly_model_allowance_micro_usd` (free 0, paid 1,000,000, from docs/plans.md). A run starts only while that total is below the allowance. Otherwise the run returns 402 AGENT_ALLOWANCE_EXHAUSTED. BYOK runs do not count toward the allowance. 402 is used because the caller fixes it by upgrading or adding a BYOK key, not by retrying.
- 9.18 Development exception. When `NODE_ENV=development`, the backend may use Wayfinder's key for every account holder, free accounts included. In that mode the allowance check is skipped, and each run is still recorded in `agent_runs` with its cost. Production does not use this exception.
- 9.19 Interim BYOK rule. No public endpoint stores a BYOK key yet, so no public request carries one. Outside development, free accounts get 402 AGENT_ALLOWANCE_EXHAUSTED on every run, because their allowance is 0. BYOK_KEY_REJECTED (9.10) is not in the public contract until the key endpoint exists (section 25).
- 9.20 Rate limit group and error mapping. Both endpoints belong to the LLM endpoint group (10.2) and return RATE_LIMITED with Retry-After (10.3). The internal codes map as follows: BUDGET_EXCEEDED becomes 429 with no Retry-After, and MODEL_UNAVAILABLE and PROVIDER_UNAVAILABLE become 503 (9.10). A request that fails validation returns 422 VALIDATION_FAILED, including a suggest_places request with no category.
- 9.21 [Superseded by 9.22.] Default model. The default model is `recursive/flint-v1.1:free`, set by `OPENROUTER_MODEL`. `baidu/ernie-5.5-flash-preview:free` took 100 to 120 seconds per call in testing, longer than the 60-second run timeout (9.8). The production model is still open (section 25).
- 9.22 Default model. The default model is `nvidia/nemotron-3.5-super-vl:free`, set by `OPENROUTER_MODEL`. In live tests a map assist finished in 10 to 16 seconds and a discover assist in 5 to 13 seconds. `recursive/flint-v1.1:free` spent 1,100 to 2,200 reasoning tokens per compose call and took 58 to 125 seconds, so it exceeded the 60-second run timeout (9.8). Reasoning tokens count against each call's completion cap, so the per-call caps are 2,000 for compose, 1,500 for discover, and 800 for each fallback agent turn. The production model is still open (section 25).
- 9.23 Continuous integration. `.github/workflows/ai.yml` runs offline AI service checks on every push and pull request. It runs live checks with repository secrets on pushes to main, on pull requests from this repository, weekly, and on manual dispatch. The live checks cover the MCP provider tools, the model and both internal endpoints, and the path from the backend through the AI service to OpenRouter. Pull requests from forks get no secrets and run the offline checks only.

## 10. Rate limiting

- 10.1 The backend limits requests per IP address and per signed-in user.
- 10.2 Limits differ by endpoint group: authentication, reads, writes, geocoding and routing, public share reads (24.29.5), and the future LLM endpoint. Values to be set per group.
- 10.3 When a limit is exceeded, the backend returns HTTP 429 with a `Retry-After` header and the standard error shape.
- 10.4 Provider calls made on a user's behalf are counted against the user's limit, so one user cannot exhaust the shared provider quota.
- 10.5 Limit values are configuration, not code.

## 11. Terms of service

- 11.1 Sign-up requires the user to accept the current terms of service. The acceptance is recorded with the terms version and time.
- 11.2 If the terms change, a signed-in user must accept the new version before continuing.
- 11.3 The terms are published at a stable URL in the app.
- 11.4 Terms text is written and reviewed by a person before release. This spec does not supply legal wording.

## 12. Privacy and data collection

Data is collected only for three purposes: letting users review locations and transport options, letting users share their plans, and administering subscriptions and payments. No other collection is allowed.

- 12.1 The product collects these data, and only these:
  - account data needed to sign in (email, password hash)
  - trip, group, plan, annotation, and stop content that members create
  - location search queries and route requests, needed to return results
  - members' choices on places and route options (preferences, shares)
  - Stripe customer and subscription identifiers and subscription status, needed to administer paid accounts; payment card details remain with Stripe
- 12.2 The product does not collect device location in the background. A member's location is requested only after an action that needs it, with an explanation shown first.
- 12.3 Coordinates from a member's device are rounded before being sent or stored, to the precision in 6.5.
- 12.4 Analytics and tracking tools are not included unless this section is changed and reviewed.
- 12.5 A member can export their data and delete their account. Deletion removes the member's personal data and removes them from groups. Shared plans are handled as defined in 12.7.
- 12.6 Logs never contain passwords, tokens, provider keys, or coordinates linked to a user identity.
- 12.7 Account deletion and shared plans (decided):
  - If the user is the sole owner of a trip, the trip is deleted with the account.
  - If the user owns a trip that has other members, the account deletion flow requires the user to choose one option before deletion continues:
    - delete the trip for all members, or
    - transfer ownership to another member.
  - The account is not deleted until one of these choices is complete.
- 12.8 Retention periods for each data type are to be set before release.
- 12.9 Open question: what happens to the content a deleted member wrote in a trip that is transferred or kept (for example, whether their name stays on their annotations or is anonymized)?

## 13. Security

- 13.1 Provider keys come from environment variables. They are never committed.
- 13.2 Vietmap keys are used only by the backend.
- 13.3 Every endpoint that reads or changes a trip checks the caller's role.
- 13.4 All client-server traffic uses HTTPS.
- 13.5 Input is validated at the backend boundary.

## 14. Development and test

- 14.1 Development and unit tests run on SQLite.
- 14.2 Spatial queries and any test that depends on PostGIS run on PostgreSQL. SQLite does not support them.
- 14.3 Production uses PostgreSQL with PostGIS, hosted on Neon.
- 14.4 [Superseded in part by 24.27.1 and 24.27.3: until the first production deploy, schema files are edited in place. Numbered migrations start at that deploy.] Schema changes are numbered SQL migrations in `databases/postgres/`.

## 15. Platforms (decided)

- 15.1 The first release is the Svelte web client.
- 15.2 Release order after the web client:
  - Phase 2: Android client.
  - Phase 3: iOS client.
- 15.3 The Android and iOS clients reuse the same backend API and contracts. Their work starts after the web client is deployed.
- 15.4 Decision (iOS started before the web deploy, by the product owner's direction): the iOS client in `apps/ios/` targets iOS 17.0 and later, built with the iOS 26 SDK.
  - Liquid Glass (`glassEffect`, `GlassEffectContainer`, glass button style) on iOS 26 and later. Below 26, Material. Reduce Transparency or Increase Contrast uses a solid palette fill.
  - Notebook and Professional themes read from `.kiro/specs/styling.md`. Dark values are not defined yet (styling 2.4), so the dark palette currently mirrors light.
  - Map rendering uses MapLibre Native iOS 7.1.0 through the `maplibre-gl-native-distribution` package. The style URL comes from `GET /map-styles`.
  - The Xcode project is generated with XcodeGen 2.49.0 from `apps/ios/project.yml`. The project is not committed.
  - Tests: Core XCTest suites with a URLProtocol stub, app view-model tests, and an XCUITest smoke test. CI runs on macOS 26 and macOS 15 runners (`.github/workflows/ios.yml`). iOS 17 simulator runtimes are not on the current GitHub images, so the iOS 17 run is a Codemagic fallback (`apps/ios/codemagic.yaml`), which the user must connect.
  - The `X-Wayfinder-Client` header enum in `openapi.yaml` lists only `web`. The iOS client sends `ios`, so the contract must add `ios` (architect).
- 15.5 Decision (Android started before the web deploy, by the product owner's direction; this overrides 15.3 for Android only): the Android client in `apps/android/` targets minSdk 24 and compileSdk and targetSdk 36.
  - Built with Kotlin 2.4.21, Android Gradle Plugin 9.5.3, and Jetpack Compose with the Compose BOM. Kotlin 2.5 is not used because KSP has no build for it yet.
  - Modules: `app`, `core-network` (Ktor client, `X-Wayfinder-Client` header, cookie session), `core-designsystem` (Notebook and Professional themes, light, dark, and dynamic colour), `feature-auth`, `feature-maps`, `feature-plan`, and `feature-mapview` (MapLibre Android 13.8.0).
  - Adaptive layout: a navigation bar on compact windows, a rail on medium windows, and a permanent drawer at 840 dp width or more. The maps list and detail use a list-detail layout that splits at a book-posture hinge. Edge-to-edge insets, and both orientations.
  - Tests: JUnit 5 and MockK for view models and the network layer (Ktor `MockEngine`). Compose UI tests and Roborazzi screenshots under Robolectric, at four window sizes. Tabletop posture is not covered by these screenshots.
  - ktlint and Detekt run on every module. CI (`.github/workflows/android.yml`) runs on ubuntu-latest with JDK 21. There is no emulator job yet.
  - The `X-Wayfinder-Client` enum must also accept `android` before the Android client can sign in. The architect must change `openapi.yaml` and the backend CSRF guard.

## 16. Non-functional targets

These values are placeholders until they are measured.

- 16.1 A page of the plan loads within a target time (value to be set).
- 16.2 Edits reach other connected members within a target time (value to be set).
- 16.3 The interface meets WCAG 2.2 AA for the web client (to be confirmed).
- 16.4 [Resolved by 24.28 (draft 10): 13 locales.] User-facing text is localized through a message catalog. The first language is to be decided.

## 17. Out of scope for the first release

- Payments and bookings.
- The LLM assessment endpoint (section 9).
- Native iOS and Android clients (phases 2 and 3 in 15.2).
- Real-time transit schedules, unless a provider covers the target region (see 7.6).

## 18. Differentiating features

Priority tiers: A is planned for the first release. B follows the first release. C is possible later. Tiers can change after review.

### 18.1 Offline map packs (tier A)

- 18.1.1 An owner or editor can download the map area for a trip as a PMTiles pack for offline viewing.
- 18.1.2 The app shows the pack size before download. Downloads wait for Wi-Fi by default (setting to be confirmed).
- 18.1.3 A pack contains only tiles that the configured provider's terms allow to be cached. Each provider is checked before its tiles are packed.
- 18.1.4 Open question: which provider terms allow offline caching, and what is the largest pack size to allow?

### 18.2 Group voting (tier A)

- 18.2.1 Members vote on stops, places, and route options. A vote is a yes or no on each option.
- 18.2.2 The plan shows the vote count for each option.
- 18.2.3 A vote is a member preference under 12.1, and it is removed when the member is removed from the group.
- 18.2.4 Open question: are votes visible by name or anonymous? Can an owner set a closing date?

### 18.3 Plan history (tier A)

- 18.3.1 The plan keeps each saved version with its author and the time of the change.
- 18.3.2 Editors and owners can view the history and restore an earlier version. A restore is a new change, so no history is lost.
- 18.3.3 History follows the retention period in 12.8.
- 18.3.4 Open question: is history visible to viewers, and how long is it kept?

### 18.4 Midpoint meetup (tier B, needs a privacy update first)

- 18.4.1 A member can opt in to share a starting area. The area is rounded to the precision in 6.5.
- 18.4.2 The backend uses the starting areas to suggest meeting places that are reasonable for the group, using route durations from 7.1.
- 18.4.3 Starting areas are used only for that calculation. They are not stored or logged after the suggestion is returned.
- 18.4.4 Section 12.1 must add this data before the feature is built.
- 18.4.5 Open question: should the suggestion result be stored with the trip?

### 18.5 Opening-hours checks (tier B)

- 18.5.1 A dated stop that falls outside its venue's opening hours shows a warning.
- 18.5.2 Hours come from OpenStreetMap `opening_hours` data where present.
- 18.5.3 When hours are missing, the app shows "hours unknown". It does not show a warning.

### 18.6 Connection checks (tier B)

- 18.6.1 The app warns when two consecutive dated stops on the same day cannot be reached in the time between them.
- 18.6.2 Durations come from the route options in 7.1.

### 18.7 Calendar export (tier B)

- 18.7.1 A member can export the dated stops of a trip as an ICS file.

### 18.8 Read-only share links (tier B, promoted to the first release by 24.29)

- 18.8.1 An owner can create a view-only link with an expiry date, and can revoke it at any time. [Superseded in part by 24.29.1: any member with canInvite can create, list, and revoke links. Guests cannot.]
- 18.8.2 A viewer with a share link can read the plan but cannot edit, vote, or see member details beyond the names shown in the plan. [Superseded in part by 24.29.7: viewers see member display labels, and no ids, emails, usernames, or roles.]
- 18.8.3 [Resolved by 24.29.3 and 24.29.7.] The default expiry is 7 days, the maximum is 30 days, and viewers see member display labels.

### 18.9 Print and PDF export (tier B, promoted to the first release by 24.29)

- 18.9.1 A member can print or save the plan as a PDF in the current theme. [Superseded in part by 24.29.8 and 24.29.12: map views are drawn as a static vector map in SVG, not as images. Printing uses the browser's print or save-as-PDF.]

### 18.10 Accessible routing (tier C)

- 18.10.1 Route options can be filtered for step-free access where OpenStreetMap accessibility tags exist.
- 18.10.2 A route with no accessibility data is shown as "unknown", not as inaccessible.

### 18.11 Weather by date (tier C)

- 18.11.1 Dated stops show the forecast for their date.
- 18.11.2 The weather source is chosen after a license and terms review.

### 18.12 Templates from past trips (tier C)

- 18.12.1 An owner can copy the layout and stops of a trip they own into a new trip.
- 18.12.2 Members, votes, history, and personal notes are not copied.

### 18.13 Tiebreakers and random picks (tier B)

- 18.13.1 When a vote ends in a tie, or the owner chooses to, the plan can pick the winner by a random method: coin flip, dice roll, or random pick from the tied options.
- 18.13.2 The random result is generated on the backend with a cryptographically secure random source, so a client cannot change it.
- 18.13.3 The result stores the method, the options, the time, and a seed that members can check against the outcome. Members can confirm that the result was not changed after the fact.
- 18.13.4 The same method can be used outside votes, for example to pick a restaurant or decide the order of an activity list.
- 18.13.5 Open question: should a random pick be a plan change in history, and who is allowed to trigger one?

### 18.14 Connector lines between annotations (tier B)

- 18.14.1 A member can draw a connector line between two pins or annotations on the plan map.
- 18.14.2 A connector shows the estimated travel time and distance for the mode the member chooses (walking, vehicle, bus, train, or plane), using route options from 7.1.
- 18.14.3 When the estimate is not available for a mode, the connector shows "no estimate" rather than a guessed time.
- 18.14.4 Connectors update when either pin moves, and they sync to all members like other annotations.
- 18.14.5 Open question: should a connector store its last estimate, or fetch a new one each time it is viewed?

## 19. Reviews and ratings

- 19.1 Wayfinder does not scrape review sites. Yelp, Google, and TripAdvisor terms prohibit automated retrieval of their reviews for this use. Yelp removed reviews from its free API tier, so free review access without an agreement is not available.
- 19.2 Review content can come from:
  - notes and ratings that members write in Wayfinder
  - a paid API that the project funds, after its terms are reviewed
  - open data where the license allows reuse
- 19.3 Open question: should in-app ratings be in the first release? Should a paid review API be budgeted, and which one?

## 20. AI agent integrations

- 20.1 A third-party AI agent (for example a hosted agent or chat bot) connects through the Wayfinder API, with its own account and the same rate limits as a client (section 10).
- 20.2 An agent never receives provider keys. It sees a plan only through the role its user granted it.
- 20.3 Agent access is revocable by the user at any time.
- 20.4 Open question: which agent platforms are in scope, can an agent edit plans or only read them, and does the agent run through the backend or the future LLM endpoint (section 9)?

## 21. Notifications

Notifications tell members about changes to their trips and invitations. A member chooses which channels to receive, and a notification never includes plan content beyond the trip name and the type of change.

- 21.1 Email notifications are sent through SMTP. The backend holds the SMTP settings in environment variables, and they are never committed.
- 21.2 Email notification types: invitation, role change, removal from a trip, vote closing, plan changed, and account security messages (sign-in from a new device, password change).
- 21.3 Each member can turn off each notification type, except security messages.
- 21.4 Email messages contain no plan content. They link to the trip, and the member signs in to read it.
- 21.5 Email-to-SMS is used as the SMS channel for tier B. The backend sends an email to the member's carrier gateway address, so no separate SMS provider is needed at first. Carrier gateways are unreliable and several carriers have withdrawn them, so delivery is not guaranteed. The SMS channel shows that limit to the member, and a dedicated SMS provider replaces it if delivery proves poor.
- 21.6 Email-to-SMS needs the member's phone number and carrier. Both are collected only when the member opts in to SMS, and they are deleted when the member turns SMS off or deletes the account. Each one is added to section 12.1 before the feature is built.
- 21.7 Push notifications (web push and mobile push) are tier B. Email is tier A.
- 21.8 Notifications are sent through a queue with retries, so a failed send does not block the change that caused it.
- 21.9 Email and SMS are rate-limited per member (section 10).
- 21.10 Open question: which SMTP provider, and is an unsubscribe link required in every non-security email? Which SMS provider, if SMS is approved?
- 21.11 Open question: does a push notification show the trip name on the lock screen, or is that hidden by default?

## 22. Open questions

Moved to section 25.

## 23. Earlier open questions (draft 2)

Moved to section 25. Resolved draft 2 decisions remain in their sections.

## 24. Accounts, guests, and collaboration rules (draft 4)

This section records the draft 4 decisions. It supersedes 3.8 and the conflicting parts of 12.7 and 12.9.

### 24.1 Usernames

- 24.1.1 A user can change their username once per calendar month.
- 24.1.2 Usernames are unique across all users and pass a profanity filter.
- 24.1.3 Guests receive a random username by default (for example, `quiet-otter-4821`).
- 24.1.4 A freed username returns to the public pool at once. The former holder has no grace period.

### 24.2 Profiles and visibility

- 24.2.1 Each account has a profile visibility setting: public or private. More levels may follow.
- 24.2.2 Public profiles show the username, display name, and icon to anyone on a shared map.
- 24.2.3 A private profile is masked on shared maps (streamer mode). Other members see a generated guest username in place of the real name. Profile details stay hidden.
- 24.2.4 Friends of a masked user see the real name.
- 24.2.5 A masked user keeps their member role and permissions, including the proposal queue.
- 24.2.6 Public profiles are searchable only from inside the app.

### 24.3 Guests and conversion

- 24.3.1 A guest is a lightweight account with a random username and an optional password.
- 24.3.2 Passwords are 1 to 16 characters, hashed with scrypt. No password-strength rule applies.
- 24.3.3 Login is rate-limited per username and per IP address, because short passwords are easy to guess.
- 24.3.4 There is no email recovery for guests. A guest with no email has no notifications.
- 24.3.5 A guest converts to a full account by adding a verified email. The user ID stays the same, so proposals, votes, and comments stay attached. The user can then change the username and profile.
- 24.3.6 A password guest can hold a session to the same map they joined. Setting a password does not create a separate map. Password-guest sessions count against the map's session quota.
- 24.3.7 [Superseded by 24.22.9: the cap counts only guests with canPropose or a canEdit* flag.] Each map allows up to 5 guests who can edit or vote. This cap may change after storage and backend cost estimates.
- 24.3.8 Viewers are not capped for now.
- 24.3.9 Removing a guest frees a slot. To rejoin, the guest needs a new invitation.

### 24.4 Roles and permissions

- 24.4.1 [Superseded by 24.22.4: co-owner is not a default role.] Roles are owner, co-owner, editor, and viewer. Owners can create custom permission sets.
- 24.4.2 Editors accept or decline proposals in the queue by default.
- 24.4.3 [Superseded by 24.22.1: canRemoveMembers and canModerate replace the co-owner role.] Co-owners remove members and moderate content.
- 24.4.4 [Superseded in part by 24.22.2: the right to remove content is gone. Changing a role's flags still applies.] A higher-authority user can remove any permission from the editor role, including the right to remove content.
- 24.4.5 [Superseded by 24.22.2.] A user with removal permission can remove any content, including content posted by an owner. The revision log allows recovery.
- 24.4.6 [Refined by 24.22.10: undo runs within the editing session.] Any user can withdraw their own proposal or undo their own change.
- 24.4.7 [Superseded in part by 24.22.5: guests default to proposer, and the poll rule still applies.] Guests can only propose changes. Poll options are set to open or closed to guests.

### 24.5 Invitations and links

- 24.5.1 Invite links are either single-use tickets (one person, one use) or open links.
- 24.5.2 Joining as an editor or voter needs approval from an account holder or a co-owner.
- 24.5.3 An approval request waits if no approver is online. It expires on the invite's expiry date.
- 24.5.4 A view-only link can be shared with anyone and needs no approval.
- 24.5.5 Owners can revoke any link.

### 24.6 Conflicts and ordering

- 24.6.1 [Superseded by 24.22.6: pins are REST stops, not Yjs items.] Pins are the only movable objects with a Lamport counter. The counter is stored on each pin's entry in a Yjs map.
- 24.6.2 [Superseded by 24.22.6.] When two pin changes have the same Lamport counter, the Yjs client ID decides the winner.
- 24.6.3 Text edits carry no counter. Yjs merges them directly.
- 24.6.4 Proposals carry a timestamp. Editors accept or decline each one. Accepted proposals are applied to the shared document.

### 24.7 Proposals, trash, and retention

- 24.7.1 Every removal and deletion moves the item to trash. There is no direct hard delete.
- 24.7.2 Trash has an automatic purge date that is used for cleanup. The date depends on the plan tier: 3 days on the free tier and 30 days on premium. Other tiers are to be set.
- 24.7.3 A user can empty trash at any time, either one item or everything. A manual delete is permanent.
- 24.7.4 Proposals expire on the same retention schedule as trash.
- 24.7.5 [Draft 8, backend] Accept and decline for the same proposal run one at a time inside the backend process. Each decision re-reads the status first, so a decline that arrives during an accept returns PROPOSAL_NOT_PENDING. The Yjs update is applied before the proposal becomes accepted. If applying fails, the proposal stays pending and a later decision can still run. This guarantee covers one backend process only. Several instances would need a database-level claim, which needs a new `accepting` status and a migration.

### 24.8 Notifications and urgent requests

- 24.8.1 A user can mark a mention or request as urgent, as in a chat app.
- 24.8.2 Urgent notifications are sent only when the user has enabled them.
- 24.8.3 Urgent notifications need a verified email. Guests receive none.

### 24.9 Quota and limits

- 24.9.1 Each map has a quota. It covers everything contributed to the map: users, pins, addresses, images, proposals, trash, revisions, the audit log, and the archive. The quota size comes from the plan of the map's owner. The default is 50 MiB.
- 24.9.2 [Superseded by 24.24.8: images are stored as uploaded, with no resizing.] Images are compressed to fit within 1024 by 1024 pixels before storage.
- 24.9.3 At 50 MiB the map rejects new uploads and offers ways to free space.
- 24.9.4 Each map has a capped capacity based on its size and plan tier. There is no separate daily quota.

### 24.10 Audit log, revisions, and archive

- 24.10.1 The audit log records significant events and snapshots, not every keystroke, to save space.
- 24.10.2 The audit log includes trash actions, and it counts against the quota.
- 24.10.3 When a user is anonymised, their username is masked in the audit log. The entries stay.
- 24.10.4 Audit log retention and compression:
  - Snapshot-level events only: membership and role changes, accepted or declined proposals, removals, trash purges, ownership transfers, and settings changes. Routine edits are not logged one by one.
  - Entries are kept in full. Compression is off by default.
  - A user can choose to compress or clear entries older than a chosen date, like a history clean-up. This is manual only.
  - Compression replaces runs of the same actor and action with one summary entry. The summary keeps the action, actor, count, first time, and last time. Individual timestamps and details are dropped. Once summarised, the detail cannot be recovered from the revision log, because that log stores content versions, not actions.
  - Summarising is rule-based, not done by an LLM. A run is consecutive entries with the same map, actor, action, and target type. Each summary is produced by code, so the same input always gives the same output, and no private map data leaves the backend.
  - Optional sliding window: summary entries older than a set age are deleted. The window cannot be shorter than the trash purge period.
  - Optional byte-level compression (gzip) may be applied to old entries that are not yet summarised. It saves less space and loses no detail.
  - Compression runs only when the user chooses it. The clean-up screen shows how much space it will recover before the user confirms.
  - Anonymised users keep their masked label in every summary (24.10.3).
- 24.10.5 Editors and above can view the audit log.
- 24.10.6 The revision log is separate from the audit log. It keeps past versions of each element. The limit is configurable: unlimited by default. Cleaning up removes the oldest versions first.
- 24.10.7 The archive is separate. A user moves items into it by hand. Archived items count against the quota.

### 24.11 Moderation and link safety

- 24.11.1 Moderation covers usernames and social reviews. Map content is moderated by the people who created it.
- 24.11.2 Public text with profanity is kept off the front page, but it stays viewable through its link.
- 24.11.3 Any link to another site, from our site or from a review, shows a warning page first. Owners cannot turn this off.

### 24.12 Anonymised deletion

- 24.12.1 When a user deletes their account, the app asks which option they want. The choice applies to the user's name on their content:
  - Keep name: the content keeps the author's name.
  - Anonymise: the content stays, and the author's name is replaced by a masked label.
- 24.12.2 If the user skips the question, the default is Anonymise.
- 24.12.3 Account deletion never removes content. Map items, polls, proposals, reviews, and chat messages stay on their maps. A user who wants content gone removes it themselves, and it then follows the trash rules (24.7).

### 24.13 Ownership transfer

- 24.13.1 When a map is transferred to a user, the transfer is queued for 7 days so the recipient can be notified.
- 24.13.2 The queue applies only when the recipient has reached their maximum number of maps.
- 24.13.3 Ownership goes first to the owner's chosen recipient. The recipient gets a pop-up asking whether they accept the map.
- 24.13.4 The next person in line receives the map only if the chosen recipient cannot accept because their storage is full. If the recipient declines, the map passes down the descendant editor list.
- 24.13.5 The recipient gets a notification in the app inbox and by email. It asks them to claim the map or pass it on.
- 24.13.6 While the recipient is considering the offer, the map exists under them as a pseudo-owner. It keeps its contents and counts against the recipient's storage.
- 24.13.7 If the recipient is last in the list and does not want the map, they can delete it. Otherwise the offer stays in their inbox for 7 days, then passes to the next person automatically.
- 24.13.8 [Draft 8, backend] The backend reads "descendant editor list" in 24.13.4 as the editors of the map in join order. The next recipient is the first active member whose role grants canEditPlan. The owner, guests without an account, viewers, and anyone already offered the map are skipped. Declining an offer creates the next offer at position + 1 with the same 7-day window as 24.13.7.
- 24.13.9 [Draft 8, backend] A decline with deleteMap=true is allowed only when nobody is next in line. Otherwise the API returns 409 OFFER_NOT_LAST_IN_LINE. When it is allowed, the map moves to trash (24.7.1).
- 24.13.10 [Draft 8, backend] Accepting makes the recipient the owner, with the role named Owner and an active membership. The previous owner stays on the map as a member with the role named Editor. A new offer cannot be created while another offer is pending (409 OFFER_PENDING), and no new offer can be created after one has been accepted (409 OFFER_ALREADY_ACCEPTED).
- 24.13.11 [Draft 8, backend, not built] The automatic pass after 7 days (24.13.7) has no scheduler yet, so an expired offer stays in the database as expired. The storage-full 409 on accept has no defined rule and is not implemented. See section 25.

### 24.14 Retention by data type

Retention is set per data type, not per map. The map as a whole lasts until its owner deletes it.

- 24.14.1 Map content (pins, stops, notes, text): kept while the map exists.
- 24.14.2 Plan history (Yjs updates): kept while the map exists. Old updates are folded into snapshots, which keeps the history without keeping every keystroke.
- 24.14.3 Revisions: kept for as long as the element exists, unlimited by default. Clean-up removes the oldest versions first.
- 24.14.4 Trash: an automatic purge date by plan tier (24.7.2). Users can empty trash at any time.
- 24.14.5 Proposals: expire on the trash schedule once decided or unanswered (24.7.4).
- 24.14.6 Archive: kept until the user removes an item. Counts against the quota.
- 24.14.7 Audit log: kept while the map exists, subject to compression and the optional sliding window (24.10.4).
- 24.14.8 Guest accounts: kept while the guest is on the map. A removed guest's account is deleted after trash purge.
- 24.14.9 Notification email: not kept after sending. Emails wait in a buffer queue with a fixed capacity. When the queue is full, the oldest unsent emails are dropped. Sent emails are removed from the queue at once.
- 24.14.10 [Draft 11] Share links: kept while the map exists (24.29.15). Expired and revoked links are kept too. A purge date for them is open (section 25).

### 24.15 Privacy choices

- 24.15.1 A user can turn on privacy mode. This is a single setting. Its effect is an open question (section 25).
- 24.15.2 Reviews are stored in the database for all users, whatever the privacy setting.
- 24.15.3 A user can delete all of their reviews from the privacy settings.

### 24.16 Identity model (supersedes 24.3 where they conflict)

- 24.16.1 Every identity is a `users` row. A guest is a user with no email. An account has an email.
- 24.16.2 A guest joins by invitation and receives a user ID. The invitation adds them to the map, and nothing more.
- 24.16.3 A guest is named `Guest N` on the map, where N is the lowest number not in use on that map. The name is unique per map. Names may repeat across maps.
- 24.16.4 A guest may set a password on their membership. The password belongs to that map only. It lets them return to the same membership without a new invitation.
- 24.16.5 The owner removes a guest by ending the membership, which also removes its password. To return, the guest needs a new invitation.
- 24.16.6 Guests never hold an account session. Return access is a separate map access token, counted against the map session quota.
- 24.16.7 Converting a guest adds an email and a username to the same user row. The membership and its role stay the same.
- 24.16.8 Viewers need no name or status visible to others. A viewer may vote in an open poll only when the poll allows it.

### 24.17 Authority and roles

- 24.17.1 Each member has one role, a row in `map_roles`. Owners create and edit roles per map.
- 24.17.2 `map_members` holds the user and the role. No other table stores authority.
- 24.17.3 Removing a permission from the editor role changes all editors at once, and it can remove their right to delete content.
- 24.17.4 Every member can vote. There is no vote permission on a role.
- 24.17.5 A poll option may be restricted to named roles. An option with no restriction is open to every member. This is the only role-specific voting.
- 24.17.6 `can_moderate` covers the map's settings: name, privacy (public or private), theme, and chat limits. It also covers moderating public-map comments (24.21).
- 24.17.7 `can_invite` covers invitations and approving access requests (24.21.6). [Superseded in part by 24.24.3 and 24.24.4: creating a non-viewer invitation, approving an access request, and approving a non-viewer join request also need `can_moderate`.]

### 24.18 Map items, attribution, and deletion

- 24.18.1 Map items (pins, stops, notes, uploads, polls) carry no author reference. A member's items cannot be traced back to them.
- 24.18.2 Votes are keyed by user ID, never by display name. One vote per member per poll.
- 24.18.3 Polls, proposals (proposed and decided by), and other user-linked records keep their user reference until the user is anonymised.
- 24.18.4 Anonymising a user clears every user reference on the user's content: poll creator, proposer, decider, review author, chat sender, and public-map comment author. Access request deciders are cleared too. The audit log keeps a masked label instead (24.10.3).
- 24.18.5 Votes are keyed by user ID, and the vote record stays, so the tally holds. Anonymised votes show no name.
- 24.18.6 Account deletion has two choices only: keep name, or anonymise (default). Deleting content is a separate action that goes through trash.
- 24.18.7 Map items (pins, stops, notes, uploads) never carry a user reference, so they are unaffected.

### 24.19 Chat room

- 24.19.1 Each map has one chat room.
- 24.19.2 Any member who can view the map can read the chat. Viewers can read but cannot post, unless the role allows it.
- 24.19.3 A member can pin a message. Pinned messages never expire.
- 24.19.4 A map may set a sliding window in days (`chat_window_days`). Unpinned messages older than the window are deleted. The window is off by default.
- 24.19.5 A map may set a message count (`chat_message_count`). When unpinned messages exceed it, the oldest unpinned messages are deleted. The count is off by default.
- 24.19.6 Pinned messages count toward neither setting, and they never expire.
- 24.19.7 Chat messages count against the map quota (24.9).

### 24.20 Dashboard

- 24.20.1 An account holder sees two lists on their dashboard: all of their maps, and recently accessed maps.
- 24.20.2 Both lists come from `map_members`. A map's last access time is written at most every few minutes.
- 24.20.3 Trashed or deleted maps are excluded.
- 24.20.4 Guest memberships appear only after the guest converts to an account.

### 24.21 Public maps, comments, and access requests

- 24.21.1 A map is private by default. Its owner can make it public, which lists it on discovery.
- 24.21.2 Showcased maps are public maps that Wayfinder picks to feature. Owners cannot set this themselves.
- 24.21.3 Anyone can read a public map without joining it. Reading does not create a membership.
- 24.21.4 Account holders who can view a public map can comment on it. Guests and signed-out visitors cannot. Comments are a separate thread from the member chat (24.19).
- 24.21.5 Comments are moderated by members with `can_moderate`. A commenter can remove their own comment, and it goes to trash (24.7.1).
- 24.21.6 A viewer can request a higher role (for example, editor or voter) on a public map. The request names the role and waits for a member with `can_invite` to approve or decline it. [Superseded in part by 24.24.4: approval needs `can_moderate` as well, because every requested role is above viewer. Declining needs only `can_invite`. 24.24.6 adds the invitee path.]
- 24.21.7 A viewer can have one pending request per map. The request expires after 7 days if no one decides.
- 24.21.8 An approved request creates or updates the membership at the requested role. It is the same as an invitation approval (24.5.2).
- 24.21.9 Comments and access requests count against the map quota (24.9).
- 24.21.10 Making a map private again hides its comments from non-members. The comments are kept, and they return if the map becomes public again.

### 24.22 Permissions by area and MVP scope (draft 6)

This section records the draft 6 decisions. Where it conflicts with 24.3.7, 24.4.1, 24.4.3 to 24.4.5, 24.4.7, or 24.6.1 to 24.6.2, it wins.

- 24.22.1 A role has twelve permission flags, and every flag is required on every role: canView, canPropose, canEditPlan, canEditStops, canEditRoutes, canEditMedia, canChat, canAcceptProposals, canModerate, canRemoveMembers, canInvite, and canViewAuditLog. canView covers reading the map and voting in polls (24.17.4). canEditPlan edits the shared plan. canEditStops covers stops and pins. canEditRoutes covers route options and the preferred flag. canEditMedia covers uploads. canChat covers posting, pinning, and unpinning chat messages.
- 24.22.2 canRemoveContent is removed. Each canEdit* flag also allows deleting items in its area. Deleted items go to trash (24.7.1) and are purged on the trash schedule. Removing another member's chat message needs canModerate (24.22.8). canRemoveMembers removes the member, not their content.
- 24.22.3 canPropose lets a member without the matching edit flag submit changes for review. Editors may also propose. A member without canEditPlan submits plan changes as proposals (24.22.6). canAcceptProposals decides proposals (24.4.2). Stop, route, and media changes have no proposal path in draft 6, so a member needs canEditStops, canEditRoutes, or canEditMedia to change those areas (see section 25).
- 24.22.4 Each new map gets four default roles. owner has all twelve flags. editor has canView, canPropose, canEditPlan, canEditStops, canEditRoutes, canEditMedia, canChat, canAcceptProposals, and canViewAuditLog. proposer has canView, canPropose, and canChat. viewer has canView only. Owners can change these roles and create custom ones (24.4.1). Co-owner is not a default role (see section 25).
- 24.22.5 A guest joins with the proposer role by default. An owner can grant a guest the editor role, and that guest then edits directly with the editor flags. Poll options still open or close to guests (24.4.7).
- 24.22.6 One Yjs document per map, named map:{mapId}, holds the plan text only. The collaboration connection is read-only unless the role has canEditPlan, and the collab token response says so in readOnly. Stops and pins are REST resources gated by canEditStops. Pins are not part of the Yjs document, so 24.6.1 and 24.6.2 do not apply. Text edits still merge without a counter (24.6.3).
- 24.22.7 Creating and updating route options needs canEditRoutes. Reading them needs canView. Modes stay walk, vehicle, bus, train, and plane. walk and vehicle return an estimate from the routing provider. bus, train, and plane return status no_estimate with null duration, distance, and geometry (7.6, 18.14.3).
- 24.22.8 canChat lets a member post, pin, and unpin chat messages, and delete their own. Deleting another member's message needs canModerate. Viewers cannot post in chat, which answers the question in 24.19.2. The moderation rule is an assumption (see section 25).
- 24.22.9 The guest cap in 24.3.7 counts only guests whose role has canPropose or any canEdit* flag. A map allows up to 5 such guests. Viewers are not capped (24.3.8).
- 24.22.10 Undo of one's own change (24.4.6) runs within the editing session through Yjs undo, because items carry no author (24.18.1). Withdrawing one's own proposal stays available (24.4.6).
- 24.22.11 Listing trash needs canView. Emptying trash and deleting one trash item need canModerate. This is an assumption (see section 25). [Restore is added by 24.24.7. The list, empty, and delete permissions stand.]
- 24.22.12 A non-member reading a public map (24.21.3) does not receive storageBytesUsed or storageQuotaBytes. Members with canView receive them.
- 24.22.13 GET /maps/{mapId}/requestable-roles lists the roles a signed-in non-member can request on a public map (24.21.6). A role is requestable when it grants a flag beyond canView and does not grant canInvite, canModerate, or canRemoveMembers. This rule is an assumption (see section 25). An access request must name a role from this list.
- 24.22.14 A guest whose join needs approval polls GET /invitations/{token}/guest-joins/{joinRequestId} for the outcome (24.5.2, 24.5.3). A guest converts to an account with POST /me/guest-conversions. The conversion adds email, password, and username to the same user ID (24.3.5, 24.16.7). The account password rule applies, not the guest password rule (24.3.2). Email verification is not defined yet (see section 25).
- 24.22.15 The first release (MVP) includes:
  - Accounts: sign-up with terms, sign-in, sign-out, profile, username, preferences, data export, and account deletion that keeps or anonymises content.
  - Dashboard and discover.
  - Maps: create, settings, visibility, and delete to trash.
  - Roles, members, and invitations.
  - Guest join and return, join requests, and access requests on public maps.
  - Collaborative plan with presence and offline edits, and proposals.
  - Stops with geocoding, and the map view.
  - Route options: walk and vehicle through OSRM. bus, train, and plane return no estimate.
  - Polls with role-restricted options and tiebreaks (18.13 is part of polls).
  - Chat with pins, public-map comments, and image uploads.
  - Trash, the audit log, and ownership offers.
  - Read-only share links and print pages, promoted from tier B by 24.29, with QR codes, the data-saver map mode, and free promotions (24.29.10 and 24.29.11).

  After the MVP: email, SMS, and push notifications, offline map packs (18.1), plan history UI (18.3), tier B and C features, reviews and ratings, AI agents, and privacy mode.

### 24.23 Subscriptions and billing

- 24.23.1 Accounts start on the free tier. An account holder can subscribe to the paid tier using Stripe Billing Checkout. The paid monthly price is configured on the backend; clients cannot choose or submit an arbitrary amount.
- 24.23.2 The backend changes a user's effective plan only after validating a Stripe webhook. A browser redirect or client request alone never grants paid access.
- 24.23.3 The backend stores only the Stripe customer ID, subscription ID, subscription status, and period/cancellation dates needed to manage access. Card details are collected and stored by Stripe.
- 24.23.4 A paid entitlement applies while the subscription is active or trialing. Past-due, unpaid, canceled, incomplete, or expired subscriptions use the free tier. Stripe webhook delivery is idempotent; duplicate and delayed events cannot restore stale access.
- 24.23.5 An account holder can open Stripe's hosted customer portal to manage the subscription and invoices. Wayfinder does not store card details or issue invoices itself.
- 24.23.6 Stripe Tax can calculate tax for subscription checkout only when the Stripe environment has an active registration for the applicable jurisdiction. The backend tax setting is disabled by default until registrations and tax behavior are configured.
- 24.23.7 Production and test/sandbox Stripe credentials, prices, webhook secrets, and customer data are separate. Test-mode credentials never grant production entitlements.
- 24.23.8 Subscription development and integration tests use a Stripe sandbox. The current sandbox has a `Wayfinder Paid` product with a USD 5.00 monthly recurring price, matching `docs/plans.md`. Sandbox-specific price IDs are configuration, not client input or production defaults.
- 24.23.9 The current claimable sandbox expires on 11 December 2026 unless claimed. Replace or renew the sandbox and its price configuration after expiry; do not treat sandbox identifiers or credentials as durable production settings.
- 24.23.10 Subscription tests cover account authorization, hosted Checkout and customer portal session creation, signature verification against the raw webhook body, duplicate event delivery, subscription activation and downgrade, and the resulting account quota tier. Sandbox transactions do not verify production tax registration or production entitlements.
- 24.23.11 [Draft 9, backend, contract] `POST /billing/embedded-checkout-sessions` creates a Stripe Checkout Session with `ui_mode` `embedded_page` for the configured paid monthly price, so the subscription form renders inside the Wayfinder page. The request body has no price, quantity, or amount (24.23.1). The backend pins the Stripe API version to `2026-11-18.endive` and uses stripe-node 23.2. The hosted operation `POST /billing/checkout-sessions` (24.23.1) is unchanged and remains available. Tier changes still happen only after a validated webhook (24.23.2).
- 24.23.12 [Draft 9, decision] The embedded checkout response returns `publishableKey`, the Stripe publishable key. It is browser-safe, so it is the one Stripe key a client receives. This decision is recorded here as required by AGENTS.md rule 5 and the product provider strategy. Secret keys, restricted keys, and webhook signing secrets never leave the backend or appear in logs. The backend reads the key from the `STRIPE_PUBLISHABLE_KEY` environment variable. Its prefix must match `STRIPE_MODE`: `pk_test_` for test mode and `pk_live_` for live mode (24.23.7). When the variable is missing, or its prefix does not match, the embedded endpoint returns 503 BILLING_UNAVAILABLE.
- 24.23.13 [Draft 9, backend] Session reuse and conflicts. If the caller already has an open embedded session for the same Stripe customer, the endpoint returns that session again, with the same `sessionId`, `clientSecret`, and `expiresAt`, and creates no new session. If the caller has an open hosted session, the backend expires it through Stripe before it creates the embedded session. The endpoint returns 409 SUBSCRIPTION_EXISTS when the caller already has an active or trialing paid subscription (24.23.4). It returns 409 CHECKOUT_IN_PROGRESS when a checkout session the caller started has status `complete`, but the webhook that records the subscription has not yet been processed. The client then waits for the outcome on the return page (24.23.19) and does not start another checkout.
- 24.23.14 [Draft 9, backend] Return URL. The embedded session's `return_url` is `{webBaseUrl}/#/billing/return?session_id={CHECKOUT_SESSION_ID}`. `webBaseUrl` comes from configuration. Stripe fills in the session ID. The return is a browser redirect, so it shows the outcome and never grants access (24.23.2).
- 24.23.15 [Draft 9, backend, contract] `GET /billing/checkout-sessions/{sessionId}` returns the Stripe status (`open`, `complete`, or `expired`), the Stripe payment status (`paid`, `unpaid`, or `no_payment_required`), and the caller's effective tier, read from the database when the request is handled. The backend sets the Checkout Session's `client_reference_id` to the caller's account ID when it creates the session. The endpoint returns 404 when the session does not exist or its `client_reference_id` is not the caller, so one account cannot read another account's session. The endpoint changes no entitlement and writes no data. Only the return page calls it.
- 24.23.16 [Draft 9, backend] Stored data. No new data is stored. To apply the reuse rule in 24.23.13, the backend lists the open Checkout Sessions for the caller's Stripe customer through the Stripe API and reuses one with `ui_mode` `embedded_page` and `client_reference_id` equal to the caller. 24.23.3 and section 12.1 are unchanged. The backend never stores the client secret, the publishable key, or any checkout URL.
- 24.23.17 [Draft 9, web] Subscriptions page at `#/billing`, for signed-in account holders. It shows the current tier (`free` or `paid`), the subscription status, the current period end when the backend returns one, and whether the subscription cancels at period end. It lists the plan limits from `docs/plans.md`, which are the map storage, agent chat storage, agent model usage, and agent runs per day for each tier. When `planTier` is `free`, an upgrade button opens `#/billing/checkout`. When `status` is not null, a manage button calls `createBillingPortalSession` and opens the hosted portal in the same tab. If the portal returns 404, the page shows a message that there is no billing account to manage. Calls `getBillingSubscription`, and `createBillingPortalSession` for the manage button.
- 24.23.18 [Draft 9, web] Checkout page at `#/billing/checkout`. The page calls `createBillingEmbeddedCheckoutSession`. It loads Stripe.js from `https://js.stripe.com/endive/stripe.js`, with no npm dependency for now (`@stripe/stripe-js` is a later option), creates the Stripe instance with `publishableKey`, and mounts the embedded checkout with `createEmbeddedCheckoutPage({ clientSecret })` in a container. The page destroys the embedded checkout when the route changes. The page shows the errors from the endpoint: 409 SUBSCRIPTION_EXISTS and CHECKOUT_IN_PROGRESS link to `#/billing`, and 503 shows a retry message. The web hosting content security policy must allow `script-src https://js.stripe.com`, `frame-src https://js.stripe.com https://checkout.stripe.com`, and `connect-src https://api.stripe.com`. The web owner checks those origins against Stripe's current CSP guidance before deployment.
- 24.23.19 [Draft 9, web] Return page at `#/billing/return?session_id=...`. The page reads `session_id` from the hash query and rejects a value that does not match the pattern in `getBillingCheckoutSession` without calling the API. It calls `getBillingCheckoutSession` and `getBillingSubscription` up to 5 times, 2 seconds apart, and stops early when `planTier` is `paid`. The page then shows one of these outcomes: paid, still processing with a link to `#/billing`, expired with a link to `#/billing/checkout`, or not found. The page never sets a tier itself (24.23.2).
- 24.23.20 [Draft 9, backend] Redirect targets. The portal session return URL, and the hosted Checkout success and cancel URLs, point to `{webBaseUrl}/#/billing`. The embedded checkout return URL is in 24.23.14.
- 24.23.21 [Draft 9, backend, web] Tests. The tests in 24.23.10 also cover embedded session creation, reuse of an open embedded session, expiry of an open hosted session, the 409 cases in 24.23.13, the 503 cases in 24.23.12 (missing key and mismatched prefix), the 404 for another account's session in 24.23.15, that the status endpoint never changes a tier, and that the return page stops polling once the tier is paid. Sandbox runs cover the full embedded flow, with test cards and the webhook (docs/1_TEST.md).

### 24.24 Guests, grants, uploads, and trash restore (draft 7)

This section records the draft 7 decisions. Where it conflicts with 3.6, 24.5.2, 24.9.2, 24.17.7, 24.21.6, or 24.22.11, it wins.

Guests and grants

- 24.24.1 A guest can never create an invitation, even when the guest's role has canInvite. An account holder is required to invite. The backend enforces this on every request.
- 24.24.2 A guest can never grant a permission. Changing a role, approving a join request, and approving an access request are refused for guests, whatever flags the guest holds. Guests keep the read, revoke, and decline actions that their flags allow. This reading is listed in section 25.

Who may grant

- 24.24.3 Only a member whose role has canModerate may grant a permission. The owner role has canModerate. Granting covers:
  - changing a member's role,
  - approving an access request,
  - approving a join request whose role is above viewer,
  - creating an invitation with any role other than viewer.
- 24.24.4 The rule for each operation:
  - Changing a role needs canModerate. Changing the role of the current owner is refused, so ownership moves only through 24.13.
  - Approving an access request needs canInvite and canModerate. Every access request names a role above viewer (24.22.13), so every approval is a grant. A member with canInvite but without canModerate can decline an access request, but cannot approve one.
  - Approving a join request needs canInvite. A request for a role above viewer also needs canModerate. A join request for the viewer role needs canInvite alone.
  - Creating an invitation needs canInvite. A roleId other than viewer also needs canModerate.
- 24.24.5 The owner role cannot be granted through an invitation, a join request, an access request, or a role change.
- 24.24.6 A member with canInvite and without canModerate can create invitations with the viewer role only. The invitee asks a moderator for more through an access request (24.21.6). An access request is allowed for an account holder who has canView on the map, including a private map, so an invitee at the viewer role can ask. Guests cannot request. A guest converts to an account first (24.16.7).
  - When createInvitation omits roleId, the role is the map's proposer role if the caller has canModerate, and the viewer role otherwise. The proposer role is found by its default-role slot (24.22.4), so renaming it does not change this rule.

Trash restore

- 24.24.7 A member can restore a trash item with POST /maps/{mapId}/trash/{trashItemId}/restore (operationId restoreTrashItem). The permission depends on the item type:
  - Stop: canEditStops.
  - Route option: canEditRoutes. Both stops of the route must still exist, or the restore returns 409 PARENT_NOT_FOUND.
  - Upload: canEditMedia. The map quota applies, so a full quota returns 409 QUOTA_FULL.
  - Chat message: canModerate, or canChat for the sender's own message. The sender reference is kept under 24.18.4.
  - Comment on a public map: canModerate, or the account that wrote the comment.
  - Plan text: not restored through trash in release 1. Plan text edits are undone through the collaboration history (24.22.10).
  - Poll and proposal items: not restorable in release 1, and the restore returns 422 NOT_RESTORABLE.
  - A purged or unknown item returns 404. A caller without the permission for the item type gets 403 FORBIDDEN.
  - A restored item leaves the trash. The response names the restored item's type and ID.

Uploads

- 24.24.8 Images are stored as uploaded, without resizing. The 1024 by 1024 limit in 24.9.2 is removed. The server checks the file signature (magic bytes) for JPEG, PNG, and WebP, and refuses other content with 422. It applies a per-file byte limit from configuration (413 PAYLOAD_TOO_LARGE) and the map quota (409 QUOTA_FULL, 24.9.3). Development and the Daytona test sandbox store files in the directory set by the UPLOAD_DIR setting. Production storage is open (section 25).

Error codes

- 24.24.9 The grant and invitation rules return these codes:
  - GUEST_CANNOT_INVITE (403): a guest calls createInvitation.
  - GUEST_CANNOT_GRANT_PERMISSION (403): a guest calls updateMemberRole, approveJoinRequest, or approveAccessRequest.
  - PERMISSION_GRANT_REQUIRES_MODERATOR (403): an account caller has the base flag for the operation, but lacks canModerate for a grant.
  - OWNER_ROLE_NOT_GRANTABLE (403): the owner role is the target of createInvitation or a role change.
  - FORBIDDEN (403): the caller lacks the base flag, for example canInvite.
  - The restore and upload rules add PARENT_NOT_FOUND, QUOTA_FULL (409), and NOT_RESTORABLE (422).

Test support

- 24.24.10 Playwright captures screenshots at a 1920 by 1080 viewport, natively, with no resizing. This replaces the earlier 1024 by 1024 test viewport wherever it appears in specs or docs/pages.md.
- 24.24.11 The map view exposes a state for tests: data-map-state on the map container, with the values loading, ready, or unavailable, and data-marker-count. In NODE_ENV=test the backend may serve a self-contained map style from GET /v1/map-styles, so tests render without external tiles. The details are in docs/pages.md.
- 24.24.12 Schema for 24.22.4, 24.24.6, and 24.24.8. `map_roles.default_slot` holds owner, editor, proposer, or viewer for each default role, and is NULL for custom roles. A partial unique index on `(map_id, default_slot)` allows one role per slot per map. Uploads keep `CHECK (width >= 1)` and `CHECK (height >= 1)` with no upper bound. The SQLite schema is `databases/sqlite/0001_initial.sql`, and the PostgreSQL change is `databases/postgres/migrations/0001_initial.sql`.
- 24.24.13 [Draft 8, backend] In NODE_ENV=test, GET /v1/map-styles lists one style: id `offline-test`, styleUrl `/v1/map-styles/test/style.json`. That path is served by the backend, and it returns 404 outside test. The style is MapLibre version 8 with one inline GeoJSON source (water, land, and a route line), and it uses no glyphs, sprite, or external tiles. Production styles are unchanged. The path is not in `packages/contracts/openapi.yaml`, and the relative styleUrl does not match `schemas/map-style.json` (format uri). See section 25.
- 24.24.13a [Draft 8, backend] In NODE_ENV=test, the geocoder and router ports bind to offline fixtures (`services/backend/src/providers/fixtures.ts`). Both are deterministic and make no network calls. The geocoder returns fixed coordinates for Lisbon, Belém Tower, Alfama, and Sintra, and a hash-derived point within 0.1 degrees of Lisbon for any other query. The router returns a straight line with haversine distance for walk and vehicle only. Bus, train, and plane have no router profile, so their route options are stored with `no_estimate`. Other environments bind Nominatim and OSRM.
- 24.24.14 [Draft 8, backend] The collaboration server on `/collab` gives a connection without canEditPlan the scope `readonly`, and the server does not apply its updates. A connection with canEditPlan gets `read-write`. Other upgrade paths are refused at the socket. Snapshots are stored per map.
- 24.24.15 [Draft 8, web] The map view container also exposes data-route-count, the number of route features drawn on the map, so tests can check that route lines render. Solid lines are vehicle routes and dashed lines are the other modes. Both use the secondary colour token. Markers use the primary colour token. The three attributes are set on the same container (`.map-frame` in `MapView.svelte`).
- 24.24.16 [Draft 8, web] Members and grants in the web client follow 24.24.1 to 24.24.6:
  - Guests see no invitation form, role control, or approval control.
  - Signed-in members with canInvite see the invitation form. Members without canModerate see a viewer-only notice, and the form sends no roleId, so the server assigns viewer. Members with canModerate see a role list with a default option that sends no roleId (the proposer role, per 24.24.6).
  - Role changes are offered only to members with canModerate. The owner row shows its role as text.
  - Access requests: approve needs canModerate, and decline needs canInvite. Members without canModerate see a notice instead of the approve control.
  - Server errors GUEST_CANNOT_INVITE, GUEST_CANNOT_GRANT_PERMISSION, PERMISSION_GRANT_REQUIRES_MODERATOR, and OWNER_ROLE_NOT_GRANTABLE show their text from `en.ts`.
- 24.24.17 [Draft 8, web] The trash page shows a Restore button per item only when the caller has the permission for that item type (24.24.7). Stop needs canEditStops, route option needs canEditRoutes, upload needs canEditMedia, chat message needs canModerate or canChat, and comment needs canModerate or a signed-in account. Poll, proposal, and plan text items have no Restore button. A 404 on restore removes the item from the list and shows a message. A successful restore names the restored type. Empty trash and delete stay limited to canModerate.


Implementation notes (backend, draft 7)

- 24.24.18 A guest is an account-less user: the `users` row has no username and no email. `MapAccessService.isGuest` checks this. A guest that converts (24.16.7) keeps its `guest_name` on the membership, so the name alone does not identify a guest.
- 24.24.19 The grant checks live in `services/backend/src/services/grant-policy.ts`. Order of checks for a role change: guest (GUEST_CANNOT_GRANT_PERMISSION), canModerate (PERMISSION_GRANT_REQUIRES_MODERATOR), role on the map (422), owner role (OWNER_ROLE_NOT_GRANTABLE), member lookup (404), owner account (409 OWNERSHIP_TRANSFER_REQUIRED). The owner check replaces the earlier owner-only rule.
- 24.24.20 The default-role slot is `map_roles.default_slot` (24.24.12). A map created before the column exists has NULL slots, so an omitted roleId returns 409 DEFAULT_ROLE_MISSING until the slots are backfilled. The backfill is open (section 25).
- 24.24.21 A restored stop also restores its route options whose other stop still exists. A restored chat message keeps no quota change, because its bytes stay counted until the purge. A restored upload takes its bytes back from the quota, and a full quota returns 409 QUOTA_FULL. No producer of route-option or upload trash items exists yet, so those branches are reached only through stored trash rows.
- 24.24.22 Uploads use `POST /maps/{mapId}/uploads` and `GET /maps/{mapId}/uploads/{uploadId}`, which match `openapi.yaml`. The 201 body matches `schemas/upload.json`. The multipart body is read as a buffer with a bounded body limit and parsed by a small reader with no new package. The original bytes are stored under `UPLOAD_DIR` as `<generated id>.<jpg|png|webp>`, never under a client path. `UPLOAD_MAX_BYTES` sets the per-file limit (default 5242880, maximum 10485760). Both settings are in `.env.example`.
- 24.24.23 `TiebreakResult` returns the seed commitment (SHA-256 of the seed) and the chosen option. The seed is stored in `tiebreaks.seed_revealed` and is not returned. The contract still requires `seedRevealed` (open, section 25).

### 24.25 Role, tiebreak, moderation, and trash decisions (draft 8)

This section records the draft 8 decisions. Where it conflicts with 18.13.5, 24.18.1, 24.22.8, or 24.22.11, it wins. 24.25.1 and 24.25.2 are withdrawn.

- 24.25.1 [Withdrawn: not a user decision. 24.22.4 default roles stand until the user decides on co-owner, see section 25.] Each new map gets four default roles: `owner`, `co-owner`, `editor`, and `viewer`. `co-owner` has all twelve permission flags, while map deletion, role management, and ownership transfer remain reserved for the primary `owner`.
- 24.25.2 [Withdrawn: the user's decision that guests default to Proposer stands (24.22.5, 24.24.6).] `proposer` is removed as a default role. `canPropose` is a low-level permission (used for guests invited to edit, or custom roles) rather than a separate default role.
- 24.25.3 Only the poll creator or a member with `canModerate` (including `owner` and `co-owner`) may run a poll tiebreak. `created_by` is kept in the database for server-side tiebreak checks (and cleared on user anonymisation), but omitted from the public poll response, which returns a boolean `canTiebreak` instead.
- 24.25.4 Chat moderation: only `canModerate` members may delete other members' chat messages; any member with `canChat` may delete their own.
- 24.25.5 Trash permissions: listing trash requires `canView`; deleting a trash item or emptying trash requires `canModerate`.

### 24.26 Web client UI, shell, and preferences (web, first release)

- Shared UI components in `apps/web/src/lib/ui/` read design tokens only. They are Button, IconButton, TextField, TextArea, Select, Checkbox, DateTimeField, FieldGroup, FormRow, Card, Section, PageHeader, EmptyState, Notice, Badge, Avatar, List, ListItem, Spinner, LoadMore, Dialog, ConfirmDialog, and Popover.
- Every interactive element has a label. Dialogs trap focus, close on Escape, and return focus to the element that opened them. Confirmations use ConfirmDialog, not `window.confirm`.
- The header is one row at 1024px and wider, with the brand, primary navigation, and compact account and appearance menus. Below 768px the navigation wraps to a full-width row.
- Appearance (theme and color mode) is set from a labelled popover with radio groups. Each choice sets `data-theme` and `data-color-mode` on `<html>` synchronously, before any await.
- Preference saves to the account run in order. Each request sends the latest state. A failed save rolls back to the last confirmed state and reports the error.
- Map section navigation lists Overview, Plan, Map, Routes, Polls, Chat, Members, Roles, Trash, Activity log, and Settings. Each section shows only when the signed-in member has the flag for it (`canView`, `canChat`, or `canViewAuditLog`). The owner sees all sections.
- The Checkbox component takes either a `label` string or an optional `labelContent` snippet. The snippet replaces the string when a label needs a link, as the sign-up terms checkbox does.
- The public pages (Landing, NotFound, NotBuilt, Privacy, Terms, SignIn, GuestSignIn, SignUp, and Discover) are built from PageHeader, Section, Card, EmptyState, Button, and TextField. Landing has a hero and a features section. Links that look like buttons use the `link-button` classes in `base.css`, because the Button component renders only `<button>`.
- The map pages (Trash, Members, View, Overview) use the same shared components. MapOverview shows the access-request form to any signed-in user when `listRequestableRoles` returns at least one role (24.24.6), not only to non-members. The e2e appearance helper opens the appearance popover and selects the radios in the Theme and Color mode groups.
- Mounting tests for components are not in the current test setup (Vitest runs in the node environment without jsdom or testing-library). Component logic is tested through pure modules.

### 24.27 Database schema changes before the first production deploy (draft 10)

This section records the draft 10 decision. It supersedes the migration rule in 14.4 and in `AGENTS.md`, `.kiro/agents/database.md`, and the database skills, until the first production deploy.

- 24.27.1 Until the first production deploy there is no production database. The schema files may be edited in place and consolidated: `databases/postgres/migrations/*.sql` and `databases/sqlite/0001_initial.sql`.
- 24.27.2 A schema change before that deploy needs no new migration file and no rollback block. PostgreSQL and SQLite must still describe the same tables (14.1, 14.2).
- 24.27.3 The first production deploy on Neon starts the migration rule. From then, every PostgreSQL schema change is a new numbered file, `NNNN_short_description.sql`, and each file documents its rollback. Merged migration files are never edited.
- 24.27.4 Consolidating the existing files before the first deploy is a database agent task. This decision does not choose the consolidation.

### 24.28 Localization (draft 10)

This section records the draft 10 decision and resolves 16.4. The translation package is in `docs/localization/Wayfinder-i18n/`. Its README lists the rules for plural forms and interpolation.

- 24.28.1 The web client supports 13 locales: `en` (English, the default and fallback), `es`, `zh-CN`, `fr`, `pt-BR`, `de`, `ru`, `ar`, `hi`, `bn`, `ja`, `id`, and `tr`. Arabic (`ar`) is right-to-left.
- 24.28.2 The locale resolver maps a requested tag to a supported locale. `cn`, `zh`, and `zh-Hans` map to `zh-CN`. `pt` maps to `pt-BR`. A regional tag maps to its base language (for example `es-MX` to `es`). Traditional Chinese (`zh-Hant`, `zh-TW`, `zh-HK`, `zh-MO`) and any other unsupported tag map to `en`.
- 24.28.3 A message that is missing in the active locale shows its English text, key by key. A raw key is never shown. The package's `formatMessage` does not do this yet (see section 25).
- 24.28.4 Count messages choose a variant with `Intl.PluralRules` cardinal categories, not a `count === 1` check. The count messages are `error.RATE_LIMITED`, `poll.tallyLabel`, and `poll.votes`.
- 24.28.5 Numbers and numeric quantities are formatted with `Intl.NumberFormat` for the active locale. Explicit unit and 12-hour or 24-hour preferences still win over the locale default (styling 3.19 and 3.20).
- 24.28.6 The document root gets `lang` set to the active locale and `dir` set from the locale's direction. Arabic uses `dir="rtl"`. Layout uses CSS logical properties, so the interface mirrors in Arabic.
- 24.28.7 The English catalog and the resolver ship in the initial bundle. Each other locale's catalog loads once, when it is first selected, and the switch happens after it loads. This replaces the "every catalog ships" decision in `docs/002_TEST.md`.
- 24.28.8 The locale choice is `Preferences.locale`. A signed-out visitor keeps it in local storage under `wayfinder.preferences`. A signed-in user syncs it to the account. The first choice is the stored preference. The default value is `system` (24.28.12). The contract keeps `locale` as a free string with no enum, so the backend accepts any string of up to 35 characters (see section 25).
- 24.28.9 Text for Chinese, Japanese, Arabic, Hindi, and Bengali uses a system font fallback, because the Fontsource families in `styling.md` do not cover those scripts.
- 24.28.10 The translations are machine drafts. A native speaker must review each locale before release, starting with privacy, billing (24.23), and account deletion copy.
- 24.28.11 These texts are not translated: user-generated content (plans, notes, chat, comments, and place names entered by users), external map labels, server-generated role names, brand names, and technical identifiers.
- 24.28.12 The default locale is `system`, for new accounts and for signed-out visitors. `system` reads the device language list (`navigator.languages`) in order and uses the first entry that resolves to a supported locale under 24.28.2. If no entry is supported, the client shows `en`. The client re-resolves when the device language list changes. The language select offers "System language" with the resolved language name, plus the 13 locales. Choosing a locale stores that tag; choosing "System language" stores `system`. The backend seeds `system` for new accounts and does not read `Accept-Language`.

### 24.29 Share links, print, QR codes, data saver, and free promotions (draft 11)

This section records the draft 11 decisions. It promotes the share link and print parts of 18.8 and 18.9 into the first release, and where it conflicts with 18.8.1 to 18.8.3, 18.9.1, or the share link line in section 26, it wins.

Share links

- 24.29.1 Who may manage links. A member with canInvite can create, list, and revoke share links. Only account holders can do this. Guests get 403 GUEST_CANNOT_SHARE on all three actions. A signed-out caller gets 401. canModerate was considered and not chosen, because a share link is a view-level grant, the same kind of grant as an invitation.
- 24.29.2 Token. The token is 32 random bytes (256 bits), encoded as base64url. The server stores only its SHA-256 hash in `share_links.token_hash`. The token appears once, in the `url` of the create response, as `{webBaseUrl}/#/share/{token}`. List responses never show a token or URL. Clients send the token in the `X-Wayfinder-Share-Token` header, never in a path or query string, so it stays out of URLs, logs, and referrers. Revoking sets `revoked_at`, and the link stops working at once. Revoke is idempotent and returns 204 on repeat.
- 24.29.3 Expiry. Every link has an expiry time. The client sends `expiresInDays`, an integer from 1 to 30. The default is 7 days, which matches section 26. An expired link returns 404 NOT_FOUND on read. Links are not tied to a membership. Removing the creator or changing roles does not affect them.
- 24.29.4 Active link cap. A map may hold at most `SHARE_LINKS_MAX_ACTIVE_PER_MAP` active links. The proposed default is 20 (section 25). A create request over the cap returns 409 SHARE_LINK_LIMIT_REACHED. Expired and revoked links do not count.
- 24.29.5 Public read. `GET /share-view` returns the view with the header token and no account. An unknown, expired, revoked, or missing token returns 404 NOT_FOUND, with no hint about which case applies. The endpoint is rate limited per IP address and per token, in the share read group (10.2, 10.5). Its response is `Cache-Control: no-store`. A map that is deleted or in trash returns 404.
- 24.29.6 Plan content. The backend converts the stored Yjs document to ProseMirror JSON at request time. Only node types and marks from `prosemirror-schema-basic` appear. The backend never returns raw Yjs state, because it would expose deleted content and internals. A snapshot stored at link creation was rejected, because it would go stale. The conversion needs the backend dependencies in section 25.
- 24.29.7 What a viewer sees. The view holds the map name, default theme, stops (24.18.1 applies, so no author appears), route options, the plan, and member display labels. A label is the display name, the masked label (24.2.3), or `Guest N` (24.16.3). The view holds no member ids, emails, usernames, roles, or permissions. A viewer cannot edit, vote, chat, or comment. This supersedes the section 26 clause that hid names from signed-out viewers. The map's visibility setting does not change whether a link works.
- 24.29.8 Print pages. Two client routes exist. `#/maps/{mapId}/print` is for members with canView. `#/share/{token}/print` is for share viewers. Both print the current theme (18.9.1). The member page reads plan text from the local Yjs document, and the share page reads it from the share view. The browser's print dialog saves the PDF, so the server does not generate PDFs.
- 24.29.9 QR codes and sharing. The web client builds QR codes with the `qrcode` package, so no server call is made. A QR code encodes only its URL. Error correction is level M, with a quiet zone of 4 modules. A user can download it as PNG (at least 256 px wide) or SVG. The URL is shown as text beside the code, and the code has an accessible label. QR codes appear in these places:
  - the share dialog, after a link is created,
  - the invitation dialog, after an invitation is created,
  - the share popover on a public map,
  - both print pages, at least 3 cm wide when printed.
  A member's print page shows a QR code only when the map is public, and the code then encodes the public map URL. A token is never stored, so a share-link QR code exists only at creation time. Sharing uses the Web Share API, and falls back to copying the link.
- 24.29.10 Free promotions. `listPlacePromotions` is free for every caller: account holders on any tier, guests, share viewers, and viewers of public maps. No plan limit, quota, or allowance applies. The backend honours `mapAccess` and `shareLink` on this operation. A caller with no account session must send `mapId`, or the response is 422 VALIDATION_FAILED. The place must be a stop on a map the caller can read, or the response is 404 NOT_FOUND. The LLM map assist that finds promotions (`find_promotions`) stays metered by 9.16 and 9.17, because the model cost is what the allowance covers, not the promotion data.
- 24.29.11 Data-saver mode. The preferences object gains `mapMode`, either `standard` or `dataSaver`, with `standard` as the default. It also gains `respectDeviceDataSaver`, a boolean that defaults to true. The map runs in data-saver mode when `mapMode` is `dataSaver`, or when `respectDeviceDataSaver` is true and `navigator.connection.saveData` is true. This setting does not affect other pages.
- 24.29.12 Static map. In data-saver mode, the map view draws a static SVG map. It uses the d3-geo projection, fitted to the bounds of the stops, and TopoJSON data from `world-atlas`, read through `topojson-client`. Stops appear as markers, and route lines are drawn as well. The map makes no tile requests. The `countries-110m` dataset is loaded only when it is needed, so MapLibre is never imported in data-saver mode and its code is not downloaded. The static map is also the fallback when MapLibre fails to load or WebGL is unavailable, and it uses the `countries-50m` dataset. Printing uses `countries-50m` too. Limit: the static map shows only coastlines and borders. It has no streets or labels, so it is not suitable for city-scale detail.
  - Test hook: the map container sets `data-map-state` to `static` in this mode, alongside `loading`, `ready`, and `unavailable` (24.24.11). It also sets `data-map-mode` to `standard`, `data-saver`, or `fallback`. `data-marker-count` and `data-route-count` are set on the static map as well.
- 24.29.13 Providers with unlimited free tiers. When a provider describes its API as unlimited for free use, Wayfinder provides that API free to all users, with no plan gating. Provider terms and section 10 limits still apply, for example the Nominatim usage policy. As of draft 11, no service in `docs/api_list.md` or `docs/map-provider-keys.md` is described as unlimited:
  - No quota, public endpoint, rate limited (not unlimited): OpenStreetMap tiles, MapLibre, OSRM, and Nominatim.
  - No quota shown, to verify with the provider: adsb.lol, Open-Meteo, Frankfurter, and countries.dev.
  - No numeric quota: Travelpayouts and Foursquare.
  - Numeric quota, so not unlimited: Mapbox, MapTiler, Geoapify, Vietmap, OpenSky, Aviationstack, Ticketmaster, and OpenTripMap.
  - Pay per token: OpenRouter.
  A provider moves to the free-for-all rule only after its quota text is confirmed and recorded in the provider docs.
- 24.29.14 Error codes. `GUEST_CANNOT_SHARE` (403) is returned to guests who create, list, or revoke a share link. `SHARE_LINK_LIMIT_REACHED` (409) is returned at the active link cap (24.29.4). The other errors reuse NOT_FOUND, FORBIDDEN, VALIDATION_FAILED, and RATE_LIMITED.
- 24.29.15 Retention and audit. Creating and revoking a share link are snapshot-level audit events (24.10.4). Share link rows are kept while the map exists (24.14.10). The purge date for expired or revoked rows is open (section 25).

## 25. Open questions

All open questions from draft 2 to draft 4 are listed here. Items above that say "to be set" or "open question" refer to this list.

- 3.2: session length. Sessions expire after how long?
- 4.6: how much a server copy must change before the member sees a merge view.
- 5.8: confirm that "plan and date" means a plan with dated stops.
- 6.5: the precision used for coordinates sent to the backend.
- 7.6: transit and plane provider coverage for target regions.
- 8.6: review process for promotions from user feeds.
- 12.8: data retention periods for each data type (see 24.14 for the proposed structure).
- 12.9: content ownership after a member deletes their account (see 24.12 for the proposed choice).
- 16.4: localisation language.
- 18.1.4: offline caching terms and pack size.
- 18.2.4: vote visibility and closing rules.
- 18.3.4: history visibility and retention.
- 18.4.5: how midpoint results are stored, and the privacy update 18.4 requires.
- 24.29 (draft 11, open items): is 20 the right cap on active share links per map (24.29.4)? Is 7 days the default and 30 days the maximum expiry (24.29.3)? Which purge date applies to expired and revoked share links (12.8, 24.14.10)? Which values set the per-IP and per-token share read limits (10.5)?
- 24.29.6: approve the backend dependencies y-prosemirror, prosemirror-model, and prosemirror-schema-basic, which convert the plan to ProseMirror JSON for the share view.
- 24.29.10: confirm that the LLM map assist (find_promotions) stays metered by 9.16 and 9.17, while the promotion list itself is free.
- 24.29.12: confirm the 50 m dataset for printing and the static map fallback. Confirm that the static map is acceptable without streets or labels.
- 24.29.11: confirm that respectDeviceDataSaver defaults to true.
- 24.29.13: no current provider is confirmed as unlimited. Confirm the list in docs/api_list.md before the rule is applied to any provider.
- 18.8.3: resolved by 24.29.3 and 24.29.7.
- 19.3: in-app ratings and any paid review API.
- 20.4: agent platforms, edit rights, and routing.
- 9.3: rate limit and cost cap values for the LLM endpoint.
- 24.24.a: `TiebreakResult.seedRevealed` is required in `packages/contracts/openapi.yaml` (about line 3447), but the seed must not be returned at creation and the contract has no reveal operation. The architect decides the reveal path.
- 24.24.b: Draft 8 (24.25.2) removes the default proposer role, while 24.24.6 and the backend default-role slot use it. The architect decides the default role set, including the co-owner role in 24.25.1.
- 24.24.c: Legacy maps have NULL `default_slot`, so omitted roleId fails with 409 until a backfill runs. The database owner or architect decides the backfill.
- 24.24.d: `UPLOAD_DIR` and `UPLOAD_MAX_BYTES` are read from the environment in `uploads/upload-settings.ts`. The config owner should move them into `src/config/config.ts`.
- 24.24.e: The architect confirms that the upload and restore responses (`openapi.yaml` about lines 2425 to 2480 and 2573, and `RestoredTrashItem`) are the intended contract. The backend matches both today.
- 9.9: should BYOK runs get web search, and if so, how is the user's key kept away from the search tool?
- 9.11: which production model replaces the free default, and what is its cost cap per run?
- 9.19: which endpoint stores, replaces, and removes a user's BYOK key (encrypted at rest, docs/ai-security.md), and does the public contract then add BYOK_KEY_REJECTED (403)? Should a paid account with a used allowance and no key get 402 as well?
- 9.13: the internal place proposal has coordinates and `providerRef` but no `candidateToken`, so POST /places cannot save it. The backend must issue a short-lived candidate token for each verified place, or the contract needs another save path. Architect decides.
- 9.13: no endpoint saves a promotion suggestion, and a transport suggestion names two places, not stop IDs, so POST /maps/{mapId}/route-options cannot use it directly. Decide the save paths.
- 9.16 and 9.17: `agent_runs.map_id` is NOT NULL, so a discover run has no row to write. Also, `agent_runs` has no key-source column, so BYOK runs cannot be told apart from Wayfinder runs for the allowance. Database owner and architect decide the schema change.
- 21.10: SMTP provider, unsubscribe rules, and SMS provider.
- 21.11: push notification visibility on the lock screen.
- 24.10.4: how old must audit entries be before a user can summarise them? Compression is manual only, so is a minimum age needed?
- 24.10.4: should byte-level compression (gzip) be used at all, or only summaries?
- 24.10.6: what are the default revision limits per plan tier? The default is unlimited.
- 24.13.1: is 7 days the right queue length for ownership transfer?
- 24.13.5 to 24.13.7: is the 7-day inbox window the same as the ownership queue, and can a recipient reopen an offer after it passes on?
- 24.14.9: what is the buffer capacity for the email queue, and should the oldest or newest unsent email be dropped first?
- 24.14.9: what happens to a dropped email, and should the user be told?
- 24.15: what does privacy mode change now that reviews are kept for all users? Does it hide reviews from other members, or only stop the reviews from appearing in public?
- 24.3.7: the guest cap of 5, which may change with storage cost estimates.
- 24.9.1: the default quota size, which may change with the plan tier.
- 24.7.2: the premium tier names and prices, and the purge periods for other tiers.
- Can a user restore an item from trash before its purge date? (Currently only manual permanent deletion is decided.)
- Does trash from a Delete choice (24.12) need a shorter period by default?
- Do images uploaded by guests count against the quota in the same way?
- How many map access tokens can one guest membership hold at once? (Replaces the session question, see 24.16.6.)
- 24.18: do votes end when a poll closes, or are they kept?
- 24.19: should chat have a per-day message limit?
- 24.19.2: can viewers post in chat, or is it read only?
- 24.20: how many recent maps does the dashboard show?
- 24.16.8 and 24.17.4: can viewers vote? 24.17.4 gives every member a vote, but 24.16.8 limits a viewer to open polls. Confirm one rule.
- 24.21.3: can signed-out visitors read public maps, or must they sign in first?
- 24.21.6: can a non-member request access to a public map, or only a viewer?
- 24.21.7: is 7 days the right expiry for an access request?
- 24.21.4: is there a comment rate limit per account and per map?
- 24.21.2: who chooses showcased maps, and on what criteria?
- 24.4.1 and 24.22.4: is a co-owner default role wanted, or only custom roles?
- 24.22.3: how does a proposer submit stop, route, and media changes? No proposal path exists in draft 6.
- 24.22.8: should only canModerate members delete other members' chat messages?
- 24.22.11: are the trash list (canView) and the empty and delete actions (canModerate) the right permissions?
- 24.22.13: is the requestable-roles rule right? It excludes roles with canInvite, canModerate, or canRemoveMembers.
- 24.22.14: how is email verified for a guest conversion, and is an unverified email stored?
- 18.13.5: which role may run a tiebreak? The contract assumes canModerate.
- 24.24.2: should guests keep the revoke and decline actions that their canInvite flag allows, or should every action for guests on invitations and requests be refused?
- 24.24.4: a member with canInvite but without canModerate can decline access requests but not approve them, because every request names a role above viewer. Is that the intent, or should some access requests name a role that canInvite can approve?
- 24.24.4 and 24.24.5: the draft assumes owner-role assignment and owner demotion happen only through ownership offers (24.13). Confirm.
- 24.24.6: the default invitation role uses a default-role slot for the proposer role (24.22.4). Confirm the slot is stable when an owner renames or edits the default roles.
- 24.24.7: should poll and proposal items become restorable once the contract has a delete path for them? Polls have no delete operation today.
- 24.24.7: should a chat sender need canChat to restore their own message, and should a comment author still restore a comment after the map becomes private (24.21.10)?
- 24.24.8: which object storage replaces the UPLOAD_DIR disk directory in production, and what is the per-file byte limit?
- 24.13.4 and 24.13.8: confirm the editor line. Draft 8 uses the editors in join order, skipping viewers and guests.
- 24.13.4 and 24.13.10: define storage full. No account-level storage limit exists, and the accept route lists a 409 for it. Which limit applies, and what does the 409 return?
- 24.13.7 and 24.13.11: who runs the 7-day pass, and how often? No scheduler exists.
- 24.24.13: add GET /v1/map-styles/test/style.json to `packages/contracts/openapi.yaml`, and either make styleUrl an absolute URL or change `schemas/map-style.json`.
- 24.7.5: is one backend process enough for proposal decisions, or should an `accepting` status and migration be added now?
- 24.24.12: the backend does not set `default_slot` when it creates default roles, and the migration does not backfill it. Should the backend set it, and should editor lookups use the slot instead of the role name?
- 24.24.15 to 24.24.17 (web, draft 8): the map and trash pages cannot see the owner role or the trash item's author. Should MapRole expose the default-role slot from 24.24.12, so the role picker can hide the owner role? Until then the server returns OWNER_ROLE_NOT_GRANTABLE.
- 24.24.16: the access-request form in `MapOverview.svelte` is hidden whenever the caller has a role on the map (`map.role !== null`), so an invitee at the viewer role cannot ask for a higher role (24.24.6). That page is not owned by the map-page change, so it still needs a fix.
- 24.24.16: guests currently see no revoke or decline controls for invitations and requests, which is the narrower reading of 24.24.2. Confirm whether guests keep those controls.
- 24.24.17: the comment and chat restore buttons appear for any signed-in or chat-capable caller, because TrashItem does not name the author. The server decides authorship and returns 403 otherwise. Should the list show the author?
- Map end-to-end tests (`apps/web/e2e/map.spec.ts`): stops are created through `GET /v1/geocode`, which needs the geocoder to answer in NODE_ENV=test. Route lines need the routing provider (OSRM) to return geometry. Confirm both are reachable in the test environment or provide fixtures.

## 26. Resolved decisions

All open questions from drafts 2–4 have been resolved for the MVP:

- **Sessions & tokens (3.2, 24.16.6):** User sessions expire after 7 days; each guest membership holds one active map access token.
- **Guests & quotas (24.3.7, 24.9.1, 24.7.2):** Guest cap is 5 per map; guest uploads count against the map quota; premium tier names/prices and non-default purge periods are deferred until Stripe billing tiers are finalized.
- **Collaboration & plan model (4.6, 5.8, 24.10.4, 24.10.6):** Yjs/Hocuspocus handles CRDT merging without a manual merge-threshold prompt; "plan and date" means a plan with dated stops; audit compaction is manual summary-based (no gzip); revision history is unlimited by default.
- **Trash & retention (12.8, 12.9, 24.12):** Users can restore items from trash before their purge date (`canView` to list, `canModerate` to empty/delete); deleted-member content is anonymized or attributed to a deleted-user placeholder.
- **Maps, providers & routing (6.5, 7.6, 18.1.4, 18.4.5):** Round coordinates to feature precision and never log raw coordinates tied to an identity; backend adapters handle regional providers with OSRM/Nominatim fallback; offline map packs are out of MVP; midpoint results are stored only if saved as a stop.
- **Polls, chat, public maps & roles (18.2.4, 18.13.5, 24.4.1, 24.16.8, 24.18–24.22):** Votes are kept when a poll closes; viewers may vote only in open polls that allow it; `canModerate` runs tiebreaks and deletes others' chat messages; viewers are read-only in chat; custom roles replace a separate co-owner default role; proposers submit via `proposals.controller.ts`; requestable roles exclude `canInvite`, `canModerate`, and `canRemoveMembers`; guest-to-account conversion requires email verification.
- **Ownership, privacy & notifications (21.10, 21.11, 24.13, 24.14.9, 24.15):** Ownership transfer uses a 7-day queue/inbox window and cannot be reopened after passing on; email queue drops oldest unsent non-security emails first and logs the drop; privacy mode hides reviews/activity from public surfaces; SMTP/SMS/push details are deferred post-MVP.
- **Deferred features (8.6, 18.3.4, 18.8.3, 19.3, 20.4):** User-feed promotions require owner/moderator approval or automated checks; history is visible to editors/moderators; share links default to 7-day expiry (24.29.3), and member names are shown to share viewers as display labels (24.29.7, draft 11, which supersedes the names-hidden clause); in-app ratings and AI agent integrations (`services/ai/`) are deferred post-MVP.
- **Database & i18n (24.27, 24.28):** `databases/sqlite/0001_initial.sql` stays dev/test-only while `databases/postgres/migrations/` is append-only after first production deploy; i18n falls back to English (`en`) on missing keys, requires native review per locale, and uses versioned single-language legal copy for MVP.
