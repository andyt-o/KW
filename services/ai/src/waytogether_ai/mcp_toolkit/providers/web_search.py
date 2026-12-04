# Public web source search through OpenRouter web plugin for the MCP web_search tool.
import math
import os

from waytogether_ai.mcp_toolkit.http import post_json
from waytogether_ai.mcp_toolkit.keys import provider_key
from waytogether_ai.mcp_toolkit.sanitize import clean_text, safe_https_url

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "baidu/ernie-5.5-flash-preview:free"
MAX_SOURCES = 5
MAX_TITLE_CHARS = 200
MAX_EXCERPT_CHARS = 500
MICRO_USD_PER_USD = 1_000_000
# Free OpenRouter models answer web searches in about 13 s; the run limit is 60 s.
WEB_SEARCH_TIMEOUT_SECONDS = 45.0


def _build_query(name: str, city: str | None, country: str | None) -> str:
    query = f"Find one public page about {name}"
    if city:
        query += f" in {city}"
        if country:
            query += f", {country}"
    elif country:
        query += f" in {country}"
    return query + ". Reply in one short sentence."


def _get(container: object, key: str) -> object:
    if isinstance(container, dict):
        return container.get(key)
    return None


def _parse_sources(payload: object) -> list[dict[str, str]]:
    choices = _get(payload, "choices")
    if not isinstance(choices, list) or not choices:
        return []
    annotations = _get(_get(choices[0], "message"), "annotations")
    if not isinstance(annotations, list):
        return []
    sources: list[dict[str, str]] = []
    for item in annotations:
        if _get(item, "type") != "url_citation":
            continue
        citation = _get(item, "url_citation")
        url = safe_https_url(_get(citation, "url"))
        if url is None:
            continue
        title = _get(citation, "title")
        content = _get(citation, "content")
        sources.append(
            {
                "title": clean_text(title if isinstance(title, str) else "", MAX_TITLE_CHARS),
                "url": url,
                "excerpt": clean_text(
                    content if isinstance(content, str) else "", MAX_EXCERPT_CHARS
                ),
            }
        )
        if len(sources) == MAX_SOURCES:
            break
    return sources


def _cost_micro_usd(payload: object) -> int:
    cost = _get(_get(payload, "usage"), "cost")
    if isinstance(cost, bool) or not isinstance(cost, int | float):
        return 0
    if not math.isfinite(cost):
        return 0
    return round(cost * MICRO_USD_PER_USD)


async def web_search(
    name: str, city: str | None, country: str | None
) -> tuple[list[dict[str, str]], int] | None:
    key = provider_key("OPENROUTER_API_KEY")
    if not key:
        return None
    body: dict[str, object] = {
        "model": os.environ.get("OPENROUTER_MODEL", DEFAULT_MODEL),
        "messages": [{"role": "user", "content": _build_query(name, city, country)}],
        "plugins": [{"id": "web", "max_results": MAX_SOURCES}],
        "max_tokens": 200,
    }
    headers = {"Authorization": "Bearer " + key}
    payload = await post_json(
        OPENROUTER_URL, body=body, headers=headers, timeout=WEB_SEARCH_TIMEOUT_SECONDS
    )
    if not isinstance(payload, dict):
        return [], 0
    return _parse_sources(payload), _cost_micro_usd(payload)
