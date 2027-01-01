"""Contrato HTTP para autenticación. Usa BD desechable real, nunca mock SQL."""
import asyncio
from uuid import UUID

import httpx

from app.main import create_app
from app.settings import Settings


def test_auth_fails_closed_without_configuration():
    async def exercise():
        app = create_app(Settings())
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                         base_url="https://atelier.test") as client:
                r = await client.post("/api/v1/auth/android/login",
                                      json={"username":"operador.demo","password":"Clave sintética"})
                assert r.status_code == 503
                assert r.json()["code"] == "unavailable"
                assert UUID(r.json()["request_id"]).version == 4
    asyncio.run(exercise())

from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
import os
import secrets
from urllib.parse import parse_qs, urlsplit

import pytest
from sqlalchemy import text

from app.security import digest, password_hasher, token

ORIGIN = "https://atelier.test"
PASSWORD = "La luna de Atelier prueba 2027"
NEW_PASSWORD = "Una obra nueva de prueba 2027"


def settings_real():
    url = os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST") == "1":
            pytest.fail("Falta PostgreSQL real desechable para auth.")
        pytest.skip("Requiere PostgreSQL local desechable.")
    parsed = urlsplit(url)
    assert parsed.hostname in {"localhost", "127.0.0.1", "::1"}
    assert parsed.path.startswith("/atelier_")
    assert set(parse_qs(parsed.query)) <= {"sslmode"}
    return Settings(database_url=url,auth_secret=secrets.token_urlsafe(48),app_origin=ORIGIN)


@asynccontextmanager
async def client_for(app,ip="127.0.0.21"):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app,client=(ip,1234)),base_url=ORIGIN
    ) as client:
        yield client


async def seed(app,role="empleado",*,must_reset=False):
    username="auth-"+secrets.token_hex(8)
    async with app.state.database.engine.begin() as conn:
        uid=(await conn.execute(text("""INSERT INTO atelier.users(username,password_hash,role,must_reset)
            VALUES (:u,:p,CAST(:r AS atelier.user_role),:m) RETURNING id"""),
            {"u":username,"p":password_hasher().hash(PASSWORD),"r":role,"m":must_reset})).scalar_one()
    return username,uid


def payload(username,password=PASSWORD):
    return {"username":username,"password":password}


def auth_header(raw):
    return {"Authorization":f"Bearer {raw}"}


async def login(client,username,password=PASSWORD):
    r=await client.post("/api/v1/auth/android/login",json=payload(username,password))
    assert r.status_code==200, r.text
    assert r.json()["token_type"]=="Bearer"
    assert r.json()["expires_at"].endswith("Z")
    assert "set-cookie" not in r.headers
    assert len(r.json()["access_token"])==43
    return r.json()["access_token"]


async def reauth(client,raw,purpose,password=PASSWORD):
    r=await client.post("/api/v1/auth/reauthenticate",json={"current_password":password,"purpose":purpose},
                        headers=auth_header(raw))
    assert r.status_code==200,r.text
    return {**auth_header(raw),"X-Reauth-Token":r.json()["reauth_token"]}


