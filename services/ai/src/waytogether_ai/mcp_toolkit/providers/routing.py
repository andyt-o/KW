# Walking routes from Geoapify and vehicle routes from public OSRM, for the MCP route_estimate tool.
import math
from typing import Literal

from waytogether_ai.mcp_toolkit.http import get_json
from waytogether_ai.mcp_toolkit.keys import provider_key

# The OSRM demo server answers every profile with car routing, so it is used for vehicles only.
_OSRM_BASE_URL = "https://router.project-osrm.org/route/v1"
_GEOAPIFY_ROUTING_URL = "https://api.geoapify.com/v1/routing"


def walk_configured() -> bool:
    return provider_key("GEOAPIFY_API_KEY") is not None


def _format_coordinate(value: float) -> str:
    text = f"{round(value, 6):.6f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def _non_negative_number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    number = float(value)
    if not math.isfinite(number) or number < 0:
        return None
    return number


def _summary(duration: object, distance: object) -> dict[str, object] | None:
    seconds = _non_negative_number(duration)
    meters = _non_negative_number(distance)
    if seconds is None or meters is None:
        return None
    return {"durationSeconds": round(seconds), "distanceMeters": round(meters)}


async def _walk(
    from_latitude: float, from_longitude: float, to_latitude: float, to_longitude: float
) -> dict[str, object] | None:
    key = provider_key("GEOAPIFY_API_KEY")
    if key is None:
        return None
    waypoints = (
        f"{_format_coordinate(from_latitude)},{_format_coordinate(from_longitude)}"
        f"|{_format_coordinate(to_latitude)},{_format_coordinate(to_longitude)}"
    )
    payload: object = await get_json(
        _GEOAPIFY_ROUTING_URL,
        params={"waypoints": waypoints, "mode": "walk", "apiKey": key},
    )
    if not isinstance(payload, dict):
        return None
    features = payload.get("features")
    if not isinstance(features, list) or not features or not isinstance(features[0], dict):
        return None
    props = features[0].get("properties")
    if not isinstance(props, dict):
        return None
    return _summary(props.get("time"), props.get("distance"))


async def _vehicle(
    from_latitude: float, from_longitude: float, to_latitude: float, to_longitude: float
) -> dict[str, object] | None:
    origin = f"{_format_coordinate(from_longitude)},{_format_coordinate(from_latitude)}"
    destination = f"{_format_coordinate(to_longitude)},{_format_coordinate(to_latitude)}"
    payload: object = await get_json(
        f"{_OSRM_BASE_URL}/driving/{origin};{destination}", params={"overview": "false"}
    )
    if not isinstance(payload, dict) or payload.get("code") != "Ok":
        return None
    routes = payload.get("routes")
    if not isinstance(routes, list) or not routes or not isinstance(routes[0], dict):
        return None
    return _summary(routes[0].get("duration"), routes[0].get("distance"))


async def route(
    mode: Literal["walk", "vehicle"],
    from_latitude: float,
    from_longitude: float,
    to_latitude: float,
    to_longitude: float,
) -> dict[str, object] | None:
    coordinates = (from_latitude, from_longitude, to_latitude, to_longitude)
    if not all(math.isfinite(value) for value in coordinates):
        return None
    if mode == "walk":
        return await _walk(from_latitude, from_longitude, to_latitude, to_longitude)
    return await _vehicle(from_latitude, from_longitude, to_latitude, to_longitude)
