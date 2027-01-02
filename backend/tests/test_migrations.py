"""Seam de DDL/ACL: conexión real a laboratorio explícito, no mocks ni Neon."""
import os
from pathlib import Path
from uuid import uuid4

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError

BASE = Path(__file__).resolve().parents[1]


def local_url(variable):
    raw = os.environ.get(variable)
    if not raw:
        if os.environ.get("ATELIER_REQUIRE_PG_TEST") == "1":
            pytest.fail(f"{variable} requerido en CI")
        pytest.skip(f"{variable} no configurado para PostgreSQL desechable")
    url = make_url(raw)
    assert url.host in {"127.0.0.1", "localhost", "::1"}, "Sólo PostgreSQL de prueba loopback"
    assert url.database.startswith("atelier_lab"), "Sólo DB desechable"
    return url.set(drivername="postgresql+psycopg")


def test_migrated_head_is_immutable_and_has_owner_only_permissions(monkeypatch):
    owner_url = local_url("MIGRATION_DATABASE_URL")
    runtime_url = local_url("ATELIER_TEST_DATABASE_URL")
    cfg = Config(str(BASE / "alembic.ini"))
    monkeypatch.setenv("ATELIER_MIGRATION_ENV", "local")
    expected_head = ScriptDirectory.from_config(cfg).get_current_head()
    # Head reaplicado no crea objetos duplicados ni recrea esquema.
    command.upgrade(cfg, "head")
    owner = create_engine(owner_url, hide_parameters=True)
    runtime = create_engine(runtime_url, hide_parameters=True)
    try:
        with owner.connect() as c:
            assert c.scalar(text("SELECT session_user")) == "migraciones"
            assert c.scalar(text("SELECT version_num FROM atelier.alembic_version")) == expected_head
        with pytest.raises(RuntimeError, match="Downgrade"):
            command.downgrade(cfg, "-1")
        with owner.connect() as c:
            assert c.scalar(text("SELECT version_num FROM atelier.alembic_version")) == expected_head
        with runtime.connect() as c:
            assert c.scalar(text("SELECT session_user")) == "app_runtime"
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.alembic_version', 'SELECT')")) is False
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.alembic_version', 'UPDATE')")) is False
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.preauth_nonces', 'DELETE')")) is False
            assert c.scalar(text("SELECT has_function_privilege(current_user, 'atelier.purge_expired_auth()', 'EXECUTE')")) is False
            # Agregados separados: no escritura directa, borrado ni alteración de bitácora.
            for privilege in ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE"):
                assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_security_counts', :p)"), {"p":privilege}) is False
                assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_security_tracking', :p)"), {"p":privilege}) is False
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_security_daily', 'SELECT')")) is True
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_security_daily', 'UPDATE')")) is False
            assert c.scalar(text("SELECT has_function_privilege(current_user, 'atelier.add_audit_security_counts(date,integer,integer,integer)', 'EXECUTE')")) is True
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_logs', 'UPDATE')")) is False
            assert c.scalar(text("SELECT has_table_privilege(current_user, 'atelier.audit_logs', 'DELETE')")) is False
        # No aceptar credenciales runtime como conexión de migración, ni fallback.
        monkeypatch.setenv("MIGRATION_DATABASE_URL", runtime_url.render_as_string(hide_password=False))
        with pytest.raises(RuntimeError, match="migraciones"):
            command.upgrade(cfg, "head")
        monkeypatch.delenv("MIGRATION_DATABASE_URL")
        with pytest.raises(RuntimeError, match="MIGRATION_DATABASE_URL requerido"):
            command.upgrade(cfg, "head")
    finally:
        owner.dispose()
        runtime.dispose()


