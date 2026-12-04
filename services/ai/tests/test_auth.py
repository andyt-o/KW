# Service-token checks on the assist routes and the public health route.
import httpx
import pytest

import fakes
from wayfinder_ai.main import app

WRONG_TOKEN = "bench-service-secret-0123456789abcdef-extra"
SAME_PREFIX_SHORTER = fakes.FAKE_SERVICE_SECRET[:-1]


@pytest.mark.anyio
async def test_missing_token_is_rejected(wire, post) -> None:
    wire()
    response = await post("/v1/map-assists", fakes.map_body(), token=None)
    assert response.status_code == 401
    assert response.json() == {
        "error": {
            "code": "UNAUTHORIZED",
            "message": "The service token is missing or invalid.",
        }
    }


@pytest.mark.anyio
@pytest.mark.parametrize("token", [WRONG_TOKEN, SAME_PREFIX_SHORTER, "", "x"])
async def test_wrong_token_is_rejected_on_both_routes(wire, post, token: str) -> None:
    wire()
    for path, body in (
        ("/v1/map-assists", fakes.map_body()),
        ("/v1/discover-assists", fakes.discover_body(2)),
    ):
        response = await post(path, body, token=token)
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "UNAUTHORIZED"


@pytest.mark.anyio
async def test_rejection_does_not_echo_the_token(wire, post) -> None:
    wire()
    response = await post("/v1/map-assists", fakes.map_body(), token=WRONG_TOKEN)
    assert WRONG_TOKEN not in response.text
    assert fakes.FAKE_SERVICE_SECRET not in response.text


@pytest.mark.anyio
async def test_unset_service_secret_rejects_every_call(wire, post) -> None:
    wire(settings=fakes.make_settings(AI_SERVICE_SECRET=None))
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 401


@pytest.mark.anyio
async def test_health_needs_no_token(wire) -> None:
    wire()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
