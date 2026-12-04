# Per-request OpenRouter chat model, structured-output methods, error mapping, and usage metering.
import functools
import json
import logging
import time
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass
from enum import StrEnum
from typing import Any

import httpx
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_openrouter import ChatOpenRouter
from openrouter.errors import OpenRouterError
from pydantic import BaseModel, SecretStr, ValidationError

from .config import Settings, StructuredMethod
from .errors import ErrorCode, WayfinderError

logger = logging.getLogger("wayfinder_ai")

MICRO_PER_USD = 1_000_000
JSON_MODE_ATTEMPTS = 2
RETRY_MIN_REMAINING_SECONDS = 20
MAX_PROBLEM_CHARS = 300


class KeySource(StrEnum):
    WAYFINDER = "wayfinder"
    BYOK = "byok"


@dataclass(frozen=True)
class ModelAccess:
    model: ChatOpenRouter
    key_source: KeySource
    structured_method: StructuredMethod


@dataclass(frozen=True)
class UsageRecord:
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cost_micro_usd: int = 0


ModelConstructor = Callable[..., ChatOpenRouter]


def _build_model(
    constructor: ModelConstructor, model_name: str, api_key: str, max_tokens: int, effort: str
) -> ChatOpenRouter:
    return constructor(
        model=model_name,
        openrouter_api_key=SecretStr(api_key),
        max_tokens=max_tokens,
        max_retries=1,
        app_title="Wayfinder AI",
        reasoning={"effort": effort},
    )


@functools.lru_cache(maxsize=4)
def _wayfinder_model(
    constructor: ModelConstructor, model_name: str, api_key: str, max_tokens: int, effort: str
) -> ChatOpenRouter:
    return _build_model(constructor, model_name, api_key, max_tokens, effort)


def build_model_access(settings: Settings, byok_key: str | None) -> ModelAccess:
    if byok_key:
        model = _build_model(
            ChatOpenRouter,
            settings.OPENROUTER_MODEL,
            byok_key,
            settings.AI_MAX_COMPLETION_TOKENS,
            settings.OPENROUTER_REASONING_EFFORT,
        )
        source = KeySource.BYOK
    elif settings.OPENROUTER_API_KEY is not None:
        model = _wayfinder_model(
            ChatOpenRouter,
            settings.OPENROUTER_MODEL,
            settings.OPENROUTER_API_KEY.get_secret_value(),
            settings.AI_MAX_COMPLETION_TOKENS,
            settings.OPENROUTER_REASONING_EFFORT,
        )
        source = KeySource.WAYFINDER
    else:
        raise WayfinderError(ErrorCode.MODEL_UNAVAILABLE, "The AI model key is not configured.")
    return ModelAccess(
        model=model,
        key_source=source,
        structured_method=settings.OPENROUTER_STRUCTURED_METHOD,
    )


def _error_for_status(status: int, key_source: KeySource) -> WayfinderError:
    if status in (401, 402, 403) and key_source is KeySource.BYOK:
        return WayfinderError(
            ErrorCode.BYOK_KEY_REJECTED, "The OpenRouter key was rejected or has no credit."
        )
    if status in (400, 401, 402, 403, 404, 422):
        return WayfinderError(
            ErrorCode.MODEL_UNAVAILABLE, "The configured model cannot serve this request."
        )
    return WayfinderError(ErrorCode.PROVIDER_UNAVAILABLE, "The model provider did not respond.")


@contextmanager
def translate_model_errors(key_source: KeySource) -> Iterator[None]:
    try:
        yield
    except OpenRouterError as exc:
        logger.warning("event=model.error status=%s key_source=%s", exc.status_code, key_source)
        raise _error_for_status(exc.status_code, key_source) from None
    except (httpx.HTTPError, TimeoutError, OSError):
        logger.warning("event=model.error status=transport key_source=%s", key_source)
        raise WayfinderError(
            ErrorCode.PROVIDER_UNAVAILABLE, "The model provider did not respond."
        ) from None
    except ValueError:
        logger.warning("event=model.error status=unusable_response key_source=%s", key_source)
        raise WayfinderError(
            ErrorCode.MODEL_UNAVAILABLE, "The configured model returned an unusable response."
        ) from None


