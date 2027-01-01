"""Canal Telegram voluntario de avisos; nunca entrega credenciales ni autoriza."""
import asyncio
from dataclasses import dataclass
from datetime import timezone
import hmac
import json
import logging
import os
import re
import secrets
from typing import Annotated
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request as UrlRequest, build_opener
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Request
from pydantic import StringConstraints
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from .auth import DTO, Principal, audit, consume_reauth, fail, lock_principal, one, require_user, service, utc
from .security import TOKEN_PATTERN, digest, key_digest, token

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1")
MAX_CHAT_ID = (1 << 52) - 1
PREFERENCES = {"login": True, "suspicious": True, "password": True, "two_factor": True}
EVENTS = {
    "login": ("login", "Se inició una sesión en Atelier."),
    "suspicious": ("suspicious", "Atelier detectó varios intentos de acceso a tu cuenta."),
    "password_changed": ("password", "Se cambió la contraseña de tu cuenta Atelier."),
    "password_reset_requested": ("password", "Se solicitó restablecer la contraseña de tu cuenta Atelier."),
    "mfa_enabled": ("two_factor", "Se activó la autenticación de dos factores en Atelier."),
    "mfa_disabled": ("two_factor", "Se desactivó la autenticación de dos factores en Atelier."),
}
@dataclass(frozen=True, repr=False)
class TelegramConfig:
    bot_token: str
    webhook_secret: str
    bot_username: str

    @property
    def valid(self) -> bool:
        return (
            bool(re.fullmatch(r"[1-9][0-9]{0,15}:[A-Za-z0-9_-]{20,100}", self.bot_token)) and
            1 <= self.bot_id <= MAX_CHAT_ID and
            bool(re.fullmatch(r"[A-Za-z0-9_-]{32,256}", self.webhook_secret)) and
            bool(re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{1,28}bot", self.bot_username, re.IGNORECASE))
        )

    @property
    def bot_id(self) -> int:
        return int(self.bot_token.split(":",1)[0])

    @classmethod
    def from_env(cls):
        config = cls(os.getenv("APP_TELEGRAM_BOT_TOKEN", ""), os.getenv("APP_TELEGRAM_WEBHOOK_SECRET", ""),
                     os.getenv("APP_TELEGRAM_BOT_USERNAME", ""))
        return config if config.valid else None


class Empty(DTO):
    pass


class LinkProof(DTO):
    code: Annotated[str, StringConstraints(pattern=r"^[0-9]{8}$", min_length=8, max_length=8)]


class Preferences(DTO):
    login: bool
    suspicious: bool
    password: bool
    two_factor: bool


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


@dataclass(frozen=True)
class SendResult:
    retry_seconds: int | None = None


def _retry_after(raw: dict) -> int:
    params = raw.get("parameters")
    value = params.get("retry_after") if isinstance(params, dict) else None
    return min(86400, max(1, value)) if type(value) is int else 60


def _telegram_request(config: TelegramConfig, method: str, fields: dict) -> tuple[int, dict]:
    """HTTPS directo, TLS del sistema, lista fija de métodos, sin proxy ni redirección."""
    if not config.valid or method not in {"sendMessage", "getMe", "setWebhook", "getWebhookInfo"}:
        return (0, {})
    body = json.dumps(fields).encode()
    request = UrlRequest("https://api.telegram.org/bot" + config.bot_token + "/" + method,
                         data=body, method="POST", headers={"Content-Type": "application/json"})
    result = None
    try:
        with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=4) as response:
            status = response.status
            result = json.loads(response.read(16384))
    except HTTPError as exc:
        status = exc.code
        if status == 429:
            try:
                result = json.loads(exc.read(16384))
            except (OSError, ValueError):
                pass
        exc.close()
    except (OSError, URLError, ValueError, RecursionError):
        return (0, {})
    return status, result if isinstance(result, dict) else {}


def _telegram_send(config: TelegramConfig, chat_id: int, message: str) -> SendResult:
    if not config.valid or type(chat_id) is not int or not (1 <= chat_id <= MAX_CHAT_ID):
        return SendResult()
    status, result = _telegram_request(config, "sendMessage",
        {"chat_id": chat_id, "text": message, "allow_paid_broadcast": False})
    if status == 429 or result.get("error_code") == 429:
        return SendResult(_retry_after(result))
    if status == 0 or status >= 500:
        return SendResult(60)
    # 200/ok termina. Error permanente (bot bloqueado, token inválido, chat inexistente)
    # también: no publicar error ni continuar intentando.
    if status == 200 and result.get("ok") is not True:
        return SendResult(60)
    return SendResult()


