"""Punto de entrada de la fundación HTTP."""
import asyncio
from contextlib import asynccontextmanager
import logging
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from .database import DatabaseHealth
from .auth import AuthService, router as auth_router
from .input_limits import BodyLimitMiddleware, safe_validation_fields
from .settings import Settings
from .telegram_security import TelegramService, router as telegram_router
from .web import WebBuild

logger = logging.getLogger(__name__)
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self'; "
    "img-src 'self' data:; font-src 'self'; connect-src 'self'; "
    "worker-src 'self'; manifest-src 'self'; object-src 'none'; "
    "base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
)
SAFE_ERRORS = {
    400: ("invalid_request", "Solicitud inválida."),
    401: ("unauthenticated", "No se pudo autenticar la solicitud."),
    403: ("forbidden", "Operación no permitida."),
    404: ("not_found", "Recurso no encontrado."),
    405: ("invalid_request", "Método no permitido."),
    409: ("conflict", "La operación entra en conflicto con datos actuales."),
    413: ("payload_too_large", "La solicitud supera el tamaño permitido."),
    422: ("validation_error", "Corrige los campos indicados."),
    429: ("rate_limited", "Demasiados intentos. Intenta más tarde."),
    500: ("internal_error", "Ocurrió un error interno."),
    503: ("unavailable", "Servicio temporalmente no disponible."),
}


SAFE_DETAILS = {
    401: {"session_changed": "La sesión del navegador ha cambiado."},
    403: {
        "session_reset_required": "Debe cambiar su contraseña.",
        "csrf_invalid": "La protección de sesión ha cambiado.",
        "reauthentication_required": "Debe volver a autenticarse.",
        "proof_failed": "No se pudo confirmar la identidad.",
        "mfa_required": "Introduce un segundo factor válido.",
        "mfa_enrollment_required": "Debes mantener la autenticación de dos factores activa.",
    },
    422: {"password_policy": "La contraseña nueva no cumple las reglas indicadas."},
    409: {
        "version_conflict": "Los datos han cambiado. Actualice y vuelva a intentar.",
        "quote_changed": "La cotización ha cambiado. Revísela.",
        "unit_unavailable": "La unidad no está disponible.",
        "idempotency_conflict": "La operación no coincide con el intento anterior.",
        "payment_reference_conflict": "La referencia de pago está en uso.",
        "invalid_transition": "El estado actual no admite esta operación.",
    },
}

def error_response(request: Request, status_code: int, headers=None, detail=None, fields=None) -> JSONResponse:
    code, message = SAFE_ERRORS.get(status_code, SAFE_ERRORS[500])
    allowed = SAFE_DETAILS.get(status_code, {})
    if isinstance(detail, str) and detail in allowed:
        code, message = detail, allowed[detail]
    request_id = request.state.request_id
    return JSONResponse(
        {"code": code, "message": message, "request_id": request_id, "fields": fields or []},
        status_code=status_code,
        headers=headers,
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings if settings is not None else Settings.from_env()
    database = DatabaseHealth(config)
    web = WebBuild(config.web_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        stopped = asyncio.Event()
        batch = app.state.auth.suppressed_batch
        flush_task = asyncio.create_task(batch.run(database.engine, stopped))
        channel = app.state.telegram
        telegram_task = asyncio.create_task(channel.run(stopped))
        registration_task = asyncio.create_task(channel.register_configured_webhook(config.app_origin))
        try:
            yield
        finally:
            stopped.set()
            try:
                # Await the bounded network worker; registration is optional.
                registration_task.cancel()
                await asyncio.gather(telegram_task, registration_task, return_exceptions=True)
                await flush_task
                await batch.flush(database.engine)
            finally:
                await database.close()

    app = FastAPI(debug=False, docs_url=None, redoc_url=None, openapi_url=None,
                  lifespan=lifespan, redirect_slashes=False)

    app.add_middleware(BodyLimitMiddleware)

    app.state.database = database
    app.state.settings = config
    app.state.auth = AuthService(config, database.engine)
    app.state.telegram = TelegramService.from_env(
        app.state.auth.secret if app.state.auth.enabled else "", database.engine
    )

    async def audit_rejection(request: Request, action: str, reason_code: str):
        # Denial has already been determined. Keep evidence separate from a
        # business transaction that rolled back; never turn a refusal into success.
        if database.engine is None:
            return
        from .auth import audit
        principal = getattr(request.state, "principal", None)
        reservation = app.state.auth.reserve_anonymous_audit() if principal is None else 0
        if reservation is None:
            return
        try:
            async with asyncio.timeout(1):
                async with database.engine.begin() as conn:
                    await audit(conn, request, action=action, actor_id=getattr(principal, "user_id", None),
                                entity_type="api", result="denied",
                                safe_details={"reason_code": reason_code},
                                budget_reserved=True, suppressed_count=reservation)
        except Exception:
            logger.warning("denial_audit_unavailable request_id=%s", request.state.request_id)

    @app.middleware("http")
    async def request_metadata(request: Request, call_next):
        request.state.request_id = str(uuid4())
        try:
            response = await call_next(request)
        except Exception:
            # No incluir objeto de excepción, parámetros SQL ni URI/credenciales.
            logger.error("request_failed request_id=%s", request.state.request_id)
            response = error_response(request, 500)
        # Business transaction has completed. Wake after commit so a worker
        # cannot miss a newly queued event while it was still uncommitted.
        if getattr(request.state, "telegram_queued", False):
            app.state.telegram.wake()
        if response.status_code == 413 and request.url.path.startswith("/api/"):
            await audit_rejection(request, "api.payload_denied", "payload_too_large")
        response.headers["X-Request-ID"] = request.state.request_id
        principal = getattr(request.state, "principal", None)
        if principal is not None and principal.client=="web" and request.url.path=="/api/v1/auth/me" and response.status_code==200:
            response.headers["X-Atelier-Session-Context"] = str(principal.session_id)
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = CSP
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
        )
        if request.url.scheme == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        # Conservar únicamente la cabecera Allow conocida, nunca detalles crudos.
        allow = (exc.headers or {}).get("Allow")
        retry = (exc.headers or {}).get("Retry-After")
        headers = {"Allow": allow} if allow else {}
        if exc.status_code == 429 and isinstance(retry, str) and retry.isdigit() and len(retry) <= 6:
            headers["Retry-After"] = retry
        if exc.status_code == 403 and exc.detail == "reauthentication_required":
            await audit_rejection(request, "auth.reauth_denied", "reauthentication_required")
        return error_response(request, exc.status_code, headers=headers or None, detail=exc.detail)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        await audit_rejection(request, "api.validation_denied", "validation_error")
        return error_response(request, 422, fields=safe_validation_fields(exc.errors()))

    @app.get("/api/v1/health")
    async def health(request: Request):
        if not await database.available():
            logger.warning("database_unavailable request_id=%s", request.state.request_id)
            return error_response(request, 503)
        return {"status": "ok"}

    app.include_router(auth_router)
    from .mfa_routes import router as mfa_router
    app.include_router(mfa_router)
    app.include_router(telegram_router)

    from .catalog import router as catalog_router
    from .returns import router as returns_router
    from .reporting import router as reporting_router
    from .operations import operation_router
    from .tickets import router as tickets_router
    app.include_router(catalog_router)
    app.include_router(tickets_router)
    app.include_router(returns_router)
    app.include_router(reporting_router)
    app.include_router(operation_router())

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def static_web(request: Request, path: str):
        return web.serve(request, path)

    return app


app = create_app()
