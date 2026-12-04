# Live smoke test for the MCP toolkit: runs each tool once through mcp_client.ToolHost.
import argparse
import asyncio
import json
import re
import time
from datetime import date, timedelta
from typing import Any

from waytogether_ai.config import Settings, get_settings
from waytogether_ai.mcp_client import ToolHost

PAYLOAD_PREVIEW_CHARS = 400
URL_QUERY = re.compile(r"\?[^\s\"'<>,}\]]*")
ToolCall = tuple[str, dict[str, Any], str]


def calls_for(settings: Settings) -> list[ToolCall]:
    depart = (date.today() + timedelta(days=30)).isoformat()
    return [
        (
            "geocode_place",
            {"name": "Hoan Kiem Lake", "city": "Hanoi", "country_code": "VN"},
            "geocode VN (Vietmap first)",
        ),
        (
            "geocode_place",
            {"name": "Louvre", "city": "Paris", "country_code": "FR"},
            "geocode non-VN (Geoapify)",
        ),
        (
            "search_places",
            {"category": "cafe", "city": "Hanoi", "country_code": "VN"},
            "places by city",
        ),
        (
            "search_places",
            {
                "category": "restaurant",
                "latitude": 21.028,
                "longitude": 105.854,
                "limit": 5,
            },
            "places by coordinate",
        ),
        (
            "route_estimate",
            {
                "mode": "walk",
                "from_latitude": 21.0285,
                "from_longitude": 105.8542,
                "to_latitude": 21.0477,
                "to_longitude": 105.8366,
            },
            "walk, Hoan Kiem to West Lake",
        ),
        (
            "route_estimate",
            {
                "mode": "vehicle",
                "from_latitude": 21.0285,
                "from_longitude": 105.8542,
                "to_latitude": 21.0477,
                "to_longitude": 105.8366,
            },
            "vehicle, Hoan Kiem to West Lake",
        ),
        (
            "flight_prices",
            {"origin_iata": "HAN", "destination_iata": "SGN", "depart_date": depart},
            f"one-way departing {depart}",
        ),
        (
            "web_search",
            {"name": "Cong Caphe", "city": "Hanoi", "country": "Vietnam"},
            "OpenRouter web plugin",
        ),
    ]


def redact(text: str, secrets: list[str]) -> str:
    for secret in secrets:
        if secret:
            text = text.replace(secret, "[redacted]")
    return URL_QUERY.sub("?[query]", text)


def summarize(name: str, payload: object, mode: object) -> tuple[str, str, int | None]:
    if not isinstance(payload, dict):
        return "invalid", "-", None
    status = str(payload.get("status", "missing"))
    if name in ("geocode_place", "search_places"):
        places = payload.get("places")
        found = places if isinstance(places, list) else []
        providers = sorted({str(p.get("provider", "")) for p in found if isinstance(p, dict)})
        return status, ",".join(providers) or "-", len(found)
    if name == "route_estimate":
        provider = "geoapify" if mode == "walk" else "osrm"
        return status, provider, 1 if status == "ok" else 0
    if name == "flight_prices":
        offers = payload.get("offers")
        found = offers if isinstance(offers, list) else []
        return status, "travelpayouts", len(found)
    sources = payload.get("sources")
    found = sources if isinstance(sources, list) else []
    return status, "openrouter", len(found)


def _result_text(raw: object) -> str:
    if isinstance(raw, str):
        return raw
    if isinstance(raw, list):
        return "".join(str(block.get("text", "")) for block in raw if isinstance(block, dict))
    return ""


async def run_call(host: ToolHost, call: ToolCall, settings: Settings) -> bool:
    name, args, label = call
    secrets = [
        value.get_secret_value()
        for value in (
            settings.VIETMAP_API_KEY,
            settings.GEOAPIFY_API_KEY,
            settings.FOURSQUARE_API_KEY,
            settings.TRAVELPAYOUTS_TOKEN,
            settings.OPENROUTER_API_KEY,
        )
        if value is not None
    ]
    started = time.perf_counter()
    try:
        raw = await host.get(name).ainvoke(args)
    except Exception as exc:
        elapsed = time.perf_counter() - started
        message = redact(str(exc)[:PAYLOAD_PREVIEW_CHARS], secrets)
        print(f"[{name}] {label}\n  status=error type={type(exc).__name__} time={elapsed:.2f}s")
        print(f"  detail={message}")
        return False
    elapsed = time.perf_counter() - started
    try:
        payload: object = json.loads(_result_text(raw))
    except ValueError:
        payload = None
    status, provider, count = summarize(name, payload, args.get("mode"))
    preview = redact(json.dumps(payload, ensure_ascii=False), secrets)
    print(f"[{name}] {label}")
    print(
        f"  status={status} provider={provider} count={count if count is not None else '-'} "
        f"time={elapsed:.2f}s"
    )
    print(f"  payload={preview[:PAYLOAD_PREVIEW_CHARS]}")
    return status == "ok"


async def main() -> int:
    parser = argparse.ArgumentParser(description="Live smoke test for the WayTogether MCP tools.")
    parser.add_argument("--only", metavar="TOOL", help="run calls for one tool only")
    options = parser.parse_args()

    settings = get_settings()
    selected = [c for c in calls_for(settings) if options.only in (None, c[0])]
    if not selected:
        print(f"unknown tool: {options.only}")
        return 2

    host = ToolHost(settings)
    await host.start()
    try:
        print(f"tools={', '.join(host.names())}")
        results: list[bool] = []
        for call in selected:
            results.append(await run_call(host, call, settings))
    finally:
        await host.close()
    failed = results.count(False)
    print(f"summary: {len(results) - failed}/{len(results)} ok")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