def test_web_csrf_preauth_single_use_and_transport_separation():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.22") as web:
                csrf=await web.get("/api/v1/auth/csrf",headers={"Sec-Fetch-Site":"same-origin"})
                assert csrf.status_code==200,csrf.text
                pre=web.cookies["__Host-atelier_pre_auth"]
                assert "HttpOnly" in csrf.headers["set-cookie"] and "Secure" in csrf.headers["set-cookie"]
                assert "SameSite=strict" in csrf.headers["set-cookie"]
                head={"Origin":ORIGIN,"X-CSRF-Token":csrf.json()["csrf"]}
                assert (await web.post("/api/v1/auth/login",json=payload(name))).status_code==403
                assert (await web.post("/api/v1/auth/login",json=payload(name),
                                      headers={**head,"Origin":"https://external.invalid"})).status_code==403
                r=await web.post("/api/v1/auth/login",json=payload(name),headers=head)
                assert r.status_code==200,r.text
                assert "access_token" not in r.json() and "token_type" not in r.json()
                assert "__Host-atelier_pre_auth" not in web.cookies
                raw_cookie=web.cookies["__Host-atelier_session"]
                assert len(raw_cookie)==43
                cookies=r.headers.get_list("set-cookie")
                assert any("__Host-atelier_session=" in h and "HttpOnly" in h and
                           "Secure" in h and "Path=/" in h and "Domain=" not in h for h in cookies)
                assert (await web.get("/api/v1/auth/me")).json()["username"]==name
                assert (await web.post("/api/v1/auth/logout",headers={"Origin":ORIGIN})).status_code==403
                async with client_for(app,"127.0.0.23") as replay:
                    replay.cookies.set("__Host-atelier_pre_auth",pre,domain="atelier.test",path="/")
                    assert (await replay.post("/api/v1/auth/login",json=payload(name),headers=head)).status_code==403
                async with client_for(app,"127.0.0.23") as native:
                    assert (await native.get("/api/v1/auth/me",headers=auth_header(raw_cookie))).status_code==401
                    native_token=await login(native,name)
                    assert (await native.get("/api/v1/auth/me",headers={**auth_header(native_token),"Origin":ORIGIN})).status_code==403
                    assert (await native.get("/api/v1/auth/me",headers={**auth_header(native_token),"Cookie":"x=y"})).status_code==403
                    assert (await native.get("/api/v1/auth/me",headers={"Cookie":f"__Host-atelier_session={native_token}"})).status_code==401
                rotated=await web.get("/api/v1/auth/csrf")
                assert rotated.status_code==200,rotated.text
                assert (await web.post("/api/v1/auth/logout",headers={"Origin":ORIGIN,"X-CSRF-Token":r.json()["csrf"]})).status_code==403
                end=await web.post("/api/v1/auth/logout",headers={"Origin":ORIGIN,"X-CSRF-Token":rotated.json()["csrf"]})
                assert end.status_code==204 and not end.content
                assert "__Host-atelier_session" not in web.cookies
                async with client_for(app) as stale:
                    assert (await stale.get("/api/v1/auth/me",headers={"Cookie":f"__Host-atelier_session={raw_cookie}"})).status_code==401
    asyncio.run(exercise())


def test_native_password_change_revokes_all_and_must_reset_is_restricted():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,uid=await seed(app,"administrador",must_reset=True)
            async with client_for(app,"127.0.0.24") as client:
                first=await login(client,name)
                second=await login(client,name)
                h=auth_header(first)
                assert (await client.get("/api/v1/auth/me",headers=h)).json()["must_reset"] is True
                denied=await client.get("/api/v1/users",headers=h)
                assert denied.status_code==403
                async with app.state.database.engine.begin() as conn:
                    row=(await conn.execute(text("SELECT token_hash FROM atelier.sessions WHERE user_id=:id"),{"id":uid})).scalars().all()
                    assert digest(first) in row and first not in row
                changed=await client.post("/api/v1/auth/password",headers=h,
                    json={"current_password":PASSWORD,"new_password":NEW_PASSWORD})
                assert changed.status_code==204,changed.text
                for raw in [first,second]:
                    assert (await client.get("/api/v1/auth/me",headers=auth_header(raw))).status_code==401
                assert (await client.post("/api/v1/auth/android/login",json=payload(name))).status_code==401
                latest=await login(client,name,NEW_PASSWORD)
                assert (await client.get("/api/v1/auth/me",headers=auth_header(latest))).json()["must_reset"] is False
    asyncio.run(exercise())


def test_absolute_idle_session_expiry_and_revoked():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            _,uid=await seed(app)
            now=datetime.now(timezone.utc)
            tokens=[]
            async with app.state.database.engine.begin() as conn:
                for created,last,expiry,revoked in [
                    (now-timedelta(hours=9),now-timedelta(hours=2),now-timedelta(hours=1),None),
                    (now-timedelta(hours=1),now-timedelta(minutes=31),now+timedelta(hours=1),None),
                    (now-timedelta(minutes=1),now-timedelta(minutes=1),now+timedelta(hours=1),now),
                ]:
                    raw=token();tokens.append(raw)
                    await conn.execute(text("""INSERT INTO atelier.sessions
                        (user_id,token_hash,client,created_at,last_seen,expires_at,revoked_at)
                        VALUES (:u,:t,'android',:c,:last,:e,:r)"""),
                        {"u":uid,"t":digest(raw),"c":created,"last":last,"e":expiry,"r":revoked})
            async with client_for(app) as client:
                for raw in tokens:
                    assert (await client.get("/api/v1/auth/me",headers=auth_header(raw))).status_code==401
    asyncio.run(exercise())


