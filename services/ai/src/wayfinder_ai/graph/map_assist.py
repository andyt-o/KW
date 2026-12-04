# LangGraph workflow for POST /v1/map-assists: gather, one compose call, fallback tool loop.
import asyncio
import itertools
import json
import logging
import operator
import time
from dataclasses import dataclass
from typing import Annotated, Any, Literal, TypedDict, cast

from langchain_core.messages import (
    AIMessage,
    BaseMessage,
    HumanMessage,
    SystemMessage,
    ToolMessage,
)
from langchain_core.runnables import RunnableConfig
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from pydantic import ValidationError

from ..config import Settings
from ..errors import ErrorCode, WayfinderError
from ..llm import (
    KeySource,
    ModelAccess,
    UsageRecord,
    ask,
    build_model_access,
    structured,
    usage_record,
)
from ..mcp_client import ToolHost
from ..schemas import (
    MapAssistRequest,
    MapAssistResponse,
    PlaceFact,
    PlaceProposal,
    PromotionSuggestion,
    Source,
    TransportSuggestion,
    Usage,
)
from .common import (
    UNTRUSTED_RULE,
    Evidence,
    charge_tool_calls,
    charge_web_searches,
    compact_evidence,
    compose_items,
    ensure_completion_budget,
    wrap_untrusted,
)
from .drafts import ComposeDraft
from .prompts import AGENT_SYSTEM, COMPOSE_SYSTEM

logger = logging.getLogger("wayfinder_ai")

LOOP_TOOLS = ("geocode_place", "flight_prices")
MAX_AGENT_TURNS = 2
MAX_TRANSPORT_PAIRS = 2
MAX_PROMOTION_STOPS = 2
RECURSION_LIMIT = 60
ASSIST_KEY = "assist"


class MapAssistState(TypedDict):
    request: MapAssistRequest
    messages: Annotated[list[BaseMessage], add_messages]
    evidence: Annotated[list[Evidence], operator.add]
    usage: Annotated[list[UsageRecord], operator.add]
    tool_calls: int
    web_searches: int
    agent_turns: int
    draft: ComposeDraft | None
    response: MapAssistResponse | None


@dataclass(frozen=True)
class AssistContext:
    settings: Settings
    tools: ToolHost
    access: ModelAccess
    deadline: float


def _tool_payload(raw: object) -> dict[str, Any]:
    text = raw
    if isinstance(raw, list):
        text = "".join(part.get("text", "") for part in raw if isinstance(part, dict))
    try:
        data = json.loads(text) if isinstance(text, str) else None
    except ValueError:
        data = None
    return data if isinstance(data, dict) else {"status": "unavailable"}


async def _run_tool(ctx: AssistContext, name: str, args: dict[str, Any]) -> dict[str, Any]:
    try:
        raw = await ctx.tools.get(name).ainvoke(args)
    except Exception as exc:
        logger.warning("event=tool.error tool=%s error=%s", name, type(exc).__name__)
        return {"status": "unavailable"}
    data = _tool_payload(raw)
    logger.info("event=tool.call tool=%s outcome=%s", name, data.get("status"))
    return data


def _place_items(
    start: int, places: list[dict[str, Any]], kind_category: str | None
) -> list[Evidence]:
    items: list[Evidence] = []
    for place in places:
        data = {**place, "category": kind_category}
        items.append(Evidence(id=start + len(items) + 1, kind="place", data=data))
    return items


def _web_items(start: int, sources: list[dict[str, Any]], query_name: str) -> list[Evidence]:
    return [
        Evidence(
            id=start + index + 1,
            kind="web",
            data={**source, "queryName": query_name},
        )
        for index, source in enumerate(sources)
    ]


def _route_pairs(stops: list[Any]) -> list[tuple[Any, Any]]:
    return list(itertools.pairwise(stops))[:MAX_TRANSPORT_PAIRS]


