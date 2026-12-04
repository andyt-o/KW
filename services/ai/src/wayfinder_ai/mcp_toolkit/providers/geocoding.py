# Geocoding chain (Vietmap, Geoapify, Nominatim) and shared place helpers for the geocode tool.
from collections.abc import Awaitable, Callable

from wayfinder_ai.mcp_toolkit.http import ProviderError, get_json
from wayfinder_ai.mcp_toolkit.keys import provider_key
from wayfinder_ai.mcp_toolkit.sanitize import clean_identifier, clean_number, clean_text

MAX_RESULTS = 3
NAME_LIMIT = 200
ADDRESS_LIMIT = 300
REF_LIMIT = 200
MAX_LATITUDE = 90.0
MAX_LONGITUDE = 180.0
VIETMAP_URL = "https://maps.vietmap.vn/api/search"
GEOAPIFY_GEOCODE_URL = "https://api.geoapify.com/v1/geocode/search"
NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"


async def geocode(name: str, city: str | None, country_code: str) -> list[dict[str, object]]:
    query = f"{name}, {city}" if city else name
    code = country_code.strip().upper()
    vietmap_key = provider_key("VIETMAP_API_KEY")
    if code == "VN" and vietmap_key is not None:
        found = await try_provider(_vietmap_search(query, vietmap_key))
        if found:
            return found
    geoapify_key = provider_key("GEOAPIFY_API_KEY")
    if geoapify_key is not None:
        found = await try_provider(_geoapify_search(query, code.lower(), geoapify_key))
        if found:
            return found
    return await try_provider(_nominatim_search(query, code.lower()))


async def try_provider(
    search: Awaitable[list[dict[str, object]]],
) -> list[dict[str, object]]:
    try:
        return await search
    except ProviderError:
        return []


def list_field(payload: object, key: str) -> list[object]:
    if not isinstance(payload, dict):
        return []
    value = payload.get(key)
    return value if isinstance(value, list) else []


def collect_places(
    items: list[object],
    build: Callable[[dict[str, object]], dict[str, object] | None],
    limit: int,
) -> list[dict[str, object]]:
    places: list[dict[str, object]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        place = build(item)
        if place is not None:
            places.append(place)
    return places[:limit]


def make_place(
    provider: str,
    name: object,
    address: object,
    latitude: object,
    longitude: object,
    provider_ref: object,
) -> dict[str, object] | None:
    lat = _coordinate(latitude)
    lon = _coordinate(longitude)
    if lat is None or lon is None or abs(lat) > MAX_LATITUDE or abs(lon) > MAX_LONGITUDE:
        return None
    place_name = _text(name, NAME_LIMIT)
    if not place_name:
        return None
    return {
        "provider": provider,
        "name": place_name,
        "address": _text(address, ADDRESS_LIMIT) or None,
        "latitude": lat,
        "longitude": lon,
        "providerRef": _ref(provider_ref),
    }


def _coordinate(value: object) -> float | None:
    if isinstance(value, str):
        try:
            value = float(value.strip())
        except ValueError:
            return None
    return clean_number(value)


def _text(value: object, limit: int) -> str:
    if isinstance(value, bool):
        return ""
    if isinstance(value, int):
        value = str(value)
    if not isinstance(value, str):
        return ""
    return clean_text(value, limit)


def _ref(value: object) -> str | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        value = str(value)
    if not isinstance(value, str):
        return None
    text = "".join(ch for ch in value if ch.isprintable()).strip()[:REF_LIMIT]
    return clean_identifier(text, REF_LIMIT)


async def _vietmap_search(query: str, key: str) -> list[dict[str, object]]:
    payload = await get_json(VIETMAP_URL, params={"apikey": key, "text": query})
    if not isinstance(payload, dict) or payload.get("code") != "OK":
        return []
    data = payload.get("data")
    return collect_places(list_field(data, "features"), _vietmap_place, MAX_RESULTS)


async def _geoapify_search(query: str, country_code: str, key: str) -> list[dict[str, object]]:
    payload = await get_json(
        GEOAPIFY_GEOCODE_URL,
        params={
            "text": query,
            "format": "json",
            "limit": MAX_RESULTS,
            "filter": f"countrycode:{country_code}",
            "apiKey": key,
        },
    )
    return collect_places(list_field(payload, "results"), _geoapify_place, MAX_RESULTS)


async def _nominatim_search(query: str, country_code: str) -> list[dict[str, object]]:
    payload = await get_json(
        NOMINATIM_URL,
        params={
            "q": query,
            "format": "jsonv2",
            "limit": MAX_RESULTS,
            "countrycodes": country_code,
            "addressdetails": 0,
        },
    )
    items = payload if isinstance(payload, list) else []
    return collect_places(items, _nominatim_place, MAX_RESULTS)


def _vietmap_place(feature: dict[str, object]) -> dict[str, object] | None:
    props = feature.get("properties")
    geometry = feature.get("geometry")
    coords = geometry.get("coordinates") if isinstance(geometry, dict) else None
    if not isinstance(props, dict) or not isinstance(coords, list) or len(coords) < 2:
        return None
    return make_place(
        "vietmap",
        props.get("name") or props.get("label"),
        props.get("label"),
        coords[1],
        coords[0],
        feature.get("Id"),
    )


def _geoapify_place(item: dict[str, object]) -> dict[str, object] | None:
    return make_place(
        "geoapify",
        item.get("name"),
        item.get("formatted"),
        item.get("lat"),
        item.get("lon"),
        item.get("place_id"),
    )


def _nominatim_place(item: dict[str, object]) -> dict[str, object] | None:
    return make_place(
        "nominatim",
        item.get("name"),
        item.get("display_name"),
        item.get("lat"),
        item.get("lon"),
        item.get("place_id"),
    )
