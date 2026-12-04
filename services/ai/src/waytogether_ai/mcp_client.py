# Starts the MCP toolkit as a stdio subprocess that receives only the provider keys it needs.
import sys
from contextlib import AsyncExitStack

from langchain_core.tools import BaseTool
from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain_mcp_adapters.tools import load_mcp_tools

from .config import Settings

SERVER_NAME = "waytogether"
PROVIDER_ENV_FIELDS = (
    "VIETMAP_API_KEY",
    "GEOAPIFY_API_KEY",
    "FOURSQUARE_API_KEY",
    "TRAVELPAYOUTS_TOKEN",
    "OPENROUTER_API_KEY",
    "OPENROUTER_MODEL",
)


def provider_env(settings: Settings) -> dict[str, str]:
    env: dict[str, str] = {}
    for field in PROVIDER_ENV_FIELDS:
        value = getattr(settings, field)
        if value is None:
            continue
        env[field] = value.get_secret_value() if hasattr(value, "get_secret_value") else str(value)
    return env


class ToolHost:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._stack = AsyncExitStack()
        self._tools: dict[str, BaseTool] = {}

    async def start(self) -> None:
        client = MultiServerMCPClient(
            {
                SERVER_NAME: {
                    "transport": "stdio",
                    "command": sys.executable,
                    "args": ["-m", "waytogether_ai.mcp_toolkit"],
                    "env": provider_env(self._settings),
                }
            }
        )
        session = await self._stack.enter_async_context(client.session(SERVER_NAME))
        tools = await load_mcp_tools(session)
        self._tools = {tool.name: tool for tool in tools}

    async def close(self) -> None:
        await self._stack.aclose()

    def get(self, name: str) -> BaseTool:
        return self._tools[name]

    def names(self) -> list[str]:
        return sorted(self._tools)
