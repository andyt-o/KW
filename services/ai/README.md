# Wayfinder AI service

The Python AI service is in active production development as the internal agentic workflow service for Wayfinder. It uses LangChain and LangGraph and is called only by `services/backend/` over internal HTTP. Clients never call it directly. The backend supplies the data the service needs; this service has no database access of its own.

## Runtime

- Python 3.12 or newer.
- FastAPI application entry point: `src/wayfinder_ai/main.py`.
- Dependencies and version ranges: `pyproject.toml`.
- The service's agent workflow uses LangGraph and LangChain with the OpenRouter integration.
- `OPENROUTER_API_KEY` is read from the service environment for Wayfinder-key runs. User BYOK keys are passed by the backend for a single run and kept in memory only.
- Keep secrets out of source, prompts, graph state, tool arguments, tool output, logs, and errors.

## Service boundaries

- Only `services/backend/` calls this service, using the internal API contract in `packages/contracts/`.
- The backend handles user authorization, encrypts BYOK keys at rest, decrypts them only for a run, and sends the key to this service for that request.
- The AI service does not access databases directly. It must not send user tokens, cookies, or backend credentials to external hosts.
- Do not return provider keys to clients or log tokens, keys, or user prompt contents.
- Cap model tokens, tool calls, and runtime for each request.

## Model and configuration

- `OPENROUTER_MODEL` defaults to `nvidia/nemotron-3.5-super-vl:free`, chosen by live tests: a compose-style JSON call took 8.6 s, and the full map assist about 10 to 16 s. `recursive/flint-v1.1:free` (58 to 125 s) and `baidu/ernie-5.5-flash-preview:free` (100 to 120 s) exceeded the 60 s run cap. Flint supports tool calling and `json_object`, but not strict `json_schema`.
- `OPENROUTER_STRUCTURED_METHOD` selects how structured output is requested (`src/wayfinder_ai/llm.py`):
  - `json_mode` (default): sends `response_format: {"type": "json_object"}`, adds the Pydantic JSON Schema as a system message, and validates the reply with Pydantic. One retry after a validation failure, with the error summary only, and only when at least 20 seconds remain before the run deadline; then `MODEL_UNAVAILABLE`.
  - `json_schema`: LangChain `with_structured_output` with `json_schema`, no strict flag. Flint rejects it with 400 or empty content.
  - `function_calling`: forced tool call. Works on Flint but took about 53 s with about 1100 reasoning tokens in testing, so avoid it there.
- `OPENROUTER_REASONING_EFFORT` (`none|low|medium|high`, default `low`) is sent as `reasoning.effort` on every model call. Reasoning tokens count against each call's completion cap. In a probe with `response_format: json_object` and a 900-token cap, `low` used about 1000 reasoning tokens and returned empty content with `finish_reason: length`. `effort: none` and `reasoning: {"enabled": false}` both returned HTTP 400 in the same probe. No tested setting has returned valid JSON yet.
- Shell environment variables take priority over `.env` files. An exported `OPENROUTER_MODEL` overrides the file value.

## Map-assist call path

- `/v1/map-assists` gathers evidence in code: provider lookups (`search_places`, `route_estimate`) and, for Wayfinder-key runs, `web_search`.
- Compose sees at most 8 evidence items in compact form: name, category, and address for places; title and a short excerpt for web items; mode and endpoints for routes; key fields for flights. Coordinates and URLs stay out of the model input.
- The compose reply has at most 5 proposals, each with an evidence ID, an optional place name for web items, and a rationale of at most 160 characters. Promotions and transport are evidence IDs only. The service builds place facts, promotion records, and transport summaries from the evidence in code.
- Per-call completion caps: `AI_COMPOSE_MAX_TOKENS` (default 2000) for compose, `AI_AGENT_MAX_TOKENS` (default 800) for each fallback agent turn. Each must not exceed `AI_MAX_COMPLETION_TOKENS`.
- With `json_mode`, a compose retry runs only if at least 20 seconds remain before the run deadline.
- When the gathered evidence is empty, a bounded fallback runs: at most 2 model turns with `geocode_place` and `flight_prices` tools, then one compose call only if evidence was found. A run with no evidence returns empty lists without a compose call.
- Caps: `AI_MAX_TOOL_CALLS`, `AI_MAX_WEB_SEARCHES`, `AI_MAX_COMPLETION_TOKENS`, and `AI_RUN_TIMEOUT_SECONDS` apply to every path.

