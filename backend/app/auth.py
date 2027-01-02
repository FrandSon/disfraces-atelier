"""Sesiones opacas, protección CSRF y administración de acceso de Atelier."""
import asyncio
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
import base64
import hmac
import json
import math
import re
from threading import Lock
from time import monotonic
from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from .security import (Passwords, TOKEN_PATTERN, digest, key_digest, password_policy,
                       preauth_cookie, preauth_csrf, preauth_nonce, token)
from .settings import Settings
from .mfa import decode_key, consume_factor, MFAUnavailable
from .audit_observability import SuppressedBatch, safely_increment

router = APIRouter(prefix="/api/v1")
SESSION_COOKIE = "__Host-atelier_session"
PRE_COOKIE = "__Host-atelier_pre_auth"
ROLE = Literal["empleado", "administrador"]
PURPOSE = Literal["createUser", "updateUser", "unlockUser", "resetUser",
                  "updateModel", "createUnit", "updateUnit", "createComponent",
                  "updateComponent", "createTariff", "settleReturn", "reversePayment", "manageTelegram"]
USERNAME = Annotated[str, StringConstraints(min_length=3, max_length=64,
                                            pattern=r"^[a-z0-9][a-z0-9._-]{2,63}$")]
PASSWORD = Annotated[str, StringConstraints(min_length=1, max_length=128)]
NEW_PASSWORD = Annotated[str, StringConstraints(min_length=12, max_length=128)]
OPAQUE = Annotated[str, StringConstraints(min_length=43,max_length=128,pattern=r"^[A-Za-z0-9_-]+$")]
FACTOR_CODE = Annotated[str, StringConstraints(min_length=1, max_length=64)]
REASON = Annotated[str, StringConstraints(min_length=3, max_length=500)]
CURSOR = Annotated[str, StringConstraints(min_length=1, max_length=512,
                                         pattern=r"^[A-Za-z0-9_-]+$")]