def test_preauth_nonce_consume_once_and_reject_edit():
    runtime = create_engine(local_url("ATELIER_TEST_DATABASE_URL"), hide_parameters=True)
    digest = uuid4().hex + uuid4().hex
    try:
        with runtime.connect() as c:
            tx = c.begin()
            try:
                nonce_id = c.scalar(text("""
                    INSERT INTO atelier.preauth_nonces(nonce_digest,expires_at)
                    VALUES (:digest,now()+interval '10 minutes') RETURNING id
                """), {"digest": digest})
                consume = text("""
                    UPDATE atelier.preauth_nonces SET used_at=now()
                    WHERE nonce_digest=:digest AND used_at IS NULL AND expires_at>now()
                    RETURNING id
                """)
                assert c.scalar(consume, {"digest": digest}) == nonce_id
                assert c.scalar(consume, {"digest": digest}) is None
                with pytest.raises(DBAPIError), c.begin_nested():
                    c.execute(text("UPDATE atelier.preauth_nonces SET used_at=NULL WHERE id=:id"), {"id": nonce_id})
                with pytest.raises(DBAPIError), c.begin_nested():
                    c.execute(text("DELETE FROM atelier.preauth_nonces WHERE id=:id"), {"id": nonce_id})
                with pytest.raises(DBAPIError), c.begin_nested():
                    c.execute(text("INSERT INTO atelier.preauth_nonces(nonce_digest,expires_at) VALUES (:digest,now()+interval '11 minutes')"), {"digest": uuid4().hex + uuid4().hex})
            finally:
                tx.rollback()
    finally:
        runtime.dispose()


