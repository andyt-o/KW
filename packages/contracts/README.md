# packages/contracts

Shared API contracts. This is the source of truth that the backend implements and every client generates types from.

- `openapi.yaml`: public HTTP API (OpenAPI 3.1) for the web, Android, and iOS clients
- `ai-service.yaml`: internal HTTP contract between `services/backend/` and the AI service in `services/ai/` (OpenAPI 3.1). Not served to clients. Only the backend calls it.
- `schemas/`: shared JSON Schema files, referenced from `openapi.yaml` and `ai-service.yaml` with `$ref`
  - `schemas/ai-*.json`: payloads for the internal AI service contract only (requests, responses, suggestions, sources, usage)
  - `schemas/assist-*.json`: public payloads for the AI assist operations in `openapi.yaml` (suggestions, sources, and the usage subset). No `providerRef` appears in them.

Owner: `architect` (`.kiro/agents/architect.md`). Change this package before changing any client or the backend. See `.kiro/skills/api-contract-design/SKILL.md`.