def test_persistent_throttle_unknown_equivalence_and_admin_unlock_keeps_ip_limit():
    async def exercise():
        config=settings_real()
        app=create_app(config)
        async with app.router.lifespan_context(app):
            name,uid=await seed(app)
            admin,_=await seed(app,"administrador")
            async with client_for(app,"127.0.0.25") as client:
                for i in range(5):
                    r=await client.post("/api/v1/auth/android/login",json=payload(name,"Clave equivocada"))
                    assert r.status_code==(401 if i<4 else 429),r.text
                assert int(r.headers["retry-after"])>0
            async with client_for(app,"127.0.0.26") as unknown:
                name_unknown="unknown-"+secrets.token_hex(6)
                for i in range(5):
                    r=await unknown.post("/api/v1/auth/android/login",json=payload(name_unknown,"Clave equivocada"))
                    assert r.status_code==(401 if i<4 else 429),r.text
        app2=create_app(config)
        async with app2.router.lifespan_context(app2):
            async with client_for(app2,"127.0.0.27") as operator:
                assert (await operator.post("/api/v1/auth/android/login",json=payload(name))).status_code==429
            async with client_for(app2,"127.0.0.28") as client:
                raw=await login(client,admin)
                header=await reauth(client,raw,"unlockUser")
                unlock=await client.post(f"/api/v1/users/{uid}/unlock",headers=header,json={"reason":"Verificación del laboratorio"})
                assert unlock.status_code==204,unlock.text
            async with client_for(app2,"127.0.0.25") as original:
                assert (await original.post("/api/v1/auth/android/login",json=payload(name))).status_code==429
            async with client_for(app2,"127.0.0.29") as cleared:
                raw=await login(cleared,name)
                assert (await cleared.get("/api/v1/users",headers=auth_header(raw))).status_code==403
        # Audit view is intentionally limited, logs include safe event names.
        async with app2.state.database.engine.begin() as conn:
            actions=(await conn.execute(text("""SELECT action FROM atelier.audit_summary
                WHERE actor_id=:u"""),{"u":uid})).scalars().all()
            assert "auth.login_locked" in actions
    asyncio.run(exercise())


def test_admin_activation_reauth_purpose_one_use_version_and_revocation():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            admin,admin_id=await seed(app,"administrador")
            async with client_for(app,"127.0.0.30") as client:
                raw=await login(client,admin)
                header=await reauth(client,raw,"createUser")
                other="new-"+secrets.token_hex(8)
                # A token minted for createUser cannot mutate another purpose.
                rejected=await client.patch(f"/api/v1/users/{admin_id}",json={"version":1,"active":False},headers=header)
                assert rejected.status_code==403,rejected.text
                create=await client.post("/api/v1/users",json={"username":other,"role":"empleado"},headers=header)
                assert create.status_code==201,create.text
                user_id=create.json()["id"]
                activation=create.json()["activation_token"]
                assert (await client.post("/api/v1/users",json={"username":"replay-"+secrets.token_hex(4),"role":"empleado"},headers=header)).status_code==403
                lst=await client.get("/api/v1/users?limit=1",headers=auth_header(raw))
                assert lst.status_code==200,lst.text
                assert len(lst.json()["items"])<=1
                if lst.json()["next_cursor"]:
                    nxt=await client.get("/api/v1/users",params={"limit":1,"cursor":lst.json()["next_cursor"]},headers=auth_header(raw))
                    assert nxt.status_code==200 and nxt.json()["items"]!=lst.json()["items"]
                async with client_for(app,"127.0.0.31") as employee:
                    assert (await employee.post("/api/v1/auth/android/reset",json={"token":activation,"new_password":"password123456"})).status_code==422
                    assert (await employee.post("/api/v1/auth/android/reset",json={"token":activation,"new_password":NEW_PASSWORD})).status_code==204
                    assert (await employee.post("/api/v1/auth/android/reset",json={"token":activation,"new_password":NEW_PASSWORD})).status_code==401
                    emp=await login(employee,other,NEW_PASSWORD)
                    assert (await employee.get("/api/v1/users",headers=auth_header(emp))).status_code==403
                    update_header=await reauth(client,raw,"updateUser")
                    # Activation increments version from 1 to 2.
                    stale=await client.patch(f"/api/v1/users/{user_id}",json={"version":1,"active":False},headers=update_header)
                    assert stale.status_code==409,stale.text
                    updated=await client.patch(f"/api/v1/users/{user_id}",json={"version":2,"active":False},headers=update_header)
                    assert updated.status_code==200,updated.text
                    assert updated.json()["active"] is False
                    assert (await employee.get("/api/v1/auth/me",headers=auth_header(emp))).status_code==401
                self_header=await reauth(client,raw,"updateUser")
                assert (await client.patch(f"/api/v1/users/{admin_id}",json={"version":1,"role":"empleado"},headers=self_header)).status_code==403
    asyncio.run(exercise())