class DTO(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Login(DTO):
    username: USERNAME
    password: PASSWORD


class LoginVerification(DTO):
    challenge: OPAQUE
    code: FACTOR_CODE


class ChangePassword(DTO):
    current_password: PASSWORD
    new_password: NEW_PASSWORD
    code: FACTOR_CODE | None = None


class ResetPassword(DTO):
    token: OPAQUE
    new_password: NEW_PASSWORD
    code: FACTOR_CODE | None = None


class Reauthenticate(DTO):
    current_password: PASSWORD
    purpose: PURPOSE
    code: FACTOR_CODE | None = None


class CreateUser(DTO):
    username: USERNAME
    role: ROLE


class UpdateUser(DTO):
    version: Annotated[int, Field(ge=1, le=2_147_483_647)]
    role: ROLE | None = None
    active: bool | None = None

    @model_validator(mode="after")
    def changes_present(self):
        fields = self.model_fields_set
        if not ({"role", "active"} & fields):
            raise ValueError("No hay cambio.")
        if ("role" in fields and self.role is None) or ("active" in fields and self.active is None):
            raise ValueError("Los cambios no admiten null.")
        return self


class Reason(DTO):
    reason: REASON


@dataclass(frozen=True)
class Principal:
    user_id: UUID
    session_id: UUID
    role: str
    client: str
    username: str
    must_reset: bool
    expires_at: datetime
    version: int
    mfa_enabled: bool = False
    mfa_enrollment_required: bool = False


def fail(status: int, code: str | None = None, *, retry: int | None = None):
    raise HTTPException(status_code=status, detail=code,
                        headers={"Retry-After": str(max(1, retry))} if retry is not None else None)


async def one(conn: AsyncConnection, statement: str, **args):
    return (await conn.execute(text(statement), args)).mappings().first()


async def db_now(conn: AsyncConnection) -> datetime:
    return (await conn.execute(text("SELECT clock_timestamp()"))).scalar_one()


_SAFE_KEYS = frozenset({
    "purpose", "reason_code", "reason_digest", "before_role", "after_role", "before_active",
    "after_active", "version", "status", "source", "client", "operation",
    "from_state", "to_state", "count", "kind", "result", "changed", "suppressed_count",
})
_SAFE_VALUE = re.compile(r"^[A-Za-z0-9_.:-]{1,100}$")


async def audit(conn: AsyncConnection, request: Request, *, action: str,
                actor_id: UUID | None = None, entity_type: str = "auth",
                entity_id: UUID | None = None, result: str = "success",
                safe_details: dict | None = None, budget_reserved: bool = False,
                suppressed_count: int = 0):
    """Proyección mínima y presupuesto fijo solo para denegaciones no autenticadas."""
    # Outbox into the same transaction, separate from the anonymous audit
    # budget. Only a complete login / committed security event qualifies.
    # Never send data over the network here. Actor of admin reset is not recipient.
    channel = getattr(request.app.state, "telegram", None)
    event = None
    recipient = actor_id
    if result == "success":
        event = {
            "auth.login_success": "login",
            "auth.password_changed": "password_changed",
            "auth.reset_success": "password_changed",
            "auth.mfa_enabled": "mfa_enabled",
            "auth.mfa_disabled": "mfa_disabled",
            "users.reset": "password_reset_requested",
        }.get(action)
        if action == "users.reset":
            recipient = entity_id
    elif action == "auth.login_locked" and (safe_details or {}).get("reason_code") == "account_limit":
        event = "suspicious"
    if channel is not None and event is not None and recipient is not None:
        queued = await channel.enqueue(conn, recipient, event)
        # A successful login also drains authorized offline-CLI events even
        # when this account opted out of login notifications.
        if queued or (event == "login" and channel.available):
            request.state.telegram_queued = True
    anonymous_denial = result != "success" and (
        actor_id is None or action in {"auth.login_failed", "auth.login_locked", "auth.reset_failed", "auth.mfa_failed"}
    )
    if anonymous_denial and not budget_reserved:
        reservation = request.app.state.auth.reserve_anonymous_audit(in_transaction=True)
        if reservation is None:
            await safely_increment(conn, suppressed=1, shard=UUID(request.state.request_id).int % 8)
            return
        suppressed_count = reservation
    safe = {k: v for k, v in (safe_details or {}).items() if k in _SAFE_KEYS and
            (v is None or type(v) in {int, bool} or
             (isinstance(v, str) and _SAFE_VALUE.fullmatch(v)))}
    if suppressed_count:
        safe["suppressed_count"] = min(max(0, suppressed_count), 2_147_483_647)
    request_id = UUID(request.state.request_id)
    await conn.execute(text("""
        INSERT INTO atelier.audit_logs(actor_id,action,entity_type,entity_id,result,request_id,safe_details)
        VALUES (:actor,:action,:entity_type,:entity_id,:result,:request_id,CAST(:details AS jsonb))
    """), {"actor": actor_id, "action": action, "entity_type": entity_type,
           "entity_id": entity_id, "result": result, "request_id": request_id,
           "details": json.dumps(safe, separators=(",", ":"))})


def _origin_of(value: str | None) -> str | None:
    try:
        if not value:
            return None
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
            return None
        # Reject malformed ports.
        _ = parsed.port
        return f"{parsed.scheme}://{parsed.netloc}"
    except (ValueError, TypeError):
        return None


class AnonymousAuditBudget:
    """Memoria O(1), sin mapa de IPs/usuarios; 20 registros por ventana de 10 min."""
    def __init__(self, *, clock=monotonic):
        self._clock = clock
        self._lock = Lock()
        self._start = clock()
        self._used = 0
        self._suppressed = 0

    def reserve(self) -> int | None:
        with self._lock:
            now = self._clock()
            coalesced = 0
            if now - self._start >= 600:
                self._start = now
                self._used = 0
                coalesced, self._suppressed = self._suppressed, 0
            if self._used >= 20:
                self._suppressed = min(self._suppressed + 1, 2_147_483_647)
                return None
            self._used += 1
            return coalesced


class AuthService:
    def __init__(self, settings: Settings, engine: AsyncEngine | None):
        self.settings = settings
        self.engine = engine
        self.origin = _origin_of(settings.app_origin)
        self.secret = settings.auth_secret or ""
        self.mfa_key = decode_key(settings.mfa_key) if settings.mfa_key != settings.auth_secret else None
        self.enabled = (engine is not None and len(self.secret.encode("utf-8")) >= 32
                        and self.origin is not None
                        and settings.app_origin == self.origin
                        and (not settings.production or self.origin.startswith("https://"))
                        and (not settings.mfa_require_admin or self.mfa_key is not None))
        self.passwords = Passwords() if self.enabled else None
        self._anonymous_budget = AnonymousAuditBudget()
        self.suppressed_batch = SuppressedBatch()

    def reserve_anonymous_audit(self, *, in_transaction: bool = False) -> int | None:
        reservation = self._anonymous_budget.reserve()
        if reservation is None and not in_transaction:
            self.suppressed_batch.add()
        return reservation

    def ready(self):
        if not self.enabled or self.engine is None or self.passwords is None:
            fail(503)
        return self.engine

    def web_origin(self, request: Request, *, mutation: bool):
        origins = request.headers.getlist("origin")
        referers = request.headers.getlist("referer")
        if len(origins) > 1 or len(referers) > 1:
            fail(403)
        if request.headers.get("sec-fetch-site", "").lower() in {"cross-site","same-site"}:
            fail(403)
        if origins:
            if origins[0] != self.origin:
                fail(403)
        elif referers:
            if _origin_of(referers[0]) != self.origin:
                fail(403)
        elif mutation:
            fail(403)
        if _origin_of(str(request.url)) != self.origin:
            fail(403)


def service(request: Request) -> AuthService:
    auth: AuthService = request.app.state.auth
    auth.ready()
    return auth


def single_header(request: Request, name: str) -> str | None:
    values = request.headers.getlist(name)
    if len(values) > 1:
        fail(400)
    return values[0] if values else None


def cookie_value(request: Request, name: str) -> str | None:
    values = []
    for raw in request.headers.getlist("cookie"):
        for pair in raw.split(";"):
            key, sep, value = pair.strip().partition("=")
            if sep and key == name:
                values.append(value)
    if len(values) > 1:
        fail(400)
    return values[0] if values else None


def native_only(request: Request, *, authorization_allowed: bool):
    if request.headers.getlist("cookie") or request.headers.getlist("origin") or request.headers.getlist("referer"):
        fail(403)
    if any(k.lower().startswith("sec-fetch-") for k in request.headers):
        fail(403)
    if not authorization_allowed and request.headers.getlist("authorization"):
        fail(403)


def web_only(request: Request):
    if request.headers.getlist("authorization"):
        fail(403)


def client_ip(request: Request) -> str:
    try:
        return str(ip_address(request.client.host)) if request.client else "unknown"
    except ValueError:
        return "unknown"


def set_secret_cookie(response: Response, name: str, value: str, seconds: int):
    response.set_cookie(name, value, max_age=seconds, path="/", secure=True,
                        httponly=True, samesite="strict")


def clear_cookie(response: Response, name: str):
    response.delete_cookie(name, path="/", secure=True, httponly=True, samesite="strict")


@dataclass(frozen=True)
class Limit:
    scope: str
    key: str
    attempts: int
    window_start: datetime
    locked_until: datetime | None


async def lock_bucket(conn, scope: str, key: str, *, window: int = 900) -> tuple[Limit,datetime]:
    await conn.execute(text("""
        INSERT INTO atelier.login_limits(scope,key_hash) VALUES (:scope,:key)
        ON CONFLICT(scope,key_hash) DO NOTHING
    """), {"scope":scope,"key":key})
    row=await one(conn,"""
        SELECT attempts,window_start,locked_until FROM atelier.login_limits
        WHERE scope=:scope AND key_hash=:key FOR UPDATE
    """,scope=scope,key=key)
    now=await db_now(conn)
    if ((row["locked_until"] is not None and row["locked_until"] <= now)
            or (row["locked_until"] is None and row["window_start"] <= now-timedelta(seconds=window))):
        await conn.execute(text("""
            UPDATE atelier.login_limits SET attempts=0,window_start=:now,locked_until=NULL
            WHERE scope=:scope AND key_hash=:key
        """),{"scope":scope,"key":key,"now":now})
        return Limit(scope,key,0,now,None),now
    return Limit(scope,key,row["attempts"],row["window_start"],row["locked_until"]),now


async def lock_limits(conn, auth: AuthService, request: Request, account: str | None,
                      *, context: str = "login", window: int = 900) -> tuple[list[Limit], datetime]:
    # Orden: IP primero; si está bloqueada, nunca crear nuevas filas de cuenta.
    # El lock IP serializa las nuevas cuentas de este origen hasta alcanzar 5 fallos.
    ip_key=key_digest(auth.secret,"ip" if context=="login" else context+"-ip",client_ip(request))
    ip,now=await lock_bucket(conn,"ip",ip_key,window=window)
    limits=[ip]
    if retry_seconds(limits,now):
        await safely_increment(conn, blocked=1, shard=UUID(request.state.request_id).int % 8)
        return limits,now
    if account is None:
        return limits,now
    account_key=key_digest(auth.secret,"account" if context=="login" else context+"-account",account)
    item,now=await lock_bucket(conn,"account",account_key,window=window)
    limits.append(item)
    if retry_seconds(limits,now):
        await safely_increment(conn, blocked=1, shard=UUID(request.state.request_id).int % 8)
    return limits,now

def retry_seconds(limits: list[Limit], now: datetime) -> int:
    return max([0] + [math.ceil((x.locked_until-now).total_seconds())
                       for x in limits if x.locked_until is not None and x.locked_until > now])


async def record_failure(conn, limits: list[Limit], now: datetime, *, threshold: int = 5,
                         duration: int = 900) -> int:
    wait = 0
    for item in limits:
        attempts = item.attempts + 1
        locked = now + timedelta(seconds=duration) if attempts >= threshold else None
        await conn.execute(text("""
            UPDATE atelier.login_limits SET attempts=:attempts,locked_until=:locked
            WHERE scope=:scope AND key_hash=:key
        """), {"attempts":attempts,"locked":locked,"scope":item.scope,"key":item.key})
        if locked:
            wait = duration
    return wait


async def clear_account_limit(conn, auth: AuthService, username: str):
    await conn.execute(text("""
        UPDATE atelier.login_limits SET attempts=0,window_start=now(),locked_until=NULL
        WHERE scope='account' AND key_hash=:key
    """), {"key":key_digest(auth.secret, "account", username)})


def verified_preauth_digest(auth: AuthService, request: Request) -> str:
    # Comprobación criptográfica sin conexión SQL: no abrir una conexión por
    # peticiones inválidas de origen/cookie/CSRF anónimas.
    web_only(request)
    auth.web_origin(request, mutation=True)
    cookie = cookie_value(request, PRE_COOKIE)
    nonce = preauth_nonce(auth.secret, cookie)
    if not nonce:
        fail(403)
    csrf = single_header(request, "x-csrf-token")
    if not csrf or not TOKEN_PATTERN.fullmatch(csrf) or not hmac.compare_digest(csrf, preauth_csrf(auth.secret, cookie)):
        fail(403,"csrf_invalid")
    return digest(nonce)


async def lock_preauth(conn, nonce_digest: str):
    row = await one(conn, """
        SELECT id FROM atelier.preauth_nonces
        WHERE nonce_digest=:digest AND used_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE
    """, digest=nonce_digest)
    if row is None:
        fail(403)
    return row["id"]


async def consume_preauth(conn, nonce_id: UUID | None):
    if nonce_id is not None:
        result = await conn.execute(text("""
            UPDATE atelier.preauth_nonces SET used_at=clock_timestamp()
            WHERE id=:id AND used_at IS NULL AND expires_at>clock_timestamp()
        """), {"id":nonce_id})
        if result.rowcount != 1:
            fail(403)


async def user_by_id(conn, user_id: UUID, *, lock: bool = False):
    sql = """SELECT id,username,password_hash,role,active,must_reset,version,
                    mfa_secret IS NOT NULL AS mfa_enabled
             FROM atelier.users WHERE id=:id"""
    return await one(conn, sql + (" FOR UPDATE" if lock else ""), id=user_id)


async def _session_row(conn, session_id: UUID):
    return await one(conn, """
        SELECT id,user_id,client,csrf_hash,last_seen,expires_at,revoked_at,mfa_verified
        FROM atelier.sessions WHERE id=:id FOR UPDATE
    """, id=session_id)


def _valid_session(user, sess, now: datetime) -> bool:
    return bool(user and user["active"] and sess and sess["revoked_at"] is None
                and sess["expires_at"] > now and sess["last_seen"] > now - timedelta(minutes=30)
                and (not user["mfa_enabled"] or sess["mfa_verified"]))


async def lock_principal(conn, principal: Principal, *, allow_reset: bool = False,
                         allow_mfa_enrollment: bool = False):
    user = await user_by_id(conn, principal.user_id, lock=True)
    sess = await _session_row(conn, principal.session_id)
    now = await db_now(conn)
    if (not _valid_session(user,sess,now) or user["role"] != principal.role
        or sess["client"] != principal.client or sess["user_id"] != principal.user_id
        or user["mfa_enabled"] != principal.mfa_enabled):
        fail(401)
    if user["must_reset"] and not allow_reset:
        fail(403, "session_reset_required")
    if principal.mfa_enrollment_required and not allow_mfa_enrollment:
        fail(403, "mfa_enrollment_required")
    return user, sess, now


_locked_principal = lock_principal


def credential(request: Request) -> tuple[str, str]:
    bearer = single_header(request, "authorization")
    cookie = cookie_value(request, SESSION_COOKIE)
    if bearer is not None:
        native_only(request, authorization_allowed=True)
        parts = bearer.split(" ")
        if len(parts) != 2 or parts[0].lower() != "bearer" or not TOKEN_PATTERN.fullmatch(parts[1]):
            fail(401)
        return "android", parts[1]
    if not cookie or not TOKEN_PATTERN.fullmatch(cookie):
        fail(401)
    return "web", cookie


async def authenticate(request: Request, *, allow_reset: bool = False,
                       allow_mfa_enrollment: bool = False) -> Principal:
    auth = service(request)
    client, raw = credential(request)
    failure = None
    principal = None
    async with auth.ready().begin() as conn:
        ref = await one(conn, "SELECT id,user_id FROM atelier.sessions WHERE token_hash=:digest",
                        digest=digest(raw))
        user = await user_by_id(conn, ref["user_id"], lock=True) if ref else None
        sess = await _session_row(conn, ref["id"]) if ref else None
        now = await db_now(conn)
        if not _valid_session(user,sess,now) or sess["client"] != client:
            failure=(401,None)
        elif client=="web" and (expected:=single_header(request,"x-atelier-session-context")) is not None and expected != str(sess["id"]):
            # Context UUID is not a credential. It binds an already authenticated
            # browser tab to its original session when the shared cookie changes.
            failure=(401,"session_changed")
        elif user["must_reset"] and not allow_reset:
            failure=(403,"session_reset_required")
        elif auth.settings.mfa_require_admin and user["role"]=="administrador" and not user["mfa_enabled"] and not allow_mfa_enrollment:
            failure=(403,"mfa_enrollment_required")
        elif client == "web" and request.method not in {"GET","HEAD","OPTIONS"}:
            try:
                auth.web_origin(request, mutation=True)
                provided=single_header(request,"x-csrf-token")
                if not provided or not TOKEN_PATTERN.fullmatch(provided) or not hmac.compare_digest(digest(provided),sess["csrf_hash"]):
                    fail(403,"csrf_invalid")
            except HTTPException as exc:
                failure=(403,"csrf_invalid" if exc.detail=="csrf_invalid" else None)
                await audit(conn,request,action="auth.csrf_denied",actor_id=user["id"],result="denied")
        if failure is None:
            await conn.execute(text("UPDATE atelier.sessions SET last_seen=GREATEST(last_seen,:now) WHERE id=:id"),
                               {"now":now,"id":sess["id"]})
            principal=Principal(user["id"],sess["id"],user["role"],client,user["username"],
                                user["must_reset"],sess["expires_at"],user["version"],user["mfa_enabled"],
                                auth.settings.mfa_require_admin and user["role"]=="administrador" and not user["mfa_enabled"])
    if failure:
        fail(failure[0],failure[1])
    assert principal is not None
    request.state.principal = principal
    return principal


async def require_user(request: Request) -> Principal:
    path=request.url.path
    allowed = path in {"/api/v1/auth/me","/api/v1/auth/password","/api/v1/auth/logout"}
    enrollment = allowed or path in {"/api/v1/auth/mfa","/api/v1/auth/mfa/enroll","/api/v1/auth/mfa/confirm"}
    return await authenticate(request, allow_reset=allowed, allow_mfa_enrollment=enrollment)


async def require_admin(request: Request, principal: Principal = Depends(require_user)) -> Principal:
    if principal.role != "administrador":
        auth=service(request)
        async with auth.ready().begin() as conn:
            await audit(conn,request,action="auth.role_denied",actor_id=principal.user_id,result="denied")
        fail(403)
    return principal


async def consume_reauth(conn: AsyncConnection, request: Request, principal: Principal,
                         purpose: str):
    # En la misma transacción de negocio que el efecto; rollback no gasta token.
    await lock_principal(conn,principal)
    provided = single_header(request,"x-reauth-token")
    if not provided or not TOKEN_PATTERN.fullmatch(provided):
        fail(403,"reauthentication_required")
    result = await conn.execute(text("""
        UPDATE atelier.reauth_tokens SET used_at=clock_timestamp()
        WHERE session_id=:session AND digest=:digest AND purpose=:purpose
          AND used_at IS NULL AND expires_at>clock_timestamp()
          AND (NOT :enrolled OR mfa_verified)
    """), {"enrolled":principal.mfa_enabled,"session":principal.session_id,"digest":digest(provided),"purpose":purpose})
    if result.rowcount != 1:
        fail(403,"reauthentication_required")


async def revoke_user(conn, user_id: UUID):
    await conn.execute(text("SELECT atelier.revoke_user_sessions(:id)"), {"id":user_id})


async def revoke_reset_tokens(conn,user_id: UUID):
    await conn.execute(text("""
        UPDATE atelier.reset_tokens SET used_at=clock_timestamp()
        WHERE user_id=:id AND used_at IS NULL AND expires_at>clock_timestamp()
    """),{"id":user_id})


async def issue_reset(conn,user_id: UUID) -> str:
    raw=token()
    await conn.execute(text("""
        INSERT INTO atelier.reset_tokens(user_id,digest,expires_at)
        VALUES (:id,:digest,now()+interval '15 minutes')
    """),{"id":user_id,"digest":digest(raw)})
    return raw


def utc(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00","Z")


def _identity(principal: Principal):
    result = {"user_id":principal.user_id,"role":principal.role,"must_reset":principal.must_reset,
              "expires_at":utc(principal.expires_at),"idle_seconds":1800}
    if principal.mfa_enabled:
        result["mfa_enabled"] = True
    if principal.mfa_enrollment_required:
        result["mfa_enrollment_required"] = True
    return result


async def audit_public_denial(request: Request, *, client: str):
    auth=service(request)
    reserved=auth.reserve_anonymous_audit()
    if reserved is None:
        return
    try:
        async with asyncio.timeout(3):
            async with auth.ready().begin() as conn:
                await audit(conn,request,action="auth.csrf_denied" if client=="web" else "auth.transport_denied",
                            result="denied",safe_details={"client":client},budget_reserved=True,suppressed_count=reserved)
    except (SQLAlchemyError, OSError, TimeoutError):
        # No convertir una denegación segura en 500 ni volver a abrir conexión.
        return


async def csrf_impl(request: Request, response: Response):
    auth=service(request)
    web_only(request)
    auth.web_origin(request,mutation=False)
    existing=cookie_value(request,SESSION_COOKIE)
    if not existing and single_header(request,"x-atelier-session-context") is not None:
        fail(401,"session_changed")
    if existing:
        try:
            principal=await authenticate(request,allow_reset=True,allow_mfa_enrollment=True)
        except HTTPException as exc:
            if exc.status_code != 401 or single_header(request,"x-atelier-session-context") is not None:
                raise
            clear_cookie(response,SESSION_COOKIE)
        else:
            raw=token()
            async with auth.ready().begin() as conn:
                await lock_principal(conn,principal,allow_reset=True,allow_mfa_enrollment=True)
                await conn.execute(text("UPDATE atelier.sessions SET csrf_hash=:d WHERE id=:id"),
                                   {"d":digest(raw),"id":principal.session_id})
            clear_cookie(response,PRE_COOKIE)
            return {"csrf":raw}
    old=cookie_value(request,PRE_COOKIE)
    old_nonce=preauth_nonce(auth.secret,old)
    wait=0
    raw_cookie=None
    async with auth.ready().begin() as conn:
        if old_nonce:
            previous=await one(conn,"""SELECT 1 FROM atelier.preauth_nonces
                WHERE nonce_digest=:d AND used_at IS NULL AND expires_at>now()""",d=digest(old_nonce))
            if previous:
                raw_cookie=old
        if raw_cookie is None:
            limits,now=await lock_limits(conn,auth,request,None,context="preauth",window=600)
            wait=retry_seconds(limits,now)
            if not wait:
                # 40 nuevas pre-sesiones cada 10 min por origen; reutilización no cobra.
                wait=await record_failure(conn,limits,now,threshold=40,duration=600)
                if not wait:
                    nonce=token()
                    raw_cookie=preauth_cookie(auth.secret,nonce)
                    await conn.execute(text("""INSERT INTO atelier.preauth_nonces(nonce_digest,expires_at)
                        VALUES (:d,now()+interval '10 minutes')"""),{"d":digest(nonce)})
    if wait:
        fail(429,retry=wait)
    assert raw_cookie is not None
    set_secret_cookie(response,PRE_COOKIE,raw_cookie,600)
    return {"csrf":preauth_csrf(auth.secret,raw_cookie)}


@router.get("/auth/csrf")
async def csrf(request: Request,response: Response):
    try:
        return await csrf_impl(request,response)
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="web")
        raise


async def verified_factor(conn, auth: AuthService, request: Request, user, code: str | None,
                          now: datetime, *, missing_status: int = 403) -> bool:
    """Asignar sólo tras password/token válido. Consumo y efecto comparten tx."""
    if not user["mfa_enabled"]:
        return True
    if code is None:
        fail(missing_status, "mfa_required")
    try:
        method = await consume_factor(conn, auth.mfa_key, user["id"], code, now)
    except MFAUnavailable:
        fail(503)
    if method == "recovery":
        await audit(conn,request,action="auth.mfa_recovery_used",actor_id=user["id"])
    return method is not None


def lock_reason(limits: list[Limit], threshold: int = 5) -> str:
    return "account_limit" if any(item.scope=="account" and item.attempts+1>=threshold for item in limits) else "ip_limit"


async def factor_failure(conn, request: Request, user, limits, now, *, client: str) -> int:
    wait = await record_failure(conn,limits,now)
    await audit(conn,request,action="auth.mfa_failed",actor_id=user["id"],result="failure",
                safe_details={"client":client,"reason_code":"factor_invalid"})
    if wait:
        await audit(conn,request,action="auth.login_locked",actor_id=user["id"],result="denied",
                    safe_details={"client":client,"reason_code":lock_reason(limits)})
    return wait


async def issue_session(conn, auth, request, user, nonce_id, client, *, mfa_verified=False):
    raw=token()
    csrf_raw=token() if client=="web" else None
    if client=="web":
        prior=cookie_value(request,SESSION_COOKIE)
        if prior and TOKEN_PATTERN.fullmatch(prior):
            await conn.execute(text("""UPDATE atelier.sessions SET revoked_at=GREATEST(clock_timestamp(),created_at)
                WHERE token_hash=:d AND user_id=:u AND revoked_at IS NULL AND client='web'"""),
                {"d":digest(prior),"u":user["id"]})
    sess=await one(conn,"""INSERT INTO atelier.sessions(user_id,token_hash,client,csrf_hash,expires_at,mfa_verified)
        VALUES (:u,:t,CAST(:client AS atelier.client_type),:c,now()+interval '8 hours',:verified)
        RETURNING id,expires_at""",u=user["id"],t=digest(raw),client=client,c=digest(csrf_raw) if csrf_raw else None,
        verified=mfa_verified)
    await consume_preauth(conn,nonce_id)
    await clear_account_limit(conn,auth,user["username"])
    await audit(conn,request,action="auth.login_success",actor_id=user["id"],safe_details={"client":client})
    principal=Principal(user["id"],sess["id"],user["role"],client,user["username"],
                        user["must_reset"],sess["expires_at"],user["version"],user["mfa_enabled"],
                        auth.settings.mfa_require_admin and user["role"]=="administrador" and not user["mfa_enabled"])
    return principal,raw,csrf_raw


def session_response(response, client, principal, raw, csrf_raw):
    result=_identity(principal)
    if client=="web":
        set_secret_cookie(response,SESSION_COOKIE,raw,8*3600)
        response.headers["X-Atelier-Session-Context"]=str(principal.session_id)
        clear_cookie(response,PRE_COOKIE)
        return {**result,"csrf":csrf_raw}
    return {**result,"access_token":raw,"token_type":"Bearer"}


async def login_impl(request: Request,response: Response,body: Login,client: str):
    auth=service(request)
    if client=="android":
        native_only(request,authorization_allowed=False)
    wait=0
    denied=False
    issued=None
    pending=None
    nonce_digest=verified_preauth_digest(auth,request) if client=="web" else None
    async with auth.ready().begin() as conn:
        nonce_id=await lock_preauth(conn,nonce_digest) if nonce_digest else None
        limits,now=await lock_limits(conn,auth,request,body.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user=await one(conn,"""SELECT id,username,password_hash,role,active,must_reset,version,
                                          mfa_secret IS NOT NULL AS mfa_enabled
                                   FROM atelier.users WHERE username=:username FOR UPDATE""",
                           username=body.username)
            valid=await auth.passwords.verify(user["password_hash"] if user else None,body.password)
            if not valid or not user["active"]:
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.login_failed",actor_id=user["id"] if user else None,
                            result="failure",safe_details={"client":client})
                if wait:
                    await audit(conn,request,action="auth.login_locked",actor_id=user["id"] if user else None,
                                result="denied",safe_details={"client":client,"reason_code":lock_reason(limits)})
            elif user["mfa_enabled"]:
                if auth.mfa_key is None:
                    fail(503)
                challenge=token()
                # Solo digest; no sesión, no csrf de sesión y no borrar límites
                # hasta completar segundo factor. Reemitir no permite resetear intentos.
                row=await one(conn,"""INSERT INTO atelier.mfa_login_challenges
                    (user_id,client,challenge_digest,preauth_digest,user_version,expires_at,used)
                    VALUES (:u,CAST(:client AS atelier.client_type),:d,:pre,:v,clock_timestamp()+interval '5 minutes',false)
                    ON CONFLICT(user_id,client) DO UPDATE SET challenge_digest=EXCLUDED.challenge_digest,
                      preauth_digest=EXCLUDED.preauth_digest,user_version=EXCLUDED.user_version,
                      expires_at=EXCLUDED.expires_at,used=false
                    RETURNING expires_at""",u=user["id"],client=client,d=digest(challenge),
                    pre=nonce_digest,v=user["version"])
                pending={"mfa_required":True,"challenge":challenge,"expires_at":utc(row["expires_at"])}
            else:
                issued=await issue_session(conn,auth,request,user,nonce_id,client)
    if wait:
        fail(429,retry=wait)
    if pending is not None:
        response.status_code=202
        return pending
    if denied or issued is None:
        fail(401)
    return session_response(response,client,*issued)


async def login_verify_impl(request: Request,response: Response,body: LoginVerification,client: str):
    auth=service(request)
    if client=="android":
        native_only(request,authorization_allowed=False)
    if not TOKEN_PATTERN.fullmatch(body.challenge):
        fail(401)
    nonce_digest=verified_preauth_digest(auth,request) if client=="web" else None
    wait=0
    issued=None
    async with auth.ready().begin() as conn:
        nonce_id=await lock_preauth(conn,nonce_digest) if nonce_digest else None
        ref=await one(conn,"""SELECT u.id,u.username FROM atelier.mfa_login_challenges c
            JOIN atelier.users u ON u.id=c.user_id
            WHERE c.challenge_digest=:d AND c.client=:client AND NOT c.used
              AND c.expires_at>clock_timestamp()
              AND c.preauth_digest IS NOT DISTINCT FROM CAST(:pre AS text)""",
            d=digest(body.challenge),client=client,pre=nonce_digest)
        limits,now=await lock_limits(conn,auth,request,ref["username"] if ref else None)
        wait=retry_seconds(limits,now)
        if not wait:
            user=await user_by_id(conn,ref["id"],lock=True) if ref else None
            challenge=await one(conn,"""SELECT id,user_version FROM atelier.mfa_login_challenges
                WHERE challenge_digest=:d AND client=:client AND NOT used AND expires_at>clock_timestamp()
                    AND preauth_digest IS NOT DISTINCT FROM CAST(:pre AS text)
                FOR UPDATE""",d=digest(body.challenge),client=client,pre=nonce_digest) if user else None
            if not user or not user["active"] or not user["mfa_enabled"] or not challenge or user["version"]!=challenge["user_version"]:
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.mfa_failed",result="failure",safe_details={"client":client})
            elif not await verified_factor(conn,auth,request,user,body.code,await db_now(conn)):
                wait=await factor_failure(conn,request,user,limits,now,client=client)
            else:
                await conn.execute(text("UPDATE atelier.mfa_login_challenges SET used=true WHERE id=:id"),
                                   {"id":challenge["id"]})
                issued=await issue_session(conn,auth,request,user,nonce_id,client,mfa_verified=True)
    if wait:
        fail(429,retry=wait)
    if issued is None:
        fail(401)
    return session_response(response,client,*issued)


@router.post("/auth/login/verify")
async def web_login_verify(request: Request,response: Response,body: LoginVerification):
    try:
        return await login_verify_impl(request,response,body,"web")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="web")
        raise


