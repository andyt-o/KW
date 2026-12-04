# Sanitizes provider text and URLs before they reach MCP tool results in mcp_toolkit/providers.
import ipaddress
import math
import re
from urllib.parse import urlsplit

from waytogether_ai.mcp_toolkit.keys import known_secrets

REDACTED = "[removed]"
MAX_URL_LENGTH = 2048

_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]")
_CREDENTIAL_PATTERNS = (
    re.compile(r"sk-or-[A-Za-z0-9_-]+"),
    re.compile(r"Bearer\s+\S+", re.IGNORECASE),
    re.compile(r"[A-Za-z0-9_\-]{32,}"),
)
_INTERNAL_HOST_PATTERN = re.compile(
    r"(?<![\w.-])(?:localhost"
    r"|127\.\d{1,3}\.\d{1,3}\.\d{1,3}"
    r"|10\.\d{1,3}\.\d{1,3}\.\d{1,3}"
    r"|192\.168\.\d{1,3}\.\d{1,3}"
    r"|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}"
    r"|169\.254\.\d{1,3}\.\d{1,3}"
    r"|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?:internal|local))(?![\w-]|\.[\w-])",
    re.IGNORECASE,
)


def clean_text(value: str, limit: int) -> str:
    text = _CONTROL_CHARS.sub("", value)
    text = " ".join(text.split())
    for secret in known_secrets():
        text = text.replace(secret, REDACTED)
    for pattern in _CREDENTIAL_PATTERNS:
        text = pattern.sub(REDACTED, text)
    text = _INTERNAL_HOST_PATTERN.sub(REDACTED, text)
    return text[: max(limit, 0)]


def clean_identifier(value: str, limit: int) -> str | None:
    if not value or len(value) > limit:
        return None
    if any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value):
        return None
    if any(secret in value for secret in known_secrets()):
        return None
    return value


def _is_internal_host(host: str) -> bool:
    name = host.lower().rstrip(".")
    if name == "localhost" or name.endswith((".internal", ".local")):
        return True
    try:
        address = ipaddress.ip_address(name)
    except ValueError:
        return False
    return (
        address.is_private or address.is_loopback or address.is_link_local or address.is_unspecified
    )


def safe_https_url(value: object) -> str | None:
    if not isinstance(value, str) or len(value) > MAX_URL_LENGTH:
        return None
    if any(ch.isspace() or ord(ch) < 0x20 or ord(ch) == 0x7F for ch in value):
        return None
    try:
        parts = urlsplit(value)
        _port = parts.port
    except ValueError:
        return None
    host = parts.hostname
    if parts.scheme != "https" or "@" in parts.netloc or not host:
        return None
    if _is_internal_host(host):
        return None
    return value


def clean_number(value: object) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    try:
        number = float(value)
    except OverflowError:
        return None
    return number if math.isfinite(number) else None