def _register_webhook(config: TelegramConfig, origin: str | None, request_fn=_telegram_request) -> bool:
    """Idempotente, únicamente origin HTTPS configurado, y bot propio comprobado."""
    if not config.valid or not isinstance(origin, str):
        return False
    try:
        parsed = urlsplit(origin)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
                or parsed.path or parsed.query or parsed.fragment or parsed.port is not None
                or not re.fullmatch(r"[A-Za-z0-9.-]+", parsed.hostname) or "." not in parsed.hostname
                or parsed.netloc != parsed.hostname):
            return False
    except ValueError:
        return False
    url = origin + "/api/v1/telegram/webhook"
    status, data = request_fn(config, "getMe", {})
    bot = data.get("result")
    if (status != 200 or data.get("ok") is not True or not isinstance(bot, dict)
            or bot.get("is_bot") is not True or type(bot.get("id")) is not int
            or bot["id"] != config.bot_id or not isinstance(bot.get("username"), str)
            or bot["username"].lower() != config.bot_username.lower()):
        return False
    status, data = request_fn(config, "setWebhook", {"url": url, "secret_token": config.webhook_secret,
        "allowed_updates": ["message"], "drop_pending_updates": False, "max_connections": 1})
    if status != 200 or data.get("ok") is not True or data.get("result") is not True:
        return False
    status, data = request_fn(config, "getWebhookInfo", {})
    info = data.get("result")
    return (status == 200 and data.get("ok") is True and isinstance(info, dict)
            and info.get("url") == url and info.get("allowed_updates") == ["message"]
            and info.get("max_connections") == 1)


