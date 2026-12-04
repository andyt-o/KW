# Settings for the AI service, read from the environment and local env files.
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_SERVICE_DIR = Path(__file__).resolve().parents[2]
_REPO_ROOT = Path(__file__).resolve().parents[4]

StructuredMethod = Literal["json_schema", "json_mode", "function_calling"]
ReasoningEffort = Literal["none", "low", "medium", "high"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(_REPO_ROOT / ".env", _SERVICE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    AI_SERVICE_SECRET: SecretStr | None = None
    OPENROUTER_API_KEY: SecretStr | None = None
    OPENROUTER_MODEL: str = "nvidia/nemotron-3.5-super-vl:free"
    OPENROUTER_STRUCTURED_METHOD: StructuredMethod = "json_mode"
    OPENROUTER_REASONING_EFFORT: ReasoningEffort = "low"

    AI_MAX_TOOL_CALLS: int = Field(default=8, ge=1, le=50)
    AI_MAX_WEB_SEARCHES: int = Field(default=2, ge=0, le=10)
    AI_MAX_COMPLETION_TOKENS: int = Field(default=4000, ge=256, le=32000)
    AI_COMPOSE_MAX_TOKENS: int = Field(default=2000, ge=256, le=32000)
    AI_DISCOVER_MAX_TOKENS: int = Field(default=1500, ge=256, le=32000)
    AI_AGENT_MAX_TOKENS: int = Field(default=800, ge=64, le=32000)
    AI_RUN_TIMEOUT_SECONDS: int = Field(default=60, ge=5, le=300)

    VIETMAP_API_KEY: SecretStr | None = None
    GEOAPIFY_API_KEY: SecretStr | None = None
    FOURSQUARE_API_KEY: SecretStr | None = None
    TRAVELPAYOUTS_TOKEN: SecretStr | None = None

    @model_validator(mode="before")
    @classmethod
    def _drop_blank_values(cls, data: Any) -> Any:
        if isinstance(data, dict):
            return {key: value for key, value in data.items() if value not in ("", None)}
        return data

    @model_validator(mode="after")
    def _per_call_limits_within_run_cap(self) -> "Settings":
        per_call = {
            "AI_COMPOSE_MAX_TOKENS": self.AI_COMPOSE_MAX_TOKENS,
            "AI_DISCOVER_MAX_TOKENS": self.AI_DISCOVER_MAX_TOKENS,
            "AI_AGENT_MAX_TOKENS": self.AI_AGENT_MAX_TOKENS,
        }
        for name, limit in per_call.items():
            if limit > self.AI_MAX_COMPLETION_TOKENS:
                raise ValueError(f"{name} must not exceed AI_MAX_COMPLETION_TOKENS")
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
