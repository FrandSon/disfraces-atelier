"""B08/B09: cotización y ciclo ticket con HTTP + PostgreSQL real."""
import asyncio
from datetime import datetime, timedelta
import os
from urllib.parse import urlsplit
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
import psycopg
import pytest

from app.main import create_app
from app.security import password_hasher
from app.settings import Settings


def laboratory_url():
    url = os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST") == "1":
            pytest.fail("Falta PostgreSQL desechable.")
        pytest.skip("PostgreSQL desechable necesario.")
    parsed = urlsplit(url)
    assert parsed.hostname in {"127.0.0.1", "localhost", "::1"}
    assert parsed.path.startswith("/atelier_")
    assert not parsed.query
    return url


def seed(url):
    unique = uuid4().hex[:10]
    username = "tickets-" + unique
    password = uuid4().hex + "Aa!"
    today = datetime.now(ZoneInfo("America/Guayaquil")).date()
    with psycopg.connect(url) as conn:
        user_id = conn.execute(
            """INSERT INTO atelier.users(username,password_hash,role,must_reset)
            VALUES (%s,%s,'empleado',false) RETURNING id""", (username, password_hasher().hash(password))
        ).fetchone()[0]
        conn.execute("""INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES (%s,%s,'empleado',false)""", (username+"-other",password_hasher().hash(password)))
        cid = conn.execute("INSERT INTO atelier.customers(name,phone) VALUES (%s,%s) RETURNING id",
                           ("Cliente sintético", "0990000000")).fetchone()[0]
        mid = conn.execute("INSERT INTO atelier.models(name,category) VALUES (%s,%s) RETURNING id",
                           ("Modelo sintético " + unique, "Prueba")).fetchone()[0]
        conn.execute("""INSERT INTO atelier.tariff_versions
          (model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
          VALUES (%s,%s,2,15,5,3,4,5,30,30,%s)""", (mid, today, user_id))
        units = []
        for index in range(4):
            uid = conn.execute("INSERT INTO atelier.units(model_id,sku,size) VALUES (%s,%s,'M') RETURNING id",
                               (mid, f"TKT-{unique.upper()}-{index}")).fetchone()[0]
            piece = conn.execute("""INSERT INTO atelier.components
                (unit_id,name,expected_qty,condition,replacement_cost) VALUES (%s,'Capa',2,'bueno',10) RETURNING id""",
                (uid,)).fetchone()[0]
            units.append((str(uid), str(piece)))
    return username, password, str(cid), units, today


