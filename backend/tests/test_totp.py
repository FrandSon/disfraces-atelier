"""Frontera HTTP de TOTP; ejecuta contra PostgreSQL real desechable."""
import asyncio
from dataclasses import replace
import secrets

import pyotp

from app.main import create_app
from test_auth import settings_real, client_for, seed, login, auth_header, PASSWORD, payload


def mfa_config(*, required=False):
    return replace(settings_real(), mfa_key=secrets.token_urlsafe(32), mfa_require_admin=required)


def test_totp_enrollment_returns_local_provisioning_and_recovery_codes():
    async def exercise():
        app = create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name, _ = await seed(app)
            async with client_for(app, "127.0.0.71") as client:
                access = await login(client, name)
                h = auth_header(access)
                status = await client.get("/api/v1/auth/mfa", headers=h)
                assert status.status_code == 200
                assert status.json() == {"available": True, "enabled": False, "required": False,
                                         "remaining_recovery_codes": 0}
                start = await client.post("/api/v1/auth/mfa/enroll", headers=h,
                    json={"current_password": PASSWORD})
                assert start.status_code == 200
                assert start.headers["Cache-Control"] == "no-store"
                config = start.json()
                factor = pyotp.parse_uri(config["otpauth_uri"])
                assert isinstance(factor, pyotp.TOTP)
                assert factor.secret == config["secret"]
                assert factor.interval == 30 and factor.digits == 6
                done = await client.post("/api/v1/auth/mfa/confirm", headers=h,
                    json={"code": factor.now()})
                assert done.status_code == 200
                codes = done.json()["recovery_codes"]
                assert len(codes) == len(set(codes)) == 8
                assert all(len(code.replace("-", "")) == 32 for code in codes)
                assert (await client.get("/api/v1/auth/me", headers=h)).json()["mfa_enabled"] is True
                assert (await client.get("/api/v1/auth/mfa", headers=h)).json()["remaining_recovery_codes"] == 8
    asyncio.run(exercise())


async def enroll(app, client, name, *, code_at=None):
    import time
    access = await login(client, name)
    h = auth_header(access)
    start = await client.post("/api/v1/auth/mfa/enroll", headers=h,
                             json={"current_password": PASSWORD})
    assert start.status_code == 200
    factor = pyotp.parse_uri(start.json()["otpauth_uri"])
    # Usar paso anterior en pruebas de replay/login inmediata, sin dormir.
    confirmed = await client.post("/api/v1/auth/mfa/confirm", headers=h,
        json={"code": factor.at(time.time()-30 if code_at is None else code_at)})
    assert confirmed.status_code == 200
    return access, factor, confirmed.json()["recovery_codes"]


async def challenge(client, name, password=PASSWORD):
    response = await client.post("/api/v1/auth/android/login", json=payload(name,password))
    assert response.status_code == 202
    assert response.json()["mfa_required"] is True
    assert "access_token" not in response.json()
    assert "user_id" not in response.json() and "set-cookie" not in response.headers
    assert response.headers["Cache-Control"] == "no-store"
    return response.json()["challenge"]


async def verify(client, value, code):
    return await client.post("/api/v1/auth/android/login/verify",json={"challenge":value,"code":code})


def test_native_challenge_and_totp_are_single_use_and_concurrent():
    async def exercise():
        app=create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.72") as client:
                stale=await login(client,name)
                _,factor,codes=await enroll(app,client,name)
                assert (await client.get("/api/v1/auth/me",headers=auth_header(stale))).status_code==401
                value=await challenge(client,name)
                assert (await client.get("/api/v1/auth/me",headers=auth_header(value))).status_code==401
                code=factor.now()
                async with client_for(app,"127.0.0.73") as second:
                    one,two=await asyncio.gather(verify(client,value,code),verify(second,value,code))
                assert sorted([one.status_code,two.status_code])==[200,401]
                success=one if one.status_code==200 else two
                assert success.json()["mfa_enabled"] is True
                assert (await client.get("/api/v1/auth/me",headers=auth_header(success.json()["access_token"]))).status_code==200
                # Nuevo reto, mismo paso TOTP ya consumido, no se concede otra sesión.
                next_value=await challenge(client,name)
                assert (await verify(client,next_value,code)).status_code==401
                # Recuperación es alternativa al OTP, no a contraseña.
                via_code=await verify(client,next_value,codes[0])
                assert via_code.status_code==200
                again=await challenge(client,name)
                assert (await verify(client,again,codes[0])).status_code==401
                h=auth_header(via_code.json()["access_token"])
                assert (await client.get("/api/v1/auth/mfa",headers=h)).json()["remaining_recovery_codes"]==7
    asyncio.run(exercise())


