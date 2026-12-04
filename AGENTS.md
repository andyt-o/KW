# AGENTS.md

Guide for AI agents working in the Wayfinder monorepo. Read this first, then the steering files in `.kiro/steering/` and the agent file that matches your task in `.kiro/agents/`.

## Project

Wayfinder is a group trip planner. A group plans one trip together: a shared rich-text plan, places and dates as stops, transport and route options, and promotions linked to places. Several members edit the same plan at once.

Wayfinder is one application built from several parts.

- Web client: TypeScript, Svelte 5, Vite. Path: `apps/web/` (package `@wayfinder/web`). First release.
- Backend API: TypeScript, NestJS 11 on Fastify. Path: `services/backend/` (package `@wayfinder/backend`). Includes the Hocuspocus collaboration server.
- Android app: Kotlin, Jetpack Compose. Path: `apps/android/`. Phase 2.
- iOS app: Swift, SwiftUI. Path: `apps/ios/`. Phase 3.
- API contracts: OpenAPI 3.1 and JSON Schema. Path: `packages/contracts/`.
- Relational data: PostgreSQL with PostGIS, production on Neon. Path: `databases/postgres/`. Development and unit tests use SQLite from `databases/sqlite/`.
- Deferred Python service for future LLM assessment. Path: `services/ai/` (holds only a README until that work starts). Only `services/backend/` may call it.

Product domain: maps, geocoding, routing, and promotions. Provider choices and their free-tier limits are in `docs/api_list.md`, `docs/map-provider-keys.md`, and `docs/constraints.md`.

Authority, highest first:

- Requirements: `.kiro/specs/wayfinder-trip-planner/requirements.md`. Section 24 holds the current decisions. Sections 22 and 23 point to section 25, the open questions.
- Visual design: `.kiro/specs/styling.md`.
- Page plan: `docs/pages.md`. Schema plan: `docs/schema-plan.md`. Dependency plan: `docs/dependency-plan.md`.
- Steering files in `.kiro/steering/` describe the stack and standards. If they disagree with the specs, the specs win.

Older text in requirements sections 3, 12, and 24 is superseded by later sections. Use the newest decision.

## Repository layout

```
Wayfinder/
├── AGENTS.md              # this file
├── .kiro/
│   ├── agents/            # one markdown profile per agent
│   ├── specs/             # requirements, styling, and other specs
│   ├── steering/          # always-on project context and standards
│   └── skills/            # one SKILL.md per agent capability
├── apps/
│   ├── web/               # Svelte 5 client (TypeScript)
│   ├── android/           # Kotlin, phase 2
│   └── ios/               # Swift, phase 3
├── services/
│   ├── backend/           # NestJS 11 on Fastify (TypeScript)
│   └── ai/                # deferred Python service, README only
├── packages/
│   └── contracts/         # OpenAPI and JSON Schema (source of truth)
├── databases/
│   ├── postgres/          # PostgreSQL migrations and seeds
│   └── sqlite/            # SQLite development and test schema
└── docs/                  # local reference docs, ignored by git
```

`services/api/` is an empty leftover from the earlier Python stack. Do not add code there.

## Agents

- architect: cross-stack design, API contracts, and task breakdown. Profile: `.kiro/agents/architect.md`
- typescript-api: owns `services/backend/`, and `services/ai/` until a Python agent exists. Profile: `.kiro/agents/typescript-api.md`
- typescript-web: owns `apps/web/`. Profile: `.kiro/agents/typescript-web.md`
- swift-ios: owns `apps/ios/`. Profile: `.kiro/agents/swift-ios.md`
- kotlin-android: owns `apps/android/`. Profile: `.kiro/agents/kotlin-android.md`
- database: owns `databases/`. Profile: `.kiro/agents/database.md`

Skills are the concrete procedures for each agent capability. They are in `.kiro/skills/<skill-name>/SKILL.md`.

## Stack summary