def test_admin_recovery_revokes_existing_sessions_and_old_secret():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,uid=await seed(app)
            admin,_=await seed(app,"administrador")
            async with client_for(app,"127.0.0.32") as operator, client_for(app,"127.0.0.33") as employee:
                raw=await login(operator,admin)
                old=await login(employee,name)
                header=await reauth(operator,raw,"resetUser")
                reset=await operator.post(f"/api/v1/users/{uid}/reset",headers=header,json={"reason":"Recuperación de laboratorio"})
                assert reset.status_code==200,reset.text
                assert (await employee.get("/api/v1/auth/me",headers=auth_header(old))).status_code==401
                assert (await employee.post("/api/v1/auth/android/login",json=payload(name))).status_code==401
                # Recover using web preauth; token itself is never in URL or cookie.
                csrf=await employee.get("/api/v1/auth/csrf")
                assert csrf.status_code==200,csrf.text
                recovered=await employee.post("/api/v1/auth/reset",headers={"Origin":ORIGIN,"X-CSRF-Token":csrf.json()["csrf"]},
                    json={"token":reset.json()["reset_token"],"new_password":NEW_PASSWORD})
                assert recovered.status_code==204,recovered.text
                assert "__Host-atelier_pre_auth" not in employee.cookies
                new=await login(employee,name,NEW_PASSWORD)
                assert (await employee.get("/api/v1/auth/me",headers=auth_header(new))).status_code==200
    asyncio.run(exercise())


def test_concurrent_same_session_touches_are_monotonic():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.34") as client:
                raw=await login(client,name)
                responses=await asyncio.gather(*[
                    client.get("/api/v1/auth/me",headers=auth_header(raw)) for _ in range(8)
                ])
                assert [r.status_code for r in responses]==[200]*8, [r.text for r in responses]
    asyncio.run(exercise())


def test_password_policy_common_list_and_exact_username():
    from app.security import common_password_hashes, password_policy
    assert len(common_password_hashes())==3798
    assert not password_policy("operador.demo","abc123456789")  # corpus MIT; no lista inicial
    assert not password_policy("operador.demo","OPERADOR.DEMO")  # igualdad casefold
    assert not password_policy("operador.demo","xxxxxx")
    assert password_policy("operador.demo","Operador.demo en la luna!")  # no prohibición por subcadena
    assert password_policy("operador.demo"," espacio con unicode á ")


def test_locked_ip_does_not_allocate_unbounded_unknown_account_rows():
    from app.security import key_digest
    async def exercise():
        cfg=settings_real()
        app=create_app(cfg)
        names=["unknown-"+secrets.token_hex(8) for _ in range(30)]
        async with app.router.lifespan_context(app):
            async with client_for(app,"127.0.0.35") as client:
                for i,name in enumerate(names):
                    r=await client.post("/api/v1/auth/android/login",json=payload(name,"Clave ficticia incorrecta"))
                    assert r.status_code==(401 if i<4 else 429),r.text
            async with app.state.database.engine.begin() as conn:
                keys=[key_digest(cfg.auth_secret,"account",name) for name in names]
                count=(await conn.execute(text("""SELECT count(*) FROM atelier.login_limits
                    WHERE scope='account' AND key_hash::text=ANY(CAST(:keys AS text[]))"""),
                    {"keys":keys})).scalar_one()
                assert count==5
    asyncio.run(exercise())


