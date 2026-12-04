# FastMCP server that exposes the WayTogether provider tools to the backend over stdio.
from datetime import date
from typing import Annotated, Literal

from mcp.server.fastmcp import FastMCP
from pydantic import Field

from waytogether_ai.mcp_toolkit.http import ProviderError
from waytogether_ai.mcp_toolkit.providers import flights, geocoding, places, routing
from waytogether_ai.mcp_toolkit.providers import web_search as web_lookup
from waytogether_ai.mcp_toolkit.sanitize import clean_identifier, clean_number, clean_text

mcp = FastMCP("waytogether-tools")

_LATITUDE = Field(ge=-90, le=90)
_LONGITUDE = Field(ge=-180, le=180)


def _text(value: object, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    return clean_text(value, limit) or None


def _identifier(value: object, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    return clean_identifier(value, limit)


def _clean_places(found: list[dict[str, object]], limit: int) -> list[dict[str, object]]:
    cleaned: list[dict[str, object]] = []
    for item in found:
        latitude = clean_number(item.get("latitude"))
        longitude = clean_number(item.get("longitude"))
        if latitude is None or longitude is None:
            continue
        if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
            continue
        cleaned.append(
            {
                "provider": _text(item.get("provider"), 60) or "",
                "name": _text(item.get("name"), 200) or "",
                "address": _text(item.get("address"), 300),
                "latitude": latitude,
                "longitude": longitude,
                "providerRef": _identifier(item.get("providerRef"), 200),
            }
        )
        if len(cleaned) == limit:
            break
    return cleaned


@mcp.tool(description="Geocode a place name in a country to up to three coordinates.")
async def geocode_place(
    name: Annotated[str, Field(min_length=1, max_length=200)],
    *,
    city: Annotated[str | None, Field(max_length=120)] = None,
    country_code: Annotated[str, Field(pattern=r"^[A-Z]{2}$")],
) -> dict[str, object]:
    try:
        found = await geocoding.geocode(name, city, country_code)
    except ProviderError:
        return {"status": "unavailable"}
    places_found = _clean_places(found, 3)
    if not places_found:
        return {"status": "no_match", "places": []}
    return {"status": "ok", "places": places_found}


@mcp.tool(description="Find places of a category near a city or a coordinate pair.")
async def search_places(
    category: Annotated[str, Field(min_length=1, max_length=60)],
    city: Annotated[str | None, Field(max_length=120)] = None,
    country_code: Annotated[str | None, Field(pattern=r"^[A-Z]{2}$")] = None,
    latitude: Annotated[float | None, _LATITUDE] = None,
    longitude: Annotated[float | None, _LONGITUDE] = None,
    limit: Annotated[int, Field(ge=1, le=10)] = 10,
) -> dict[str, object]:
    if not places.places_configured():
        return {"status": "not_configured"}
    has_location = latitude is not None and longitude is not None
    if not city and not has_location:
        return {"status": "no_match", "places": []}
    try:
        found = await places.search_places(category, city, country_code, latitude, longitude, limit)
    except ProviderError:
        return {"status": "unavailable"}
    places_found = _clean_places(found, limit)
    if not places_found:
        return {"status": "no_match", "places": []}
    return {"status": "ok", "places": places_found}


@mcp.tool(description="Estimate walking or driving duration and distance between two coordinates.")
async def route_estimate(
    mode: Literal["walk", "vehicle"],
    from_latitude: Annotated[float, _LATITUDE],
    from_longitude: Annotated[float, _LONGITUDE],
    to_latitude: Annotated[float, _LATITUDE],
    to_longitude: Annotated[float, _LONGITUDE],
) -> dict[str, object]:
    if mode == "walk" and not routing.walk_configured():
        return {"status": "not_configured"}
    try:
        estimate = await routing.route(
            mode, from_latitude, from_longitude, to_latitude, to_longitude
        )
    except ProviderError:
        return {"status": "unavailable"}
    if estimate is None:
        return {"status": "no_match"}
    return {
        "status": "ok",
        "durationSeconds": estimate["durationSeconds"],
        "distanceMeters": estimate["distanceMeters"],
    }


@mcp.tool(description="Find the cheapest one-way flight offers for a route on a date.")
async def flight_prices(
    origin_iata: Annotated[str, Field(pattern=r"^[A-Z]{3}$")],
    destination_iata: Annotated[str, Field(pattern=r"^[A-Z]{3}$")],
    depart_date: date,
) -> dict[str, object]:
    try:
        offers = await flights.flight_offers(origin_iata, destination_iata, depart_date)
    except ProviderError:
        return {"status": "unavailable"}
    if offers is None:
        return {"status": "not_configured"}
    if not offers:
        return {"status": "no_match", "offers": []}
    return {"status": "ok", "offers": offers}


@mcp.tool(description="Find public web sources about a place, with the search cost in micro-USD.")
async def web_search(
    name: Annotated[str, Field(min_length=1, max_length=200)],
    city: Annotated[str | None, Field(max_length=120)] = None,
    country: Annotated[str | None, Field(max_length=120)] = None,
) -> dict[str, object]:
    try:
        result = await web_lookup.web_search(name, city, country)
    except ProviderError:
        return {"status": "unavailable"}
    if result is None:
        return {"status": "not_configured"}
    sources, cost_micro_usd = result
    return {"status": "ok", "sources": sources, "costMicroUsd": cost_micro_usd}