def test_web_challenge_bound_to_preauth_and_csrf_and_native_transport():
    from test_auth import ORIGIN
    async def exercise():
        app=create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.74") as a:
                _,factor,codes=await enroll(app,a,name)
            async with client_for(app,"127.0.0.75") as web, client_for(app,"127.0.0.76") as b:
                csrf=(await web.get("/api/v1/auth/csrf")).json()["csrf"]
                h={"Origin":ORIGIN,"X-CSRF-Token":csrf}
                first=await web.post("/api/v1/auth/login",json=payload(name),headers=h)
                assert first.status_code==202 and "set-cookie" not in first.headers
                assert "X-Atelier-Session-Context" not in first.headers
                data={"challenge":first.json()["challenge"],"code":codes[0]}
                assert (await web.get("/api/v1/auth/me")).status_code==401
                assert (await web.post("/api/v1/auth/login/verify",json=data)).status_code==403
                other=(await b.get("/api/v1/auth/csrf")).json()["csrf"]
                assert (await b.post("/api/v1/auth/login/verify",json=data,headers={"Origin":ORIGIN,"X-CSRF-Token":other})).status_code==401
                async with client_for(app,"127.0.0.77") as native:
                    assert (await verify(native,data["challenge"],codes[0])).status_code==401
                final=await web.post("/api/v1/auth/login/verify",json=data,headers=h)
                assert final.status_code==200 and "access_token" not in final.json()
                assert "X-Atelier-Session-Context" in final.headers
                assert "__Host-atelier_session" in web.cookies
                assert "__Host-atelier_pre_auth" not in web.cookies
                assert (await web.get("/api/v1/auth/me")).json()["mfa_enabled"] is True
    asyncio.run(exercise())


def test_enrollment_session_binding_confirm_wrong_code_and_legacy_stepup_invalidated():
    async def exercise():
        app=create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.78") as a, client_for(app,"127.0.0.79") as b:
                first=auth_header(await login(a,name))
                second=auth_header(await login(b,name))
                configure=await a.post("/api/v1/auth/mfa/enroll",headers=first,json={"current_password":PASSWORD})
                assert configure.status_code==200
                factor=pyotp.parse_uri(configure.json()["otpauth_uri"])
                assert (await b.post("/api/v1/auth/mfa/confirm",headers=second,json={"code":factor.now()})).status_code==409
                assert (await a.post("/api/v1/auth/mfa/confirm",headers=first,json={"code":"not-a-code"})).status_code==403
                assert (await a.get("/api/v1/auth/mfa",headers=first)).json()["enabled"] is False
                stale=await a.post("/api/v1/auth/reauthenticate",headers=first,
                    json={"current_password":PASSWORD,"purpose":"updateModel"})
                assert stale.status_code==200
                valid=await a.post("/api/v1/auth/mfa/confirm",headers=first,json={"code":factor.now()})
                assert valid.status_code==200
                assert (await b.get("/api/v1/auth/me",headers=second)).status_code==401
                # Reauth sin factor no genera nuevo token.
                denied=await a.post("/api/v1/auth/reauthenticate",headers=first,
                    json={"current_password":PASSWORD,"purpose":"updateModel"})
                assert denied.status_code==403 and denied.json()["code"]=="mfa_required"
                # Token previo queda consumido (la ruta de negocio usa consume_reauth).
                from sqlalchemy import text
                from app.security import digest
                async with app.state.database.engine.connect() as conn:
                    assert (await conn.scalar(text("SELECT used_at IS NOT NULL FROM atelier.reauth_tokens WHERE digest=:d"),
                        {"d":digest(stale.json()["reauth_token"])})) is True
    asyncio.run(exercise())


def test_admin_enforcement_staged_without_password_bypass_and_employee_optional():
    async def exercise():
        config=mfa_config(required=True)
        app=create_app(config)
        async with app.router.lifespan_context(app):
            name,_=await seed(app,"administrador")
            employee,_=await seed(app)
            async with client_for(app,"127.0.0.80") as a, client_for(app,"127.0.0.81") as b:
                emp=auth_header(await login(b,employee))
                assert (await b.get("/api/v1/auth/mfa",headers=emp)).json()["required"] is False
                raw=await login(a,name)
                h=auth_header(raw)
                assert (await a.get("/api/v1/auth/me",headers=h)).json()["mfa_enrollment_required"] is True
                protected=await a.get("/api/v1/users",headers=h)
                assert protected.status_code==403 and protected.json()["code"]=="mfa_enrollment_required"
                assert (await a.get("/api/v1/auth/mfa",headers=h)).json()["required"] is True
                start=await a.post("/api/v1/auth/mfa/enroll",headers=h,json={"current_password":PASSWORD})
                assert start.status_code==200
                factor=pyotp.parse_uri(start.json()["otpauth_uri"])
                done=await a.post("/api/v1/auth/mfa/confirm",headers=h,json={"code":factor.now()})
                assert done.status_code==200
                codes=done.json()["recovery_codes"]
                assert (await a.get("/api/v1/users",headers=h)).status_code==200
                rejected=await a.post("/api/v1/auth/mfa/disable",headers=h,
                   json={"current_password":PASSWORD,"code":codes[0]})
                assert rejected.status_code==403
                assert (await a.get("/api/v1/auth/mfa",headers=h)).json()["remaining_recovery_codes"]==8
    asyncio.run(exercise())


