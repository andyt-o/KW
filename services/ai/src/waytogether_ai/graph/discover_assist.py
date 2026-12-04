# Ranks backend-supplied candidate maps for POST /v1/discover-assists, nothing else.
import asyncio
import logging
import math
import time
from uuid import UUID

from langchain_core.messages import HumanMessage, SystemMessage

from ..config import Settings
from ..errors import ErrorCode, WayTogetherError
from ..llm import ModelAccess, UsageRecord, build_model_access, structured
from ..schemas import (
    CandidateMap,
    DiscoverAssistRequest,
    DiscoverAssistResponse,
    DiscoverResult,
    Usage,
)
from .common import UNTRUSTED_RULE, ensure_completion_budget, wrap_untrusted
from .drafts import DISCOVER_MAX_RESULTS, DiscoverDraft
from .prompts import DISCOVER_SYSTEM

logger = logging.getLogger("waytogether_ai")

CANDIDATE_TEXT_CHARS = 120
CANDIDATE_DESCRIPTION_CHARS = 200
CANDIDATE_STOPS = 5
CANDIDATE_TAGS = 5


def _compact_candidate(candidate: CandidateMap) -> dict[str, object]:
    return {
        "mapId": str(candidate.mapId),
        "title": candidate.title[:CANDIDATE_TEXT_CHARS],
        "countryCode": candidate.countryCode,
        "stops": [name[:CANDIDATE_TEXT_CHARS] for name in candidate.stopNames[:CANDIDATE_STOPS]],
        "tags": [tag[:CANDIDATE_TEXT_CHARS] for tag in candidate.tags[:CANDIDATE_TAGS]],
        "description": (
            candidate.description[:CANDIDATE_DESCRIPTION_CHARS] if candidate.description else None
        ),
    }


def _messages(request: DiscoverAssistRequest) -> list[SystemMessage | HumanMessage]:
    interests = request.interests.model_dump(mode="json")
    candidates = [_compact_candidate(candidate) for candidate in request.candidates]
    return [
        SystemMessage(DISCOVER_SYSTEM),
        HumanMessage(
            wrap_untrusted("interests", interests)
            + "\n\n"
            + wrap_untrusted("candidates", candidates)
            + "\n\n"
            + UNTRUSTED_RULE
        ),
    ]


def _clamp_score(value: float) -> float:
    if not math.isfinite(value):
        return 0.0
    return min(1.0, max(0.0, value))


def _validate(draft: DiscoverDraft, known_ids: set[str]) -> list[DiscoverResult]:
    seen: set[UUID] = set()
    results: list[DiscoverResult] = []
    for pick in draft.results:
        if pick.mapId not in known_ids:
            continue
        map_id = UUID(pick.mapId)
        reason = pick.reason.strip()
        if map_id in seen or not reason:
            continue
        seen.add(map_id)
        results.append(DiscoverResult(mapId=map_id, score=_clamp_score(pick.score), reason=reason))
    results.sort(key=lambda result: result.score, reverse=True)
    return results[:DISCOVER_MAX_RESULTS]


def _usage(settings: Settings, access: ModelAccess, records: list[UsageRecord]) -> Usage:
    return Usage(
        model=settings.OPENROUTER_MODEL,
        promptTokens=sum(r.prompt_tokens for r in records),
        completionTokens=sum(r.completion_tokens for r in records),
        costMicroUsd=sum(r.cost_micro_usd for r in records),
        toolCalls=0,
        webSearches=0,
        keySource=access.key_source.value,
    )


async def _rank(
    request: DiscoverAssistRequest,
    settings: Settings,
    access: ModelAccess,
    deadline: float,
) -> DiscoverAssistResponse:
    if not request.candidates:
        return DiscoverAssistResponse(
            requestId=request.requestId, results=[], usage=_usage(settings, access, [])
        )
    draft, record = await structured(
        access,
        DiscoverDraft,
        _messages(request),
        max_tokens=settings.AI_DISCOVER_MAX_TOKENS,
        deadline=deadline,
    )
    ensure_completion_budget([record], settings)
    known = {str(candidate.mapId) for candidate in request.candidates}
    results = _validate(draft, known)
    return DiscoverAssistResponse(
        requestId=request.requestId,
        results=results,
        usage=_usage(settings, access, [record]),
    )


async def run_discover_assist(
    request: DiscoverAssistRequest,
    *,
    settings: Settings,
    byok_key: str | None,
) -> DiscoverAssistResponse:
    access = build_model_access(settings, byok_key)
    deadline = time.monotonic() + settings.AI_RUN_TIMEOUT_SECONDS
    try:
        response = await asyncio.wait_for(
            _rank(request, settings, access, deadline), timeout=settings.AI_RUN_TIMEOUT_SECONDS
        )
    except TimeoutError:
        raise WayTogetherError(
            ErrorCode.BUDGET_EXCEEDED, "The run reached its runtime limit."
        ) from None
    logger.info(
        "event=assist.finished kind=discover request_id=%s outcome=ok results=%s key_source=%s",
        request.requestId,
        len(response.results),
        access.key_source.value,
    )
    return response