class TelegramService:
    """Una ranura persistente por vínculo/tipo y envío fuera de la transacción."""
    def __init__(self, auth_secret: str, engine: AsyncEngine | None, config: TelegramConfig | None,
                 sender=_telegram_send):
        self.auth_secret = auth_secret
        self.engine = engine
        # Nunca habilitar webhook/canal si configuración de auth tampoco es segura.
        self.config = config if config and config.valid and engine and len(auth_secret.encode()) >= 32 else None
        self.sender = sender
        self._wake = asyncio.Event()
        self._pace = 1.0

    @classmethod
    def from_env(cls, auth_secret: str, engine: AsyncEngine | None):
        return cls(auth_secret, engine, TelegramConfig.from_env())

    @property
    def available(self):
        return self.config is not None

    def wake(self):
        if self.available:
            self._wake.set()

    def proof_digest(self, user_id: UUID, nonce_hash: str, code: str):
        return key_digest(self.auth_secret, "telegram-link-proof", f"{user_id}:{nonce_hash}:{code}")

    async def enqueue(self, conn: AsyncConnection, user_id: UUID | None, event: str) -> bool:
        """Called inside successful business txn. Best effort, never network nor raises."""
        if not self.available or user_id is None or event not in EVENTS:
            return False
        try:
            async with conn.begin_nested():
                row = await one(conn, """INSERT INTO atelier.telegram_outbox AS o
                    (binding_id,event_type,occurred_at,available_at)
                    SELECT l.id,:ev,clock_timestamp(),clock_timestamp() FROM atelier.telegram_links l
                    JOIN atelier.users u ON u.id=l.user_id
                    WHERE l.user_id=:uid AND l.bot_id=:bot AND u.active AND CASE :pref
                    WHEN 'login' THEN l.login WHEN 'suspicious' THEN l.suspicious
                    WHEN 'password' THEN l.password WHEN 'two_factor' THEN l.two_factor ELSE FALSE END
                    ON CONFLICT(binding_id,event_type) DO UPDATE
                    SET occurred_at=EXCLUDED.occurred_at, available_at=EXCLUDED.available_at,
                        attempts=0,pending=true,lease=NULL
                    WHERE (NOT o.pending OR o.occurred_at<=clock_timestamp()-interval '24 hours')
                        AND o.occurred_at<=clock_timestamp()-make_interval(secs=>:delay)
                    RETURNING binding_id""", ev=event, uid=user_id, pref=EVENTS[event][0],
                    delay=900 if event == "suspicious" else 60, bot=self.config.bot_id)
        except (SQLAlchemyError, OSError, TimeoutError):
            logger.warning("telegram_enqueue_unavailable")
            return False
        if row is not None:
            self.wake()
            return True
        return False

    async def _claim(self):
        async with self.engine.begin() as conn:
            await conn.execute(text("""DELETE FROM atelier.telegram_link_pending
                 WHERE expires_at<=clock_timestamp()"""))
            # La marca de cooldown no se retiene indefinidamente.
            await conn.execute(text("""DELETE FROM atelier.telegram_outbox
                WHERE occurred_at<=clock_timestamp()-interval '24 hours'"""))
            await conn.execute(text("""UPDATE atelier.telegram_outbox SET pending=false,lease=NULL
                WHERE pending AND attempts>=3 AND available_at<=clock_timestamp()"""))
            row = await one(conn, """SELECT o.binding_id,o.event_type,o.occurred_at,o.attempts
                FROM atelier.telegram_outbox o JOIN atelier.telegram_links l ON l.id=o.binding_id
                JOIN atelier.users u ON u.id=l.user_id
                WHERE o.pending AND o.available_at<=clock_timestamp() AND o.attempts<3
                  AND l.bot_id=:bot AND u.active AND CASE o.event_type WHEN 'login' THEN l.login WHEN 'suspicious' THEN l.suspicious
                  WHEN 'password_changed' THEN l.password WHEN 'password_reset_requested' THEN l.password
                  WHEN 'mfa_enabled' THEN l.two_factor WHEN 'mfa_disabled' THEN l.two_factor ELSE FALSE END
                ORDER BY o.available_at,o.binding_id,o.event_type LIMIT 1 FOR UPDATE OF o SKIP LOCKED""",bot=self.config.bot_id)
            if not row:
                return None
            claim = {**row, "lease": uuid4(), "attempts": row["attempts"]+1}
            await conn.execute(text("""UPDATE atelier.telegram_outbox SET lease=:lease,attempts=:attempts,
                 available_at=clock_timestamp()+interval '30 seconds'
                 WHERE binding_id=:binding_id AND event_type=:event_type"""), claim)
            return claim

    async def _recipient(self, claim):
        async with self.engine.begin() as conn:
            return await one(conn, """SELECT l.chat_id FROM atelier.telegram_links l
                JOIN atelier.telegram_outbox o ON o.binding_id=l.id
                JOIN atelier.users u ON u.id=l.user_id
                WHERE o.binding_id=:binding_id AND o.event_type=:event_type AND o.lease=:lease
                  AND o.pending AND l.bot_id=:bot AND u.active AND CASE o.event_type WHEN 'login' THEN l.login WHEN 'suspicious' THEN l.suspicious
                  WHEN 'password_changed' THEN l.password WHEN 'password_reset_requested' THEN l.password
                  WHEN 'mfa_enabled' THEN l.two_factor WHEN 'mfa_disabled' THEN l.two_factor ELSE FALSE END""",
                **claim,bot=self.config.bot_id)

    async def _complete(self, claim, result: SendResult):
        retry = result.retry_seconds if claim["attempts"] < 3 else None
        async with self.engine.begin() as conn:
            await conn.execute(text("""UPDATE atelier.telegram_outbox SET pending=:pending,lease=NULL,
                available_at=clock_timestamp()+make_interval(secs=>:delay)
                WHERE binding_id=:binding_id AND event_type=:event_type AND lease=:lease"""),
                {**claim, "pending": retry is not None, "delay": retry or 0})

    async def dispatch_once(self) -> bool:
        """Seam del transporte; estado/ACL real, adaptador inyectado en pruebas."""
        if not self.available:
            return False
        claim = await self._claim()
        if claim is None:
            return False
        recipient = await self._recipient(claim)
        result = SendResult()
        if recipient:
            timestamp = claim["occurred_at"].astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
            message = f'{EVENTS[claim["event_type"]][1]} {timestamp}. Si no reconoces esta actividad, contacta al responsable de Atelier.'
            try:
                # Envío no mantiene conexión SQL. Plazo propio del socket HTTP.
                # to_thread evita bloqueo del bucle ASGI. No filtrar excepciones.
                result = await asyncio.to_thread(self.sender, self.config, recipient["chat_id"], message)
            except Exception:
                logger.warning("telegram_delivery_unavailable")
                result = SendResult(60)
        await self._complete(claim, result)
        self._pace = max(1.0, float(result.retry_seconds or 1))
        return True

    async def _next_delay(self) -> float | None:
        async with self.engine.begin() as conn:
            row = await one(conn, """SELECT min(extract(epoch FROM due-clock_timestamp())) AS seconds
                FROM (
                    SELECT LEAST(o.available_at,o.occurred_at+interval '24 hours') AS due
                    FROM atelier.telegram_outbox o JOIN atelier.telegram_links l ON l.id=o.binding_id
                    JOIN atelier.users u ON u.id=l.user_id WHERE o.pending AND l.bot_id=:bot AND u.active AND CASE o.event_type
                        WHEN 'login' THEN l.login WHEN 'suspicious' THEN l.suspicious
                        WHEN 'password_changed' THEN l.password WHEN 'password_reset_requested' THEN l.password
                        WHEN 'mfa_enabled' THEN l.two_factor WHEN 'mfa_disabled' THEN l.two_factor ELSE FALSE END
                    UNION ALL SELECT occurred_at+interval '24 hours' FROM atelier.telegram_outbox
                    UNION ALL SELECT expires_at FROM atelier.telegram_link_pending
                ) AS due_times""",bot=self.config.bot_id)
            return max(1.0, float(row["seconds"])) if row and row["seconds"] is not None else None

    async def register_configured_webhook(self, origin: str | None) -> bool:
        # Opt-in operación de infraestructura: apagado por defecto. No se bloquea
        # el startup de la app; invocar en tarea de background explícita.
        if not self.available or os.getenv("APP_TELEGRAM_REGISTER_WEBHOOK") != "1":
            return False
        try:
            ok = await asyncio.to_thread(_register_webhook, self.config, origin)
        except Exception:
            ok = False
        if ok:
            logging.getLogger("uvicorn.error").info("telegram_webhook_registered")
        else:
            logger.warning("telegram_webhook_registration_failed")
        return ok

    async def run(self, stopped: asyncio.Event):
        if not self.available:
            return
        while not stopped.is_set():
            self._wake.clear()
            dispatched = False
            try:
                dispatched = await self.dispatch_once()
                delay = self._pace if dispatched else await self._next_delay()
            except (SQLAlchemyError, OSError, TimeoutError):
                logger.warning("telegram_outbox_unavailable")
                delay = 60
            if stopped.is_set():
                return
            # No polling permanente: sólo arranque, cambios y vencimientos pendientes.
            wake_task = asyncio.create_task(self._wake.wait())
            stop_task = asyncio.create_task(stopped.wait())
            try:
                # Un mensaje por segundo como techo por proceso; wake no acelera pacing.
                if dispatched:
                    await asyncio.wait({stop_task}, timeout=delay)
                else:
                    await asyncio.wait({wake_task,stop_task}, timeout=delay,
                                       return_when=asyncio.FIRST_COMPLETED)
            finally:
                for task in (wake_task,stop_task):
                    task.cancel()
                await asyncio.gather(wake_task,stop_task,return_exceptions=True)


