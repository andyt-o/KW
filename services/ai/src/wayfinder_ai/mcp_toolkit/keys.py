# Reads provider API keys from the environment for the MCP provider tools in mcp_toolkit/providers.
import os
from functools import lru_cache

SECRET_ENV_NAMES = (
    "VIETMAP_API_KEY",
    "GEOAPIFY_API_KEY",
    "FOURSQUARE_API_KEY",
    "TRAVELPAYOUTS_TOKEN",
    "OPENROUTER_API_KEY",
)
MIN_SECRET_LENGTH = 8


def provider_key(name: str) -> str | None:
    value = os.environ.get(name)
    if value is None or not value.strip():
        return None
    return value


@lru_cache(maxsize=1)
def known_secrets() -> tuple[str, ...]:
    values = (os.environ.get(name, "").strip() for name in SECRET_ENV_NAMES)
    return tuple(value for value in values if len(value) >= MIN_SECRET_LENGTH)
