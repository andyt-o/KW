---
name: nestjs-endpoint-development
description: Add or change NestJS endpoints in services/backend to implement WayTogether contracts. Use when writing controllers, DTOs, services, or database access for an API operation.
---

# NestJS Endpoint Development

## Authority

- The operation is defined in `packages/contracts/openapi.yaml`. Implementation must match it exactly.
- Behavior, auth roles, rate limits, and privacy rules come from statements in `.kiro/specs/waytogether-trip-planner/requirements.md`.

## When to use

Implementing a new or changed operation from `packages/contracts/openapi.yaml`.

## Steps

1. **Read the contract.** Find the `operationId`, its schemas, and its security requirement.
2. **Add the DTOs.** Put request and response DTOs near the module in `src/api/<resource>/`. Validate with `class-validator` decorators and `class-transformer` where input shape differs.
3. **Write the controller.** Add a thin controller in `src/api/<resource>/`. It parses input, calls a service, and returns the result. Set the route from the contract path and method.
4. **Put logic in a service.** Business rules live in `src/services/<resource>.service.ts`. Services receive plain values, not `FastifyRequest`.
5. **Persist safely.** Use the `pg` pool from `src/db/`. Raw SQL with bound parameters only (`$1`, `$2`). No ORM.
6. **Map errors.** Throw domain errors in services and convert them to the shared shape `{ "error": { "code", "message" } }` in one exception filter, not per route.
7. **Enforce access.** Add the role guard to every trip operation (requirements 13.3), and keep the throttler settings per endpoint group (section 10).
8. **Check.** Run `pnpm --filter @waytogether/backend lint`, `typecheck`, and `build`, and start the app to confirm the operation appears in the NestJS OpenAPI output with the expected shape.

## Checks

- The contract and the implementation agree on path, method, `operationId`, request shape, and response shape.
- No provider key, database URL, or secret is hardcoded. They come from `@nestjs/config`.
- Unauthenticated access is rejected on every operation that requires auth, and a viewer is rejected on write operations.
- Logs contain no tokens or raw coordinates tied to a user.
