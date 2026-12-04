import hashlib
import json
import logging
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from time import monotonic
from uuid import UUID, uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from redis.asyncio import Redis
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from starlette.exceptions import HTTPException

from app.core.config import Settings, settings
from app.core.errors import Problem
from app.core.identity import Verifier, issue_local
from app.modules.agents import router as agents_router
from app.modules.agent_studio import router as agent_studio_router
from app.modules.knowledge import router as knowledge_router
from app.modules.inbox import router as inbox_router
from app.modules.integrations import router as integrations_router
from app.modules.business_profile import router as business_profile_router
from app.modules.website_widget import (
    owner_router as widget_owner_router,
    public_router as widget_public_router,
)
from app.modules.workflows import router as workflows_router
from app.modules.assistant import router as assistant_router
from app.modules.billing.plans import router as plans_router
from app.modules.billing.routes import router as billing_router
from app.modules.workspaces.routes import router
from app.modules.workspaces.schemas import Login, Token

LOG = logging.getLogger("uvicorn.error")
LIMIT = """local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n"""


def failure(request_id: UUID, status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message, "request_id": str(request_id), "details": {}}},
        status_code=status,
    )


def create_app(config: Settings) -> FastAPI:
    @asynccontextmanager
    async def lifespan(api: FastAPI) -> AsyncIterator[None]:
        engine = create_async_engine(
            config.database_url.get_secret_value(),
            hide_parameters=True,
            pool_pre_ping=True,
            connect_args={"connect_timeout": 4},
        )
        redis = Redis.from_url(
            config.redis_url.get_secret_value(), socket_timeout=3, socket_connect_timeout=3
        )
        api.state.sessions = async_sessionmaker(engine, expire_on_commit=False)
        api.state.redis = redis
        try:
            yield
        finally:
            await redis.aclose()
            await engine.dispose()

    api = FastAPI(
        title="Operix AI",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if config.app_env == "production" else "/docs",
        redoc_url=None,
    )
    api.state.config = config
    api.state.verifier = Verifier(config)
    api.add_middleware(
        CORSMiddleware,
        allow_origins=[config.web_origin],
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
    )

    @api.middleware("http")
    async def boundary(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        rid = uuid4()
        start = monotonic()
        request.state.request_id = rid
        try:
            if request.url.path.startswith("/api/"):
                user_ip = request.client.host if request.client else "unknown"
                login = request.url.path == "/api/v1/auth/sandbox"
                bucket = hashlib.sha256(user_ip.encode()).hexdigest()
                count = await request.app.state.redis.eval(LIMIT, 1, f"m0:ip:{int(login)}:{bucket}")
                if int(count) > (20 if login else 600):
                    raise Problem(429, "rate_limited", "Try again in a minute.")
                if request.method in {"POST", "PATCH"}:
                    # Bound both chunked requests and requests with a Content-Length.
                    size = 0
                    limit = (
                        131072 if request.url.path == "/api/v1/webhooks/razorpay/billing" else 16384
                    )
                    if "/agents/" in request.url.path and request.url.path.endswith("/draft"):
                        limit = 32768
                    if request.url.path.endswith("/knowledge/upload"):
                        limit = 1_400_000
                    chunks = []
                    async for part in request.stream():
                        size += len(part)
                        if size > limit:
                            raise Problem(413, "body_too_large", "Request exceeds the size limit.")
                        chunks.append(part)
                    request._body = b"".join(chunks)
            response = await call_next(request)
        except Problem as exc:
            response = failure(rid, exc.status, exc.code, exc.message)
        except (RedisError, SQLAlchemyError) as exc:
            if getattr(getattr(exc, "orig", None), "sqlstate", None) == "P0409":
                response = failure(
                    rid,
                    409,
                    "idempotency_conflict",
                    "This request key was used with different details.",
                )
            else:
                response = failure(
                    rid, 503, "dependency_unavailable", "A required service is unavailable."
                )
        except Exception as exc:
            LOG.error(json.dumps({"request_id": str(rid), "exception_type": type(exc).__name__}))
            response = failure(rid, 500, "internal_error", "The request could not be completed.")
        response.headers.update(
            {
                "X-Request-ID": str(rid),
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
            }
        )
        route = request.scope.get("route")
        LOG.info(
            json.dumps(
                {
                    "request_id": str(rid),
                    "operation": getattr(route, "name", "unmatched"),
                    "status": response.status_code,
                    "duration_ms": round((monotonic() - start) * 1000),
                }
            )
        )
        return response

    @api.exception_handler(Problem)
    async def problem_handler(request: Request, exc: Problem) -> JSONResponse:
        return failure(request.state.request_id, exc.status, exc.code, exc.message)

    @api.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return failure(
            request.state.request_id, 422, "invalid_input", "Check the submitted fields."
        )

    @api.exception_handler(HTTPException)
    async def http_handler(request: Request, exc: HTTPException) -> JSONResponse:
        return failure(
            request.state.request_id, exc.status_code, "http_error", "The request is unavailable."
        )

    @api.get("/health/live", include_in_schema=False)
    async def live() -> dict[str, str]:
        return {"status": "live"}

    @api.get("/health/ready", include_in_schema=False)
    async def ready() -> dict[str, str]:
        async with api.state.sessions() as db:
            safe = await db.scalar(
                text(
                    "SELECT current_user='operix_runtime' AND NOT rolsuper AND NOT rolbypassrls "
                    "AND NOT pg_has_role(current_user,'operix_bootstrap','MEMBER') "
                    "AND to_regprocedure('operix.my_workspaces()') IS NOT NULL "
                    "AND to_regclass('operix.public_plans') IS NOT NULL "
                    "AND to_regclass('operix.subscriptions') IS NOT NULL "
                    "AND to_regclass('operix.reply_usage') IS NOT NULL "
                    "FROM pg_roles WHERE rolname=current_user"
                )
            )
            if not safe or not await api.state.redis.ping():
                raise Problem(503, "not_ready", "A required service is unavailable.")
        return {"status": "ready"}

    if config.auth_mode == "sandbox":

        @api.post("/api/v1/auth/sandbox", response_model=Token, operation_id="sandboxLogin")
        async def sandbox_login(body: Login) -> Token:
            return Token(
                access_token=issue_local(
                    str(body.email).lower(), body.password.get_secret_value(), config
                )
            )

    api.include_router(router)
    api.include_router(plans_router)
    api.include_router(billing_router)
    api.include_router(agents_router)
    api.include_router(agent_studio_router)
    api.include_router(knowledge_router)
    api.include_router(inbox_router)
    api.include_router(integrations_router)
    api.include_router(business_profile_router)
    api.include_router(widget_owner_router)
    api.include_router(widget_public_router)
    api.include_router(workflows_router)
    api.include_router(assistant_router)
    return api


def application() -> FastAPI:
    return create_app(settings())
