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

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            database_url=os.getenv("DATABASE_URL"),
            web_dir=os.getenv("APP_WEB_DIR"),
            production=os.getenv("APP_ENV", "local").strip().lower() not in {"local", "test"},
            auth_secret=os.getenv("APP_AUTH_SECRET"),
            app_origin=os.getenv("APP_ORIGIN"),
        )