def test_password_reset_change_and_stepup_enforce_factor_and_keep_enrollment():
    from test_auth import NEW_PASSWORD, reauth
    async def exercise():
        app=create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name,uid=await seed(app)
            admin,_=await seed(app,"administrador")
            async with client_for(app,"127.0.0.82") as a, client_for(app,"127.0.0.83") as b:
                raw,_,codes=await enroll(app,a,name)
                h=auth_header(raw)
                assert (await a.post("/api/v1/auth/password",headers=h,
                    json={"current_password":PASSWORD,"new_password":NEW_PASSWORD})).json()["code"]=="mfa_required"
                stepup=await a.post("/api/v1/auth/reauthenticate",headers=h,
                    json={"current_password":PASSWORD,"purpose":"manageTelegram","code":codes[0]})
                assert stepup.status_code==200
                replay=await a.post("/api/v1/auth/password",headers=h,
                    json={"current_password":PASSWORD,"new_password":NEW_PASSWORD,"code":codes[0]})
                assert replay.status_code==403
                changed=await a.post("/api/v1/auth/password",headers=h,
                    json={"current_password":PASSWORD,"new_password":NEW_PASSWORD,"code":codes[1]})
                assert changed.status_code==204
                pending=await challenge(a,name,NEW_PASSWORD)
                new_session=await verify(a,pending,codes[2])
                assert new_session.status_code==200
                admin_raw=await login(b,admin)
                proof=await reauth(b,admin_raw,"resetUser")
                reset=await b.post(f"/api/v1/users/{uid}/reset",headers=proof,json={"reason":"Prueba MFA recuperación"})
                assert reset.status_code==200
                body={"token":reset.json()["reset_token"],"new_password":PASSWORD}
                missing=await a.post("/api/v1/auth/android/reset",json=body)
                assert missing.status_code==403 and missing.json()["code"]=="mfa_required"
                reset_ok=await a.post("/api/v1/auth/android/reset",json={**body,"code":codes[3]})
                assert reset_ok.status_code==204
                next_value=await challenge(a,name)
                assert (await verify(a,next_value,codes[4])).status_code==200
    asyncio.run(exercise())


def test_recovery_regeneration_and_disable_require_password_factor():
    async def exercise():
        app=create_app(mfa_config())
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.84") as a:
                raw,_,codes=await enroll(app,a,name)
                h=auth_header(raw)
                body={"current_password":PASSWORD,"code":codes[0]}
                denied=await a.post("/api/v1/auth/mfa/recovery-codes",headers=h,
                    json={**body,"current_password":"No corresponde a la contraseña"})
                assert denied.status_code==403
                new=await a.post("/api/v1/auth/mfa/recovery-codes",headers=h,json=body)
                assert new.status_code==200
                newer=new.json()["recovery_codes"]
                assert set(codes).isdisjoint(newer)
                denied=await a.post("/api/v1/auth/mfa/disable",headers=h,json={"current_password":PASSWORD,"code":codes[1]})
                assert denied.status_code==403
                done=await a.post("/api/v1/auth/mfa/disable",headers=h,json={"current_password":PASSWORD,"code":newer[1]})
                assert done.status_code==204
                assert (await a.get("/api/v1/auth/mfa",headers=h)).json()["enabled"] is False
                assert await login(a,name)
    asyncio.run(exercise())


def test_guesses_persist_across_challenge_reissue_and_source_change():
    async def exercise():
        config=mfa_config()
        app=create_app(config)
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.85") as a:
                await enroll(app,a,name)
                for i in range(5):
                    pending=await challenge(a,name)
                    invalid=await verify(a,pending,"wrong-factor-code")
                    assert invalid.status_code==(429 if i==4 else 401)
                assert int(invalid.headers["Retry-After"])>0
        other=create_app(config)
        async with other.router.lifespan_context(other), client_for(other,"127.0.0.86") as b:
            assert (await b.post("/api/v1/auth/android/login",json=payload(name))).status_code==429
    asyncio.run(exercise())


