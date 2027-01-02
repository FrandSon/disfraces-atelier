"""Alta/recovery real sobre DB de administración desechable aislada."""
import os
import secrets
from uuid import uuid4

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

from app.admin_cli import run_action, main
from app.security import key_digest, password_hasher


def fixture_url():
    value = os.getenv("ATELIER_TEST_ADMIN_URL")
    if not value:
        if os.getenv("ATELIER_REQUIRE_ADMIN_TEST") == "1":
            pytest.fail("ATELIER_TEST_ADMIN_URL obligatorio en CI")
        pytest.skip("DB CLI migrada separada no configurada")
    url = make_url(value)
    assert url.username == "migraciones" and url.host in {"127.0.0.1", "localhost", "::1"}
    assert url.database.startswith("atelier_lab_admin"), "Sólo base de administración efímera dedicada"
    return url, value


def test_admin_bootstrap_only_once_and_recover_invalidates_credentials():
    url, raw = fixture_url()
    engine = create_engine(url.set(drivername="postgresql+psycopg"), hide_parameters=True)
    admin = "admin_fixture_" + uuid4().hex[:12]
    employee = "staff_fixture_" + uuid4().hex[:12]
    first_pw, second_pw, secret = (secrets.token_urlsafe(32) for _ in range(3))
    try:
        # Este test se ejecuta una vez por DB dedicada, sin borrar datos de otros tests.
        with engine.connect() as c:
            assert not c.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.users)")), "DB CLI debe estar vacía"
        run_action("bootstrap", admin, first_pw, raw_url=raw)
        with pytest.raises(RuntimeError, match="Ya existen cuentas"):
            run_action("bootstrap", "other_fixture", second_pw, raw_url=raw)
        with engine.begin() as c:
            a = c.execute(text("""SELECT id,password_hash,role,active,must_reset,version
                FROM atelier.users WHERE username=:u"""), {"u": admin}).mappings().one()
            assert a["role"] == "administrador" and a["active"] and not a["must_reset"]
            assert password_hasher().verify(a["password_hash"], first_pw)
            c.execute(text("INSERT INTO atelier.users(username,password_hash,role) VALUES (:u,:p,'empleado')"),
                      {"u": employee, "p": password_hasher().hash(secrets.token_urlsafe(32))})
            session = c.scalar(text("""INSERT INTO atelier.sessions(user_id,token_hash,client,expires_at)
                VALUES (:id,:d,'android',now()+interval '8 hours') RETURNING id"""),
                {"id":a["id"], "d":uuid4().hex + uuid4().hex})
            c.execute(text("""INSERT INTO atelier.reset_tokens(user_id,digest,expires_at)
                VALUES (:id,:d,now()+interval '10 minutes')"""),
                {"id":a["id"], "d":uuid4().hex + uuid4().hex})
            c.execute(text("""INSERT INTO atelier.reauth_tokens(session_id,digest,expires_at,purpose)
                VALUES (:id,:d,now()+interval '5 minutes','createTariff')"""),
                {"id":session, "d":uuid4().hex + uuid4().hex})
            key = key_digest(secret, "account", admin)
            c.execute(text("""INSERT INTO atelier.login_limits(scope,key_hash,attempts,locked_until)
                VALUES ('account',:key,5,now()+interval '15 min')"""), {"key":key})
            c.execute(text("UPDATE atelier.users SET active=false,version=version+1 WHERE id=:id"), {"id":a["id"]})
        with pytest.raises(RuntimeError, match="no eleva roles"):
            run_action("recover", employee, second_pw, raw_url=raw, auth_secret=secret)
        run_action("recover", admin, second_pw, raw_url=raw, auth_secret=secret)
        with engine.connect() as c:
            final = c.execute(text("SELECT id,password_hash,active,must_reset,role,version FROM atelier.users WHERE username=:u"), {"u":admin}).mappings().one()
            assert final["active"] and not final["must_reset"] and final["role"]=="administrador"
            assert final["version"] == a["version"] + 2
            assert password_hasher().verify(final["password_hash"], second_pw)
            assert c.scalar(text("SELECT revoked_at IS NOT NULL FROM atelier.sessions WHERE id=:id"), {"id":session})
            assert c.scalar(text("SELECT bool_and(used_at IS NOT NULL) FROM atelier.reset_tokens WHERE user_id=:id"), {"id":a["id"]})
            assert c.scalar(text("SELECT bool_and(used_at IS NOT NULL) FROM atelier.reauth_tokens WHERE session_id=:id"), {"id":session})
            assert c.scalar(text("SELECT attempts=0 AND locked_until IS NULL FROM atelier.login_limits WHERE scope='account' AND key_hash=:key"), {"key":key})
            actions = c.execute(text("SELECT action,safe_details FROM atelier.audit_logs WHERE entity_id=:id ORDER BY occurred_at"), {"id":a["id"]}).all()
            assert [x.action for x in actions] == ["admin.bootstrap","admin.recover"]
            assert actions[0].safe_details == {"source":"admin_cli","reason_code":"first_admin"}
            assert actions[1].safe_details == {"source":"admin_cli","reason_code":"lockout_recovery"}
    finally:
        engine.dispose()


def test_cli_rejects_noninteractive_input(monkeypatch):
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)
    assert main(["bootstrap", "--username", "admin_fixture"]) == 2
