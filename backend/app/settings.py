"""Configuración de la fundación de Atelier, sin valores secretos por defecto."""
from dataclasses import dataclass
import os


@dataclass(frozen=True, repr=False)
class Settings:
    database_url: str | None = None
    web_dir: str | None = None
    production: bool = False
    auth_secret: str | None = None
    app_origin: str | None = None
    mfa_key: str | None = None
    mfa_require_admin: bool = False

    @classmethod
    def from_env(cls) -> "Settings":
        require_admin=os.getenv("APP_MFA_REQUIRE_ADMIN", "0")
        if require_admin not in {"0","1"}:
            raise RuntimeError("APP_MFA_REQUIRE_ADMIN debe ser 0 o 1")
        return cls(
            database_url=os.getenv("DATABASE_URL"),
            web_dir=os.getenv("APP_WEB_DIR"),
            production=os.getenv("APP_ENV", "local").strip().lower() not in {"local", "test"},
            auth_secret=os.getenv("APP_AUTH_SECRET"),
            app_origin=os.getenv("APP_ORIGIN"),
            mfa_key=os.getenv("APP_MFA_KEY"),
            mfa_require_admin=require_admin == "1",
        )
