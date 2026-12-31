import logging
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker
from starlette.exceptions import HTTPException

from app.api.v1.account import router as account_router
from app.api.v1.auth import router
from app.api.v1.sync import router as sync_router
from app.api.v1.workspace import router as workspace_router
from app.core.config import settings
from app.db.session import engine_for
from app.mcp_server import install
from app.oauth import router as connections
from app.timers import router as timer_router

logger = logging.getLogger("uvicorn.error")
config = settings()


@asynccontextmanager
async def lifespan(app):
    engine = engine_for(config.database_url)
    app.state.sessions = async_sessionmaker(engine, expire_on_commit=False)
    try:
        if mcp_server:
            async with mcp_server.session_manager.run():
                yield
        else:
            yield
    finally:
        await engine.dispose()


app = FastAPI(title="Taskly", lifespan=lifespan)
app.state.config = config
app.include_router(router)
app.include_router(account_router)
app.include_router(connections)
app.include_router(timer_router)
app.include_router(workspace_router)
app.include_router(sync_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_credentials=True,
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Taskly-Client",
        "Idempotency-Key",
        "X-Taskly-Test",
    ],
)


def error(status, code, headers=None):
    return JSONResponse({"error": {"code": code}}, status_code=status, headers=headers)


@app.exception_handler(HTTPException)
async def http_error(request, exc):
    return error(exc.status_code, f"http_{exc.status_code}", exc.headers)


@app.exception_handler(RequestValidationError)
async def bad_input(request, exc):
    return error(422, "invalid_request")


@app.middleware("http")
async def safe_errors(request: Request, call_next):
    if (
        "x-taskly-test" in request.headers
        and request.app.state.config.environment != "test"
    ):
        return error(403, "test_mode_disabled")
    request_id = uuid4().hex
    try:
        response = await call_next(request)
    except Exception as exc:  # noqa: BLE001 - redact exception details at HTTP boundary
        logger.error("request_failed id=%s type=%s", request_id, type(exc).__name__)
        response = error(500, "internal_error")
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Request-ID"] = request_id
    return response


@app.get("/health")
async def health(request: Request):
    try:
        async with request.app.state.sessions() as session:
            await session.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001 - redact exception details at HTTP boundary
        logger.warning("database_unavailable type=%s", type(exc).__name__)
        return error(503, "database_unavailable")
    return {"status": "ok"}


mcp_server = install(app) if config.mcp_issuer else None