@router.post("/auth/android/login/verify")
async def android_login_verify(request: Request,response: Response,body: LoginVerification):
    try:
        return await login_verify_impl(request,response,body,"android")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="android")
        raise


@router.post("/auth/login")
async def web_login(request: Request,response: Response,body: Login):
    try:
        return await login_impl(request,response,body,"web")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="web")
        raise


@router.post("/auth/android/login")
async def android_login(request: Request,response: Response,body: Login):
    try:
        return await login_impl(request,response,body,"android")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="android")
        raise


@router.get("/auth/me")
async def me(principal: Principal=Depends(require_user)):
    return {**_identity(principal),"username":principal.username}


@router.post("/auth/logout",status_code=204)
async def logout(request: Request,principal: Principal=Depends(require_user)):
    auth=service(request)
    async with auth.ready().begin() as conn:
        await lock_principal(conn,principal,allow_reset=True,allow_mfa_enrollment=True)
        await conn.execute(text("UPDATE atelier.sessions SET revoked_at=GREATEST(clock_timestamp(),created_at) WHERE id=:id"),
                           {"id":principal.session_id})
        await audit(conn,request,action="auth.logout",actor_id=principal.user_id,
                    safe_details={"client":principal.client})
    response=Response(status_code=204)
    if principal.client=="web":
        clear_cookie(response,SESSION_COOKIE)
        clear_cookie(response,PRE_COOKIE)
    return response


