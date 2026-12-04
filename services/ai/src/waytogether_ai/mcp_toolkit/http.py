# Outbound HTTP guard for the MCP provider tools; used by mcp_toolkit/providers.
import asyncio
import json
import logging
from collections.abc import AsyncIterator, Mapping
from typing import Any
from urllib.parse import urlsplit

import httpx

TIMEOUT_SECONDS = 8.0
MAX_RESPONSE_BYTES = 1_000_000
USER_AGENT = "WayTogetherAI/0.1"
ALLOWED_HOSTS: frozenset[str] = frozenset(
    {
        "maps.vietmap.vn",
        "api.geoapify.com",
        "nominatim.openstreetmap.org",
        "router.project-osrm.org",
        "places-api.foursquare.com",
        "api.travelpayouts.com",
        "openrouter.ai",
    }
)

# httpx logs every request URL at INFO, and provider URLs carry API keys in their query strings.
for _name in ("httpx", "httpcore"):
    logging.getLogger(_name).setLevel(logging.WARNING)


class ProviderError(Exception):
    pass


def _check_url(url: str) -> None:
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError:
        raise ProviderError("host not allowed") from None
    if parts.scheme != "https":
        raise ProviderError("url must use https")
    if parts.hostname not in ALLOWED_HOSTS or "@" in parts.netloc or port not in (None, 443):
        raise ProviderError("host not allowed")


def _merge_headers(headers: Mapping[str, str] | None) -> dict[str, str]:
    merged = {"User-Agent": USER_AGENT}
    if headers:
        merged.update(headers)
    return merged


async def _read_capped(response: httpx.Response) -> bytes:
    chunks = bytearray()
    body: AsyncIterator[bytes] = response.aiter_bytes()
    async for chunk in body:
        chunks.extend(chunk)
        if len(chunks) > MAX_RESPONSE_BYTES:
            raise ProviderError("provider response too large")
    return bytes(chunks)


async def _fetch(
    method: str,
    url: str,
    *,
    params: Mapping[str, str | int | float] | None,
    headers: Mapping[str, str] | None,
    body: Mapping[str, Any] | None,
    timeout: float,
) -> bytes:
    _check_url(url)
    request_headers = _merge_headers(headers)
    try:
        async with asyncio.timeout(timeout):
            async with (
                httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client,
                client.stream(
                    method,
                    url,
                    params=dict(params) if params else None,
                    headers=request_headers,
                    json=dict(body) if body is not None else None,
                ) as response,
            ):
                if response.status_code != 200:
                    raise ProviderError(f"provider returned status {response.status_code}")
                return await _read_capped(response)
    except ProviderError:
        raise
    except Exception:
        # Any transport failure may echo the request URL, which carries a key. Drop the detail.
        raise ProviderError("provider request failed") from None


def _decode(raw: bytes) -> Any:
    try:
        return json.loads(raw)
    except ValueError:
        raise ProviderError("provider returned invalid JSON") from None


async def get_json(
    url: str,
    *,
    params: Mapping[str, str | int | float] | None = None,
    headers: Mapping[str, str] | None = None,
    timeout: float = TIMEOUT_SECONDS,
) -> Any:
    raw = await _fetch("GET", url, params=params, headers=headers, body=None, timeout=timeout)
    return _decode(raw)


async def post_json(
    url: str,
    *,
    body: Mapping[str, Any],
    headers: Mapping[str, str] | None = None,
    timeout: float = TIMEOUT_SECONDS,
) -> Any:
    raw = await _fetch("POST", url, params=None, headers=headers, body=body, timeout=timeout)
    return _decode(raw)