## Discover-assist call path

- One structured call ranks the candidate maps. Each candidate is sent in compact form: title, up to 5 stops and 5 tags, and a 200-character description.
- The reply has at most 6 results, each with a `mapId` from the candidates, a score from 0 to 1, and a reason of at most 120 characters.
- The call uses `AI_DISCOVER_MAX_TOKENS` (default 1500) as its completion cap.

## Smoke test

- `uv run python scripts/smoke_model.py --quick --with-map` runs one chat call, one structured call, `/v1/discover-assists`, and `/v1/map-assists`, printing elapsed time per step and status codes. Without flags it runs the full sequence.
- The script prints no keys. It needs `OPENROUTER_API_KEY` in the root or service `.env`, or in the process environment.
- Each step is counted. A failing step (exception, non-200 response, or an empty `results` list from discover-assists) prints `FAILED`, and the script ends with `summary: N/M ok` and exits 1.
- `--map-timeout-ok` reports a map-assists `BUDGET_EXCEEDED` (HTTP 429) as `WARN`. A WARN step counts as ok in the summary.

## Tests and benchmark

- `uv run pytest -q` runs the suite in `tests/` (98 tests). It uses a fake chat model and fake MCP tools, so it needs no keys and makes no network calls. Config is in `[tool.pytest.ini_options]` in `pyproject.toml`.
- `tests/conftest.py` provides the fixtures: a clean provider environment, `wire` to swap in the fake model and tools, and `post` to call the app in-process. `tests/fakes.py` holds the canned requests and replies, and `scripts/bench.py` reuses it.
- `uv run python scripts/bench.py` runs 19 offline cases (validation, serialization, sanitizer, tool and draft parsing, graph runs, model construction, and the HTTP routes) and prints ops/sec, p50, and p95. Options: `--iterations N`, `--only SUBSTR`, `--json PATH`, `--profile NAME` (cProfile of one case).
- The bench needs no keys. It clears provider keys from the environment and replaces the chat model, but it still runs BYOK and Wayfinder key selection.

## CI (`.github/workflows/ai.yml`)

- Runs on pushes and pull requests to `main`, weekly (Monday 06:00 UTC), and on manual dispatch with `model` and `run_timeout_seconds` inputs. The model can also be set with the repository variable `OPENROUTER_MODEL`.
- `ai-offline` (no secrets): `uv sync --locked`, `ruff check`, `ruff format --check`, `scripts/check_offline.py`, `pytest -q`, and `scripts/bench.py --iterations 20` as a smoke run with no timing thresholds.
- `check_offline.py` makes no network calls. It sets a random `AI_SERVICE_SECRET`, clears the model and provider keys, runs the FastAPI app in-process, and checks `/health`, the 401, 422, and 503 error responses, and the five MCP tool names. It exits 1 if any check fails.
- `ai-live`: `smoke_tools.py` and `smoke_model.py --quick --with-map`. Needs the secrets `OPENROUTER_API_KEY`, `GEOAPIFY_API_KEY`, `VIETMAP_API_KEY`, `FOURSQUARE_API_KEY`, and `TRAVELPAYOUTS_TOKEN`.
- Live runs (manual or scheduled): `uv run python scripts/smoke_model.py --quick --with-map --map-timeout-ok`, with `OPENROUTER_API_KEY` supplied from a CI secret. Drop `--quick` for the full sequence.
- Both scripts run from `services/ai/`. Neither one changes dependencies, so `uv` only reads `uv.lock`.

## Dependencies

The Python dependency set and its declared version ranges in `pyproject.toml` are maintained as provided and must remain locked and untouched unless the project owner explicitly requests a dependency change. Do not upgrade, replace, or add dependencies as part of workflow implementation.

The project owner approved these changes for the service implementation:

- `mcp>=1.30.0,<2` and `langchain-mcp-adapters>=0.3.2,<1`, for the MCP tool server (`src/wayfinder_ai/mcp_toolkit/`) and its LangChain client.
- The `hatchling>=1.33.0,<2` build backend, with the wheel package set to `src/wayfinder_ai`.
- `pytest>=9.2.0` as a development dependency in the `dev` group, for `tests/`. Added with `uv add --dev pytest`. No other package was added.

Environment variable names and placeholder values are in `.env.example`. Copy it to `.env` and keep the real values out of git.

See `docs/ai-security.md` for detailed security boundaries and `docs/plans.md` for BYOK and usage limits.