@router.post("/auth/password",status_code=204)
async def change_password(request: Request,body: ChangePassword,principal: Principal=Depends(require_user)):
    auth=service(request)
    wait=0
    denied=False
    policy_invalid=False
    async with auth.ready().begin() as conn:
        limits,now=await lock_limits(conn,auth,request,principal.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user,_,_=await lock_principal(conn,principal,allow_reset=True,allow_mfa_enrollment=True)
            if not await auth.passwords.verify(user["password_hash"],body.current_password):
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.password_failed",actor_id=principal.user_id,result="failure")
            elif not password_policy(principal.username,body.new_password) or hmac.compare_digest(body.current_password.encode(),body.new_password.encode()):
                policy_invalid=True
            elif not await verified_factor(conn,auth,request,user,body.code,await db_now(conn)):
                denied=True
                wait=await factor_failure(conn,request,user,limits,now,client=principal.client)
            else:
                encoded=await auth.passwords.hash_password(body.new_password)
                await conn.execute(text("""UPDATE atelier.users SET password_hash=:p,must_reset=false,version=version+1
                    WHERE id=:id"""),{"p":encoded,"id":principal.user_id})
                await revoke_user(conn,principal.user_id)
                await revoke_reset_tokens(conn,principal.user_id)
                await clear_account_limit(conn,auth,principal.username)
                await audit(conn,request,action="auth.password_changed",actor_id=principal.user_id)
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(403,"proof_failed")
    if policy_invalid:
        fail(422,"password_policy")
    response=Response(status_code=204)
    if principal.client=="web":
        clear_cookie(response,SESSION_COOKIE)
        clear_cookie(response,PRE_COOKIE)
    return response


async def reset_impl(request: Request,body: ResetPassword,client: str):
    auth=service(request)
    if client=="android":
        native_only(request,authorization_allowed=False)
    wait=0
    denied=False
    invalid_policy=False
    nonce_digest=verified_preauth_digest(auth,request) if client=="web" else None
    async with auth.ready().begin() as conn:
        nonce_id=await lock_preauth(conn,nonce_digest) if nonce_digest else None
        limits,now=await lock_limits(conn,auth,request,None,context="reset")
        wait=retry_seconds(limits,now)
        if not wait:
            ref=await one(conn,"SELECT user_id FROM atelier.reset_tokens WHERE digest=:d",d=digest(body.token))
            target=await user_by_id(conn,ref["user_id"]) if ref else None
            if target:
                account_limit,now=await lock_bucket(conn,"account",key_digest(auth.secret,"account",target["username"]))
                if target["mfa_enabled"]:
                    limits.append(account_limit)
                    wait=retry_seconds(limits,now)
            user=await user_by_id(conn,ref["user_id"],lock=True) if ref else None
            reset_row=await one(conn,"""SELECT id,used_at,expires_at FROM atelier.reset_tokens
                WHERE digest=:d FOR UPDATE""",d=digest(body.token)) if ref else None
            now=await db_now(conn)
            if wait:
                pass
            elif not user or not user["active"] or not reset_row or reset_row["used_at"] is not None or reset_row["expires_at"]<=now:
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.reset_failed",result="failure",safe_details={"client":client})
            elif not password_policy(user["username"],body.new_password):
                invalid_policy=True
            elif not await verified_factor(conn,auth,request,user,body.code,await db_now(conn)):
                denied=True
                wait=await factor_failure(conn,request,user,limits,now,client=client)
            else:
                encoded=await auth.passwords.hash_password(body.new_password)
                await conn.execute(text("""UPDATE atelier.users SET password_hash=:p,must_reset=false,version=version+1
                    WHERE id=:id"""),{"p":encoded,"id":user["id"]})
                await revoke_reset_tokens(conn,user["id"])
                await revoke_user(conn,user["id"])
                await clear_account_limit(conn,auth,user["username"])
                await consume_preauth(conn,nonce_id)
                await audit(conn,request,action="auth.reset_success",actor_id=user["id"],safe_details={"client":client})
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(401)
    if invalid_policy:
        fail(422,"password_policy")
    response=Response(status_code=204)
    if client=="web":
        clear_cookie(response,PRE_COOKIE)
        clear_cookie(response,SESSION_COOKIE)
    return response


@router.post("/auth/reset",status_code=204)
async def web_reset(request: Request,body: ResetPassword):
    try:
        return await reset_impl(request,body,"web")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="web")
        raise


