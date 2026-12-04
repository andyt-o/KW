# Sanitizer cases for provider text, URLs, identifiers, numbers, and Foursquare place output.
import pytest

import fakes
from wayfinder_ai.mcp_toolkit import server
from wayfinder_ai.mcp_toolkit.keys import known_secrets
from wayfinder_ai.mcp_toolkit.providers import geocoding, places
from wayfinder_ai.mcp_toolkit.sanitize import (
    REDACTED,
    clean_identifier,
    clean_number,
    clean_text,
    safe_https_url,
)

VIETMAP_SECRET = "vietmap-secret-value-123"


def test_clean_text_removes_control_characters() -> None:
    assert clean_text("a\x00b\x07c\x1bd", 100) == "abcd"


def test_clean_text_collapses_whitespace() -> None:
    assert clean_text("  hello \n\t world  ", 100) == "hello world"


def test_clean_text_redacts_openrouter_keys() -> None:
    assert clean_text("key sk-or-v1-abc123 end", 100) == f"key {REDACTED} end"


def test_clean_text_redacts_bearer_tokens() -> None:
    assert REDACTED in clean_text("Authorization Bearer abc.def.ghi", 100)
    assert "abc.def.ghi" not in clean_text("Authorization Bearer abc.def.ghi", 100)


def test_clean_text_redacts_long_opaque_tokens() -> None:
    token = "a" * 40
    assert clean_text(f"id {token}", 100) == f"id {REDACTED}"


@pytest.mark.parametrize(
    "fragment",
    [
        "http://10.0.0.5/admin",
        "http://192.168.1.20/x",
        "http://172.20.3.4/x",
        "http://127.0.0.1:8080/x",
        "http://169.254.169.254/latest",
        "http://localhost:3000/x",
        "http://db.corp.internal/x",
        "http://printer.local/x",
    ],
)
def test_clean_text_redacts_internal_hosts(fragment: str) -> None:
    cleaned = clean_text(f"see {fragment} now", 200)
    assert REDACTED in cleaned
    assert "10.0.0.5" not in cleaned
    assert "192.168." not in cleaned
    assert "localhost" not in cleaned
    assert ".internal" not in cleaned


def test_clean_text_keeps_public_hosts() -> None:
    assert clean_text("see example.com/page", 100) == "see example.com/page"


def test_clean_text_redacts_configured_provider_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VIETMAP_API_KEY", VIETMAP_SECRET)
    known_secrets.cache_clear()
    assert clean_text(f"token {VIETMAP_SECRET} x", 100) == f"token {REDACTED} x"


def test_clean_text_truncates_to_limit() -> None:
    assert clean_text("abcdef", 3) == "abc"
    assert clean_text("abcdef", 0) == ""


def test_clean_text_handles_non_ascii_text() -> None:
    assert clean_text("Hồ Hoàn Kiếm", 100) == "Hồ Hoàn Kiếm"


@pytest.mark.parametrize(
    "url",
    ["https://example.com/a?b=1", "https://www.example.org:443/path", "https://8.8.8.8/x"],
)
def test_safe_https_url_accepts_public_https(url: str) -> None:
    assert safe_https_url(url) == url


@pytest.mark.parametrize(
    "value",
    [
        "http://example.com/",
        "ftp://example.com/",
        "javascript:alert(1)",
        "https://user:pw@example.com/",
        "https://localhost/",
        "https://service.internal/",
        "https://10.1.2.3/",
        "https://192.168.0.1/",
        "https://[::1]/",
        "https://example.com/with space",
        "https://example.com/\x07",
        "https://example.com:99999/",
        "https://" + "a" * 2050 + ".com/",
        "",
        None,
        42,
    ],
)
def test_safe_https_url_rejects_unsafe_values(value: object) -> None:
    assert safe_https_url(value) is None


def test_clean_identifier_accepts_plain_refs() -> None:
    assert clean_identifier("4b5c8f1ef964a52009", 200) == "4b5c8f1ef964a52009"


@pytest.mark.parametrize("value", ["", "bad ref", "tab\tref", "x" * 201, "ref\x01"])
def test_clean_identifier_rejects_bad_refs(value: str) -> None:
    assert clean_identifier(value, 200) is None


def test_clean_identifier_rejects_configured_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("VIETMAP_API_KEY", VIETMAP_SECRET)
    known_secrets.cache_clear()
    assert clean_identifier(f"ref-{VIETMAP_SECRET}", 200) is None


@pytest.mark.parametrize("value, expected", [(1.5, 1.5), (0, 0.0), (-90, -90.0), (180, 180.0)])
def test_clean_number_accepts_finite_numbers(value: float, expected: float) -> None:
    assert clean_number(value) == expected


@pytest.mark.parametrize("value", [True, None, "21.0", float("nan"), float("inf")])
def test_clean_number_rejects_non_finite_or_non_numeric(value: object) -> None:
    assert clean_number(value) is None


def test_clean_number_rejects_overflowing_integers() -> None:
    assert clean_number(10**400) is None


def test_make_place_drops_out_of_range_and_bad_refs() -> None:
    assert geocoding.make_place("x", "n", None, 120.0, 105.8, "ref") is None
    place = geocoding.make_place("x", "n", None, 21.0, 105.8, "bad ref")
    assert place is not None
    assert place["providerRef"] is None


@pytest.mark.anyio
async def test_search_places_output_is_clean_and_bounded(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("FOURSQUARE_API_KEY", "fsq-test-key-0000000000")
    known_secrets.cache_clear()
    monkeypatch.setattr(places, "get_json", fakes.fake_get_json(fakes.FOURSQUARE_PAYLOAD))
    result = await server.search_places("cafe", city="Hanoi", limit=10)
    assert result["status"] == "ok"
    found = result["places"]
    assert [place["name"] for place in found][:2] == ["Cafe Giang", "Cong Caphe"]
    assert "No coordinates" not in str(found)
    assert "Out of range" not in str(found)
    dumped = str(result)
    assert "sk-or-" not in dumped
    assert "10.0.0.5" not in dumped
    assert "fsq-test-key" not in dumped
    assert all(place["providerRef"] != "bad ref with spaces" for place in found)


@pytest.mark.anyio
async def test_search_places_respects_the_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FOURSQUARE_API_KEY", "fsq-test-key-0000000000")
    known_secrets.cache_clear()
    monkeypatch.setattr(places, "get_json", fakes.fake_get_json(fakes.FOURSQUARE_PAYLOAD))
    result = await server.search_places("cafe", city="Hanoi", limit=2)
    assert len(result["places"]) <= 2
