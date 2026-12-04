# Place search (Foursquare first, Geoapify fallback) for the places tool in mcp_toolkit.
from waytogether_ai.mcp_toolkit.http import get_json
from waytogether_ai.mcp_toolkit.keys import provider_key
from waytogether_ai.mcp_toolkit.providers.geocoding import (
    collect_places,
    list_field,
    make_place,
    try_provider,
)

FOURSQUARE_URL = "https://places-api.foursquare.com/places/search"
FOURSQUARE_API_VERSION = "2025-06-17"
GEOAPIFY_PLACES_URL = "https://api.geoapify.com/v2/places"
GEOAPIFY_RADIUS_METERS = 5000
MIN_LIMIT = 1
MAX_LIMIT = 10
GEOAPIFY_CATEGORIES: dict[str, str] = {
    "cafe": "catering.cafe",
    "restaurant": "catering.restaurant",
    "bar": "catering.bar",
    "hotel": "accommodation.hotel",
    "museum": "entertainment.museum",
    "park": "leisure.park",
    "shop": "commercial.shopping_mall",
    "market": "commercial.marketplace",
}


def places_configured() -> bool:
    return provider_key("FOURSQUARE_API_KEY") is not None or (
        provider_key("GEOAPIFY_API_KEY") is not None
    )


async def search_places(
    category: str,
    city: str | None,
    country_code: str | None,
    latitude: float | None,
    longitude: float | None,
    limit: int,
) -> list[dict[str, object]]:
    size = min(max(limit, MIN_LIMIT), MAX_LIMIT)
    foursquare_key = provider_key("FOURSQUARE_API_KEY")
    if foursquare_key is not None:
        found = await try_provider(
            _foursquare_search(
                category, city, country_code, latitude, longitude, size, foursquare_key
            )
        )
        if found:
            return found
    geoapify_key = provider_key("GEOAPIFY_API_KEY")
    if geoapify_key is None or latitude is None or longitude is None:
        return []
    return await try_provider(_geoapify_search(category, latitude, longitude, size, geoapify_key))


def _child(value: object, key: str) -> object:
    if not isinstance(value, dict):
        return None
    return value.get(key)


async def _foursquare_search(
    category: str,
    city: str | None,
    country_code: str | None,
    latitude: float | None,
    longitude: float | None,
    limit: int,
    key: str,
) -> list[dict[str, object]]:
    params: dict[str, str | int | float] = {"query": category, "limit": limit}
    if latitude is not None and longitude is not None:
        params["ll"] = f"{latitude},{longitude}"
    elif city:
        params["near"] = f"{city}, {country_code}" if country_code else city
    payload = await get_json(
        FOURSQUARE_URL,
        params=params,
        headers={
            "Authorization": f"Bearer {key}",
            "Accept": "application/json",
            "X-Places-Api-Version": FOURSQUARE_API_VERSION,
        },
    )
    return collect_places(list_field(payload, "results"), _foursquare_place, limit)


async def _geoapify_search(
    category: str,
    latitude: float,
    longitude: float,
    limit: int,
    key: str,
) -> list[dict[str, object]]:
    categories = GEOAPIFY_CATEGORIES.get(category)
    if categories is None:
        return []
    payload = await get_json(
        GEOAPIFY_PLACES_URL,
        params={
            "categories": categories,
            "filter": f"circle:{longitude},{latitude},{GEOAPIFY_RADIUS_METERS}",
            "limit": limit,
            "apiKey": key,
        },
    )
    return collect_places(list_field(payload, "features"), _geoapify_place, limit)


def _foursquare_place(item: dict[str, object]) -> dict[str, object] | None:
    return make_place(
        "foursquare",
        item.get("name"),
        _child(item.get("location"), "formatted_address"),
        item.get("latitude"),
        item.get("longitude"),
        item.get("fsq_place_id"),
    )


def _geoapify_place(feature: dict[str, object]) -> dict[str, object] | None:
    props = feature.get("properties")
    return make_place(
        "geoapify",
        _child(props, "name"),
        _child(props, "formatted"),
        _child(props, "lat"),
        _child(props, "lon"),
        _child(props, "place_id"),
    )