@router.post("/auth/android/reset",status_code=204)
async def android_reset(request: Request,body: ResetPassword):
    try:
        return await reset_impl(request,body,"android")
    except HTTPException as exc:
        if exc.status_code==403:
            await audit_public_denial(request,client="android")
        raise


@router.post("/auth/reauthenticate")
async def reauthenticate(request: Request,body: Reauthenticate,principal: Principal=Depends(require_user)):
    auth=service(request)
    wait=0
    denied=False
    raw=None
    expiry=None
    async with auth.ready().begin() as conn:
        limits,now=await lock_limits(conn,auth,request,principal.username)
        wait=retry_seconds(limits,now)
        if not wait:
            user,_,_=await lock_principal(conn,principal)
            if not await auth.passwords.verify(user["password_hash"],body.current_password):
                denied=True
                wait=await record_failure(conn,limits,now)
                await audit(conn,request,action="auth.reauth_failed",actor_id=principal.user_id,result="failure")
            elif not await verified_factor(conn,auth,request,user,body.code,await db_now(conn)):
                denied=True
                wait=await factor_failure(conn,request,user,limits,now,client=principal.client)
            else:
                raw=token()
                row=await one(conn,"""INSERT INTO atelier.reauth_tokens(session_id,digest,purpose,expires_at,mfa_verified)
                    VALUES (:s,:d,:p,now()+interval '5 minutes',:verified) RETURNING expires_at""",
                    s=principal.session_id,d=digest(raw),p=body.purpose,verified=user["mfa_enabled"])
                expiry=row["expires_at"]
                await clear_account_limit(conn,auth,principal.username)
                await audit(conn,request,action="auth.reauth_success",actor_id=principal.user_id,
                            safe_details={"purpose":body.purpose})
    if wait:
        fail(429,retry=wait)
    if denied:
        fail(403,"proof_failed")
    if raw is None:
        fail(401)
    return {"reauth_token":raw,"expires_at":utc(expiry)}