def test_anonymous_audit_budget_coalesces_without_per_origin_state():
    from app.auth import AnonymousAuditBudget
    now=[1000.0]
    budget=AnonymousAuditBudget(clock=lambda:now[0])
    assert [budget.reserve() for _ in range(20)]==[0]*20
    assert [budget.reserve() for _ in range(7)]==[None]*7
    now[0]+=600
    assert budget.reserve()==7
    assert budget.reserve()==0


def test_anonymous_denial_budget_preserves_successful_authenticated_events():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            denied_ids=[]
            async with client_for(app,"127.0.0.36") as client:
                for _ in range(30):
                    r=await client.get("/api/v1/auth/csrf",headers={"Origin":"https://external.invalid"})
                    assert r.status_code==403,r.text
                    denied_ids.append(UUID(r.headers["x-request-id"]))
                login_response=await client.post("/api/v1/auth/android/login",json=payload(name))
                assert login_response.status_code==200
                raw=login_response.json()["access_token"]
                success_id=UUID(login_response.headers["x-request-id"])
                logout=await client.post("/api/v1/auth/logout",headers=auth_header(raw))
                assert logout.status_code==204
                logout_id=UUID(logout.headers["x-request-id"])
            async with app.state.database.engine.begin() as conn:
                count=(await conn.execute(text("""SELECT count(*) FROM atelier.audit_summary
                    WHERE request_id=ANY(CAST(:ids AS uuid[]))"""),{"ids":denied_ids})).scalar_one()
                assert count==20
                success=(await conn.execute(text("""SELECT count(*) FROM atelier.audit_summary
                    WHERE request_id=ANY(CAST(:ids AS uuid[])) AND result='success'"""),
                    {"ids":[success_id,logout_id]})).scalar_one()
                assert success==2
    asyncio.run(exercise())


def test_web_cross_tab_csrf_invalid_is_recoverable_but_origin_generic():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.37") as first, client_for(app,"127.0.0.37") as second:
                csrf=await first.get("/api/v1/auth/csrf")
                log=await first.post("/api/v1/auth/login",json=payload(name),headers={
                    "Origin":ORIGIN,"X-CSRF-Token":csrf.json()["csrf"]})
                assert log.status_code==200,log.text
                old=log.json()["csrf"]
                second.cookies.set("__Host-atelier_session",first.cookies["__Host-atelier_session"],
                                   domain="atelier.test",path="/")
                fresh=await second.get("/api/v1/auth/csrf")
                assert fresh.status_code==200,fresh.text
                assert fresh.json()["csrf"]!=old
                stale=await first.post("/api/v1/auth/logout",headers={"Origin":ORIGIN,"X-CSRF-Token":old})
                assert stale.status_code==403 and stale.json()["code"]=="csrf_invalid",stale.text
                assert (await first.get("/api/v1/auth/me")).status_code==200
                cross=await first.post("/api/v1/auth/logout",headers={
                    "Origin":"https://external.invalid","X-CSRF-Token":fresh.json()["csrf"]})
                assert cross.status_code==403 and cross.json()["code"]=="forbidden",cross.text
                rotated=await first.get("/api/v1/auth/csrf")
                final=await first.post("/api/v1/auth/logout",headers={"Origin":ORIGIN,"X-CSRF-Token":rotated.json()["csrf"]})
                assert final.status_code==204
    asyncio.run(exercise())