- Web: Svelte 5 with runes, Vite, TypeScript in strict mode. Client-side hash routing. Rich text through ProseMirror bound to Yjs with `y-prosemirror`. Maps through MapLibre GL JS 6.0.0, with a v5 fallback (`maplibre-gl-v5`) behind one wrapper module.
- Backend: NestJS 11 on Fastify, raw SQL through `pg` with no ORM, `crypto.scrypt` for passwords, `class-validator` for DTOs, Hocuspocus with Yjs for collaboration.
- Data: PostgreSQL with PostGIS in production. SQLite for development and unit tests. Spatial queries run on PostgreSQL only.
- Contracts: `packages/contracts/openapi.yaml` for the HTTP API. Clients and the backend derive types from it. Do not hand-write duplicate DTOs.
- Package manager: pnpm 10 or newer. Node.js 22 or newer.
- Rate limits and caches: Redis is not added yet. Add it when a second backend instance is planned.
- Hosting on free tiers: Cloudflare Pages and Workers for static assets and edge tasks, Render for collaboration (WebSockets), Neon for PostgreSQL. Free-tier limits are in `docs/constraints.md`.

## Ground rules

1. **Stay in your lane.** Edit only the paths your agent owns. If a change needs another area, stop and hand it off through the architect, or change `packages/contracts/` first.
2. **Contracts come first.** An API change starts in `packages/contracts/`. Clients and the backend are then updated to match it.
3. **Schema files are edited in place until the first production deploy.** There is no production database yet, so `databases/postgres/migrations/*.sql` and `databases/sqlite/0001_initial.sql` may be edited and consolidated. No new file or rollback note is needed (requirements 24.27). From the first production deploy on Neon, migrations are append-only: never edit a merged migration, and add a new numbered file with a documented rollback.
4. **No secrets in the repo.** Keep keys in environment variables or the platform keychain. Commit only `.env.example`-style templates. Do not put secrets in `.md` files either.
5. **Map provider keys are never hardcoded.** Read them from configuration. Never return a provider key to a client unless the requirements record that decision.
6. **Match existing conventions.** When a directory already has a pattern, follow it. When it does not, follow the stack's idiomatic style and the steering files.
7. **Tests only when asked.** Write tests when a task requests them, using the testing skill for your stack.
8. **No package installs without approval.** Do not run `pnpm install` or any other package-manager command until the user approves it.
9. **Verify before reporting.** Run the lint, type check, and build commands for the code you touched, and report any that you could not run.
10. **Documentation format.** Use lists and headers in `.md` files. Do not use tables.

## Comments

- One header comment per source file, one line, stating what the file is for and where it is used. Example: `// WebGL2 check used by the map wrapper to choose MapLibre v6 or v5.`
- Nothing else is commented. Do not narrate reasoning, restate the code, or record why a choice was made; design decisions belong in `.kiro/specs/`, the pull request, or the commit message.
- Use the language's syntax: `//` in TypeScript and JavaScript, `<!-- -->` in Svelte and HTML, `/* */` at the top of CSS, `#` in YAML, `--` in SQL.
- Skip the header where comments are not allowed in the format (JSON) or where the file is generated.
- TODOs are the one exception to the header-only rule, and they carry an issue reference.

## Naming

- Product name: Wayfinder. Package scopes: `@wayfinder/*`. Error class: `WayfinderError`. Browser storage key prefix: `wayfinder.`.
- Schema `$id` base: `https://wayfinder.example/schemas/`.
- Spec folder: `.kiro/specs/wayfinder-trip-planner/`.
- Svelte components and pages: `PascalCase.svelte`.
- Migrations: `NNNN_short_description.sql`, zero-padded and monotonic.
- Contract paths: plural nouns (`/places`, `/routes`, `/geocode`).

## Commit messages

Use Conventional Commits with a scope that matches the area: `feat(api): ...` for the backend, `fix(web): ...`, `db(postgres): ...`, `contracts: ...`.

Nothing is committed yet. Do not commit unless the user asks.

## Definition of done

- The change is limited to the owned paths, or the hand-off to other areas is stated.
- Contracts are updated when an API changed.
- Schema changes follow ground rule 3: edited in place before the first production deploy, and a new numbered migration with a rollback after it.
- Lint, type check, and build pass for the touched packages, or the failures are reported.
- No secrets, local data, build output, or `docs/` content is committed. See `.gitignore`.