def cursor_encode(secret: str, filters: str, last: UUID) -> str:
    payload=last.bytes
    mac=bytes.fromhex(key_digest(secret,"users-cursor",filters+":"+last.hex))
    return base64.urlsafe_b64encode(payload+mac).rstrip(b"=").decode("ascii")


def cursor_decode(secret: str, filters: str, value: str | None) -> UUID | None:
    if value is None:
        return None
    try:
        raw=base64.b64decode(value+"="*(-len(value)%4),altchars=b"-_",validate=True)
        if len(raw)!=48:
            fail(400)
        last=UUID(bytes=raw[:16])
        if last.version!=4 or not hmac.compare_digest(value,cursor_encode(secret,filters,last)):
            fail(400)
        return last
    except (ValueError,TypeError):
        fail(400)


@router.get("/users")
async def list_users(request: Request,principal: Principal=Depends(require_admin),
                     active: bool|None=None,cursor: CURSOR|None=None,
                     limit: Annotated[int,Query(ge=1,le=100)]=25):
    auth=service(request)
    if set(request.query_params)-{"active","cursor","limit"} or len(request.query_params.multi_items())!=len(request.query_params):
        fail(400)
    if "active" in request.query_params and request.query_params["active"] not in {"true","false"}:
        fail(422)
    filters=str(active)
    last=cursor_decode(auth.secret,filters,cursor)
    async with auth.ready().begin() as conn:
        await lock_principal(conn,principal)
        rows=(await conn.execute(text("""
            SELECT id,username,role,active,version FROM atelier.users
            WHERE (CAST(:active AS boolean) IS NULL OR active=:active)
              AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid))
            ORDER BY id LIMIT :lim
        """),{"active":active,"last":last,"lim":limit+1})).mappings().all()
        account_keys={row["id"]:key_digest(auth.secret,"account",row["username"]) for row in rows[:limit]}
        locked_keys=set()
        if account_keys:
            locked_keys=set((await conn.execute(text("""SELECT key_hash FROM atelier.login_limits
                WHERE scope='account' AND key_hash::text=ANY(CAST(:keys AS text[]))
                AND locked_until>clock_timestamp()"""),{"keys":list(account_keys.values())})).scalars())
        items=[{**dict(row),"locked":account_keys[row["id"]] in locked_keys} for row in rows[:limit]]
    return {"items":items,"next_cursor":cursor_encode(auth.secret,filters,rows[limit-1]["id"]) if len(rows)>limit else None}


