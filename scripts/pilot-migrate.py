"""Un piloto sintético explícito; invoca Alembic existente sin elevar roles.
Los secretos se inyectan sólo en un entorno CI restringido y efímero.
No ejecutar desde un fork, ni con datos reales, ni con URL de producción.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from app.admin_cli import run_action


def validate_url(raw: str):
    url = make_url(raw)
    if (url.drivername not in {'postgresql', 'postgresql+psycopg'}
        or url.username != 'migraciones' or not url.password
        or url.host != os.environ.get('ATELIER_PILOT_HOST')
        or not url.host or not url.host.endswith('.neon.tech') or '-pooler.' in url.host
        or url.database != 'atelier_pilot' or url.port not in (None, 5432)
        or url.query.get('sslmode') != 'verify-full'
        or set(url.query) - {'sslmode', 'sslrootcert'}):
        raise RuntimeError('Destino piloto no autorizado')
    return url.set(drivername='postgresql+psycopg')


def require_empty_schema(conn):
    # INIT exclusivamente. No ejecutar Alembic sobre una base ya creada
    # (ni siquiera si la cuenta bootstrap no existe). Revisión externa y
    # migración de actualización son procesos separados autorizados.
    if conn.scalar(text("SELECT to_regclass('atelier.alembic_version') IS NOT NULL OR to_regclass('atelier.users') IS NOT NULL")):
        raise RuntimeError('La base ya contiene esquema Atelier; INIT abortado antes de Alembic')

def main():
    if os.environ.get('ATELIER_SYNTHETIC_PILOT') != '1':
        raise RuntimeError('Gate piloto no habilitado')
    print("PILOT stage: validate configuration", flush=True)
    raw = os.environ['MIGRATION_DATABASE_URL']
    url = validate_url(raw)
    os.environ['ATELIER_MIGRATION_ENV'] = 'production'
    os.chdir(Path(__file__).resolve().parents[1] / 'backend')
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True,
                           connect_args={'connect_timeout': 12})
    try:
        with engine.connect() as conn:
            # Neon termina TLS en su proxy. Verificar libpq del cliente, no
            # pg_stat_ssl del backend detrás del proxy. URL exige verify-full.
            identity, database, limited = conn.execute(text("""SELECT session_user='migraciones', current_database()='atelier_pilot',
                NOT pg_has_role(current_user,'neon_superuser','MEMBER')""")).one()
            tls = bool(conn.connection.driver_connection.pgconn.ssl_in_use)
            print(f'PILOT stage: preflight identity={identity} db={database} limited={limited} TLS={tls}', flush=True)
            if not (identity and database and limited and tls):
                raise RuntimeError('TLS o identidad piloto inválida')
            require_empty_schema(conn)
        print('PILOT stage: Alembic', flush=True)
        command.upgrade(Config('alembic.ini'), '0005_audit_observability')
        print("PILOT stage: ACL and revision", flush=True)
        with engine.connect() as conn:
            version = conn.scalar(text('SELECT version_num FROM atelier.alembic_version'))
            if version != '0005_audit_observability':
                raise RuntimeError('Revisión inesperada')
            safe = conn.scalar(text("""SELECT NOT pg_has_role('app_runtime','neon_superuser','MEMBER')
              AND NOT pg_has_role('app_runtime','migraciones','MEMBER')
              AND NOT has_schema_privilege('app_runtime','atelier','CREATE')
              AND NOT has_database_privilege('app_runtime',current_database(),'TEMP')
              AND NOT has_table_privilege('app_runtime','atelier.audit_logs','DELETE,UPDATE,TRUNCATE,SELECT')
              AND has_table_privilege('app_runtime','atelier.audit_logs','INSERT')"""))
            if safe is not True:
                raise RuntimeError('ACL runtime insegura')
            users = conn.scalar(text('SELECT count(*) FROM atelier.users'))
            if users != 0:
                raise RuntimeError('Base no vacía; no crear cuenta ni tocar datos existentes')
        print('PILOT stage: bootstrap synthetic user', flush=True)
        run_action('bootstrap', 'pilot-admin', os.environ['ATELIER_PILOT_ADMIN_PASSWORD'], raw_url=raw, mode='production')
        print('PILOT MIGRATION PASS: TLS, revision 0005, ACL, administrador sintetico')
    finally:
        engine.dispose()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        # Nunca imprimir URL, contraseña ni detalles SQL. Salida diagnóstica acotada.
        code = getattr(getattr(exc, 'orig', exc), 'sqlstate', None)
        print(f'PILOT MIGRATION FAILED: {type(exc).__name__}; sqlstate={code or "n/a"}', file=sys.stderr)
        raise SystemExit(1) from None