def test_quote_reservation_delivery_extension_cancel_reassign_and_concurrency():
    url = laboratory_url()
    user, password, cid, units, today = seed(url)

    async def scenario():
        config = Settings(database_url=url, auth_secret=uuid4().hex + uuid4().hex, app_origin="https://atelier.test")
        app = create_app(config)
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                         base_url="https://atelier.test") as client:
                login = await client.post("/api/v1/auth/android/login", json={"username": user, "password": password})
                assert login.status_code == 200, login.status_code
                auth = {"Authorization": "Bearer " + login.json()["access_token"]}
                def fresh():
                    return {**auth, "Idempotency-Key": str(uuid4())}

                async def quote(unit_ids, start, end, mode="reservation"):
                    body = {"unit_ids": unit_ids, "pickup_date": str(start), "due_date": str(end), "mode": mode}
                    r = await client.post("/api/v1/quotes", headers=auth, json=body)
                    assert r.status_code == 200, r.json()
                    return body, r.json()

                start, end = today, today + timedelta(days=2)
                qbody, quote1 = await quote([units[0][0]], start, end)
                assert tuple(quote1[k] for k in ("total","advance","balance","deposit")) == ("20.00","6.00","14.00","30.00")
                assert (await client.post("/api/v1/quotes", headers=auth,
                  json={**qbody,"unit_ids":[units[0][0],units[0][0]]})).status_code == 422
                create = {**qbody, "customer_id":cid, "quote_hash": quote1["quote_hash"], "payment_reference":"REC-"+uuid4().hex}
                key = fresh()
                r = await client.post("/api/v1/tickets",headers=key,json=create)
                assert r.status_code == 201, r.json()
                ticket = r.json(); tid = ticket["id"]
                assert ticket["status"] == "reservado" and ticket["balance"] == "14.00"
                listing = await client.get("/api/v1/tickets", headers=auth, params={"customer_id":str(cid)})
                item = listing.json()["items"][0]
                assert item["customer_name"] == "Cliente sintético" and "phone" not in item
                assert "customer_name" not in ticket
                replay = await client.post("/api/v1/tickets",headers=key,json=create)
                assert replay.status_code == 201 and replay.json() == ticket
                assert (await client.post("/api/v1/tickets",headers=key,json={**create,"payment_reference":"OTHER"})).status_code == 409
                r = await client.post("/api/v1/tickets/"+tid+"/deliver",headers=fresh(),
                  json={"version":1,"components":[],"payment_reference":"REC-"+uuid4().hex})
                assert r.status_code == 422
                r = await client.post("/api/v1/tickets/"+tid+"/deliver",headers=fresh(),
                  json={"version":1,"components":[{"component_id":units[0][1],"qty":2,"condition":"bueno"}],
                        "payment_reference":"REC-"+uuid4().hex})
                assert r.status_code == 200, r.json()
                assert r.json()["status"] == "alquilado" and r.json()["balance"] == "0.00"
                r = await client.post("/api/v1/tickets/"+tid+"/extend",headers=fresh(),
                  json={"version":2,"new_due":str(end+timedelta(days=1)),"consent_recorded":True,"consent_note":"Cliente acepta",
                        "payment_reference":"REC-"+uuid4().hex})
                assert r.status_code == 200, r.json()
                assert r.json()["total"] == "25.00" and r.json()["units"][0]["price"] == "25.00"
                r = await client.get("/api/v1/tickets/"+tid,headers=auth)
                assert r.status_code == 200, r.json()
                assert sorted(p["amount"] for p in r.json()["payments"]) == ["14.00","30.00","5.00","6.00"]
                assert r.json()["components"][0]["delivered_qty"] == 2
                stale = await client.post("/api/v1/tickets/"+tid+"/cancel", headers=fresh(),
                                          json={"version":3,"reason":"Cancelar inválida"})
                assert stale.status_code == 409

                # Dos cotizaciones sin bloqueo compiten por una unidad.
                future = today + timedelta(days=5)
                body, quote2 = await quote([units[1][0]], future, future)
                second_login = await client.post("/api/v1/auth/android/login",json={"username":user+"-other","password":password})
                assert second_login.status_code == 200
                second_auth={"Authorization":"Bearer "+second_login.json()["access_token"]}
                second_quote=await client.post("/api/v1/quotes",headers=second_auth,json=body)
                assert second_quote.status_code==200
                requests=[{**body,"customer_id":cid,"quote_hash":q,"payment_reference":"REC-"+uuid4().hex}
                          for q in (quote2["quote_hash"],second_quote.json()["quote_hash"])]
                headers=[fresh(),{**second_auth,"Idempotency-Key":str(uuid4())}]
                results=await asyncio.gather(*(client.post("/api/v1/tickets",headers=h,json=x) for h,x in zip(headers,requests)))
                assert sorted(r.status_code for r in results) == [201,409], [(r.status_code,r.json()) for r in results]
                reserved = next(r.json() for r in results if r.status_code == 201)
                r = await client.post("/api/v1/tickets/"+reserved["id"]+"/reassign",headers=fresh(),
                  json={"version":1,"old_unit_id":units[1][0],"new_unit_id":units[2][0],"reason":"Unidad alternativa"})
                assert r.status_code == 200, r.json()
                assert r.json()["units"][0]["unit_id"] == units[2][0]
                r = await client.post("/api/v1/tickets/"+reserved["id"]+"/cancel",headers=fresh(),
                  json={"version":2,"reason":"Cliente cancela"})
                assert r.status_code == 200 and r.json()["status"] == "cancelado"
                await quote([units[2][0]], future, future)
                # Directo sin anticipo: se entregan piezas y se cobra total completo.
                body,q = await quote([units[3][0]],today,today,"immediate")
                r=await client.post("/api/v1/tickets",headers=fresh(),
                    json={**body,"customer_id":cid,"quote_hash":q["quote_hash"],
                        "components":[{"component_id":units[3][1],"qty":2,"condition":"bueno"}],
                        "payment_reference":"REC-"+uuid4().hex})
                assert r.status_code == 201, r.json()
                assert r.json()["advance"] == "0.00" and r.json()["balance"] == "0.00" and r.json()["status"] == "alquilado"
                listing = await client.get("/api/v1/tickets",headers=auth,params={"customer_id":cid,"limit":1})
                assert listing.status_code == 200 and listing.json()["next_cursor"]
                more = await client.get("/api/v1/tickets",headers=auth,
                    params={"customer_id":cid,"limit":1,"cursor":listing.json()["next_cursor"]})
                assert more.status_code == 200 and more.json()["items"][0]["id"] != listing.json()["items"][0]["id"]
    asyncio.run(scenario())


