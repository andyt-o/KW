# Offline CI check: runs the app and MCP tool list in-process with no secrets or network.
import asyncio
import os
import secrets
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

from wayfinder_ai.config import get_settings
from wayfinder_ai.main import app
from wayfinder_ai.mcp_client import ToolHost
from wayfinder_ai.mcp_toolkit.keys import known_secrets

CLEARED_ENV = (
    "OPENROUTER_API_KEY",
    "VIETMAP_API_KEY",
    "GEOAPIFY_API_KEY",
    "FOURSQUARE_API_KEY",
    "TRAVELPAYOUTS_TOKEN",
)
EXPECTED_TOOLS = ["flight_prices", "geocode_place", "route_estimate", "search_places", "web_search"]
MAP_PATH = "/v1/map-assists"
TOKEN_HEADER = "X-Service-Token"


class CheckFailed(Exception):
    """Raised when an assertion does not hold; the message must not contain secrets."""


@dataclass(frozen=True)
class Context:
    client: httpx.AsyncClient
    secret: str


Check = Callable[[Context], Awaitable[None]]


def isolate_environment() -> str:
    secret = secrets.token_urlsafe(32)
    os.environ["AI_SERVICE_SECRET"] = secret
    for name in CLEARED_ENV:
        os.environ[name] = ""
    known_secrets.cache_clear()
    return secret


def expect(condition: bool, message: str) -> None:
    if not condition:
        raise CheckFailed(message)


def expect_error(response: httpx.Response, status: int, code: str) -> None:
    expect(response.status_code == status, f"status {response.status_code}, expected {status}")
    body: Any = response.json()
    expect(isinstance(body, dict) and set(body) == {"error"}, "error body is not {error: ...}")
    error = body["error"]
    expect(
        isinstance(error, dict) and set(error) == {"code", "message"},
        "error object does not have exactly code and message",
    )
    expect(error["code"] == code, f"error code {error['code']}, expected {code}")


def map_body() -> dict[str, Any]:
    return {
        "requestId": str(uuid.uuid4()),
        "map": {
            "mapId": str(uuid.uuid4()),
            "title": "Offline check",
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


async def check_environment(ctx: Context) -> None:
    settings = get_settings()
    expect(settings.OPENROUTER_API_KEY is None, "model key is still set; 503 check is invalid")
    for name in CLEARED_ENV:
        expect(getattr(settings, name) is None, f"{name} is still set")
    expect(
        settings.AI_SERVICE_SECRET is not None
        and settings.AI_SERVICE_SECRET.get_secret_value() == ctx.secret,
        "AI_SERVICE_SECRET was not isolated",
    )


async def check_health(ctx: Context) -> None:
    response = await ctx.client.get("/health")
    expect(response.status_code == 200, f"/health returned {response.status_code}")
    expect(response.json() == {"status": "ok"}, "/health body differs")


async def check_missing_token(ctx: Context) -> None:
    response = await ctx.client.post(MAP_PATH, json=map_body())
    expect_error(response, 401, "UNAUTHORIZED")


async def check_wrong_token(ctx: Context) -> None:
    response = await ctx.client.post(
        MAP_PATH, json=map_body(), headers={TOKEN_HEADER: "not-the-service-secret"}
    )
    expect_error(response, 401, "UNAUTHORIZED")


async def check_unknown_field(ctx: Context) -> None:
    body = map_body()
    body["unexpected"] = True
    response = await ctx.client.post(MAP_PATH, json=body, headers={TOKEN_HEADER: ctx.secret})
    expect_error(response, 422, "VALIDATION_FAILED")


async def check_model_unavailable(ctx: Context) -> None:
    response = await ctx.client.post(MAP_PATH, json=map_body(), headers={TOKEN_HEADER: ctx.secret})
    expect_error(response, 503, "MODEL_UNAVAILABLE")
    expect(ctx.secret not in response.text, "response body contains the service secret")


async def check_mcp_tools(_: Context) -> None:
    host = ToolHost(get_settings())
    await host.start()
    try:
        expect(host.names() == EXPECTED_TOOLS, f"MCP tools were {host.names()}")
    finally:
        await host.close()


CHECKS: list[tuple[str, Check]] = [
    ("environment isolated", check_environment),
    ("GET /health returns 200", check_health),
    ("map-assists without token returns 401", check_missing_token),
    ("map-assists with wrong token returns 401", check_wrong_token),
    ("map-assists unknown field returns 422", check_unknown_field),
    ("map-assists without model key returns 503", check_model_unavailable),
    ("MCP server lists five tools", check_mcp_tools),
]


async def main() -> None:
    secret = isolate_environment()
    passed = 0
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            ctx = Context(client=client, secret=secret)
            for name, check in CHECKS:
                try:
                    await check(ctx)
                except CheckFailed as exc:
                    print(f"[FAIL] {name}: {exc}")
                except Exception as exc:
                    print(f"[FAIL] {name}: error={type(exc).__name__}")
                else:
                    print(f"[PASS] {name}")
                    passed += 1
    print(f"summary: {passed}/{len(CHECKS)} ok")
    if passed != len(CHECKS):
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
