# BYOK key handling: per-request model choice, key source reporting, and key secrecy.
import logging

import httpx
import pytest
from openrouter.errors import OpenRouterError

import fakes


def _constructed_key(model) -> str:
    return model.constructed[-1]["openrouter_api_key"].get_secret_value()


@pytest.mark.anyio
async def test_byok_header_builds_model_with_the_request_key(wire, post) -> None:
    model = wire(script=fakes.suggest_places_script())
    response = await post("/v1/map-assists", fakes.map_body(), key=fakes.FAKE_BYOK_KEY)
    assert response.status_code == 200
    assert _constructed_key(model) == fakes.FAKE_BYOK_KEY
    assert response.json()["usage"]["keySource"] == "byok"


@pytest.mark.anyio
async def test_missing_header_uses_wayfinder_key(wire, post) -> None:
    model = wire(script=fakes.suggest_places_script())
    response = await post("/v1/map-assists", fakes.map_body())
    assert response.status_code == 200
    assert _constructed_key(model) == fakes.FAKE_WAYFINDER_KEY
    assert response.json()["usage"]["keySource"] == "wayfinder"


@pytest.mark.anyio
async def test_byok_key_is_not_in_response_or_logs(wire, post, caplog) -> None:
    wire(script=fakes.suggest_places_script())
    caplog.set_level(logging.DEBUG)
    response = await post("/v1/map-assists", fakes.map_body(), key=fakes.FAKE_BYOK_KEY)
    assert response.status_code == 200
    assert fakes.FAKE_BYOK_KEY not in response.text
    assert fakes.FAKE_BYOK_KEY not in caplog.text


@pytest.mark.anyio
async def test_wayfinder_key_is_not_in_response_or_logs(wire, post, caplog) -> None:
    wire(script=fakes.discover_script(2))
    caplog.set_level(logging.DEBUG)
    response = await post("/v1/discover-assists", fakes.discover_body(3))
    assert response.status_code == 200
    assert fakes.FAKE_WAYFINDER_KEY not in response.text
    assert fakes.FAKE_WAYFINDER_KEY not in caplog.text


@pytest.mark.anyio
async def test_byok_key_is_not_in_error_response(wire, post, caplog) -> None:
    error = OpenRouterError("rejected", httpx.Response(401, text="bad key"))
    wire(error=error)
    caplog.set_level(logging.DEBUG)
    response = await post("/v1/discover-assists", fakes.discover_body(2), key=fakes.FAKE_BYOK_KEY)
    assert response.status_code == 403
    assert fakes.FAKE_BYOK_KEY not in response.text
    assert fakes.FAKE_BYOK_KEY not in caplog.text


@pytest.mark.anyio
async def test_each_byok_request_builds_its_own_model(wire, post) -> None:
    model = wire(script=fakes.discover_script(2))
    first = await post("/v1/discover-assists", fakes.discover_body(3), key=fakes.FAKE_BYOK_KEY)
    second = await post(
        "/v1/discover-assists", fakes.discover_body(3), key="sk-or-v1-second-byok-key-2222"
    )
    assert first.status_code == 200
    assert second.status_code == 200
    keys = [entry["openrouter_api_key"].get_secret_value() for entry in model.constructed]
    assert keys == [fakes.FAKE_BYOK_KEY, "sk-or-v1-second-byok-key-2222"]


@pytest.mark.anyio
async def test_wayfinder_model_is_built_once_across_requests(wire, post) -> None:
    model = wire(script=fakes.discover_script(2))
    for _ in range(2):
        response = await post("/v1/discover-assists", fakes.discover_body(3))
        assert response.status_code == 200
    assert len(model.constructed) == 1


@pytest.mark.anyio
async def test_empty_byok_header_is_rejected(wire, post) -> None:
    wire(script=fakes.discover_script(2))
    response = await post("/v1/discover-assists", fakes.discover_body(3), key="")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_FAILED"


@pytest.mark.anyio
async def test_no_key_at_all_is_model_unavailable(wire, post) -> None:
    wire(settings=fakes.make_settings(OPENROUTER_API_KEY=None))
    response = await post("/v1/discover-assists", fakes.discover_body(3))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MODEL_UNAVAILABLE"