def telegram(request: Request) -> TelegramService:
    return request.app.state.telegram


async def _status(conn, uid: UUID, channel: TelegramService):
    row = await one(conn, """SELECT login,suspicious,password,two_factor,bot_id
        FROM atelier.telegram_links WHERE user_id=:uid""", uid=uid)
    pending = await one(conn, """SELECT 1 FROM atelier.telegram_link_pending
        WHERE user_id=:uid AND expires_at>clock_timestamp() AND attempts<5""", uid=uid)
    available = channel.available and (row is None or row["bot_id"] == channel.config.bot_id)
    return {"available": available, "linked": row is not None, "pending": pending is not None,
            "preferences": {key:row[key] for key in PREFERENCES} if row is not None else PREFERENCES.copy()}


@router.get("/auth/telegram")
async def get_telegram(request: Request, principal: Principal=Depends(require_user)):
    async with service(request).ready().begin() as conn:
        await lock_principal(conn, principal)
        return await _status(conn, principal.user_id, telegram(request))


@router.post("/auth/telegram/link/start")
async def begin_link(request: Request, _body: Empty, principal: Principal=Depends(require_user)):
    channel = telegram(request)
    if not channel.available:
        fail(503)
    raw = token()
    async with service(request).ready().begin() as conn:
        await consume_reauth(conn, request, principal, "manageTelegram")
        if await one(conn, "SELECT 1 FROM atelier.telegram_links WHERE user_id=:uid", uid=principal.user_id):
            fail(409)
        claimed = await one(conn, """INSERT INTO atelier.telegram_link_pending AS p
            (user_id,session_id,nonce_digest,bot_id,created_at,expires_at)
            VALUES (:uid,:session,:hash,:bot,clock_timestamp(),clock_timestamp()+interval '599 seconds')
            ON CONFLICT(user_id) DO UPDATE SET session_id=EXCLUDED.session_id,
                nonce_digest=EXCLUDED.nonce_digest,bot_id=EXCLUDED.bot_id,created_at=EXCLUDED.created_at,expires_at=EXCLUDED.expires_at,
                chat_id=NULL,proof_digest=NULL,attempts=0
            WHERE p.created_at <= clock_timestamp()-interval '10 seconds'
            RETURNING expires_at""", uid=principal.user_id, session=principal.session_id, hash=digest(raw), bot=channel.config.bot_id)
        if claimed is None:
            fail(429, retry=10)
    channel.wake()
    return {"url": f"https://t.me/{channel.config.bot_username}?start={raw}", "expires_at": utc(claimed["expires_at"])}


