# FastAPI app for the internal Wayfinder AI service; only services/backend/ calls it.
import hmac
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import Settings, get_settings
from .errors import ErrorCode, WayfinderError
from .graph.discover_assist import run_discover_assist
from .graph.map_assist import run_map_assist
from .mcp_client import ToolHost
from .schemas import (
    DiscoverAssistRequest,
    MapAssistRequest,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("wayfinder_ai")

STATUS_CODES: dict[int, ErrorCode] = {
    404: ErrorCode.NOT_FOUND,
    405: ErrorCode.METHOD_NOT_ALLOWED,
}


def error_body(code: ErrorCode, message: str) -> dict[str, dict[str, str]]:
    return {"error": {"code": code.value, "message": message}}


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    tools = ToolHost(settings)
    await tools.start()
    app.state.settings = settings
    app.state.tools = tools
    logger.info("event=service.started tools=%s", ",".join(tools.names()))
    try:
        yield
    finally:
        await tools.close()


app = FastAPI(
    title="Wayfinder AI",
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)


@app.exception_handler(WayfinderError)
async def handle_service_error(_: Request, exc: WayfinderError) -> JSONResponse:
    logger.warning("event=request.failed code=%s", exc.code.value)
    return JSONResponse(status_code=exc.status_code, content=error_body(exc.code, exc.message))


@app.exception_handler(RequestValidationError)
async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
    logger.info("event=request.invalid errors=%s", len(exc.errors()))
    return JSONResponse(
        status_code=422,
        content=error_body(ErrorCode.VALIDATION_FAILED, "The request is invalid."),
    )


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = STATUS_CODES.get(exc.status_code, ErrorCode.INTERNAL_ERROR)
    return JSONResponse(
        status_code=exc.status_code, content=error_body(code, "The request failed.")
    )


@app.exception_handler(Exception)
async def handle_unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    logger.error("event=request.crashed error=%s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content=error_body(ErrorCode.INTERNAL_ERROR, "An unexpected error occurred."),
    )


def require_service_token(
    request: Request,
    service_token: Annotated[str | None, Header(alias="X-Service-Token")] = None,
) -> None:
    settings: Settings = request.app.state.settings
    expected = settings.AI_SERVICE_SECRET
    if expected is None or service_token is None:
        raise WayfinderError(ErrorCode.UNAUTHORIZED, "The service token is missing or invalid.")
    if not hmac.compare_digest(service_token.encode(), expected.get_secret_value().encode()):
        raise WayfinderError(ErrorCode.UNAUTHORIZED, "The service token is missing or invalid.")


OpenRouterKey = Annotated[
    str | None,
    Header(alias="X-OpenRouter-Key", min_length=1, max_length=256),
]


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def json_response(model: BaseModel) -> Response:
    return Response(content=model.model_dump_json(), media_type="application/json")


@app.post(
    "/v1/map-assists",
    response_model=None,
    dependencies=[Depends(require_service_token)],
)
async def map_assists(
    body: MapAssistRequest,
    request: Request,
    byok_key: OpenRouterKey = None,
) -> Response:
    response = await run_map_assist(
        body,
        settings=request.app.state.settings,
        tools=request.app.state.tools,
        byok_key=byok_key,
    )
    return json_response(response)


@app.post(
    "/v1/discover-assists",
    response_model=None,
    dependencies=[Depends(require_service_token)],
)
async def discover_assists(
    body: DiscoverAssistRequest,
    request: Request,
    byok_key: OpenRouterKey = None,
) -> Response:
    response = await run_discover_assist(
        body, settings=request.app.state.settings, byok_key=byok_key
    )
    return json_response(response)
