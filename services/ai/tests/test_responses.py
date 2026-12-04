# Response shapes and content for the map and discover assist endpoints, using the fake model.
import httpx
import pytest

import fakes
from wayfinder_ai.schemas import DiscoverAssistResponse, MapAssistResponse

KEY_SOURCES = {"wayfinder", "byok"}


@pytest.mark.anyio
async def test_suggest_places_returns_verified_proposals(wire, post) -> None:
    wire(script=fakes.suggest_places_script())
    response = await post("/v1/map-assists", fakes.map_body("suggest_places"))
    assert response.status_code == 200
    body = MapAssistResponse.model_validate(response.json())
    names = [proposal.place.name for proposal in body.proposals]
    assert names == ["Cafe Giang", "Highlands Coffee"]
    assert all(proposal.kind == "add_stop" for proposal in body.proposals)
    assert all(proposal.rationale for proposal in body.proposals)
    assert body.promotions == []
    assert body.transport == []
    assert body.usage.keySource in KEY_SOURCES


@pytest.mark.anyio
async def test_find_promotions_returns_promotion_shape(wire, post) -> None:
    wire(script=fakes.find_promotions_script())
    response = await post("/v1/map-assists", fakes.map_body("find_promotions"))
    assert response.status_code == 200
    body = MapAssistResponse.model_validate(response.json())
    assert body.proposals == []
    assert body.transport == []
    assert body.promotions
    for promotion in body.promotions:
        assert promotion.sourceType in {"external_api", "llm_search"}
        assert isinstance(promotion.verified, bool)


@pytest.mark.anyio
async def test_find_transport_returns_transport_shape(wire, post) -> None:
    wire(script=fakes.find_transport_script())
    response = await post("/v1/map-assists", fakes.map_body("find_transport", stops=3))
    assert response.status_code == 200
    body = MapAssistResponse.model_validate(response.json())
    assert body.proposals == []
    assert body.promotions == []
    assert body.transport
    for suggestion in body.transport:
        assert suggestion.summary
        assert isinstance(suggestion.verified, bool)


@pytest.mark.anyio
async def test_map_response_keeps_request_id_and_usage_fields(wire, post) -> None:
    wire(script=fakes.suggest_places_script())
    body = fakes.map_body("suggest_places")
    response = await post("/v1/map-assists", body)
    payload = response.json()
    assert payload["requestId"] == body["requestId"]
    assert set(payload["usage"]) == {
        "model",
        "promptTokens",
        "completionTokens",
        "costMicroUsd",
        "toolCalls",
        "webSearches",
        "keySource",
    }


@pytest.mark.anyio
async def test_discover_returns_sorted_scored_results(wire, post) -> None:
    wire(script=fakes.discover_script(fakes.DISCOVER_PICKS))
    body = fakes.discover_body(fakes.CANDIDATE_COUNT)
    response = await post("/v1/discover-assists", body)
    assert response.status_code == 200
    parsed = DiscoverAssistResponse.model_validate(response.json())
    scores = [result.score for result in parsed.results]
    assert len(parsed.results) == fakes.DISCOVER_PICKS
    assert scores == sorted(scores, reverse=True)
    assert all(0 <= score <= 1 for score in scores)
    known = {candidate["mapId"] for candidate in body["candidates"]}
    assert {str(result.mapId) for result in parsed.results} <= known
    assert str(parsed.requestId) == body["requestId"]
    assert parsed.usage.keySource == "wayfinder"


@pytest.mark.anyio
async def test_discover_with_no_candidates_skips_the_model(wire, post) -> None:
    wire(script=fakes.discover_script(), error=httpx.ConnectError("model must not be called"))
    response = await post("/v1/discover-assists", fakes.discover_body(0))
    assert response.status_code == 200
    assert response.json()["results"] == []


@pytest.mark.anyio
async def test_oversized_reason_is_clipped_to_the_contract_limit(wire, post) -> None:
    wire(
        script=[
            fakes.json_reply(
                {"results": [{"mapId": fakes.candidate_id(0), "score": 0.7, "reason": "r" * 2000}]}
            )
        ]
    )
    response = await post("/v1/discover-assists", fakes.discover_body(2))
    assert response.status_code == 200
    reason = response.json()["results"][0]["reason"]
    assert len(reason) <= 500
