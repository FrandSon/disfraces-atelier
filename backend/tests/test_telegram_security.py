"""Contrato HTTP de alertas Telegram; sólo PostgreSQL de laboratorio y adaptador falso."""
import asyncio
from contextlib import asynccontextmanager
import re
from secrets import randbelow, token_urlsafe
from urllib.parse import parse_qs, urlsplit

from app.main import create_app
from app.telegram_security import (TelegramService, TelegramConfig, SendResult, router,
                                   _register_webhook, _telegram_send)
from sqlalchemy import text
from test_auth import settings_real, seed, client_for, login, auth_header, reauth

PREFIX = '/api/v1/auth/telegram'
HOOK = '/api/v1/telegram/webhook'
PREFERENCES = {'login': True, 'suspicious': True, 'password': True, 'two_factor': True}


def setup_app(sender=None, *, enabled=True):
    config = settings_real()
    app = create_app(config)
    # El adaptador falso no necesita registrar webhook/contactar a Telegram.
    webhook_secret = token_urlsafe(32)
    channel = TelegramService(config.auth_secret, app.state.database.engine,
                             TelegramConfig(str(1+randbelow(10**10)) + ':' + token_urlsafe(32),
                                            webhook_secret, 'Demo_Atelier_bot') if enabled else None,
                             sender=sender or (lambda *_: SendResult()))
    if not hasattr(app.state, 'telegram'):
        app.include_router(router)
        catchall = next(r for r in app.router.routes if getattr(r, 'path', '') == '/{path:path}')
        app.router.routes.remove(catchall)
        app.router.routes.append(catchall)
    app.state.telegram = channel
    return app, webhook_secret


@asynccontextmanager
async def without_sender_worker(app):
    # El transporte se acciona explícitamente en pruebas; no hay viajes a red.
    try:
        yield app
    finally:
        await app.state.database.close()


def payload(chat, nonce, *, private=True):
    return {'update_id': 1, 'message': {'message_id': 2, 'date': 1700000000,
        'from': {'id': chat, 'is_bot': False, 'first_name': 'Synthetic'},
        'chat': {'id': chat, 'type': 'private' if private else 'group'},
        'text': '/start ' + nonce}}


def test_link_requires_reauth_private_webhook_and_session_bound_proof():
    async def exercise():
        app, secret = setup_app()
        async with without_sender_worker(app):
            a, _ = await seed(app)
            b, _ = await seed(app)
            async with client_for(app, '127.0.3.1') as c, client_for(app, '127.0.3.2') as other:
                h = auth_header(await login(c, a))
                hb = auth_header(await login(other, b))
                assert (await c.get(PREFIX)).status_code == 401
                status = (await c.get(PREFIX, headers=h)).json()
                assert status == {'available': True, 'linked': False, 'pending': False, 'preferences': PREFERENCES}
                assert (await c.post(PREFIX+'/link/start', json={}, headers=h)).status_code == 403
                stepup = await reauth(c, h['Authorization'].split()[1], 'manageTelegram')
                begin = await c.post(PREFIX+'/link/start', json={}, headers=stepup)
                assert begin.status_code == 200, begin.text
                assert set(begin.json()) == {'url', 'expires_at'}
                assert urlsplit(begin.json()['url']).netloc == 't.me'
                nonce = parse_qs(urlsplit(begin.json()['url']).query)['start'][0]
                chat = 1 + randbelow(10**12)
                update = payload(chat, nonce)
                assert (await other.post(HOOK, json=update)).status_code == 403
                hook_headers = {'X-Telegram-Bot-Api-Secret-Token': secret}
                group = await other.post(HOOK, json=payload(chat, nonce, private=False), headers=hook_headers)
                assert group.status_code == 200 and group.json() == {}
                claim = await other.post(HOOK, json=update, headers=hook_headers)
                assert claim.status_code == 200 and claim.json()['method'] == 'sendMessage'
                assert claim.json()['chat_id'] == chat
                code = re.search(r'\b[0-9]{8}\b', claim.json()['text']).group()
                assert (await other.post(HOOK, json=update, headers=hook_headers)).json() == {}
                assert (await other.post(PREFIX+'/link/confirm', json={'code': code}, headers=hb)).status_code == 403
                linked = await c.post(PREFIX+'/link/confirm', json={'code': code}, headers=h)
                assert linked.status_code == 200, linked.text
                assert linked.json() == {'available': True, 'linked': True, 'pending': False, 'preferences': PREFERENCES}
                assert (await c.post(PREFIX+'/link/confirm', json={'code': code}, headers=h)).status_code == 403
                assert (await other.get(PREFIX, headers=hb)).json()['linked'] is False
                assert (await c.post(PREFIX+'/link/remove', json={}, headers=h)).status_code == 403
                removed = await c.post(PREFIX+'/link/remove', json={}, headers=await reauth(c,h['Authorization'].split()[1], 'manageTelegram'))
                assert removed.status_code == 200 and not removed.json()['linked']
    asyncio.run(exercise())