@router.post("/users",status_code=201)
async def create_user(request: Request,body: CreateUser,principal: Principal=Depends(require_admin)):
    auth=service(request)
    try:
        async with auth.ready().begin() as conn:
            await consume_reauth(conn,request,principal,"createUser")
            encoded=await auth.passwords.hash_password(token())
            row=await one(conn,"""INSERT INTO atelier.users(username,password_hash,role)
                VALUES (:u,:p,CAST(:role AS atelier.user_role)) RETURNING id""",
                u=body.username,p=encoded,role=body.role)
            activation=await issue_reset(conn,row["id"])
            await audit(conn,request,action="users.create",actor_id=principal.user_id,
                        entity_type="user",entity_id=row["id"],safe_details={"after_role":body.role})
    except IntegrityError:
        fail(409)
    return {"id":row["id"],"activation_token":activation}


@router.patch("/users/{id}")
async def update_user(request: Request,id: UUID,body: UpdateUser,principal: Principal=Depends(require_admin)):
    if id.version!=4:
        fail(422)
    auth=service(request)
    async with auth.ready().begin() as conn:
        # Serializar todas las modificaciones del conjunto admin en orden estable.
        admins=(await conn.execute(text("""SELECT id FROM atelier.users
            WHERE role='administrador' AND active ORDER BY id FOR UPDATE"""))).scalars().all()
        await consume_reauth(conn,request,principal,"updateUser")
        old=await user_by_id(conn,id,lock=True)
        if old is None:
            fail(404)
        if old["version"]!=body.version:
            fail(409,"version_conflict")
        role=body.role if body.role is not None else old["role"]
        active=body.active if body.active is not None else old["active"]
        if id==principal.user_id and (role!=old["role"] or not active):
            fail(403)
        if old["active"] and old["role"]=="administrador" and (not active or role!="administrador") and len(admins)<=1:
            fail(409,"invalid_transition")
        row=await one(conn,"""UPDATE atelier.users SET role=CAST(:role AS atelier.user_role),
            active=:active,version=version+1 WHERE id=:id RETURNING id,role,active,version""",
            role=role,active=active,id=id)
        if role!=old["role"] or not active or not old["active"]:
            await revoke_user(conn,id)
            await revoke_reset_tokens(conn,id)
        await audit(conn,request,action="users.update",actor_id=principal.user_id,entity_type="user",entity_id=id,
                    safe_details={"before_role":old["role"],"after_role":role,
                                  "before_active":old["active"],"after_active":active})
    return dict(row)


