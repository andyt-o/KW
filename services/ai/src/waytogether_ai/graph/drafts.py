# Compact structured-output models the model fills in; graphs build API objects from them.
from collections.abc import Callable
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints

COMPOSE_RATIONALE_CHARS = 160
COMPOSE_NAME_CHARS = 200
COMPOSE_MAX_PROPOSALS = 5
COMPOSE_MAX_PROMOTIONS = 5
COMPOSE_MAX_TRANSPORT = 5
DISCOVER_REASON_CHARS = 120
DISCOVER_MAX_RESULTS = 6


def _clip_text(limit: int) -> Callable[[object], object]:
    def clip(value: object) -> object:
        return value[:limit] if isinstance(value, str) else value

    return clip


def _clip_list(limit: int) -> Callable[[object], object]:
    def clip(value: object) -> object:
        return value[:limit] if isinstance(value, list) else value

    return clip


class ProposalPick(BaseModel):
    evidenceId: int
    name: Annotated[
        str | None,
        BeforeValidator(_clip_text(COMPOSE_NAME_CHARS)),
        StringConstraints(max_length=COMPOSE_NAME_CHARS),
    ] = None
    rationale: Annotated[
        str,
        BeforeValidator(_clip_text(COMPOSE_RATIONALE_CHARS)),
        StringConstraints(min_length=1, max_length=COMPOSE_RATIONALE_CHARS),
    ]


class ComposeDraft(BaseModel):
    proposals: Annotated[
        list[ProposalPick],
        BeforeValidator(_clip_list(COMPOSE_MAX_PROPOSALS)),
    ] = Field(default_factory=list, max_length=COMPOSE_MAX_PROPOSALS)
    promotions: Annotated[
        list[int],
        BeforeValidator(_clip_list(COMPOSE_MAX_PROMOTIONS)),
    ] = Field(default_factory=list, max_length=COMPOSE_MAX_PROMOTIONS)
    transport: Annotated[
        list[int],
        BeforeValidator(_clip_list(COMPOSE_MAX_TRANSPORT)),
    ] = Field(default_factory=list, max_length=COMPOSE_MAX_TRANSPORT)


class DiscoverPick(BaseModel):
    mapId: str
    score: float
    reason: Annotated[
        str,
        BeforeValidator(_clip_text(DISCOVER_REASON_CHARS)),
        StringConstraints(min_length=1, max_length=DISCOVER_REASON_CHARS),
    ]


class DiscoverDraft(BaseModel):
    results: Annotated[
        list[DiscoverPick],
        BeforeValidator(_clip_list(DISCOVER_MAX_RESULTS)),
    ] = Field(default_factory=list, max_length=DISCOVER_MAX_RESULTS)