def test_missing_or_wrong_key_never_bypasses_enrolled_account():
    async def exercise():
        config=mfa_config()
        app=create_app(config)
        async with app.router.lifespan_context(app):
            name,_=await seed(app)
            async with client_for(app,"127.0.0.87") as a:
                _,_,codes=await enroll(app,a,name)
        missing=create_app(replace(config,mfa_key=None))
        async with missing.router.lifespan_context(missing), client_for(missing,"127.0.0.88") as b:
            assert (await b.post("/api/v1/auth/android/login",json=payload(name))).status_code==503
        incorrect=create_app(replace(config,mfa_key=secrets.token_urlsafe(32)))
        async with incorrect.router.lifespan_context(incorrect), client_for(incorrect,"127.0.0.89") as c:
            pending=await challenge(c,name)
            assert (await verify(c,pending,codes[0])).status_code==503
        valid=create_app(config)
        async with valid.router.lifespan_context(valid), client_for(valid,"127.0.0.90") as d:
            pending=await challenge(d,name)
            assert (await verify(d,pending,codes[0])).status_code==200
    asyncio.run(exercise())


def test_rfc6238_truncated_reference_values_and_secret_context():
    from datetime import datetime, timezone
    from uuid import uuid4
    import base64
    import pytest
    from app.mfa import match_totp, encrypt_secret, decrypt_secret, MFAUnavailable

    # RFC6238 Appendix B: SHA1 eight digits 94287082 at Unix 59;
    # six-digit profile truncates to 287082.
    secret=base64.b32encode(b"12345678901234567890").decode()
    now=datetime.fromtimestamp(59,tz=timezone.utc)
    assert match_totp(secret,"287082",now,None)==1
    assert match_totp(secret,"287082",now,1) is None
    assert match_totp(secret,"287082",datetime.fromtimestamp(200,tz=timezone.utc),None) is None
    key=secrets.token_bytes(32); user=uuid4()
    encrypted=encrypt_secret(key,user,secret)
    assert secret.encode() not in encrypted
    assert decrypt_secret(key,user,encrypted)==secret
    with pytest.raises(MFAUnavailable):
        decrypt_secret(key,uuid4(),encrypted)
    with pytest.raises(MFAUnavailable):
        decrypt_secret(key,user,encrypted[:-1]+bytes([encrypted[-1]^1]))


def test_owner_only_explicit_break_glass_recovery_reenrollment_required():
    from app.admin_cli import run_action
    from test_auth import NEW_PASSWORD
    from test_migrations import local_url
    from sqlalchemy import text
    import pytest

    async def exercise():
        config=mfa_config(required=True)
        app=create_app(config)
        owner_url=local_url("MIGRATION_DATABASE_URL").render_as_string(hide_password=False)
        async with app.router.lifespan_context(app), client_for(app,"127.0.0.91") as a:
            name,uid=await seed(app,"administrador")
            old,_,codes=await enroll(app,a,name)
            # Existing password recovery preserves existing enrolled MFA.
            await asyncio.to_thread(run_action,"recover",name,NEW_PASSWORD,
                raw_url=owner_url,auth_secret=config.auth_secret)
            value=await challenge(a,name,NEW_PASSWORD)
            resumed=await verify(a,value,codes[0])
            assert resumed.status_code==200
            second=resumed.json()["access_token"]
            value=await challenge(a,name,NEW_PASSWORD)
            kwargs={"raw_url":owner_url,"auth_secret":config.auth_secret,
                    "confirmed_username":name,"recovery_reason":"device_and_codes_lost"}
            with pytest.raises(RuntimeError):
                await asyncio.to_thread(run_action,"recover-mfa",name,PASSWORD,**{**kwargs,"confirmed_username":"different"})
            # An explicit out-of-band owner recovery is the only factor reset
            # not requiring the existing factor. No runtime login accepted.
            with pytest.raises(RuntimeError):
                await asyncio.to_thread(run_action,"recover-mfa",name,PASSWORD,
                    **{**kwargs,"raw_url":config.database_url})
            await asyncio.to_thread(run_action,"recover-mfa",name,PASSWORD,**kwargs)
            assert (await a.get("/api/v1/auth/me",headers=auth_header(old))).status_code==401
            assert (await a.get("/api/v1/auth/me",headers=auth_header(second))).status_code==401
            assert (await verify(a,value,codes[1])).status_code==401
            recovered=auth_header(await login(a,name,PASSWORD))
            identity=(await a.get("/api/v1/auth/me",headers=recovered)).json()
            assert identity["mfa_enrollment_required"] is True and not identity.get("mfa_enabled",False)
            assert (await a.get("/api/v1/users",headers=recovered)).status_code==403
            assert (await a.get("/api/v1/auth/mfa",headers=recovered)).json()["remaining_recovery_codes"]==0
            async with app.state.database.engine.connect() as c:
                assert (await c.scalar(text("SELECT EXISTS(SELECT 1 FROM atelier.audit_summary WHERE action='admin.mfa_recover' AND entity_id=:u)"),{"u":uid})) is True
    asyncio.run(exercise())


