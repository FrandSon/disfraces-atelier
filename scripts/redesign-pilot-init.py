"""One-time initialization of an isolated, synthetic redesign test project.
Never use for RC3, a populated database, or a general migration target.
"""
from __future__ import annotations

import os
from pathlib import Path
import secrets
import sys
from datetime import datetime
from zoneinfo import ZoneInfo

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]

DB = 'atelier_redesign_test'


def validate_url(raw, role, host):
    try:
        url = make_url(raw)
    except (ValueError, TypeError, SQLAlchemyError):
        raise RuntimeError('URI de rediseño inválida') from None
    if (url.drivername != 'postgresql' or url.username != role or not url.password
            or not host or url.host != host or not host.endswith('.neon.tech')
            or '-pooler.' in host or url.database != DB or url.port not in (None, 5432)
            or url.query.get('sslmode') != 'verify-full'
            or set(url.query) - {'sslmode', 'sslrootcert'}):
        raise RuntimeError('Destino del rediseño no autorizado')
    return url


def main():
    # Initialization alone needs the HTTP test client and demo seed. Keep the
    # target validator importable in the migrations-only environment.
    if os.getenv('ATELIER_REDESIGN_INIT') != '1' or any(os.getenv(k) for k in ('PGHOSTADDR','PGSERVICE','PGOPTIONS')):
        raise RuntimeError('Gate de piloto aislado no habilitado')
    from fastapi.testclient import TestClient
    import psycopg
    sys.path.insert(0, str(ROOT / 'backend'))
    from app.main import create_app
    from app.settings import Settings
    from scripts.seed_demo import already_seeded, populate, scenario, SCENARIOS, STAFF

    host = os.environ['REDESIGN_ALLOWED_HOST']
    owner_raw = os.environ['MIGRATION_DATABASE_URL']
    runtime_raw = os.environ['REDESIGN_RUNTIME_DATABASE_URL']
    owner = validate_url(owner_raw, 'migraciones', host)
    runtime = validate_url(runtime_raw, 'app_runtime', host)
    if owner.password == runtime.password:
        raise RuntimeError('Credenciales de roles deben ser independientes')
    os.environ['ATELIER_MIGRATION_ENV'] = 'production'
    os.chdir(ROOT / 'backend')
    engine = create_engine(owner.set(drivername='postgresql+psycopg'), poolclass=NullPool,
                           hide_parameters=True, connect_args={'connect_timeout':12})
    try:
        with engine.connect() as conn:
            identity, empty = conn.execute(text("""SELECT session_user='migraciones' AND current_user='migraciones'
              AND current_database()='atelier_redesign_test' AND NOT pg_has_role(current_user,'neon_superuser','MEMBER'),
              to_regclass('atelier.alembic_version') IS NULL AND to_regclass('atelier.users') IS NULL""")).one()
            if not (identity and empty and conn.connection.driver_connection.pgconn.ssl_in_use):
                raise RuntimeError('Identidad, TLS o base vacía no verificados')
        command.upgrade(Config('alembic.ini'), '0005_audit_observability')
        with engine.connect() as conn:
            if conn.scalar(text('SELECT version_num FROM atelier.alembic_version')) != '0005_audit_observability':
                raise RuntimeError('Revisión inesperada')
            if conn.scalar(text("""SELECT NOT pg_has_role('app_runtime','neon_superuser','MEMBER')
              AND NOT pg_has_role('app_runtime','migraciones','MEMBER')
              AND NOT has_schema_privilege('app_runtime','atelier','CREATE')
              AND NOT has_database_privilege('app_runtime',current_database(),'TEMP')
              AND NOT has_table_privilege('app_runtime','atelier.audit_logs','DELETE,UPDATE,TRUNCATE,SELECT')
              AND has_table_privilege('app_runtime','atelier.audit_logs','INSERT')""")) is not True:
                raise RuntimeError('ACL insegura')
        print('REDESIGN MIGRATION PASS: 0005, TLS, ACL', flush=True)
        # Initial random credentials exist only in this process; user sets their
        # own via expiring reset token after initialization, never via CI logs.
        passwords = {name: secrets.token_urlsafe(32) for name in STAFF}
        with psycopg.connect(runtime.render_as_string(hide_password=False), autocommit=True) as conn:
            db, user, limited = conn.execute("""SELECT current_database(),current_user,
              NOT pg_has_role(current_user,'neon_superuser','MEMBER')""").fetchone()
            if db != DB or user != 'app_runtime' or not limited or not conn.pgconn.ssl_in_use:
                raise RuntimeError('Conexión runtime inesperada')
            conn.execute('SELECT pg_advisory_lock(408272)')
            if already_seeded(conn):
                raise RuntimeError('Muestra ya cargada: INIT abortado')
            today = datetime.now(ZoneInfo('America/Guayaquil')).date()
            populate(conn, passwords, today)
            app = create_app(Settings(database_url=runtime_raw, production=True,
                                      auth_secret=secrets.token_urlsafe(48), app_origin='https://atelier.test'))
            with TestClient(app, base_url='https://atelier.test/api/v1/') as client:
                login = client.post('/auth/android/login', json={'username':'empleado.demo','password':passwords['empleado.demo']})
                login.raise_for_status()
                client.headers['Authorization'] = 'Bearer ' + login.json()['access_token']
                try:
                    for i, kind in enumerate(SCENARIOS):
                        scenario(client, conn, today, i, kind)
                    if client.get('/users').status_code != 403:
                        raise RuntimeError('Denegación de rol no comprobada')
                finally:
                    client.post('/auth/logout').raise_for_status()
            if not already_seeded(conn):
                raise RuntimeError('Muestra incompleta')
            with conn.transaction():
                for name in STAFF:
                    uid = conn.execute('UPDATE atelier.users SET must_reset=true,version=version+1 WHERE username=%s RETURNING id',(name,)).fetchone()[0]
                    conn.execute('SELECT atelier.revoke_user_sessions(%s)', (uid,))
            counts = conn.execute('SELECT (SELECT count(*) FROM atelier.users),(SELECT count(*) FROM atelier.models),(SELECT count(*) FROM atelier.units),(SELECT count(*) FROM atelier.tickets)').fetchone()
            if counts != (2,12,29,5):
                raise RuntimeError('Conteos de muestra inesperados')
            print('REDESIGN SEED PASS: 2 roles, 12 modelos, 29 unidades, 5 tickets; acceso pendiente de activación', flush=True)
    finally:
        engine.dispose()


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        code = getattr(getattr(exc,'orig',exc),'sqlstate',None)
        print(f'REDESIGN INIT FAILED: {type(exc).__name__}; sqlstate={code or "n/a"}',file=sys.stderr)
        raise SystemExit(1) from None
