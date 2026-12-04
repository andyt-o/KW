# Live smoke test for the model, MCP tools, and /v1 endpoints; exits 1 on any failed step.
import argparse
import asyncio
import enum
import os
import secrets
import time
import uuid
from collections.abc import Awaitable, Callable

os.environ["AI_SERVICE_SECRET"] = secrets.token_urlsafe(32)

import httpx
from langchain_core.messages import HumanMessage
from langchain_core.tools import tool
from pydantic import BaseModel

from waytogether_ai.config import get_settings
from waytogether_ai.errors import WayTogetherError
from waytogether_ai.llm import KeySource, build_model_access, structured, usage_record
from waytogether_ai.main import app
from waytogether_ai.mcp_client import ToolHost

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
BUDGET_EXCEEDED = "BUDGET_EXCEEDED"


class Outcome(enum.Enum):
    OK = "ok"
    WARN = "warn"
    FAIL = "fail"
    SKIPPED = "skipped"


class StepFailed(Exception):
    """Raised by a step to fail with a message that holds no secrets."""


Step = Callable[[], Awaitable[Outcome]]


@tool
def lookup_country_code(city: str) -> str:
    """Return the ISO country code for a city name."""
    return "VN"


class CityFact(BaseModel):
    name: str
    country_code: str


def _describe(exc: Exception) -> str:
    if isinstance(exc, WayTogetherError):
        return f"code={exc.code.value}"
    if isinstance(exc, StepFailed):
        return str(exc)
    return f"error={type(exc).__name__}"


async def step_chat(settings) -> Outcome:
    access = build_model_access(settings, None)
    started = time.perf_counter()
    message = await access.model.ainvoke([HumanMessage("Reply with the single word OK.")])
    elapsed = time.perf_counter() - started
    record = usage_record(message)
    print(
        f"[1 chat] model={message.response_metadata.get('model_name')} "
        f"latency={elapsed:.2f}s prompt_tokens={record.prompt_tokens} "
        f"completion_tokens={record.completion_tokens} text={message.content!r}"
    )
    return Outcome.OK


async def step_tool_call(settings) -> Outcome:
    access = build_model_access(settings, None)
    model = access.model.bind_tools([lookup_country_code])
    message = await model.ainvoke(
        [
            HumanMessage(
                "Call the lookup_country_code tool with city 'Hanoi'. Do not answer directly."
            )
        ]
    )
    calls = [(c["name"], c["args"]) for c in message.tool_calls]
    print(f"[2 tool] tool_calls={calls if calls else 'NONE'}")
    if not calls:
        raise StepFailed("no tool call returned")
    return Outcome.OK


async def step_structured(settings) -> Outcome:
    access = build_model_access(settings, None)
    messages = [HumanMessage("City: Hanoi, Vietnam. Return name and ISO country_code.")]
    fact, record = await structured(access, CityFact, messages)
    print(
        f"[3 structured] method={access.structured_method} parsed={fact.model_dump()} "
        f"completion_tokens={record.completion_tokens}"
    )
    return Outcome.OK


async def step_web_plugin(settings) -> Outcome:
    key = settings.OPENROUTER_API_KEY
    if key is None:
        print("[4 web] SKIPPED no OPENROUTER_API_KEY")
        return Outcome.SKIPPED
    payload = {
        "model": settings.OPENROUTER_MODEL,
        "messages": [
            {"role": "user", "content": "Name one well-known cafe in Hanoi with a source."}
        ],
        "plugins": [{"id": "web", "max_results": 5}],
    }
    headers = {"Authorization": f"Bearer {key.get_secret_value()}"}
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(OPENROUTER_URL, json=payload, headers=headers)
    if response.status_code != 200:
        raise StepFailed(f"status={response.status_code}")
    body = response.json()
    message = body["choices"][0]["message"]
    citations = [a for a in message.get("annotations") or [] if a.get("type") == "url_citation"]
    print(f"[4 web] status=200 url_citation_count={len(citations)}")
    return Outcome.OK


async def step_mcp(settings) -> Outcome:
    tools = ToolHost(settings)
    await tools.start()
    try:
        print(f"[5 mcp] tools={tools.names()}")
        geo = await tools.get("geocode_place").ainvoke(
            {"name": "Ben Thanh Market", "city": "Ho Chi Minh City", "country_code": "VN"}
        )
        print(f"[5 mcp] geocode_place={str(geo)[:300]}")
        found = await tools.get("search_places").ainvoke(
            {"category": "cafe", "city": "Hanoi", "country_code": "VN"}
        )
        print(f"[5 mcp] search_places={str(found)[:300]}")
    finally:
        await tools.close()
    return Outcome.OK


def _map_body() -> dict:
    return {
        "requestId": str(uuid.uuid4()),
        "map": {
            "mapId": str(uuid.uuid4()),
            "title": "Hanoi weekend",
            "countryCode": "VN",
            "stops": [
                {"name": "Hoan Kiem Lake", "latitude": 21.0285, "longitude": 105.8542, "date": None}
            ],
        },
        "intent": {
            "kind": "suggest_places",
            "category": "cafe",
            "city": "Hanoi",
            "country": "Vietnam",
            "near": None,
            "dates": None,
            "note": None,
        },
    }


