"""Real auth event seam + transactional Telegram outbox, fake outbound transport."""
import asyncio
from dataclasses import replace
from secrets import randbelow, token_urlsafe

import pyotp

from app.main import create_app
from app.telegram_security import TelegramConfig, TelegramService, SendResult
from test_auth import settings_real, seed, client_for, login, auth_header, reauth, PASSWORD, NEW_PASSWORD
from test_telegram_security import link, without_sender_worker


def test_committed_auth_events_alert_only_owner_of_verified_link():
    async def exercise():
        settings = replace(settings_real(), mfa_key=token_urlsafe(32))
        app = create_app(settings)
        sent = []
        webhook_secret = token_urlsafe(32)
        chat = 1+randbelow(10**12)
        channel = TelegramService(settings.auth_secret, app.state.database.engine,
            TelegramConfig(str(1+randbelow(10**10))+":"+token_urlsafe(32), webhook_secret, "Demo_Atelier_bot"),
            sender=lambda _config, recipient, message: (sent.append((recipient, message)), SendResult())[1])
        app.state.telegram = channel
        async with without_sender_worker(app):
            name, uid = await seed(app)
            admin, _ = await seed(app,"administrador")
            async with client_for(app,"127.0.8.1") as c, client_for(app,"127.0.8.2") as a, client_for(app,"127.0.8.3") as attacker:
                user_token = await login(c,name)
                await link(c,user_token,webhook_secret,chat)
                # Only successful complete login after explicit linking generates notice.
                second = await login(c,name)
                assert await channel.dispatch_once()
                assert len(sent)==1 and sent[-1][0]==chat and "inició una sesión" in sent[-1][1]
                start = await c.post("/api/v1/auth/mfa/enroll",headers=auth_header(second),json={"current_password":PASSWORD})
                assert start.status_code==200
                otp=pyotp.parse_uri(start.json()["otpauth_uri"])
                confirm=await c.post("/api/v1/auth/mfa/confirm",headers=auth_header(second),json={"code":otp.now()})
                assert confirm.status_code==200
                codes=confirm.json()["recovery_codes"]
                assert await channel.dispatch_once()
                assert "activó la autenticación" in sent[-1][1]
                # First factor only must not enqueue login success. Use another
                # client address and inspect response, never raw challenge in logs.
                response=await attacker.post("/api/v1/auth/android/login",json={"username":name,"password":PASSWORD})
                assert response.status_code==202
                assert not await channel.dispatch_once()
                disable=await c.post("/api/v1/auth/mfa/disable",headers=auth_header(second),json={"current_password":PASSWORD,"code":codes[0]})
                assert disable.status_code==204
                assert await channel.dispatch_once()
                assert "desactivó la autenticación" in sent[-1][1]
                change=await c.post("/api/v1/auth/password",headers=auth_header(second),json={"current_password":PASSWORD,"new_password":NEW_PASSWORD})
                assert change.status_code==204
                assert await channel.dispatch_once()
                assert "cambió la contraseña" in sent[-1][1]
                adm=await login(a,admin)
                reset=await a.post(f"/api/v1/users/{uid}/reset",headers=await reauth(a,adm,"resetUser"),json={"reason":"Prueba sintética de solicitud"})
                assert reset.status_code==200
                assert await channel.dispatch_once()
                assert "solicitó restablecer" in sent[-1][1]
                # Existing account threshold only; unknown accounts and single
                # error must not send alerts, and admin recipient is not target.
                for i in range(5):
                    failed=await attacker.post("/api/v1/auth/android/login",json={"username":name,"password":"Prueba incorrecta"})
                    assert failed.status_code==(429 if i==4 else 401)
                    if i<4:
                        assert not await channel.dispatch_once()
                assert await channel.dispatch_once()
                assert "varios intentos" in sent[-1][1]
                assert not await channel.dispatch_once()
                assert len(sent)==6 and all(recipient==chat for recipient,_ in sent)
                # Ensure no credential or account identifier is included in outgoing text.
                assert all(not any(secret in message for secret in (name,PASSWORD,NEW_PASSWORD,*codes,webhook_secret)) for _,message in sent)
    asyncio.run(exercise())


def test_offline_owner_recover_notifies_but_break_glass_revokes_telegram():
    import os
    from app.admin_cli import run_action
    from sqlalchemy import text

    async def exercise():
        settings = replace(settings_real(), mfa_key=token_urlsafe(32))
        app = create_app(settings)
        sent = []
        webhook_secret = token_urlsafe(32)
        chat = 1+randbelow(10**12)
        channel = TelegramService(settings.auth_secret, app.state.database.engine,
            TelegramConfig(str(1+randbelow(10**10))+":"+token_urlsafe(32), webhook_secret, "Demo_Atelier_bot"),
            sender=lambda _config, recipient, message: (sent.append((recipient, message)), SendResult())[1])
        app.state.telegram = channel
        async with without_sender_worker(app):
            name, uid = await seed(app,"administrador")
            async with client_for(app,"127.0.8.5") as c:
                raw = await login(c,name)
                await link(c,raw,webhook_secret,chat)
                # Password-only owner maintenance keeps MFA (if present)
                # and does not read or transmit Telegram token.
                args = {"raw_url":os.environ["MIGRATION_DATABASE_URL"],"auth_secret":settings.auth_secret}
                await asyncio.to_thread(run_action,"recover",name,NEW_PASSWORD,**args)
                assert await channel.dispatch_once()
                assert len(sent)==1 and "cambió la contraseña" in sent[0][1]
                raw = await login(c,name,NEW_PASSWORD)
                assert await channel.dispatch_once()  # completed login
                start = await c.post("/api/v1/auth/mfa/enroll",headers=auth_header(raw),json={"current_password":NEW_PASSWORD})
                assert start.status_code==200
                factor=pyotp.parse_uri(start.json()["otpauth_uri"])
                assert (await c.post("/api/v1/auth/mfa/confirm",headers=auth_header(raw),json={"code":factor.now()})).status_code==200
                # Lost device may include former private chat; revoke consent
                # instead of assigning trust to it or sending recovery material.
                await asyncio.to_thread(run_action,"recover-mfa",name,PASSWORD,confirmed_username=name,
                    recovery_reason="device_and_codes_lost",**args)
                assert not await channel.dispatch_once()
                fresh=await login(c,name)
                assert (await c.get("/api/v1/auth/telegram",headers=auth_header(fresh))).json()["linked"] is False
                async with app.state.database.engine.begin() as conn:
                    assert (await conn.scalar(text("SELECT NOT EXISTS(SELECT 1 FROM atelier.telegram_link_pending WHERE user_id=:u)"),{"u":uid})) is True
                assert len(sent)==2
    asyncio.run(exercise())
