---
name: api-contract-design
description: Design and version WayTogether HTTP API contracts in OpenAPI 3.1 under packages/contracts. Use when adding or changing an endpoint or shared payload.
---

# API Contract Design

## Authority

- Product behavior: `.kiro/specs/waytogether-trip-planner/requirements.md`. An operation exists because a numbered requirement needs it.
- Page and client needs: `docs/pages.md`.
- Provider constraints that shape payloads: `docs/api_list.md`.
- If a payload would force a provider detail into a client, reshape the contract instead.

## When to use

Any new endpoint, a change to request or response shape, or a new shared JSON Schema.

## Steps

1. **Locate the contract.** Edit `packages/contracts/openapi.yaml`. Put reusable shapes in `packages/contracts/schemas/` and reference them with `$ref`. The existing shared error schema is `schemas/error.json`.
2. **Name the resource.** Use plural nouns and kebab-case paths: `/places`, `/routes`, `/geocode`, `/reverse-geocode`.
3. **Define the error shape.** Every error response uses `{ "error": { "code": string, "message": string } }` and references the shared `Error` schema.
4. **Mark location precision.** Coordinates use `number` with `format: double`, and the description states the precision the endpoint accepts or returns (requirements 6.5).
5. **Document auth.** Set `security` per operation. Do not leave an operation without an explicit security requirement unless it is public by design.
6. **Version on breaking change.** Additive changes (new optional fields, new endpoints) stay in `v1`. Removing or renaming a field, or changing its type, moves to `/v2`.
7. **Validate.** Run an OpenAPI linter (for example Spectral) and confirm the file parses as OpenAPI 3.1.

## Checks

- Every operation has an `operationId`, a summary, and documented responses for success and each expected error.
- The requirement number that motivates the operation appears in its description.
- No response shape is duplicated inline when a shared schema exists.
- No provider key, provider type, or provider name appears in a payload.
- Breaking changes are called out in the hand-off to the architect and the affected clients.
