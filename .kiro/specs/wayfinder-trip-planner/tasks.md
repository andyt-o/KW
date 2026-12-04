# Implementation Plan: Wayfinder draft 11 (share links, print, QR, data saver, free promotions)

## Overview

Owner of this file: architect. Each task names the owning agent, the paths it may edit, the contract version it must satisfy, the requirement numbers it implements, and an acceptance check. Contract version is `packages/contracts/openapi.yaml` 1.1.0. Requirements are in `requirements.md` section 24.29 unless another section is named.

The contract is done (task 1). Database, backend, and web tasks can start in parallel after this file is reviewed. Web tasks that call the API need the backend endpoints, or a mock that follows the contract.

## Tasks

- [x] 1. Architect: contract and specs (done in draft 11)
  - [x] 1.1 Contract 1.1.0. Owner: architect. Paths: `packages/contracts/openapi.yaml`, `packages/contracts/schemas/share-link.json`, `packages/contracts/schemas/share-view.json`, `packages/contracts/schemas/preferences.json`. Requirements: 24.29.1 to 24.29.7, 24.29.10, 24.29.11. Acceptance: the YAML parses, every `$ref` resolves, operationIds are unique, and the new schema files parse as JSON. Checked in draft 11.
  - [x] 1.2 Requirements draft 11, `docs/pages.md`, `docs/dependency-plan.md`, `docs/api_list.md`. Acceptance: the new routes and test hooks appear in `docs/pages.md`, and the provider coverage appears in `docs/api_list.md`.

- [ ] 2. Database: `databases/` (owner: database)
  - [ ] 2.1 Share links table in both schemas. Paths: `databases/postgres/migrations/0001_initial.sql`, `databases/sqlite/0001_initial.sql`. Edit in place (24.27.1, 24.27.2). Requirements: 24.29.2, 24.29.3, 24.29.15, 24.14.10. Contract 1.1.0. Columns: `id`, `map_id` (foreign key to maps, on delete cascade), `label` (up to 80 characters, nullable), `token_hash` (unique, SHA-256 hex), `created_by` (foreign key to users, nullable, kept for audit only), `created_at`, `expires_at` (not null, check `expires_at > created_at`), `revoked_at` (nullable). Index on `map_id`. Follow the pattern of `map_access_tokens.token_hash`. Acceptance: both schemas create the same tables and columns.
  - [ ] 2.2 Preferences columns. Paths: the same two files. Requirements: 24.29.11. Add `map_mode` (text, check in `standard` or `dataSaver`, default `standard`) and `respect_device_data_saver` (boolean, default true). Reconcile the existing drift: `user_preferences` lacks several fields that `preferences.json` declares, such as planFormat, annotationStyle, showStickers, accentColor, and fontFamily. Add the fields the contract requires, and list any others in the hand-off. Acceptance: every field in `preferences.json` has a column in both schemas, or the gap is listed.
  - [ ] 2.3 Audit actions. Paths: the same two files. Requirements: 24.10.4, 24.29.15. The action column is text, so `share_link.created` and `share_link.revoked` need no schema change. Acceptance: both schemas accept the new action names.
  - [ ] 2.4 Seeds. Path: `databases/postgres/seeds/`. Development data only. Add one map with one active, one expired, and one revoked share link. Store only hashes. Acceptance: the seed loads on a fresh schema.

