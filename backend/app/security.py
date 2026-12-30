"""Primitivas de autenticación: Argon2id acotado, secretos y HMAC separados."""
import base64
import hashlib
import hmac
from functools import lru_cache
from pathlib import Path
import re
import secrets
import time

from anyio import CapacityLimiter, to_thread
from argon2 import PasswordHasher, Type, extract_parameters
from argon2.exceptions import Argon2Error, InvalidHashError

TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{43}$")
# Lista local inicial de claves comunes/filtradas conocidas, no corpus exhaustivo.
# La comparación no exige composición arbitraria y conserva espacios/unicode.
COMMON_PASSWORDS = frozenset({
    "password123456", "password12345", "password1234", "passwordpassword",
    "123456789012", "1234567890123", "12345678901234", "123456789123",
    "123456789123456", "qwertyuiopasdf", "qwertyuiop123", "qwertyuiop12",
    "administrator", "administrador", "administrador123", "contraseña123",
    "contrasena123", "contrasena1234", "letmeinletmein", "welcome12345",
    "welcome123456", "changeme12345", "1234abcd1234", "abc123abc123",
    "iloveyou12345", "qazwsxedcrfv", "1qaz2wsx3edc", "asdfghjkl123",
    "qwerty123456", "987654321012", "111111111111", "000000000000",
})


def password_hasher() -> PasswordHasher:
    # Costo inicial: 19 MiB, 2 iteraciones, 1 lane; medir plataforma real.
    return PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1,
                          hash_len=32, salt_len=16, type=Type.ID)


@lru_cache(maxsize=1)
def common_password_hashes() -> frozenset[str]:
    """Artefacto MIT combinado, reducido a digests elegibles sin cuentas ni PII asociada."""
    raw = (Path(__file__).parent / "data" / "common_password_hashes.txt").read_bytes()
    if hashlib.sha256(raw).hexdigest() != "bda50159bd22943d1b29a31ada1562bf2ec46c44f321381a876811885d94049a":
        raise RuntimeError("Lista de contraseñas no verificable.")
    return frozenset(raw.decode("ascii").splitlines())


def password_policy(username: str, password: str) -> bool:
    if not 12 <= len(password) <= 128:
        return False
    folded = password.casefold()
    return (folded != username.casefold() and folded not in COMMON_PASSWORDS
            and digest(folded) not in common_password_hashes() and len(set(folded)) > 1)


def token() -> str:
    return secrets.token_urlsafe(32)


def digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def key_digest(secret: str, namespace: str, value: str) -> str:
    return hmac.new(secret.encode("utf-8"), (namespace + "\0" + value).encode("utf-8"), hashlib.sha256).hexdigest()


def _signature(secret: str, purpose: str, value: str) -> str:
    return base64.urlsafe_b64encode(bytes.fromhex(key_digest(secret, purpose, value))).rstrip(b"=").decode("ascii")


def preauth_cookie(secret: str, nonce: str) -> str:
    body = f"{nonce}.{int(time.time())+600}"
    return f"{body}.{_signature(secret, 'preauth', body)}"


def preauth_nonce(secret: str, cookie: str | None) -> str | None:
    if not cookie or len(cookie) > 120:
        return None
    try:
        nonce, until, signature = cookie.split(".")
        expiry = int(until)
    except (ValueError, TypeError):
        return None
    if not TOKEN_PATTERN.fullmatch(nonce) or not TOKEN_PATTERN.fullmatch(signature):
        return None
    if expiry <= int(time.time()) or expiry > int(time.time()) + 600:
        return None
    return nonce if hmac.compare_digest(signature, _signature(secret, "preauth", f"{nonce}.{until}")) else None


def preauth_csrf(secret: str, cookie: str) -> str:
    return _signature(secret, "preauth-csrf", cookie)


class Passwords:
    """Trabajo Argon2 se ejecuta fuera del bucle ASGI; máximo dos operaciones."""
    def __init__(self) -> None:
        self.hasher = password_hasher()
        self.limiter = CapacityLimiter(2)
        self.dummy_hash = self.hasher.hash(token())

    async def hash_password(self, password: str) -> str:
        return await to_thread.run_sync(self.hasher.hash, password, limiter=self.limiter)

    def _verify(self, encoded: str, password: str) -> bool:
        try:
            p = extract_parameters(encoded)
            if p.type != Type.ID or p.memory_cost > 65536 or p.time_cost > 4 or p.parallelism > 4:
                self.hasher.verify(self.dummy_hash, password)
                return False
            return self.hasher.verify(encoded, password)
        except (Argon2Error, InvalidHashError, ValueError):
            return False

    async def verify(self, encoded: str | None, password: str) -> bool:
        checked = await to_thread.run_sync(self._verify, encoded or self.dummy_hash,
                                          password, limiter=self.limiter)
        return bool(encoded) and checked