async def begin(client, raw):
    head = await reauth(client,raw,'manageTelegram')
    result = await client.post(PREFIX+'/link/start',json={},headers=head)
    assert result.status_code == 200, result.text
    return parse_qs(urlsplit(result.json()['url']).query)['start'][0]


async def claim(client, nonce, secret, chat):
    result = await client.post(HOOK,json=payload(chat,nonce),headers={'X-Telegram-Bot-Api-Secret-Token':secret})
    assert result.status_code == 200, result.text
    return re.search(r'\b[0-9]{8}\b',result.json()['text']).group()


async def link(client, raw, secret, chat):
    nonce = await begin(client, raw)
    code = await claim(client,nonce,secret,chat)
    response = await client.post(PREFIX+'/link/confirm',json={'code':code},headers=auth_header(raw))
    assert response.status_code == 200,response.text


def test_binding_proof_attempts_expiry_and_same_account_different_session():
    async def exercise():
        app, secret = setup_app()
        async with without_sender_worker(app):
            name, uid = await seed(app)
            async with client_for(app,'127.0.3.3') as c, client_for(app,'127.0.3.4') as second:
                raw = await login(c,name)
                same_user_second_session = await login(second,name)
                nonce = await begin(c,raw)
                chat = 1+randbelow(10**12)
                code = await claim(c,nonce,secret,chat)
                assert (await second.post(PREFIX+'/link/confirm',json={'code':code},
                    headers=auth_header(same_user_second_session))).status_code == 403
                wrong = '00000000' if code != '00000000' else '10000000'
                for _ in range(5):
                    assert (await c.post(PREFIX+'/link/confirm',json={'code':wrong},headers=auth_header(raw))).status_code == 403
                assert (await c.post(PREFIX+'/link/confirm',json={'code':code},headers=auth_header(raw))).status_code == 403
                # Eliminar prueba agotada permite empezar nuevo enlace con reauth.
                nonce = await begin(c,raw)
                # Fixture de tiempo límite real, no mock del reloj de postgres.
                async with app.state.database.engine.begin() as conn:
                    await conn.execute(text("""UPDATE atelier.telegram_link_pending
                        SET created_at=now()-interval '11 minutes',
                            expires_at=now()-interval '1 minute' WHERE user_id=:uid"""),{'uid':uid})
                expired = await c.post(HOOK,json=payload(chat,nonce),headers={'X-Telegram-Bot-Api-Secret-Token':secret})
                assert expired.status_code == 200 and expired.json() == {}
                state = (await c.get(PREFIX,headers=auth_header(raw))).json()
                assert not state['pending'] and not state['linked']
    asyncio.run(exercise())


def test_private_chat_is_unique_and_unlink_is_account_scoped():
    async def exercise():
        app,secret = setup_app()
        async with without_sender_worker(app):
            a,_ = await seed(app)
            b,_ = await seed(app)
            async with client_for(app,'127.0.3.5') as c, client_for(app,'127.0.3.6') as other:
                first = await login(c,a)
                second = await login(other,b)
                chat = 1+randbelow(10**12)
                await link(c,first,secret,chat)
                nonce = await begin(other,second)
                code = await claim(other,nonce,secret,chat)
                assert (await other.post(PREFIX+'/link/confirm',json={'code':code},
                    headers=auth_header(second))).status_code == 403
                assert (await c.get(PREFIX,headers=auth_header(first))).json()['linked'] is True
                assert (await other.get(PREFIX,headers=auth_header(second))).json()['linked'] is False
                # Otro actor no puede desvincular nuestro vínculo aunque posea el ID del chat.
                result = await other.post(PREFIX+'/link/remove',json={'chat_id':chat},
                    headers=await reauth(other,second,'manageTelegram'))
                assert result.status_code == 422
                assert (await c.get(PREFIX,headers=auth_header(first))).json()['linked']
    asyncio.run(exercise())


