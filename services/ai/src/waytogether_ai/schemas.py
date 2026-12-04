# Pydantic models for the internal /v1 contract and the agent drafts; used by main and graph.
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

CountryCode = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
ShortText = Annotated[str, StringConstraints(min_length=1, max_length=200)]
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Mode = Literal["walk", "vehicle", "bus", "train", "plane"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MapStop(Strict):
    name: ShortText
    latitude: Latitude
    longitude: Longitude
    date: date | None


class MapContext(Strict):
    mapId: UUID
    title: ShortText
    countryCode: CountryCode | None
    stops: Annotated[list[MapStop], Field(max_length=50)]


class Near(Strict):
    latitude: Latitude
    longitude: Longitude


class TravelDates(Strict):
    start: date
    end: date


class Intent(Strict):
    kind: Literal["suggest_places", "find_promotions", "find_transport"]
    category: Annotated[str, StringConstraints(min_length=1, max_length=60)] | None
    city: Annotated[str, StringConstraints(min_length=1, max_length=120)] | None
    country: Annotated[str, StringConstraints(min_length=1, max_length=120)] | None
    near: Near | None = None
    dates: TravelDates | None = None
    note: Annotated[str, StringConstraints(max_length=500)] | None = None


class MapAssistRequest(Strict):
    requestId: UUID
    map: MapContext
    intent: Intent


class Interests(Strict):
    destination: Annotated[str, StringConstraints(min_length=1, max_length=120)] | None
    countryCode: CountryCode | None
    themes: Annotated[
        list[Annotated[str, StringConstraints(min_length=1, max_length=60)]],
        Field(max_length=10),
    ]
    note: Annotated[str, StringConstraints(max_length=500)] | None


class CandidateMap(Strict):
    mapId: UUID
    title: ShortText
    description: Annotated[str, StringConstraints(max_length=1000)] | None
    countryCode: CountryCode | None
    stopNames: Annotated[
        list[Annotated[str, StringConstraints(min_length=1, max_length=200)]],
        Field(max_length=50),
    ]
    tags: Annotated[
        list[Annotated[str, StringConstraints(min_length=1, max_length=60)]],
        Field(max_length=20),
    ]


class DiscoverAssistRequest(Strict):
    requestId: UUID
    interests: Interests
    candidates: Annotated[list[CandidateMap], Field(max_length=100)]


class Usage(Strict):
    model: Annotated[str, StringConstraints(min_length=1, max_length=200)]
    promptTokens: Annotated[int, Field(ge=0)]
    completionTokens: Annotated[int, Field(ge=0)]
    costMicroUsd: Annotated[int, Field(ge=0)]
    toolCalls: Annotated[int, Field(ge=0)]
    webSearches: Annotated[int, Field(ge=0)]
    keySource: Literal["waytogether", "byok"]


class Source(Strict):
    title: Annotated[str, StringConstraints(max_length=200)]
    url: Annotated[str, StringConstraints(max_length=2048)]
    excerpt: Annotated[str, StringConstraints(max_length=500)]


class PlaceFact(Strict):
    name: ShortText
    address: Annotated[str, StringConstraints(max_length=300)] | None
    latitude: Latitude
    longitude: Longitude
    category: Annotated[str, StringConstraints(max_length=60)] | None
    providerRef: Annotated[str, StringConstraints(max_length=200)] | None


class PlaceProposal(Strict):
    kind: Literal["add_stop"] = "add_stop"
    place: PlaceFact
    rationale: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    verified: bool
    sources: Annotated[list[Source], Field(max_length=5)]


class PromotionSuggestion(Strict):
    title: ShortText
    url: Annotated[str, StringConstraints(max_length=2048)] | None
    validFrom: date | None
    validTo: date | None
    placeName: ShortText
    sourceType: Literal["external_api", "llm_search"]
    verified: bool
    sources: Annotated[list[Source], Field(max_length=5)]


class TransportSuggestion(Strict):
    mode: Mode
    fromName: ShortText
    toName: ShortText
    durationSeconds: Annotated[int, Field(ge=0)] | None
    distanceMeters: Annotated[int, Field(ge=0)] | None
    summary: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    verified: bool
    sources: Annotated[list[Source], Field(max_length=5)]


class MapAssistResponse(Strict):
    requestId: UUID
    proposals: Annotated[list[PlaceProposal], Field(max_length=20)]
    promotions: Annotated[list[PromotionSuggestion], Field(max_length=20)]
    transport: Annotated[list[TransportSuggestion], Field(max_length=20)]
    usage: Usage


class DiscoverResult(Strict):
    mapId: UUID
    score: Annotated[float, Field(ge=0, le=1)]
    reason: Annotated[str, StringConstraints(min_length=1, max_length=500)]


class DiscoverAssistResponse(Strict):
    requestId: UUID
    results: Annotated[list[DiscoverResult], Field(max_length=100)]
    usage: Usage


class PlaceChoice(BaseModel):
    evidenceId: int = Field(description="Id of a place or web item from the evidence list.")
    name: str | None = Field(
        default=None,
        max_length=200,
        description="Required only for web items: the place name stated in that source.",
    )
    rationale: str = Field(min_length=1, max_length=500)


class PromotionChoice(BaseModel):
    evidenceId: int = Field(description="Id of a web item from the evidence list.")
    title: str = Field(min_length=1, max_length=200)
    placeName: str = Field(min_length=1, max_length=200)
    validFrom: date | None = None
    validTo: date | None = None


class TransportChoice(BaseModel):
    evidenceId: int = Field(description="Id of a route or flight item from the evidence list.")
    summary: str = Field(min_length=1, max_length=500)


class MapAssistDraft(BaseModel):
    proposals: list[PlaceChoice] = Field(default_factory=list)
    promotions: list[PromotionChoice] = Field(default_factory=list)
    transport: list[TransportChoice] = Field(default_factory=list)


class DiscoverPick(BaseModel):
    mapId: str
    score: float
    reason: str = Field(max_length=500)


class DiscoverDraft(BaseModel):
    results: list[DiscoverPick] = Field(default_factory=list)
