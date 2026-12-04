# Shared pytest fixtures: clean provider env, app wiring with a fake model and tools, HTTP helper.
from collections.abc import Awaitable, Callable, Iterator, Mapping, Sequence
from typing import Any

import httpx
import pytest
from langchain_core.messages import AIMessage

import fakes
from wayfinder_ai import llm
from wayfinder_ai.config import Settings
from wayfinder_ai.main import app
from wayfinder_ai.mcp_toolkit.keys import known_secrets

PROVIDER_ENV = (
    "OPENROUTER_API_KEY",
    "VIETMAP_API_KEY",
    "GEOAPIFY_API_KEY",
    "FOURSQUARE_API_KEY",
    "TRAVELPAYOUTS_TOKEN",
)

Post = Callable[..., Awaitable[httpx.Response]]
Wire = Callable[..., fakes.FakeOpenRouter]


@pytest.fixture(autouse=True)
def isolated_env(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for name in PROVIDER_ENV:
        monkeypatch.delenv(name, raising=False)
    known_secrets.cache_clear()
    yield
    known_secrets.cache_clear()


@pytest.fixture
def wire(monkeypatch: pytest.MonkeyPatch) -> Wire:
    def configure(
        *,
        settings: Settings | None = None,
        tools: Mapping[str, Callable[[dict[str, Any]], str]] | None = None,
        script: Sequence[AIMessage] = (),
        error: Exception | None = None,
    ) -> fakes.FakeOpenRouter:
        handlers = fakes.canned_tools() if tools is None else dict(tools)
        monkeypatch.setattr(app.state, "settings", settings or fakes.make_settings(), raising=False)
        monkeypatch.setattr(app.state, "tools", fakes.FakeToolHost(handlers), raising=False)
        model = fakes.FakeOpenRouter(script, error=error)
        monkeypatch.setattr(llm, "ChatOpenRouter", model)
        return model

    return configure


@pytest.fixture
def post() -> Post:
    async def send(
        path: str,
        body: Any,
        *,
        token: str | None = fakes.FAKE_SERVICE_SECRET,
        key: str | None = None,
    ) -> httpx.Response:
        headers: dict[str, str] = {}
        if token is not None:
            headers["X-Service-Token"] = token
        if key is not None:
            headers["X-OpenRouter-Key"] = key
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            return await client.post(path, json=body, headers=headers)

    return send