def test_expired_pending_and_challenge_and_legacy_database_insert_denied():
    from sqlalchemy import text
    from sqlalchemy.exc import DBAPIError
    from app.security import digest, token
    import pytest

    async def exercise():
        config=mfa_config()
        app=create_app(config)
        async with app.router.lifespan_context(app), client_for(app,"127.0.0.92") as a:
            name,uid=await seed(app)
            raw=await login(a,name)
            h=auth_header(raw)
            expired=await a.post("/api/v1/auth/mfa/enroll",headers=h,json={"current_password":PASSWORD})
            factor=pyotp.parse_uri(expired.json()["otpauth_uri"])
            async with app.state.database.engine.begin() as conn:
                await conn.execute(text("UPDATE atelier.users SET mfa_pending_expires=clock_timestamp()-interval '1s' WHERE id=:u"),{"u":uid})
            assert (await a.post("/api/v1/auth/mfa/confirm",headers=h,json={"code":factor.now()})).status_code==409
            start=await a.post("/api/v1/auth/mfa/enroll",headers=h,json={"current_password":PASSWORD})
            factor=pyotp.parse_uri(start.json()["otpauth_uri"])
            confirmed=await a.post("/api/v1/auth/mfa/confirm",headers=h,json={"code":factor.now()})
            assert confirmed.status_code==200
            codes=confirmed.json()["recovery_codes"]
            pending=await challenge(a,name)
            async with app.state.database.engine.begin() as conn:
                row=(await conn.execute(text("""SELECT mfa_secret,mfa_recovery_hashes,mfa_last_step
                    FROM atelier.users WHERE id=:u"""),{"u":uid})).mappings().one()
                assert len(row["mfa_secret"])==60 and factor.secret.encode() not in row["mfa_secret"]
                assert all(len(value)==64 for value in row["mfa_recovery_hashes"])
                assert not any(code.replace("-","") in row["mfa_recovery_hashes"] for code in codes)
                challenge_row=(await conn.execute(text("""SELECT challenge_digest FROM atelier.mfa_login_challenges WHERE user_id=:u"""),
                    {"u":uid})).scalar_one()
                assert challenge_row==digest(pending) and challenge_row!=pending
                await conn.execute(text("""UPDATE atelier.mfa_login_challenges SET expires_at=clock_timestamp()-interval '1s' WHERE user_id=:u"""),{"u":uid})
                # Retroceso contador y binario viejo (INSERT sin mfa_verified) fallan
                # en frontera SQL real y no generan credenciales.
                with pytest.raises(DBAPIError) as replay:
                    async with conn.begin_nested():
                        await conn.execute(text("UPDATE atelier.users SET mfa_last_step=mfa_last_step-1,version=version+1 WHERE id=:u"),{"u":uid})
                assert replay.value.orig.sqlstate=="23514"
                with pytest.raises(DBAPIError) as legacy:
                    async with conn.begin_nested():
                        await conn.execute(text("""INSERT INTO atelier.sessions(user_id,token_hash,client,expires_at)
                            VALUES (:u,:d,'android',now()+interval '8 hours')"""),{"u":uid,"d":digest(token())})
                assert legacy.value.orig.sqlstate=="23514"
                session=await conn.scalar(text("SELECT id FROM atelier.sessions WHERE token_hash=:d"),{"d":digest(raw)})
                with pytest.raises(DBAPIError) as legacy_reauth:
                    async with conn.begin_nested():
                        await conn.execute(text("""INSERT INTO atelier.reauth_tokens(session_id,digest,expires_at,purpose)
                            VALUES (:s,:d,now()+interval '5 minutes','createTariff')"""),{"s":session,"d":digest(token())})
                assert legacy_reauth.value.orig.sqlstate=="23514"
            assert (await verify(a,pending,codes[0])).status_code==401
            assert (await a.get("/api/v1/auth/mfa",headers=h)).json()["remaining_recovery_codes"]==8
    asyncio.run(exercise())
