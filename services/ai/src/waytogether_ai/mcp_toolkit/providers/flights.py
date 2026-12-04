# Flight price offers from Travelpayouts for the MCP flight_prices tool.
import math
from datetime import date

from waytogether_ai.mcp_toolkit.http import get_json
from waytogether_ai.mcp_toolkit.keys import known_secrets, provider_key
from waytogether_ai.mcp_toolkit.sanitize import clean_text, safe_https_url

API_URL = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
LINK_BASE = "https://www.aviasales.com"
MAX_OFFERS = 5
MAX_LINK_LENGTH = 2048


async def flight_offers(
    origin_iata: str, destination_iata: str, depart_date: date
) -> list[dict[str, object]] | None:
    token = provider_key("TRAVELPAYOUTS_TOKEN")
    if not token:
        return None
    payload = await get_json(
        API_URL,
        params={
            "origin": origin_iata,
            "destination": destination_iata,
            "departure_at": depart_date.isoformat(),
            "currency": "usd",
            "sorting": "price",
            "direct": "false",
            "one_way": "true",
            "limit": "5",
        },
        headers={"X-Access-Token": token},
    )
    if not isinstance(payload, dict):
        return []
    data = payload.get("data")
    if not isinstance(data, list):
        return []
    offers: list[dict[str, object]] = []
    for item in data:
        if len(offers) >= MAX_OFFERS:
            break
        if not isinstance(item, dict):
            continue
        price = _price(item.get("price"))
        if price is None:
            continue
        offers.append(_offer(item, price))
    return offers


def _price(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    number = float(value)
    if not math.isfinite(number):
        return None
    return number


def _text(value: object, limit: int) -> str | None:
    if not isinstance(value, str):
        return None
    return clean_text(value, limit)


def _transfers(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def _link(value: object) -> str | None:
    if not isinstance(value, str) or not value.startswith("/"):
        return None
    if len(value) > MAX_LINK_LENGTH or any(secret in value for secret in known_secrets()):
        return None
    return safe_https_url(LINK_BASE + value)


def _offer(item: dict[str, object], price: float) -> dict[str, object]:
    currency = item.get("currency")
    currency_text = clean_text(currency, 10) if isinstance(currency, str) else "usd"
    return {
        "price": price,
        "currency": currency_text,
        "airline": _text(item.get("airline"), 200),
        "departAt": _text(item.get("departure_at"), 200),
        "transfers": _transfers(item.get("transfers")),
        "link": _link(item.get("link")),
    }