def _discover_body() -> dict:
    candidates = [
        {
            "mapId": str(uuid.uuid4()),
            "title": f"Candidate {index}",
            "description": None,
            "countryCode": "VN",
            "stopNames": ["Hoan Kiem Lake"],
            "tags": ["food"],
        }
        for index in range(3)
    ]
    return {
        "requestId": str(uuid.uuid4()),
        "interests": {
            "destination": "Hanoi",
            "countryCode": "VN",
            "themes": ["food", "coffee"],
            "note": None,
        },
        "candidates": candidates,
    }


def _error_code(response: httpx.Response) -> str | None:
    try:
        data = response.json()
    except ValueError:
        return None
    error = data.get("error") if isinstance(data, dict) else None
    code = error.get("code") if isinstance(error, dict) else None
    return code if isinstance(code, str) else None


async def _post_endpoint(
    client: httpx.AsyncClient, label: str, path: str, body: dict, headers: dict[str, str]
) -> httpx.Response:
    started = time.perf_counter()
    response = await client.post(path, json=body, headers=headers)
    elapsed = time.perf_counter() - started
    print(f"[{label}] status={response.status_code} elapsed={elapsed:.2f}s")
    return response


async def step_map_endpoint(
    client: httpx.AsyncClient, headers: dict[str, str], *, map_timeout_ok: bool
) -> Outcome:
    label = "6 map-assists"
    response = await _post_endpoint(client, label, "/v1/map-assists", _map_body(), headers)
    is_budget = response.status_code == 429 and _error_code(response) == BUDGET_EXCEEDED
    if is_budget and map_timeout_ok:
        print(f"[{label}] WARN code={BUDGET_EXCEEDED} not counted as a failure")
        return Outcome.WARN
    if response.status_code != 200:
        code = _error_code(response) or "none"
        raise StepFailed(f"status={response.status_code} code={code}")
    data = response.json()
    print(
        f"[{label}] proposals={len(data['proposals'])} "
        f"promotions={len(data['promotions'])} transport={len(data['transport'])} "
        f"usage={data['usage']}"
    )
    return Outcome.OK


async def step_discover_endpoint(client: httpx.AsyncClient, headers: dict[str, str]) -> Outcome:
    label = "6 discover-assists"
    response = await _post_endpoint(
        client, label, "/v1/discover-assists", _discover_body(), headers
    )
    if response.status_code != 200:
        code = _error_code(response) or "none"
        raise StepFailed(f"status={response.status_code} code={code}")
    data = response.json()
    print(f"[{label}] results={len(data['results'])} usage={data['usage']}")
    if not data["results"]:
        raise StepFailed("results=0")
    return Outcome.OK


async def run_step(label: str, step: Step) -> Outcome:
    started = time.perf_counter()
    try:
        outcome = await step()
    except Exception as exc:
        print(f"[{label}] FAILED {_describe(exc)}")
        outcome = Outcome.FAIL
    print(f"[{label}] step_elapsed={time.perf_counter() - started:.2f}s")
    return outcome


async def run_endpoints(*, with_map: bool, map_timeout_ok: bool) -> list[Outcome]:
    headers = {"X-Service-Token": os.environ["AI_SERVICE_SECRET"]}
    outcomes: list[Outcome] = []
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            if with_map:
                outcomes.append(
                    await run_step(
                        "6 map-assists",
                        lambda: step_map_endpoint(client, headers, map_timeout_ok=map_timeout_ok),
                    )
                )
            outcomes.append(
                await run_step(
                    "6 discover-assists", lambda: step_discover_endpoint(client, headers)
                )
            )
    return outcomes


async def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Live smoke test for the AI service.")
    parser.add_argument(
        "--quick",
        action="store_true",
        help="Run only one chat call, one structured call, and discover-assists.",
    )
    parser.add_argument(
        "--with-map",
        action="store_true",
        help="In quick mode, also run map-assists.",
    )
    parser.add_argument(
        "--map-timeout-ok",
        action="store_true",
        help="Report a map-assists BUDGET_EXCEEDED (429) as WARN instead of a failure.",
    )
    args = parser.parse_args(argv)

    settings = get_settings()
    if settings.OPENROUTER_API_KEY is None:
        raise SystemExit("OPENROUTER_API_KEY is not set in the root or service .env")
    print(
        f"model={settings.OPENROUTER_MODEL} key_source={KeySource.WAYTOGETHER.value} "
        f"structured_method={settings.OPENROUTER_STRUCTURED_METHOD} "
        f"reasoning_effort={settings.OPENROUTER_REASONING_EFFORT} "
        f"mode={'quick' if args.quick else 'full'}"
    )
    steps: list[tuple[str, Step]]
    if args.quick:
        steps = [
            ("1 chat", lambda: step_chat(settings)),
            ("3 structured", lambda: step_structured(settings)),
        ]
    else:
        steps = [
            ("1 chat", lambda: step_chat(settings)),
            ("2 tool", lambda: step_tool_call(settings)),
            ("3 structured", lambda: step_structured(settings)),
            ("4 web", lambda: step_web_plugin(settings)),
            ("5 mcp", lambda: step_mcp(settings)),
        ]
    outcomes: list[Outcome] = []
    for label, step in steps:
        outcomes.append(await run_step(label, step))
    outcomes += await run_endpoints(
        with_map=(not args.quick) or args.with_map,
        map_timeout_ok=args.map_timeout_ok,
    )

    counted = [outcome for outcome in outcomes if outcome is not Outcome.SKIPPED]
    failed = outcomes.count(Outcome.FAIL)
    print(f"summary: {len(counted) - failed}/{len(counted)} ok")
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
