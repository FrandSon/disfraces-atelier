"""Only the separately authorized synthetic redesign pilot, 0005 -> 0007.
No bootstrap or password rotation. No credentials or SQL rows in logs.
"""
from __future__ import annotations

import importlib.util
import os
from pathlib import Path
import sys

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, text
from sqlalchemy.pool import NullPool

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("redesign_pilot_init", ROOT / "scripts/redesign-pilot-init.py")
assert SPEC and SPEC.loader
init = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(init)
BEFORE = "0005_audit_observability"
AFTER = "0007_telegram_alerts"
COUNTS = """SELECT
    (SELECT count(*) FROM atelier.users), (SELECT count(*) FROM atelier.models),
    (SELECT count(*) FROM atelier.units), (SELECT count(*) FROM atelier.customers),
    (SELECT count(*) FROM atelier.tickets), (SELECT count(*) FROM atelier.payments)"""


def main():
    if os.environ.get("ATELIER_REDESIGN_SECURITY_APPROVAL") != "redesign-0007" or any(
        os.getenv(k) for k in ("PGHOSTADDR", "PGSERVICE", "PGOPTIONS")
    ):
        raise RuntimeError("Gate específico de actualización de seguridad no habilitado")
    original = os.environ["MIGRATION_DATABASE_URL"]
    url = init.validate_url(original, "migraciones", os.environ["REDESIGN_ALLOWED_HOST"])
    ca = Path("/etc/ssl/certs/ca-certificates.crt")
    if not ca.is_file() or ca.stat().st_size < 1024:
        raise RuntimeError("Trusted runner CA unavailable")
    url = url.set(query={"sslmode": "verify-full", "sslrootcert": str(ca)})
    os.environ["MIGRATION_DATABASE_URL"] = url.render_as_string(hide_password=False)
    os.environ["ATELIER_MIGRATION_ENV"] = "production"
    os.chdir(ROOT / "backend")
    engine = create_engine(url.set(drivername="postgresql+psycopg"), poolclass=NullPool,
                           hide_parameters=True, connect_args={"connect_timeout": 12})
    try:
        with engine.connect() as conn:
            identity, limited = conn.execute(text("""SELECT
                session_user='migraciones' AND current_user='migraciones'
                AND current_database()='atelier_redesign_test',
                NOT pg_has_role(current_user,'neon_superuser','MEMBER')""")).one()
            before = conn.scalar(text("SELECT version_num FROM atelier.alembic_version"))
            tls = bool(conn.connection.driver_connection.pgconn.ssl_in_use)
            if not (identity and limited and tls and before == BEFORE):
                raise RuntimeError("Identidad, TLS o revisión previa inválidos")
            counts = tuple(conn.execute(text(COUNTS)).one())
        print("REDESIGN SECURITY: verified TLS, limited owner, exact 0005", flush=True)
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
              AND NOT has_table_privilege('app_runtime','atelier.alembic_version','SELECT,UPDATE,DELETE')"""))
            security_acl = conn.scalar(text((ROOT / "scripts/check-security-acl.sql").read_text(encoding="utf-8")))
            if version != AFTER or not preserved or safe is not True or security_acl is not True:
                raise RuntimeError("Revisión, conteos o permisos posteriores requieren revisión; no desplegar")
            print("REDESIGN SECURITY PASS: exact 0007, domain counts unchanged, runtime baseline + new security ACL", flush=True)
    finally:
        engine.dispose()

def safe_failure_class(exc):
    # Classify only; never log provider error text, DSN or credentials.
    message = str(getattr(exc, "orig", exc)).lower()
    categories = {
        "authentication": ("password authentication failed", "authentication failed", "no password supplied"),
        "tls_certificate": ("certificate", "sslrootcert", "ssl error"),
        "dns": ("could not translate host name", "name resolution", "could not resolve"),
        "timeout": ("timeout", "timed out"),
        "connection": ("connection refused", "network is unreachable", "connection reset"),
        "permission": ("not permitted to log in", "permission denied", "not allowed"),
        "endpoint": ("endpoint",),
    }
    return next((category for category, markers in categories.items()
                 if any(marker in message for marker in markers)), "other")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        code = getattr(getattr(exc, "orig", exc), "sqlstate", None)
        print(f"REDESIGN SECURITY FAILED: {type(exc).__name__}; sqlstate={code or 'n/a'}; class={safe_failure_class(exc)}", file=sys.stderr)
        raise SystemExit(1) from None
