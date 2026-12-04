---
name: cross-stack-feature-planning
description: Break a WayTogether feature into per-area tasks across the contracts, database, NestJS backend, and Svelte web client. Use when a feature touches more than one area.
---

# Cross-Stack Feature Planning

## Authority

- Start from `.kiro/specs/waytogether-trip-planner/requirements.md`. Cite the requirement numbers the feature implements.
- Visual behavior comes from `.kiro/specs/styling.md`.
- Page placement and status come from `docs/pages.md`.
- Provider choices come from `docs/api_list.md`.

## When to use

A feature touches two or more of: `packages/contracts/`, `databases/postgres/`, `services/backend/`, `apps/web/`.

## Steps

1. **State the user behavior.** Write 2 to 4 sentences describing what the user does and sees on the web client. Name the page from `docs/pages.md`.
2. **List the data.** Identify entities, fields, and where they are stored. Note which fields are location data and handle them under requirements section 12.
3. **Identify the contract change.** Name new or changed endpoints and payloads. Use the `api-contract-design` skill for details.
4. **Split by owner.** Produce one task per area:
   - `packages/contracts`: architect
   - `databases/postgres`: database agent
   - `services/backend`: typescript-api agent
   - `apps/web`: typescript-web agent
   - `apps/android`, `apps/ios`: their agents, only in phase 2 and phase 3
5. **Order the work.** Contracts first, then database, then backend, then the web client. A client may build against a mock once the contract is merged.
6. **Write acceptance checks.** Each task gets one observable check, for example "GET /places returns 200 with the shape in `Place`".

## Output

A short plan with: behavior summary, contract change, ordered task list (owner, files, requirement numbers, check), and open questions.

## Checks

- Every area touched has exactly one owner.
- No task edits a path outside its owner's area.
- Mobile work appears only where the phase allows it (requirements 15.2).
- Open questions are listed, not guessed.
