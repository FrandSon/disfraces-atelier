"""Señales agregadas y acotadas; la bitácora individual sigue append-only.

Se muestran 31 días de Ecuador (8 particiones por fecha para reducir contención).
El anillo tiene 248 posiciones; si cesa la actividad, fechas antiguas pueden
permanecer físicamente en una posición hasta su siguiente uso, sin PII.
Las denegaciones que ya usan BD se cuentan en su transacción. Las denegaciones
anónimas que exceden el presupuesto antes de abrir conexión se agrupan en memoria
O(1) (31 fechas como máximo) y se escriben cada 30 s, solo si hay incrementos.
Los conteos son mínimos observados: un apagado abrupto o fallo de telemetría
puede perder el último lote; no reintentamos un commit de resultado incierto.
"""
import asyncio
from datetime import date, datetime, timedelta
import logging
from secrets import randbelow
from threading import Lock
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

logger = logging.getLogger(__name__)
RETENTION_DAYS = 31
MAX_COUNT = 2_147_483_647
FLUSH_SECONDS = 30
BUSINESS_ZONE = ZoneInfo("America/Guayaquil")


async def increment(conn: AsyncConnection, *, blocked: int = 0, suppressed: int = 0,
                    day: date | None = None, shard: int | None = None) -> None:
    await conn.execute(text("""
        SELECT atelier.add_audit_security_counts(
            COALESCE(CAST(:day AS date),(clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date),
            :shard,:blocked,:suppressed)
    """), {"day":day, "shard":randbelow(8) if shard is None else shard, "blocked":blocked, "suppressed":suppressed})


async def safely_increment(conn: AsyncConnection, *, shard: int,
                           blocked: int = 0, suppressed: int = 0) -> None:
    # El fallo de telemetría no debe transformar un rechazo en un error de
    # autenticación ni revertir por separado el contador de fuerza bruta.
    try:
        async with conn.begin_nested():
            await increment(conn, blocked=blocked, suppressed=suppressed, shard=shard)
    except (SQLAlchemyError, OSError):
        logger.warning("audit_security_increment_not_confirmed")


class SuppressedBatch:
    """No consultas SQL ni memoria por origen al recibir una denegación pública."""
    def __init__(self) -> None:
        self._lock = Lock()
        self._pending: dict[date, int] = {}

    def add(self) -> None:
        day = datetime.now(BUSINESS_ZONE).date()
        with self._lock:
            cutoff = day - timedelta(days=RETENTION_DAYS-1)
            self._pending = {k:v for k,v in self._pending.items() if cutoff <= k <= day}
            self._pending[day] = min(MAX_COUNT, self._pending.get(day, 0)+1)

    def drain(self) -> dict[date, int]:
        with self._lock:
            pending, self._pending = self._pending, {}
            return pending

    async def flush(self, engine: AsyncEngine | None) -> None:
        if engine is None:
            return
        pending = self.drain()
        if not pending:
            return
        # No reinsertar un lote cuyo commit sea incierto: preservar semántica
        # de mínimos observados, avisando únicamente con texto no sensible.
        try:
            async with asyncio.timeout(3):
                async with engine.begin() as conn:
                    today = (await conn.execute(text(
                        "SELECT (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date"
                    ))).scalar_one()
                    for day, count in sorted(pending.items()):
                        if today-timedelta(days=RETENTION_DAYS-1) <= day <= today:
                            await increment(conn, suppressed=count, day=day)
        except (SQLAlchemyError, OSError, TimeoutError):
            logger.warning("audit_security_batch_not_confirmed")

    async def run(self, engine: AsyncEngine | None, stopped: asyncio.Event) -> None:
        if engine is None:
            return
        while not stopped.is_set():
            try:
                await asyncio.wait_for(stopped.wait(), timeout=FLUSH_SECONDS)
            except TimeoutError:
                pass
            await self.flush(engine)


async def security_activity(conn: AsyncConnection, first: date, last: date) -> dict:
    """Resumen del intervalo, no de los filtros de detalles de la bitácora."""
    record = (await conn.execute(text("""
        WITH coverage AS (
            SELECT greatest(CAST(:first AS date),started_day,
                   (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date-30) AS lo,
                   least(CAST(:last AS date),
                   (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date) AS hi
            FROM atelier.audit_security_coverage
        )
        SELECT CASE WHEN lo<=hi THEN lo END AS covered_from,
               CASE WHEN lo<=hi THEN hi END AS covered_to,
               COALESCE(sum(d.blocked_requests),0)::bigint AS blocked_requests,
               COALESCE(sum(d.suppressed_events),0)::bigint AS suppressed_events
        FROM coverage LEFT JOIN atelier.audit_security_daily d ON d.event_day BETWEEN lo AND hi
        GROUP BY lo,hi
    """), {"first":first,"last":last})).mappings().one()
    return dict(record)
