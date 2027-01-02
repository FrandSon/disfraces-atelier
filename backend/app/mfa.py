"""Primitivas MFA y consumo atómico, siempre bajo lock de fila de usuario."""
import base64
import hashlib
import hmac
import re
import secrets
from datetime import datetime
from uuid import UUID

import pyotp
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .security import digest

TOTP_PATTERN = re.compile(r"^[0-9]{6}$")
RECOVERY_PATTERN = re.compile(r"^(?:[0-9A-Fa-f]{32}|[0-9A-Fa-f]{8}(?:-[0-9A-Fa-f]{8}){3})$")
SECRET_PATTERN = re.compile(r"^[A-Z2-7]{32}$")


class MFAUnavailable(RuntimeError):
    """Configuración o ciphertext no verificable: no degradar a contraseña."""


def decode_key(raw: str | None) -> bytes | None:
    if not raw or not re.fullmatch(r"[A-Za-z0-9_-]{43}=?", raw):
        return None
    try:
        key = base64.b64decode(raw + "=" * (-len(raw) % 4), altchars=b"-_", validate=True)
        return key if len(key) == 32 else None
    except (TypeError, ValueError):
        return None


def _aad(user_id: UUID, purpose: str) -> bytes:
    return b"atelier:mfa:v1:" + purpose.encode("ascii") + b":" + user_id.bytes


def encrypt_secret(key: bytes | None, user_id: UUID, secret: str, *, purpose="active") -> bytes:
    if key is None or not SECRET_PATTERN.fullmatch(secret):
        raise MFAUnavailable()
    nonce = secrets.token_bytes(12)
    return nonce + AESGCM(key).encrypt(nonce, secret.encode("ascii"), _aad(user_id, purpose))


def decrypt_secret(key: bytes | None, user_id: UUID, ciphertext: bytes, *, purpose="active") -> str:
    if key is None or not ciphertext or len(ciphertext) != 60:
        raise MFAUnavailable()
    try:
        secret = AESGCM(key).decrypt(ciphertext[:12], ciphertext[12:], _aad(user_id, purpose)).decode("ascii")
    except (InvalidTag, UnicodeDecodeError, ValueError):
        raise MFAUnavailable() from None
    if not SECRET_PATTERN.fullmatch(secret):
        raise MFAUnavailable()
    return secret


def new_secret(username: str) -> tuple[str, str]:
    secret = base64.b32encode(secrets.token_bytes(20)).decode("ascii")
    return secret, pyotp.TOTP(secret, digits=6, interval=30, digest=hashlib.sha1).provisioning_uri(
        name=username, issuer_name="Atelier"
    )


def match_totp(secret: str, code: str, now: datetime, last_step: int | None) -> int | None:
    if not TOTP_PATTERN.fullmatch(code):
        return None
    current = int(now.timestamp()) // 30
    authenticator = pyotp.TOTP(secret, digits=6, interval=30, digest=hashlib.sha1)
    matches = [
        step for step in (current - 1, current, current + 1)
        if step >= 0 and hmac.compare_digest(authenticator.generate_otp(step), code)
    ]
    return max(matches) if matches and (last_step is None or max(matches) > last_step) else None


def _recovery_digest(user_id: UUID, normalized: str) -> str:
    # 128 bits de entropía por código. Hash ligado al usuario, nunca código crudo.
    return digest(f"atelier:mfa:recovery:v1:{user_id}:{normalized}")


def new_recovery_codes(user_id: UUID) -> tuple[list[str], list[str]]:
    normalized = {secrets.token_hex(16).upper() for _ in range(8)}
    while len(normalized) < 8:
        normalized.add(secrets.token_hex(16).upper())
    codes = sorted(normalized)
    display = ["-".join(code[i:i+8] for i in range(0,32,8)) for code in codes]
    return display, [_recovery_digest(user_id, code) for code in codes]


async def consume_factor(conn: AsyncConnection, key: bytes | None, user_id: UUID,
                         code: str, now: datetime) -> str | None:
    """Verificar y consumir en transacción del efecto. Lock usuario antes de llamar."""
    row = (await conn.execute(text("""
        SELECT mfa_secret,mfa_last_step,mfa_recovery_hashes FROM atelier.users WHERE id=:u FOR UPDATE
    """), {"u":user_id})).mappings().one()
    if row["mfa_secret"] is None:
        return None
    # Fallar cerrado también con código de recuperación si clave incorrecta; evita
    # emitir sesión donde el secreto está perdido/corrupto y supervisión incompleta.
    secret = decrypt_secret(key,user_id,row["mfa_secret"])
    if TOTP_PATTERN.fullmatch(code):
        step = match_totp(secret,code,now,row["mfa_last_step"])
        if step is None:
            return None
        result = await conn.execute(text("""
            UPDATE atelier.users SET mfa_last_step=:step
              WHERE id=:u AND mfa_last_step<:step
        """), {"step":step,"u":user_id})
        return "totp" if result.rowcount == 1 else None
    if RECOVERY_PATTERN.fullmatch(code):
        hashed = _recovery_digest(user_id,code.replace("-","").upper())
        if not any(hmac.compare_digest(hashed, value) for value in row["mfa_recovery_hashes"]):
            return None
        result = await conn.execute(text("""
            UPDATE atelier.users SET mfa_recovery_hashes=array_remove(mfa_recovery_hashes,:hash)
              WHERE id=:u AND :hash=ANY(mfa_recovery_hashes)
        """), {"hash":hashed,"u":user_id})
        return "recovery" if result.rowcount == 1 else None
    return None