@router.post("/users/{id}/unlock",status_code=204)
async def unlock_user(request: Request,id: UUID,body: Reason,principal: Principal=Depends(require_admin)):
    if id.version!=4:
        fail(422)
    if id==principal.user_id:
        fail(403)
    auth=service(request)
    async with auth.ready().begin() as conn:
        target=await user_by_id(conn,id)
        if target is None:
            fail(404)
        # Operación admin sobre cuenta existente: lock de cuenta antes de
        # usuario/sesión, nunca adquirir IP después de cuenta.
        await lock_bucket(conn,"account",key_digest(auth.secret,"account",target["username"]))
        await consume_reauth(conn,request,principal,"unlockUser")
        await clear_account_limit(conn,auth,target["username"])
        await audit(conn,request,action="users.unlock",actor_id=principal.user_id,
                    entity_type="user",entity_id=id,safe_details={"reason_code":"admin_requested","reason_digest":key_digest(auth.secret,"audit-reason",body.reason)})
    return Response(status_code=204)


@router.post("/users/{id}/reset")
async def admin_reset(request: Request,id: UUID,body: Reason,principal: Principal=Depends(require_admin)):
    if id.version!=4:
        fail(422)
    if id==principal.user_id:
        fail(403)
    auth=service(request)
    async with auth.ready().begin() as conn:
        # Consistent order for two administrators resetting one another.
        await conn.execute(text("""SELECT id FROM atelier.users WHERE id IN (:a,:b)
            ORDER BY id FOR UPDATE"""),{"a":principal.user_id,"b":id})
        await consume_reauth(conn,request,principal,"resetUser")
        target=await user_by_id(conn,id,lock=True)
        if target is None:
            fail(404)
        if not target["active"]:
            fail(409,"invalid_transition")
        encoded=await auth.passwords.hash_password(token())
        await conn.execute(text("""UPDATE atelier.users SET password_hash=:p,must_reset=true,version=version+1
            WHERE id=:id"""),{"p":encoded,"id":id})
        await revoke_user(conn,id)
        await revoke_reset_tokens(conn,id)
        raw=await issue_reset(conn,id)
        await audit(conn,request,action="users.reset",actor_id=principal.user_id,entity_type="user",entity_id=id,
                    safe_details={"reason_code":"admin_requested","reason_digest":key_digest(auth.secret,"audit-reason",body.reason)})
    return {"reset_token":raw}