def test_outbox_committed_minimal_bounded_and_preference_revocation():
    async def exercise():
        calls = []
        def sender(_config, chat, message):
            calls.append((chat,message))
            return SendResult()
        app,secret = setup_app(sender)
        channel = app.state.telegram
        async with without_sender_worker(app):
            name,uid = await seed(app)
            async with client_for(app,'127.0.3.7') as c:
                raw = await login(c,name)
                chat = 1+randbelow(10**12)
                await link(c,raw,secret,chat)
                # El rollback nunca permite entrega del cambio.
                async with app.state.database.engine.connect() as conn:
                    tx = await conn.begin()
                    assert await channel.enqueue(conn,uid,'login')
                    assert calls == []
                    await tx.rollback()
                assert not await channel.dispatch_once()
                async with app.state.database.engine.begin() as conn:
                    assert await channel.enqueue(conn,uid,'login')
                    assert not await channel.enqueue(conn,uid,'login')
                    assert not await channel.enqueue(conn,None,'suspicious')
                    assert not await channel.enqueue(conn,uid,'reset_secret')
                    assert calls == []
                assert await channel.dispatch_once()
                assert calls[0][0] == chat
                assert 'Se inició una sesión' in calls[0][1]
                assert name not in calls[0][1] and raw not in calls[0][1]
                assert not await channel.dispatch_once()
                async with app.state.database.engine.begin() as conn:
                    assert not await channel.enqueue(conn,uid,'login')
                    assert await channel.enqueue(conn,uid,'suspicious')
                    assert not await channel.enqueue(conn,uid,'suspicious')
                assert await channel.dispatch_once()
                assert len(calls) == 2
                async with app.state.database.engine.begin() as conn:
                    assert await channel.enqueue(conn,uid,'password_changed')
                # Nunca requiere chat_id desde cliente, preferencias estrictas.
                prefs = {**PREFERENCES,'password':False}
                assert (await c.patch(PREFIX+'/preferences',json=prefs,headers=auth_header(raw))).status_code == 403
                r = await c.patch(PREFIX+'/preferences',json=prefs,headers=await reauth(c,raw,'manageTelegram'))
                assert r.status_code == 200 and r.json()['preferences'] == prefs
                assert not await channel.dispatch_once()  # Retiro también descarta lo pendiente.
                async with app.state.database.engine.begin() as conn:
                    assert not await channel.enqueue(conn,uid,'password_reset_requested')
                    assert await channel.enqueue(conn,uid,'mfa_enabled')
                removed = await c.post(PREFIX+'/link/remove',json={},headers=await reauth(c,raw,'manageTelegram'))
                assert removed.status_code == 200
                assert not await channel.dispatch_once()  # FK cascade elimina pendiente al desvincular.
                assert len(calls) == 2
    asyncio.run(exercise())


def test_outbox_retry_budget_and_optional_off():
    async def exercise():
        calls = []
        def sender(*_):
            calls.append(1)
            return SendResult(300)
        app,secret = setup_app(sender)
        channel = app.state.telegram
        async with without_sender_worker(app):
            name,uid = await seed(app)
            async with client_for(app,'127.0.3.8') as c:
                raw = await login(c,name)
                await link(c,raw,secret,1+randbelow(10**12))
                async with app.state.database.engine.begin() as conn:
                    assert await channel.enqueue(conn,uid,'mfa_disabled')
                assert await channel.dispatch_once()
                assert not await channel.dispatch_once()
                for _ in range(2):
                    # Fixture: avanza vencimiento de retry sin dormir.
                    async with app.state.database.engine.begin() as conn:
                        await conn.execute(text("""UPDATE atelier.telegram_outbox
                            SET available_at=clock_timestamp()
                            WHERE binding_id IN (SELECT id FROM atelier.telegram_links WHERE user_id=:u)"""),{'u':uid})
                    assert await channel.dispatch_once()
                assert not await channel.dispatch_once() and len(calls) == 3
                # Config off no bloquea autenticación ni impide retirar consentimiento.
                channel.config = None
                state = (await c.get(PREFIX,headers=auth_header(raw))).json()
                assert not state['available'] and state['linked']
                assert (await c.get('/api/v1/auth/me',headers=auth_header(raw))).status_code == 200
                removed = await c.post(PREFIX+'/link/remove',json={},headers=await reauth(c,raw,'manageTelegram'))
                assert removed.status_code == 200 and not removed.json()['linked']
    asyncio.run(exercise())


def test_registration_contract_no_paid_broadcast_and_validated_bot_identity(monkeypatch):
    config = TelegramConfig('1:'+token_urlsafe(32),token_urlsafe(32),'Demo_Atelier_bot')
    assert config.valid
    calls = []
    origin = 'https://atelier.example'
    url = origin+'/api/v1/telegram/webhook'
    def api(_config, method, fields):
        calls.append((method,fields.copy()))
        responses = {'getMe': {'is_bot': True,'id':1,'username':'Demo_Atelier_bot'},
            'setWebhook':True,'getWebhookInfo':{'url':url,'allowed_updates':['message'],'max_connections':1}}
        return 200,{'ok':True,'result':responses[method]}
    assert _register_webhook(config,origin,api)
    assert [name for name,_ in calls] == ['getMe','setWebhook','getWebhookInfo']
    assert calls[1][1] == {'url':url,'secret_token':config.webhook_secret,'drop_pending_updates':False,
                           'allowed_updates':['message'],'max_connections':1}
    calls.clear()
    assert not _register_webhook(config,'http://atelier.example',api)
    assert not _register_webhook(config,'https://atelier.example/path',api)
    assert not _register_webhook(config,'https://name@atelier.example',api)
    assert calls == []
    assert not _register_webhook(TelegramConfig('2:'+token_urlsafe(32),config.webhook_secret,config.bot_username),origin,api)
    assert [name for name,_ in calls] == ['getMe']
    def rate_limited(_config, method, fields):
        assert method == 'sendMessage'
        assert fields == {'chat_id':1,'text':'Evento sintético','allow_paid_broadcast':False}
        return 429,{'ok':False,'parameters':{'retry_after':17}}
    monkeypatch.setattr('app.telegram_security._telegram_request',rate_limited)
    assert _telegram_send(config,1,'Evento sintético').retry_seconds == 17