- [ ] 3. Backend: `services/backend/` (owner: typescript-api)

  Dependencies first. `y-prosemirror`, `prosemirror-model`, and `prosemirror-schema-basic` need approval (see `docs/dependency-plan.md`). Nothing is installed until the user approves.

  - [ ] 3.1 Share link endpoints. Paths: `services/backend/src/api/`, `services/backend/src/services/`, `services/backend/src/db/`. Operations: `listShareLinks` (GET `/maps/{mapId}/share-links`), `createShareLink` (POST `/maps/{mapId}/share-links`), `revokeShareLink` (DELETE `/maps/{mapId}/share-links/{shareLinkId}`). Requirements: 24.29.1, 24.29.3, 24.29.4, 24.29.14. Rules: canInvite and an account holder. Guests get 403 GUEST_CANNOT_SHARE. Signed-out callers get 401. The active link cap returns 409 SHARE_LINK_LIMIT_REACHED. `expiresInDays` defaults to 7. Acceptance: a Vitest test for each rule, including a guest, a caller without canInvite, the cap, and a repeat revoke returning 204.
  - [ ] 3.2 Token generation. Path: `services/backend/src/services/share-link-service.ts` (new). Use `crypto.randomBytes(32)`, encoded as base64url. Store only the SHA-256 hash. Return the token once, in `url` as `{webBaseUrl}/#/share/{token}`. Requirements: 24.29.2. Acceptance: a unit test shows the stored value is a hash, and the list response carries no token or URL.
  - [ ] 3.3 Public share view. Operation: GET `/share-view` (`resolveShareLink`), security `shareLink` from header `X-Wayfinder-Share-Token`. Requirements: 24.29.5, 24.29.6, 24.29.7. Rules: unknown, expired, revoked, and missing tokens return the same 404 NOT_FOUND body. The response sets `Cache-Control: no-store`. The response has no member ids, emails, usernames, roles, or permissions. The plan is converted from the stored Yjs document to ProseMirror JSON at request time, limited to `prosemirror-schema-basic` nodes and marks. Acceptance: the four 404 cases return identical bodies, and a deleted block does not appear in the output.
  - [ ] 3.4 Rate limits. Paths: `services/backend/src/config/` and the throttler setup. Requirements: 10.2, 10.5. Add a share read group with limits per IP and per token. Values are configuration (10.5). Acceptance: exceeding the limit returns 429 RATE_LIMITED with `Retry-After`.
  - [ ] 3.5 Free promotions. Operation: `listPlacePromotions` (GET `/places/{placeId}/promotions`). Path: the promotions module in `services/backend/src/api/`. Requirements: 24.29.10. Security: `accountSession`, `mapAccess`, `shareLink`, or anonymous. No plan tier, quota, or allowance check. A caller with no account session must send `mapId`, or the response is 422 VALIDATION_FAILED. The place must be a stop on a map the caller can read, or the response is 404 NOT_FOUND. Acceptance: tests for a free-plan account, a guest, a share viewer, an anonymous caller without `mapId` (422), and a place on another map (404).
  - [ ] 3.6 Error codes. Path: the exception filter. Add GUEST_CANNOT_SHARE (403) and SHARE_LINK_LIMIT_REACHED (409). Acceptance: both return the shape in `packages/contracts/schemas/error.json`.
  - [ ] 3.7 Log redaction. Path: the logger configuration. Never log the share token, its hash, or `X-Wayfinder-Share-Token`. Acceptance: a test request with a token shows the token absent from the logs.
  - [ ] 3.8 Preferences. Path: the account preferences module. Accept `mapMode` (`standard` or `dataSaver`, default `standard`) and `respectDeviceDataSaver` (boolean, default true). Requirements: 24.29.11. Acceptance: an unknown `mapMode` returns 422 VALIDATION_FAILED, and new accounts get the defaults.
  - [ ] 3.9 Audit events. Path: the audit service. Write `share_link.created` and `share_link.revoked` as snapshot-level events, with no token and no user ID in the detail. Requirements: 24.10.4, 24.29.15. Acceptance: the events exist after create and revoke, and no token appears in them.

