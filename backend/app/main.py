"""Punto de entrada de la fundación HTTP."""
from contextlib import asynccontextmanager
import logging
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

from .database import DatabaseHealth
from .settings import Settings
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
    413: ("payload_too_large", "La solicitud supera el tamaño permitido."),
    422: ("validation_error", "Corrige los campos indicados."),
    429: ("rate_limited", "Demasiados intentos. Intenta más tarde."),
    500: ("internal_error", "Ocurrió un error interno."),
    503: ("unavailable", "Servicio temporalmente no disponible."),
}


def error_response(request: Request, status_code: int, headers=None) -> JSONResponse:
    code, message = SAFE_ERRORS.get(status_code, SAFE_ERRORS[500])
    request_id = request.state.request_id
    return JSONResponse(
        {"code": code, "message": message, "request_id": request_id, "fields": []},
        status_code=status_code,
        headers=headers,
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings if settings is not None else Settings.from_env()
    database = DatabaseHealth(config)
    web = WebBuild(config.web_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            yield
        finally:
            await database.close()

    app = FastAPI(debug=False, docs_url=None, redoc_url=None, openapi_url=None,
                  lifespan=lifespan, redirect_slashes=False)

    @app.middleware("http")
    async def request_metadata(request: Request, call_next):
        request.state.request_id = str(uuid4())
        try:
            response = await call_next(request)
        except Exception:
            # No incluir objeto de excepción, parámetros SQL ni URI/credenciales.
            logger.error("request_failed request_id=%s", request.state.request_id)
            response = error_response(request, 500)
        response.headers["X-Request-ID"] = request.state.request_id
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = CSP
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = (
            "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
        )
        if request.url.scheme == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        # Conservar únicamente la cabecera Allow conocida, nunca detalles crudos.
        allow = (exc.headers or {}).get("Allow")
        return error_response(request, exc.status_code,
                              headers={"Allow": allow} if allow else None)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # Fase 5 debe mapear campos seguros explícitos, sin reenviar valores.
        return error_response(request, 422)

    @app.get("/api/v1/health")
    async def health(request: Request):
        if not await database.available():
            logger.warning("database_unavailable request_id=%s", request.state.request_id)
            return error_response(request, 503)
        return {"status": "ok"}

    @app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def static_web(request: Request, path: str):
        return web.serve(request, path)

    return app


app = create_app()