def test_reassignment_preserves_frozen_component_cost():
    """CAPA: alias de trigger OLD colisionaba (42703) durante reemplazo real."""
    from decimal import Decimal
    runtime = create_engine(local_url("ATELIER_TEST_DATABASE_URL"), hide_parameters=True)
    suffix = uuid4().hex[:10]
    try:
        with runtime.connect() as c:
            tx = c.begin()
            try:
                u = c.scalar(text("INSERT INTO atelier.users(username,password_hash,role) VALUES (:name,:hash,'empleado') RETURNING id"), {"name":f"replace_{suffix}", "hash":"$argon2id$fixture-no-login"})
                customer = c.scalar(text("INSERT INTO atelier.customers(name,phone) VALUES ('Synthetic customer','0000000000') RETURNING id"))
                model = c.scalar(text("INSERT INTO atelier.models(name,category) VALUES ('Synthetic model','Test') RETURNING id"))
                a = c.scalar(text("INSERT INTO atelier.units(model_id,sku,size) VALUES (:m,:sku,'M') RETURNING id"), {"m":model,"sku":f"A-{suffix.upper()}"})
                b = c.scalar(text("INSERT INTO atelier.units(model_id,sku,size) VALUES (:m,:sku,'M') RETURNING id"), {"m":model,"sku":f"B-{suffix.upper()}"})
                for unit, cost in ((a,Decimal('35.00')),(b,Decimal('100.00'))):
                    c.execute(text("INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost) VALUES (:unit,'Synthetic piece',1,'bueno',:cost)"), {"unit":unit,"cost":cost})
                tariff = c.scalar(text("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
                    VALUES (:m,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date-1,1,15,5,5,0,0,0,30,:u) RETURNING id"""), {"m":model,"u":u})
                ticket = c.scalar(text("""INSERT INTO atelier.tickets(customer_id,operator_id,pickup_date,due_date,status)
                    VALUES (:customer,:u,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+1,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+1,'reservado') RETURNING id"""), {"customer":customer,"u":u})
                stmt = text("""INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct,replaces_allocation_id)
                    SELECT id,:unit,:model,daterange(pickup_date,due_date+1,'[)'),'reservado',:tariff,15,30,0,:replaces FROM atelier.tickets WHERE id=:ticket RETURNING id""")
                old_id = c.scalar(stmt,{"unit":a,"model":model,"tariff":tariff,"ticket":ticket,"replaces":None})
                c.execute(text("UPDATE atelier.allocations SET status='cancelado' WHERE id=:id"), {"id":old_id})
                new_id = c.scalar(stmt,{"unit":b,"model":model,"tariff":tariff,"ticket":ticket,"replaces":old_id})
                assert c.scalar(text("SELECT replacement_cost FROM atelier.allocation_component_terms WHERE allocation_id=:id"), {"id":new_id}) == Decimal('35.00')
                assert c.scalar(text("SELECT unit_id FROM atelier.allocation_component_terms WHERE allocation_id=:id"), {"id":new_id}) == b
            finally:
                tx.rollback()
    finally:
        runtime.dispose()


def test_revocation_clock_after_transaction_start():
    """CAPA: sesión creada mientras una transacción de reset ya estaba abierta."""
    runtime = create_engine(local_url("ATELIER_TEST_DATABASE_URL"), hide_parameters=True)
    try:
        with runtime.begin() as c:
            u = c.scalar(text("INSERT INTO atelier.users(username,password_hash,role) VALUES (:name,:hash,'empleado') RETURNING id"), {"name":f"revoke_{uuid4().hex[:10]}", "hash":"$argon2id$fixture-no-login"})
        with runtime.begin() as resetting:
            before = resetting.scalar(text("SELECT now()"))
            with runtime.begin() as login:
                row = login.execute(text("""INSERT INTO atelier.sessions(user_id,token_hash,client,expires_at)
                    VALUES (:u,:digest,'android',now()+interval '8 hours') RETURNING id,created_at"""), {"u":u, "digest":uuid4().hex+uuid4().hex}).mappings().one()
                assert row['created_at'] > before
            assert resetting.scalar(text("SELECT atelier.revoke_user_sessions(:u)"), {"u":u}) == 1
            assert resetting.scalar(text("SELECT revoked_at >= created_at FROM atelier.sessions WHERE id=:id"), {"id":row['id']}) is True
    finally:
        runtime.dispose()


def test_login_retention_owner_bounded_skips_locked_and_preserves_recent():
    from app.admin_cli import purge_login_limits
    owner_url = local_url("MIGRATION_DATABASE_URL")
    runtime_url = local_url("ATELIER_TEST_DATABASE_URL")
    owner = create_engine(owner_url, hide_parameters=True)
    runtime = create_engine(runtime_url, hide_parameters=True)
    ids = {}
    try:
        with owner.begin() as c:
            for label, window_delta, lock_delta in (
                ("old1", "10 days", None), ("old2", "9 days", "8 days"),
                ("locked_row", "11 days", None), ("recent", "1 day", None),
                ("expired_recent", "10 days", "1 day"), ("active", "10 days", "-1 day"),
            ):
                ids[label] = c.scalar(text("""
                    INSERT INTO atelier.login_limits(scope,key_hash,attempts,window_start,locked_until)
                    VALUES ('account',:digest,5,now()-CAST(:window AS interval),
                        CASE WHEN CAST(:lock AS text) IS NULL THEN NULL ELSE now()-CAST(:lock AS interval) END)
                    RETURNING id
                """), {"digest":uuid4().hex+uuid4().hex,"window":window_delta,"lock":lock_delta})
        with runtime.begin() as c:
            assert c.scalar(text("SELECT has_function_privilege(current_user,'atelier.purge_stale_login_limits(integer)','EXECUTE')")) is False
            assert c.scalar(text("SELECT has_table_privilege(current_user,'atelier.login_limits','DELETE')")) is False
            with pytest.raises(DBAPIError), c.begin_nested():
                c.execute(text("SELECT atelier.purge_stale_login_limits(1)"))
            # Simula fila que está siendo utilizada por otro login; limpieza no espera ni la borra.
            c.execute(text("SELECT 1 FROM atelier.login_limits WHERE id=:id FOR UPDATE"), {"id":ids["locked_row"]})
            assert purge_login_limits(1, raw_url=owner_url.render_as_string(hide_password=False)) == 1
            with owner.connect() as check:
                assert check.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.login_limits WHERE id=:id)"), {"id":ids["locked_row"]})
        with owner.begin() as c:
            with pytest.raises(DBAPIError), c.begin_nested():
                c.execute(text("SELECT atelier.purge_stale_login_limits(1001)"))
            assert c.scalar(text("SELECT atelier.purge_stale_login_limits(1000)")) == 2
            for label in ("old1","old2","locked_row"):
                assert not c.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.login_limits WHERE id=:id)"), {"id":ids[label]})
            for label in ("recent","expired_recent","active"):
                assert c.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.login_limits WHERE id=:id)"), {"id":ids[label]})
            assert c.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.audit_logs WHERE action='admin.login_limits_purge' AND safe_details->>'deleted_count'='1')"))
    finally:
        owner.dispose()
        runtime.dispose()

def test_pilot_init_refuses_already_migrated_schema_before_upgrade():
    """Regresión contra PostgreSQL local real; nunca usar credenciales externas."""
    import importlib.util
    spec = importlib.util.spec_from_file_location("pilot_init_fixture", BASE.parent / "scripts/pilot-migrate.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = create_engine(local_url("MIGRATION_DATABASE_URL"), hide_parameters=True)
    try:
        with engine.connect() as conn:
            before = conn.scalar(text("SELECT version_num FROM atelier.alembic_version"))
            with pytest.raises(RuntimeError, match="INIT abortado antes de Alembic"):
                module.require_empty_schema(conn)
            assert conn.scalar(text("SELECT version_num FROM atelier.alembic_version")) == before
    finally:
        engine.dispose()
