"""Actualización autorizada ONLY del piloto sintético existente 0004 → 0005.

No se reutiliza INIT, no se crean usuarios ni se modifica la contraseña de
app_runtime. La credencial temporal del propietario se inyecta en entorno CI
restringido y se revoca tras el run. Nunca imprimir URI/secretos ni filas.
"""
from __future__ import annotations

import importlib.util
import os
import sys
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]
INIT = importlib.util.spec_from_file_location("pilot_init", ROOT / "scripts/pilot-migrate.py")
assert INIT and INIT.loader
init = importlib.util.module_from_spec(INIT)
INIT.loader.exec_module(init)
BEFORE = "0004_login_limit_retention"
AFTER = "0005_audit_observability"

COUNTS = """SELECT (SELECT count(*) FROM atelier.users),
 (SELECT count(*) FROM atelier.models), (SELECT count(*) FROM atelier.units),
 (SELECT count(*) FROM atelier.customers), (SELECT count(*) FROM atelier.tickets),
 (SELECT count(*) FROM atelier.payments)"""

def main():
    if os.environ.get("ATELIER_PILOT_UPDATE_APPROVAL") != "rc3-0005":
        raise RuntimeError("Gate específico actualización piloto no habilitado")
    url = init.validate_url(os.environ["MIGRATION_DATABASE_URL"])
    os.environ["ATELIER_MIGRATION_ENV"] = "production"
    os.chdir(ROOT / "backend")
    engine = create_engine(url, poolclass=NullPool, hide_parameters=True,
                           connect_args={"connect_timeout": 12})
    try:
        with engine.connect() as conn:
            identity, limited = conn.execute(text("""SELECT
              session_user='migraciones' AND current_user='migraciones'
              AND current_database()='atelier_pilot',
              NOT pg_has_role(current_user,'neon_superuser','MEMBER')""")).one()
            tls = bool(conn.connection.driver_connection.pgconn.ssl_in_use)
            before = conn.scalar(text("SELECT version_num FROM atelier.alembic_version"))
            if not (identity and limited and tls and before == BEFORE):
                raise RuntimeError("Preflight de identidad, TLS o revisión previo rechazado")
            counts = tuple(conn.execute(text(COUNTS)).one())
            print("PILOT RC3 preflight: limited owner, verified TLS, exact 0004", flush=True)
        # env.py exige el login propietario limitado, valida ACL, extensión y
        # ejecuta la revisión/versión de forma transaccional con advisory lock.
        command.upgrade(Config("alembic.ini"), AFTER)
        with engine.connect() as conn:
            version = conn.scalar(text("SELECT version_num FROM atelier.alembic_version"))
            preserved = tuple(conn.execute(text(COUNTS)).one()) == counts
            safe = conn.scalar(text("""SELECT
              NOT pg_has_role('app_runtime','migraciones','MEMBER')
              AND has_schema_privilege('app_runtime','atelier','USAGE')
              AND NOT has_schema_privilege('app_runtime','atelier','CREATE')
              AND NOT has_database_privilege('app_runtime',current_database(),'TEMP')
              AND NOT has_table_privilege('app_runtime','atelier.audit_logs','DELETE,UPDATE,TRUNCATE,SELECT')
              AND has_table_privilege('app_runtime','atelier.audit_logs','INSERT')
              AND NOT has_table_privilege('app_runtime','atelier.audit_security_counts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
              AND NOT has_table_privilege('app_runtime','atelier.audit_security_tracking','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
              AND has_table_privilege('app_runtime','atelier.audit_security_daily','SELECT')
              AND has_table_privilege('app_runtime','atelier.audit_security_coverage','SELECT')
              AND has_function_privilege('app_runtime','atelier.add_audit_security_counts(date,integer,integer,integer)','EXECUTE')"""))
            if version != AFTER or not preserved or safe is not True:
                raise RuntimeError("Revisión, conteos o ACL posterior requieren revisión; no desplegar")
            print("PILOT RC3 MIGRATION PASS: 0005, counts unchanged, ACL least privilege", flush=True)
    finally:
        engine.dispose()

if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        code = getattr(getattr(exc, "orig", exc), "sqlstate", None)
        print(f"PILOT RC3 MIGRATION FAILED: {type(exc).__name__}; sqlstate={code or 'n/a'}", file=sys.stderr)
        raise SystemExit(1) from None