def test_zero_advance_and_immutable_quote_response_with_reference_atomicity():
    url = laboratory_url()
    user,password,cid,units,today=seed(url)
    # El fixture genera una tarifa vigente ayer; nueva tarifa hoy invalida solo
    # cotizaciones sin confirmar, no contratos ya congelados.
    with psycopg.connect(url) as conn:
        mid = conn.execute("INSERT INTO atelier.models(name,category) VALUES (%s,'Prueba') RETURNING id",("Tarifa cero "+uuid4().hex,)).fetchone()[0]
        actor=conn.execute("SELECT id FROM atelier.users WHERE username=%s",(user,)).fetchone()[0]
        conn.execute("""INSERT INTO atelier.tariff_versions
          (model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
          VALUES (%s,%s,1,10,5,3,4,5,0,30,%s)""",(mid,today-timedelta(days=1),actor))
        ids=[]
        for _ in range(3):
            uid=conn.execute("INSERT INTO atelier.units(model_id,sku,size) VALUES (%s,%s,'M') RETURNING id",
                             (mid,"ZERO-"+uuid4().hex[:12].upper())).fetchone()[0]
            ids.append(str(uid))

    async def exercise():
        app=create_app(Settings(database_url=url,auth_secret=uuid4().hex+uuid4().hex,app_origin="https://atelier.test"))
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="https://atelier.test") as client:
                login=await client.post("/api/v1/auth/android/login",json={"username":user,"password":password})
                assert login.status_code==200
                auth={"Authorization":"Bearer "+login.json()["access_token"]}
                def fresh():
                    return {**auth,"Idempotency-Key":str(uuid4())}

                async def quote(uid):
                    body={"unit_ids":[uid],"pickup_date":str(today),"due_date":str(today),"mode":"reservation"}
                    q=await client.post("/api/v1/quotes",headers=auth,json=body)
                    assert q.status_code==200,q.json()
                    return {**body,"customer_id":cid,"quote_hash":q.json()["quote_hash"]},q.json()

                frozen,q=await quote(ids[0])
                assert q["advance"]=="0.00" and q["total"]=="10.00"
                original_key=fresh()
                r=await client.post("/api/v1/tickets",headers=original_key,json=frozen)
                assert r.status_code==201,r.json()
                original=r.json()
                stale,_=await quote(ids[1])
                with psycopg.connect(url) as conn:
                    conn.execute("""INSERT INTO atelier.tariff_versions
                      (model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
                      VALUES (%s,%s,1,99,5,3,4,5,0,30,%s)""",(mid,today,actor))
                r=await client.post("/api/v1/tickets",headers=fresh(),json=stale)
                assert r.status_code==409,r.json()
                receipt="REC-"+uuid4().hex
                r=await client.post("/api/v1/tickets/"+original["id"]+"/deliver",headers=fresh(),
                    json={"version":1,"components":[],"payment_reference":receipt})
                assert r.status_code==200,r.json()
                assert r.json()["total"]=="10.00"
                r=await client.post("/api/v1/tickets",headers=original_key,json=frozen)
                assert r.status_code==201 and r.json()==original
                q,qdata=await quote(ids[1]); assert qdata["total"]=="99.00"
                r=await client.post("/api/v1/tickets",headers=fresh(),json=q)
                assert r.status_code==201
                new_id=r.json()["id"]
                r=await client.post("/api/v1/tickets/"+new_id+"/deliver",headers=fresh(),
                    json={"version":1,"components":[],"payment_reference":receipt})
                assert r.status_code==409,r.json()
                d=await client.get("/api/v1/tickets/"+new_id,headers=auth)
                assert d.status_code==200 and d.json()["status"]=="reservado" and not d.json()["payments"]
                # Autenticación concurrente de una sola sesión no provoca fallo 500.
                two=await asyncio.gather(*(client.get("/api/v1/tickets/"+new_id,headers=auth) for _ in range(2)))
                assert all(x.status_code==200 for x in two)
    asyncio.run(exercise())
