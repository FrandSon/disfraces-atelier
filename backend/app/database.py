"""Comprobación PostgreSQL con plazo acotado: solo SELECT 1 en fase 4."""
import asyncio

from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import AsyncAdaptedQueuePool

from .settings import Settings


class DatabaseHealth:
    """Un módulo de lectura sin lógica de negocio ni credenciales en logs."""

    def __init__(self, settings: Settings) -> None:
        self.engine: AsyncEngine | None = self._engine(settings)
        # Limita conexiones simultáneas originadas por este endpoint público.
        self._slots = asyncio.Semaphore(2)

    @staticmethod
    def _engine(settings: Settings) -> AsyncEngine | None:
        if not settings.database_url:
            return None
        try:
            url = make_url(settings.database_url)
            if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
                return None
            # En producción no se degrada a require/prefer. Laboratorio privado
            # admite TCP sin TLS; jamás ejecutar tests contra servicios externos.
            if settings.production:
                if (url.username != "app_runtime" or not url.host or not url.database
                    or url.query.get("sslmode") != "verify-full"
                    or set(url.query) - {"sslmode", "sslrootcert"}):
                    return None
            return create_async_engine(
                url.set(drivername="postgresql+psycopg"),
                # Cinco conexiones como máximo por proceso. SQLAlchemy
                # devuelve la conexión al pool con rollback del estado de tx.
                # Pre-ping/recycle evitan reutilizar conexiones rotas o antiguas.
                poolclass=AsyncAdaptedQueuePool,
                pool_size=5,
                max_overflow=0,
                pool_timeout=2,
                pool_pre_ping=True,
                pool_recycle=300,
                hide_parameters=True,
                connect_args={"connect_timeout": 2, "options": "-c statement_timeout=1000"},
            )
        except (SQLAlchemyError, ValueError, TypeError):
            return None

    async def available(self) -> bool:
        if self.engine is None:
            return False
        try:
            async with asyncio.timeout(3):
                async with self._slots:
                    async with self.engine.connect() as connection:
                        return await connection.scalar(text("SELECT 1")) == 1
        except (SQLAlchemyError, OSError, TimeoutError):
            return False

    async def close(self) -> None:
        if self.engine is not None:
            await self.engine.dispose()