def _context_text(request: MapAssistRequest) -> str:
    intent = request.intent
    typed = {
        "kind": intent.kind,
        "category": intent.category,
        "city": intent.city,
        "country": intent.country,
        "countryCode": request.map.countryCode,
    }
    untrusted = {
        "title": request.map.title,
        "stops": [stop.model_dump(mode="json") for stop in request.map.stops],
        "note": intent.note,
    }
    return (
        "Task (typed fields):\n"
        + json.dumps(typed, ensure_ascii=True, sort_keys=True)
        + "\n\n"
        + wrap_untrusted("map", untrusted)
        + "\n\n"
        + UNTRUSTED_RULE
    )


def _assist(config: RunnableConfig) -> AssistContext:
    return cast(AssistContext, config["configurable"][ASSIST_KEY])


def _next_id(state: MapAssistState) -> int:
    return len(state["evidence"])


def _agent_seed(request: MapAssistRequest) -> list[BaseMessage]:
    return [SystemMessage(AGENT_SYSTEM), HumanMessage(_context_text(request))]


def _compile_graph() -> Any:
    async def gather(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        request = state["request"]
        intent = request.intent
        stops = request.map.stops
        tool_calls = state["tool_calls"]
        evidence: list[Evidence] = []
        if intent.kind == "suggest_places":
            tool_calls = charge_tool_calls(tool_calls, 1, ctx.settings)
            near = intent.near
            data = await _run_tool(
                ctx,
                "search_places",
                {
                    "category": intent.category,
                    "city": intent.city,
                    "country_code": request.map.countryCode,
                    "latitude": near.latitude if near else None,
                    "longitude": near.longitude if near else None,
                    "limit": 10,
                },
            )
            evidence += _place_items(_next_id(state), data.get("places", []), intent.category)
        if intent.kind == "find_transport":
            for origin, destination in _route_pairs(stops):
                for mode in ("walk", "vehicle"):
                    tool_calls = charge_tool_calls(tool_calls, 1, ctx.settings)
                    data = await _run_tool(
                        ctx,
                        "route_estimate",
                        {
                            "mode": mode,
                            "from_latitude": origin.latitude,
                            "from_longitude": origin.longitude,
                            "to_latitude": destination.latitude,
                            "to_longitude": destination.longitude,
                        },
                    )
                    if data.get("status") == "ok":
                        evidence.append(
                            Evidence(
                                id=_next_id(state) + len(evidence) + 1,
                                kind="route",
                                data={
                                    "mode": mode,
                                    "fromName": origin.name,
                                    "toName": destination.name,
                                    "durationSeconds": data.get("durationSeconds"),
                                    "distanceMeters": data.get("distanceMeters"),
                                },
                            )
                        )
        return {"evidence": evidence, "tool_calls": tool_calls}

    async def web(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        if ctx.access.key_source is KeySource.BYOK:
            return {}
        request = state["request"]
        intent = request.intent
        queries: list[str] = []
        if intent.kind == "suggest_places":
            has_places = any(item.kind == "place" for item in state["evidence"])
            if not has_places and intent.category:
                queries = [intent.category]
        elif intent.kind == "find_promotions":
            queries = [stop.name for stop in request.map.stops[:MAX_PROMOTION_STOPS]]
        if not queries:
            return {}
        web_searches = state["web_searches"]
        evidence: list[Evidence] = []
        usage: list[UsageRecord] = []
        for query_name in queries:
            web_searches = charge_web_searches(web_searches, 1, ctx.settings)
            data = await _run_tool(
                ctx,
                "web_search",
                {"name": query_name, "city": intent.city, "country": intent.country},
            )
            if data.get("status") != "ok":
                continue
            sources = [s for s in data.get("sources", []) if isinstance(s, dict)]
            evidence += _web_items(_next_id(state) + len(evidence), sources, query_name)
            cost = data.get("costMicroUsd", 0)
            usage.append(UsageRecord(cost_micro_usd=cost if isinstance(cost, int) else 0))
        return {"evidence": evidence, "usage": usage, "web_searches": web_searches}

    async def agent(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        prefix = [] if state["messages"] else _agent_seed(state["request"])
        history = [*state["messages"], *prefix]
        tools = [ctx.tools.get(name) for name in LOOP_TOOLS]
        model = ctx.access.model.bind_tools(tools, max_tokens=ctx.settings.AI_AGENT_MAX_TOKENS)
        message = await ask(model, history, ctx.access.key_source)
        record = usage_record(message)
        ensure_completion_budget([*state["usage"], record], ctx.settings)
        return {
            "messages": [*prefix, message],
            "usage": [record],
            "agent_turns": state["agent_turns"] + 1,
        }

    async def tools(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        last = state["messages"][-1]
        if not isinstance(last, AIMessage):
            raise WayfinderError(ErrorCode.INTERNAL_ERROR, "The tool loop lost its message.")
        tool_calls = state["tool_calls"]
        messages: list[BaseMessage] = []
        evidence: list[Evidence] = []
        for call in last.tool_calls:
            tool_calls = charge_tool_calls(tool_calls, 1, ctx.settings)
            name = call["name"]
            if name in LOOP_TOOLS:
                args = call["args"] if isinstance(call["args"], dict) else {}
                data = await _run_tool(ctx, name, args)
                evidence += _evidence_from_tool(name, data, _next_id(state) + len(evidence))
            else:
                data = {"status": "not_allowed"}
            messages.append(
                ToolMessage(
                    content=wrap_untrusted("tool_result", data),
                    tool_call_id=call["id"] or "",
                )
            )
        return {"messages": messages, "evidence": evidence, "tool_calls": tool_calls}

    async def compose(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        evidence = compact_evidence(compose_items(state["evidence"]))
        messages = [
            SystemMessage(COMPOSE_SYSTEM),
            HumanMessage(
                _context_text(state["request"]) + "\n\n" + wrap_untrusted("evidence", evidence)
            ),
        ]
        draft, record = await structured(
            ctx.access,
            ComposeDraft,
            messages,
            max_tokens=ctx.settings.AI_COMPOSE_MAX_TOKENS,
            deadline=ctx.deadline,
        )
        ensure_completion_budget([*state["usage"], record], ctx.settings)
        return {"draft": draft, "usage": [record]}

    def no_evidence(_: MapAssistState) -> dict[str, Any]:
        return {"draft": ComposeDraft()}

    async def verify(state: MapAssistState, config: RunnableConfig) -> dict[str, Any]:
        ctx = _assist(config)
        draft = state["draft"]
        if draft is None:
            raise WayfinderError(ErrorCode.MODEL_UNAVAILABLE, "The model returned no draft.")
        request = state["request"]
        by_id = {item.id: item for item in compose_items(state["evidence"])}
        tool_calls = state["tool_calls"]
        proposals: list[PlaceProposal] = []
        promotions: list[PromotionSuggestion] = []
        transport: list[TransportSuggestion] = []
        used: set[int] = set()

        for choice in draft.proposals:
            item = by_id.get(choice.evidenceId)
            if item is None or choice.evidenceId in used:
                continue
            if item.kind == "place":
                proposal = _proposal(item.data, choice.rationale, verified=True, sources=[])
            elif item.kind == "web" and choice.name and request.map.countryCode:
                tool_calls = charge_tool_calls(tool_calls, 1, ctx.settings)
                found = await _run_tool(
                    ctx,
                    "geocode_place",
                    {
                        "name": choice.name,
                        "city": request.intent.city,
                        "country_code": request.map.countryCode,
                    },
                )
                places = found.get("places") if found.get("status") == "ok" else None
                if not places:
                    continue
                proposal = _proposal(
                    places[0], choice.rationale, verified=True, sources=[_source(item)]
                )
            else:
                continue
            if proposal is not None:
                used.add(choice.evidenceId)
                proposals.append(proposal)

        for evidence_id in draft.promotions:
            item = by_id.get(evidence_id)
            if item is None or item.kind != "web" or evidence_id in used:
                continue
            promotion = _promotion(item)
            if promotion is not None:
                used.add(evidence_id)
                promotions.append(promotion)

        for evidence_id in draft.transport:
            item = by_id.get(evidence_id)
            if item is None or evidence_id in used:
                continue
            transport_item = _transport(item, _transport_summary(item))
            if transport_item is not None:
                used.add(evidence_id)
                transport.append(transport_item)

        return {
            "tool_calls": tool_calls,
            "response": MapAssistResponse(
                requestId=request.requestId,
                proposals=proposals,
                promotions=promotions,
                transport=transport,
                usage=Usage(
                    model=ctx.settings.OPENROUTER_MODEL,
                    promptTokens=sum(u.prompt_tokens for u in state["usage"]),
                    completionTokens=sum(u.completion_tokens for u in state["usage"]),
                    costMicroUsd=sum(u.cost_micro_usd for u in state["usage"]),
                    toolCalls=tool_calls,
                    webSearches=state["web_searches"],
                    keySource=ctx.access.key_source.value,
                ),
            ),
        }

    def after_web(state: MapAssistState) -> Literal["compose", "agent"]:
        return "compose" if state["evidence"] else "agent"

    def after_agent(state: MapAssistState) -> Literal["tools", "compose", "no_evidence"]:
        last = state["messages"][-1]
        if isinstance(last, AIMessage) and last.tool_calls:
            return "tools"
        return "compose" if state["evidence"] else "no_evidence"

    def after_tools(state: MapAssistState) -> Literal["compose", "agent", "no_evidence"]:
        if state["evidence"]:
            return "compose"
        return "agent" if state["agent_turns"] < MAX_AGENT_TURNS else "no_evidence"

    builder = StateGraph(MapAssistState)
    builder.add_node("gather", gather)
    builder.add_node("web", web)
    builder.add_node("agent", agent)
    builder.add_node("tools", tools)
    builder.add_node("compose", compose)
    builder.add_node("no_evidence", no_evidence)
    builder.add_node("verify", verify)
    builder.add_edge(START, "gather")
    builder.add_edge("gather", "web")
    builder.add_conditional_edges("web", after_web, {"compose": "compose", "agent": "agent"})
    builder.add_conditional_edges(
        "agent",
        after_agent,
        {"tools": "tools", "compose": "compose", "no_evidence": "no_evidence"},
    )
    builder.add_conditional_edges(
        "tools",
        after_tools,
        {"compose": "compose", "agent": "agent", "no_evidence": "no_evidence"},
    )
    builder.add_edge("compose", "verify")
    builder.add_edge("no_evidence", "verify")
    builder.add_edge("verify", END)
    return builder.compile()


GRAPH = _compile_graph()


def _source(item: Evidence) -> Source:
    return Source(
        title=str(item.data.get("title", ""))[:200],
        url=str(item.data.get("url", "")),
        excerpt=str(item.data.get("excerpt", ""))[:500],
    )


def _proposal(
    data: dict[str, Any], rationale: str, *, verified: bool, sources: list[Source]
) -> PlaceProposal | None:
    try:
        place = PlaceFact(
            name=str(data.get("name", ""))[:200],
            address=_optional(data.get("address"), 300),
            latitude=data.get("latitude"),
            longitude=data.get("longitude"),
            category=_optional(data.get("category"), 60),
            providerRef=_optional(data.get("providerRef"), 200),
        )
    except ValidationError:
        return None
    return PlaceProposal(place=place, rationale=rationale, verified=verified, sources=sources)


def _promotion(item: Evidence) -> PromotionSuggestion | None:
    url = item.data.get("url")
    title = str(item.data.get("title") or "")[:200]
    place_name = str(item.data.get("queryName") or "")[:200]
    if not isinstance(url, str) or not title or not place_name:
        return None
    return PromotionSuggestion(
        title=title,
        url=url,
        validFrom=None,
        validTo=None,
        placeName=place_name,
        sourceType="llm_search",
        verified=False,
        sources=[_source(item)],
    )


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _transport_summary(item: Evidence) -> str:
    data = item.data
    if item.kind == "route":
        parts = [str(data.get("mode", "route"))]
        if _is_number(data.get("durationSeconds")):
            parts.append(f"about {max(1, round(data['durationSeconds'] / 60))} min")
        if _is_number(data.get("distanceMeters")):
            parts.append(f"{data['distanceMeters'] / 1000:.1f} km")
        return ", ".join(parts)
    text = f"Flight {data.get('origin') or 'origin'} to {data.get('destination') or 'destination'}"
    if _is_number(data.get("price")):
        text += f", from {data['price']:g} {data.get('currency') or ''}".rstrip()
    return text


def _transport(item: Evidence, summary: str) -> TransportSuggestion | None:
    data = item.data
    try:
        if item.kind == "route":
            return TransportSuggestion(
                mode=data["mode"],
                fromName=str(data.get("fromName", ""))[:200] or "Stop",
                toName=str(data.get("toName", ""))[:200] or "Stop",
                durationSeconds=data.get("durationSeconds"),
                distanceMeters=data.get("distanceMeters"),
                summary=summary[:500],
                verified=True,
                sources=[],
            )
        if item.kind == "flight":
            return TransportSuggestion(
                mode="plane",
                fromName=str(data.get("origin", ""))[:200] or "Origin",
                toName=str(data.get("destination", ""))[:200] or "Destination",
                durationSeconds=None,
                distanceMeters=None,
                summary=summary[:500],
                verified=True,
                sources=[],
            )
    except (KeyError, ValidationError):
        return None
    return None


def _optional(value: object, limit: int) -> str | None:
    return value[:limit] if isinstance(value, str) and value else None


def _evidence_from_tool(name: str, data: dict[str, Any], start: int) -> list[Evidence]:
    if data.get("status") != "ok":
        return []
    if name == "geocode_place":
        return _place_items(start, data.get("places", []), None)
    if name == "flight_prices":
        offers = [offer for offer in data.get("offers", []) if isinstance(offer, dict)]
        return [
            Evidence(
                id=start + index + 1,
                kind="flight",
                data={
                    **offer,
                    "origin": data.get("origin"),
                    "destination": data.get("destination"),
                },
            )
            for index, offer in enumerate(offers[:5])
        ]
    return []


async def run_map_assist(
    request: MapAssistRequest,
    *,
    settings: Settings,
    tools: ToolHost,
    byok_key: str | None,
) -> MapAssistResponse:
    access = build_model_access(settings, byok_key)
    deadline = time.monotonic() + settings.AI_RUN_TIMEOUT_SECONDS
    context = AssistContext(settings=settings, tools=tools, access=access, deadline=deadline)
    initial: MapAssistState = {
        "request": request,
        "messages": [],
        "evidence": [],
        "usage": [],
        "tool_calls": 0,
        "web_searches": 0,
        "agent_turns": 0,
        "draft": None,
        "response": None,
    }
    try:
        final = await asyncio.wait_for(
            GRAPH.ainvoke(
                initial,
                {"recursion_limit": RECURSION_LIMIT, "configurable": {ASSIST_KEY: context}},
            ),
            timeout=settings.AI_RUN_TIMEOUT_SECONDS,
        )
    except TimeoutError:
        raise WayfinderError(
            ErrorCode.BUDGET_EXCEEDED, "The run reached its runtime limit."
        ) from None
    response = final["response"]
    if response is None:
        raise WayfinderError(ErrorCode.INTERNAL_ERROR, "The assist run produced no result.")
    logger.info(
        "event=assist.finished kind=map request_id=%s outcome=ok tool_calls=%s web_searches=%s",
        request.requestId,
        response.usage.toolCalls,
        response.usage.webSearches,
    )
    return response