def _micro_usd(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return 0
    return max(0, round(float(value) * MICRO_PER_USD))


def usage_record(message: AIMessage) -> UsageRecord:
    counts: dict[str, Any] = dict(message.usage_metadata or {})
    return UsageRecord(
        prompt_tokens=int(counts.get("input_tokens", 0)),
        completion_tokens=int(counts.get("output_tokens", 0)),
        cost_micro_usd=_micro_usd(message.response_metadata.get("cost")),
    )


def _sum_usage(records: Sequence[UsageRecord]) -> UsageRecord:
    return UsageRecord(
        prompt_tokens=sum(r.prompt_tokens for r in records),
        completion_tokens=sum(r.completion_tokens for r in records),
        cost_micro_usd=sum(r.cost_micro_usd for r in records),
    )


async def ask(runnable: Any, messages: Sequence[BaseMessage], key_source: KeySource) -> AIMessage:
    with translate_model_errors(key_source):
        message = await runnable.ainvoke(list(messages))
    if not isinstance(message, AIMessage):
        raise WayfinderError(
            ErrorCode.MODEL_UNAVAILABLE, "The configured model returned an unusable response."
        )
    return message


def _cap(max_tokens: int | None) -> dict[str, int]:
    return {} if max_tokens is None else {"max_tokens": max_tokens}


async def structured[SchemaT: BaseModel](
    access: ModelAccess,
    schema: type[SchemaT],
    messages: Sequence[BaseMessage],
    *,
    max_tokens: int | None = None,
    deadline: float | None = None,
) -> tuple[SchemaT, UsageRecord]:
    if access.structured_method == "json_mode":
        return await _structured_json_mode(access, schema, messages, max_tokens, deadline)
    return await _structured_native(access, schema, messages, max_tokens)


async def _structured_native[SchemaT: BaseModel](
    access: ModelAccess,
    schema: type[SchemaT],
    messages: Sequence[BaseMessage],
    max_tokens: int | None,
) -> tuple[SchemaT, UsageRecord]:
    runnable = access.model.with_structured_output(
        schema, method=access.structured_method, include_raw=True, **_cap(max_tokens)
    )
    with translate_model_errors(access.key_source):
        result = await runnable.ainvoke(list(messages))
    raw = result.get("raw")
    usage = usage_record(raw) if isinstance(raw, AIMessage) else UsageRecord()
    parsed = result.get("parsed")
    if result.get("parsing_error") is not None or not isinstance(parsed, schema):
        logger.warning(
            "event=model.error status=unusable_structure key_source=%s", access.key_source
        )
        raise WayfinderError(
            ErrorCode.MODEL_UNAVAILABLE, "The configured model returned an unusable response."
        )
    return parsed, usage


@functools.cache
def _json_instruction(schema: type[BaseModel]) -> str:
    compact = json.dumps(schema.model_json_schema(), ensure_ascii=True, sort_keys=True)
    return (
        "Reply with one JSON object only, no prose and no code fence. The object must match "
        "this JSON Schema:\n" + compact
    )


def _time_for_retry(deadline: float | None) -> bool:
    if deadline is None:
        return True
    return deadline - time.monotonic() >= RETRY_MIN_REMAINING_SECONDS


def _problem_summary(exc: ValidationError) -> str:
    problems = [
        f"{'.'.join(str(part) for part in error['loc']) or 'root'}: {error['type']}"
        for error in exc.errors(include_input=False, include_url=False, include_context=False)
    ]
    return ("; ".join(problems))[:MAX_PROBLEM_CHARS]


async def _structured_json_mode[SchemaT: BaseModel](
    access: ModelAccess,
    schema: type[SchemaT],
    messages: Sequence[BaseMessage],
    max_tokens: int | None,
    deadline: float | None,
) -> tuple[SchemaT, UsageRecord]:
    model = access.model.bind(response_format={"type": "json_object"}, **_cap(max_tokens))
    convo: list[BaseMessage] = [SystemMessage(_json_instruction(schema)), *messages]
    records: list[UsageRecord] = []
    for attempt in range(1, JSON_MODE_ATTEMPTS + 1):
        message = await ask(model, convo, access.key_source)
        records.append(usage_record(message))
        try:
            parsed = schema.model_validate_json(message.text)
        except ValidationError as exc:
            if attempt == JSON_MODE_ATTEMPTS or not _time_for_retry(deadline):
                break
            logger.info(
                "event=model.structured_retry attempt=%s key_source=%s",
                attempt,
                access.key_source,
            )
            convo = [
                *convo,
                HumanMessage(
                    "Your reply was not valid JSON for the schema. Problems: "
                    + _problem_summary(exc)
                    + ". Reply with one corrected JSON object only."
                ),
            ]
            continue
        return parsed, _sum_usage(records)
    logger.warning("event=model.error status=unusable_structure key_source=%s", access.key_source)
    raise WayfinderError(
        ErrorCode.MODEL_UNAVAILABLE, "The configured model returned an unusable response."
    )