def _private_start(update):
    if not isinstance(update, dict):
        return None
    message = update.get("message")
    if not isinstance(message, dict):
        return None
    chat, sender, body = message.get("chat"), message.get("from"), message.get("text")
    if not isinstance(chat, dict) or not isinstance(sender, dict) or not isinstance(body, str):
        return None
    cid = chat.get("id")
    if (chat.get("type") != "private" or type(cid) is not int or not (1 <= cid <= MAX_CHAT_ID)
            or type(sender.get("id")) is not int or sender["id"] != cid or sender.get("is_bot") is not False):
        return None
    if len(body) != 50 or not body.startswith("/start ") or not TOKEN_PATTERN.fullmatch(body[7:]):
        return None
    return cid, body[7:]


@router.post("/telegram/webhook")
async def webhook(request: Request):
    channel = telegram(request)
    secrets_received = request.headers.getlist("x-telegram-bot-api-secret-token")
    # Check secret before JSON parsing or DB work; duplicate header rejected.
    if not channel.available:
        fail(404)
    if len(secrets_received) != 1 or not hmac.compare_digest(secrets_received[0].encode(), channel.config.webhook_secret.encode()):
        fail(403)
    body = await request.body()
    if len(body) > 16384:
        fail(413)
    try:
        start = _private_start(json.loads(body))
    except (ValueError, UnicodeError, RecursionError):
        fail(400)
    if start is None:
        return {}
    chat, raw = start
    nonce_hash = digest(raw)
    code = f"{secrets.randbelow(100_000_000):08d}"
    async with channel.engine.begin() as conn:
        row = await one(conn, """SELECT p.user_id,p.nonce_digest FROM atelier.telegram_link_pending p
            JOIN atelier.sessions s ON s.id=p.session_id AND s.user_id=p.user_id
            JOIN atelier.users u ON u.id=p.user_id
            WHERE p.nonce_digest=:hash AND p.bot_id=:bot AND p.expires_at>clock_timestamp() AND p.chat_id IS NULL
                AND p.attempts=0 AND u.active AND NOT u.must_reset AND s.revoked_at IS NULL
                AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '30 minutes'
            FOR UPDATE OF p""", hash=nonce_hash,bot=channel.config.bot_id)
        if row is None:
            return {}
        await conn.execute(text("""UPDATE atelier.telegram_link_pending SET chat_id=:chat,proof_digest=:proof
            WHERE user_id=:uid"""), {"uid": row["user_id"], "chat": chat,
            "proof": channel.proof_digest(row["user_id"], nonce_hash, code)})
    # Telegram Bot API permite retornar un método en respuesta a webhook.
    # No se conoce la entrega; si se perdió, el usuario puede iniciar otro enlace.
    return {"method": "sendMessage", "chat_id": chat, "allow_paid_broadcast": False,
            "text": f"Confirma la vinculación de alertas en Atelier con este código: {code}. "
                    "Caduca en minutos. No es un código de acceso ni de recuperación. "
                    "Si no iniciaste esta vinculación, no compartas el código."}