def test_web_tab_context_rejects_new_cookie_before_read_or_csrf_rotation():
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            first,_=await seed(app)
            second,_=await seed(app)
            async with client_for(app,"127.0.0.71") as web:
                async def login_web(name):
                    csrf=(await web.get("/api/v1/auth/csrf")).json()["csrf"]
                    response=await web.post("/api/v1/auth/login",json=payload(name),
                                            headers={"Origin":ORIGIN,"X-CSRF-Token":csrf})
                    assert response.status_code==200,response.text
                    return response
                a=await login_web(first)
                context=a.headers["x-atelier-session-context"]
                signed={"Origin":ORIGIN,"X-CSRF-Token":a.json()["csrf"],"X-Atelier-Session-Context":context}
                assert (await web.post("/api/v1/auth/logout",headers=signed)).status_code==204
                b=await login_web(second)
                assert b.headers["x-atelier-session-context"]!=context
                assert (await web.get("/api/v1/auth/me",headers=signed)).json()["code"]=="session_changed"
                stale=await web.get("/api/v1/auth/csrf",headers=signed)
                assert stale.status_code==401 and stale.json()["code"]=="session_changed"
                assert not stale.headers.get_list("set-cookie")
                stale=await web.post("/api/v1/auth/logout",headers={**signed,"X-CSRF-Token":b.json()["csrf"]})
                assert stale.status_code==401 and stale.json()["code"]=="session_changed"
                assert (await web.get("/api/v1/auth/me")).json()["username"]==second
    asyncio.run(exercise())


@pytest.mark.parametrize('channel',['web','android'])
def test_mistyped_authenticated_proof_preserves_session_and_rejects_mutation(channel):
    async def exercise():
        app=create_app(settings_real())
        async with app.router.lifespan_context(app):
            name,_=await seed(app,'administrador')
            async with client_for(app,'127.0.0.40') as client:
                if channel=='web':
                    csrf=await client.get('/api/v1/auth/csrf')
                    signed=await client.post('/api/v1/auth/login',json=payload(name),headers={'Origin':ORIGIN,'X-CSRF-Token':csrf.json()['csrf']})
                    assert signed.status_code==200
                    auth={'Origin':ORIGIN,'X-CSRF-Token':signed.json()['csrf'],'X-Atelier-Session-Context':signed.headers['x-atelier-session-context']}
                else:
                    auth=auth_header(await login(client,name))
                bad=await client.post('/api/v1/auth/password',headers=auth,json={'current_password':'Prueba incorrecta','new_password':NEW_PASSWORD})
                assert bad.status_code==403 and bad.json()['code']=='proof_failed'
                assert (await client.get('/api/v1/auth/me',headers=auth)).status_code==200
                failed=await client.post('/api/v1/auth/reauthenticate',headers=auth,json={'current_password':'Prueba incorrecta','purpose':'createUser'})
                assert failed.status_code==403 and failed.json()['code']=='proof_failed'
                assert 'reauth_token' not in failed.json()
                denied=await client.post('/api/v1/users',headers=auth,json={'username':'test-'+secrets.token_hex(8),'role':'empleado'})
                assert denied.status_code==403 and denied.json()['code']=='reauthentication_required'
                valid=await client.post('/api/v1/auth/reauthenticate',headers=auth,json={'current_password':PASSWORD,'purpose':'createUser'})
                assert valid.status_code==200
                assert (await client.post('/api/v1/auth/logout',headers=auth)).status_code==204
                invalid=await client.post('/api/v1/auth/reauthenticate',headers=auth,json={'current_password':PASSWORD,'purpose':'createUser'})
                assert invalid.status_code==401 and invalid.json()['code']=='unauthenticated'
    asyncio.run(exercise())


def test_preauth_new_nonce_budget_is_real_and_reuse_does_not_charge():
    async def exercise():
        app = create_app(settings_real())
        async with app.router.lifespan_context(app):
            async with client_for(app, "127.0.0.72") as web:
                headers = {"Sec-Fetch-Site": "same-origin"}
                first = await web.get("/api/v1/auth/csrf", headers=headers)
                assert first.status_code == 200
                # Repeated response from the same unused cookie is not a new nonce.
                for _ in range(3):
                    assert (await web.get("/api/v1/auth/csrf", headers=headers)).status_code == 200
                for _ in range(38):
                    web.cookies.clear()
                    assert (await web.get("/api/v1/auth/csrf", headers=headers)).status_code == 200
                web.cookies.clear()
                denied = await web.get("/api/v1/auth/csrf", headers=headers)
                assert denied.status_code == 429
                assert denied.json()["code"] == "rate_limited"
                assert 0 < int(denied.headers["Retry-After"]) <= 600
            async with client_for(app, "127.0.0.73") as independent:
                assert (await independent.get("/api/v1/auth/csrf", headers=headers)).status_code == 200
    asyncio.run(exercise())