- [ ] 4. Web: `apps/web/` (owner: typescript-web)

  `qrcode`, `d3-geo`, `topojson-client`, `world-atlas`, and their types are already in `apps/web/package.json`. Verify they install before use.

  - [ ] 4.1 Share dialog. Paths: `apps/web/src/pages/` (`#/maps/:id/share`), `apps/web/src/lib/share/` (new). Calls `listShareLinks`, `createShareLink`, `revokeShareLink`. Requirements: 24.29.1 to 24.29.4. Controls: label, expiry (1 to 30 days, default 7), create, list, and revoke. Guests see no share controls. Acceptance: a pure-module test of the expiry validation and default.
  - [ ] 4.2 QR module. Path: `apps/web/src/lib/qr/` (new), one wrapper around `qrcode`. Error correction M, quiet zone 4 modules. PNG download (at least 256 px) and SVG download. Requirements: 24.29.9. Acceptance: a test that the encoded value equals the URL passed in, and nothing else.
  - [ ] 4.3 QR placements. The share dialog and the invitation dialog after creation, the public map share popover, and both print pages. Each QR has visible URL text and an accessible label. Requirements: 24.29.9. Acceptance: each placement has an `en` label string, and the accessible label is set.
  - [ ] 4.4 Native share. Web Share API, with a copy-link fallback. Requirements: 24.29.9. Acceptance: the fallback path is covered by a pure-function test.
  - [ ] 4.5 Share view page. Path: `apps/web/src/pages/` (`#/share/:token`). Reads the token from the hash and sends it in the `X-Wayfinder-Share-Token` header to `resolveShareLink`. Shows stops, route options, plan, and member labels. Shows the not-found page on 404. No edit, vote, chat, or comment controls. Requirements: 24.29.5, 24.29.7. Acceptance: a test that the token is not in the URL sent to the API.
  - [ ] 4.6 Print pages. `#/maps/:id/print` (member with canView, plan from the local Yjs document, QR only when the map is public) and `#/share/:token/print` (share view, QR of the share URL). Both use the static map and the current theme. Requirements: 24.29.8, 24.29.9, 24.29.12. Acceptance: the print stylesheet hides controls, and each QR prints at least 3 cm wide.
  - [ ] 4.7 Static map module. Path: `apps/web/src/lib/map/static/` (new). d3-geo projection fitted to stop bounds. TopoJSON through `topojson-client`. `countries-110m` for data-saver mode and `countries-50m` for fallback and print, both lazy-loaded. Stops as markers and routes as lines. No tile requests. Requirements: 24.29.12. Acceptance: a pure-module test that the projection fits the stop bounds, and a check that the data-saver path does not import the MapLibre module.
  - [ ] 4.8 Map wrapper. Path: `apps/web/src/lib/map/` (existing wrapper). In data-saver mode, do not import MapLibre. When MapLibre fails to load or WebGL is unavailable, switch to the static map. Set `data-map-state` to `static` and `data-map-mode` to `standard`, `data-saver`, or `fallback`. Keep `data-marker-count` and `data-route-count`. Requirements: 24.29.11, 24.29.12, 24.24.11, 24.24.15. Acceptance: the end-to-end test checks `data-map-state="static"` in data-saver mode, and route lines still render.
  - [ ] 4.9 Preferences UI. Path: the settings page. Map mode (standard or data saver) and `respectDeviceDataSaver`. Effective mode is `dataSaver` when `mapMode` is `dataSaver`, or when `respectDeviceDataSaver` is true and `navigator.connection.saveData` is true. Requirements: 24.29.11. Acceptance: a pure-function test of the effective-mode rule covering all four combinations.
  - [ ] 4.10 Promotions panel. Path: the place panel on the map page. Calls `listPlacePromotions` with `mapId`. Shows no plan-tier or allowance text. Requirements: 24.29.10. Acceptance: no billing or allowance text appears in the panel.
  - [ ] 4.11 Strings. Path: `apps/web/src/lib/i18n/locales/`. Add the new keys to `en`. The other 12 locales use English text until a native speaker reviews them (24.28.3, 24.28.10). Acceptance: every `en` key exists in each locale, or falls back to English.
  - [ ] 4.12 Tests. Vitest for pure modules, and Playwright for the share, print, and data-saver flows. Screenshots at 1920 by 1080 (24.24.10). Acceptance: the Playwright run covers create link, open share view, print page, and data-saver static map.

- [ ] 5. Testing (owner: testing)
  - [ ] 5.1 Run lint, type check, and build for `services/backend`, `apps/web`, and the contract validation, after tasks 3 and 4 are done. Report failures to the owning agent.

## Notes

- Requirement numbers refer to `requirements.md`. Where section 26 conflicts with 24.29.7, 24.29.7 wins.
- No package installs. Backend dependencies need approval first.
- No commits.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "2.2", "2.3", "2.4", "4.7", "4.8"] },
    { "id": 1, "tasks": ["3.1", "3.2", "3.4", "3.6", "3.7", "3.8", "3.9"] },
    { "id": 2, "tasks": ["3.3", "3.5", "4.1", "4.2", "4.4", "4.9", "4.10", "4.11"] },
    { "id": 3, "tasks": ["4.3", "4.5", "4.6", "4.12"] },
    { "id": 4, "tasks": ["5.1"] }
  ]
}
```

Dependencies: 3.1 needs 2.1. 3.8 needs 2.2. 3.9 needs 2.3. 3.3 needs 2.1 and the approved backend dependencies. 4.1 and 4.2 can use a mock that follows the contract until 3.1 lands. 4.5 and 4.6 need 3.3. 4.9 needs 3.8. 4.7 and 4.8 do not need the backend.

## Open items for the architect

- Share link cap default (20) and purge date for expired and revoked links: see requirements section 25.
- Print uses the 50 m dataset. Confirm in requirements section 25.
- The LLM promotion assist stays metered (requirements 24.29.10). Confirm.