@router.post("/auth/telegram/link/confirm")
async def confirm_link(request: Request, body: LinkProof, principal: Principal=Depends(require_user)):
    channel = telegram(request)
    if not channel.available:
        fail(503)
    confirmed = False
    async with service(request).ready().begin() as conn:
        await lock_principal(conn, principal)
        row = await one(conn, """SELECT nonce_digest,chat_id,proof_digest,attempts
            FROM atelier.telegram_link_pending WHERE user_id=:uid AND session_id=:session
              AND bot_id=:bot AND expires_at>clock_timestamp() AND chat_id IS NOT NULL AND attempts<5 FOR UPDATE""",
            uid=principal.user_id, session=principal.session_id, bot=channel.config.bot_id)
        if row is not None:
            if hmac.compare_digest(row["proof_digest"], channel.proof_digest(principal.user_id,row["nonce_digest"],body.code)):
                link = await one(conn, """INSERT INTO atelier.telegram_links(user_id,chat_id,bot_id)
                    VALUES (:uid,:chat,:bot) ON CONFLICT DO NOTHING RETURNING id""",
                    uid=principal.user_id, chat=row["chat_id"], bot=channel.config.bot_id)
                await conn.execute(text("DELETE FROM atelier.telegram_link_pending WHERE user_id=:uid"), {"uid":principal.user_id})
                if link is not None:
                    confirmed = True
                    await audit(conn, request, action="auth.telegram_linked", actor_id=principal.user_id)
            elif row["attempts"] == 4:
                # Immediately clear claimed private chat on final failure.
                await conn.execute(text("DELETE FROM atelier.telegram_link_pending WHERE user_id=:uid"), {"uid":principal.user_id})
            else:
                await conn.execute(text("""UPDATE atelier.telegram_link_pending SET attempts=attempts+1
                     WHERE user_id=:uid"""), {"uid":principal.user_id})
        status = await _status(conn, principal.user_id, channel) if confirmed else None
    if not confirmed:
        fail(403)
    return status


@router.post("/auth/telegram/link/remove")
async def remove_link(request: Request, _body: Empty, principal: Principal=Depends(require_user)):
    async with service(request).ready().begin() as conn:
        await consume_reauth(conn, request, principal, "manageTelegram")
        await conn.execute(text("DELETE FROM atelier.telegram_links WHERE user_id=:uid"), {"uid":principal.user_id})
        await conn.execute(text("DELETE FROM atelier.telegram_link_pending WHERE user_id=:uid"), {"uid":principal.user_id})
        await audit(conn, request, action="auth.telegram_unlinked", actor_id=principal.user_id)
        return await _status(conn, principal.user_id, telegram(request))


@router.patch("/auth/telegram/preferences")
async def preferences(request: Request, body: Preferences, principal: Principal=Depends(require_user)):
    async with service(request).ready().begin() as conn:
        await consume_reauth(conn, request, principal, "manageTelegram")
        linked = await one(conn, """UPDATE atelier.telegram_links SET login=:login,suspicious=:suspicious,
            password=:password,two_factor=:two_factor WHERE user_id=:uid RETURNING id""",
            uid=principal.user_id, **body.model_dump())
        if linked is None:
            fail(409)
        await conn.execute(text("""UPDATE atelier.telegram_outbox SET pending=false,lease=NULL
            WHERE binding_id=:id AND pending AND NOT CASE event_type WHEN 'login' THEN :login
            WHEN 'suspicious' THEN :suspicious WHEN 'password_changed' THEN :password
            WHEN 'password_reset_requested' THEN :password WHEN 'mfa_enabled' THEN :two_factor
            WHEN 'mfa_disabled' THEN :two_factor ELSE FALSE END"""), {"id":linked["id"], **body.model_dump()})
        await audit(conn, request, action="auth.telegram_preferences_changed", actor_id=principal.user_id)
        return await _status(conn, principal.user_id, telegram(request))
