# Error mapping from model and transport failures, route errors, and structured-output retries.
import httpx
import pytest
from openrouter.errors import OpenRouterError

import fakes
from wayfinder_ai.errors import ErrorCode
from wayfinder_ai.llm import KeySource, _error_for_status
from wayfinder_ai.main import app


def _provider_error(status: int) -> OpenRouterError:
    return OpenRouterError("provider said no", httpx.Response(status, text="body"))


@pytest.mark.parametrize(
    "status, source, code",
    [
        (401, KeySource.BYOK, ErrorCode.BYOK_KEY_REJECTED),
        (402, KeySource.BYOK, ErrorCode.BYOK_KEY_REJECTED),
        (403, KeySource.BYOK, ErrorCode.BYOK_KEY_REJECTED),
        (404, KeySource.BYOK, ErrorCode.MODEL_UNAVAILABLE),
        (401, KeySource.WAYFINDER, ErrorCode.MODEL_UNAVAILABLE),
        (402, KeySource.WAYFINDER, ErrorCode.MODEL_UNAVAILABLE),
        (422, KeySource.WAYFINDER, ErrorCode.MODEL_UNAVAILABLE),
        (429, KeySource.WAYFINDER, ErrorCode.PROVIDER_UNAVAILABLE),
        (500, KeySource.BYOK, ErrorCode.PROVIDER_UNAVAILABLE),
        (503, KeySource.WAYFINDER, ErrorCode.PROVIDER_UNAVAILABLE),
    ],
)
def test_status_maps_to_error_code(status: int, source: KeySource, code: ErrorCode) -> None:
    assert _error_for_status(status, source).code is code


@pytest.mark.anyio
async def test_byok_rejection_returns_403(wire, post) -> None:
    wire(error=_provider_error(401))
    response = await post("/v1/discover-assists", fakes.discover_body(2), key=fakes.FAKE_BYOK_KEY)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "BYOK_KEY_REJECTED"


@pytest.mark.anyio
async def test_wayfinder_key_failure_returns_503(wire, post) -> None:
    wire(error=_provider_error(401))
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MODEL_UNAVAILABLE"


@pytest.mark.anyio
async def test_provider_outage_returns_503(wire, post) -> None:
    wire(error=_provider_error(500))
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "PROVIDER_UNAVAILABLE"


@pytest.mark.anyio
async def test_transport_failure_returns_503(wire, post) -> None:
    wire(error=httpx.ConnectError("connection refused"))
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "PROVIDER_UNAVAILABLE"


@pytest.mark.anyio
async def test_get_on_assist_route_returns_405(wire) -> None:
    wire()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/v1/map-assists", headers={"X-Service-Token": fakes.FAKE_SERVICE_SECRET}
        )
    assert response.status_code == 405
    assert response.json()["error"]["code"] == "METHOD_NOT_ALLOWED"


@pytest.mark.anyio
async def test_unknown_path_returns_404(wire) -> None:
    wire()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post("/v1/nowhere", json={})
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.anyio
async def test_unparseable_structured_reply_twice_returns_503(wire, post) -> None:
    wire(
        settings=fakes.make_settings(OPENROUTER_STRUCTURED_METHOD="json_mode"),
        script=[fakes.reply("this is not json")],
    )
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MODEL_UNAVAILABLE"


@pytest.mark.anyio
async def test_structured_retry_recovers_after_one_bad_reply(wire, post) -> None:
    valid = fakes.discover_script(2)[0]
    wire(
        settings=fakes.make_settings(OPENROUTER_STRUCTURED_METHOD="json_mode"),
        script=[fakes.reply("not json"), valid],
    )
    response = await post("/v1/discover-assists", fakes.discover_body(3))
    assert response.status_code == 200
    assert len(response.json()["results"]) == 2
