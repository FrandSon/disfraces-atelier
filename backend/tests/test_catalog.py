"""B06/B07: contrato HTTP con PostgreSQL real; datos estrictamente sintéticos."""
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
from app.settings import Settings


def _laboratory_url():
    url = os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST") == "1":
            pytest.fail("Falta URL explícita de PostgreSQL desechable.")
        pytest.skip("Requiere PostgreSQL de laboratorio para catálogo.")
    parsed = urlsplit(url)
    assert parsed.hostname in {"127.0.0.1", "localhost", "::1"}
    assert parsed.path.startswith("/atelier_")
    assert not parsed.query
    return url


def test_catalog_permissions_versions_and_calendar_with_real_pg():
    url = _laboratory_url()
    from app.security import password_hasher

    prefix = uuid4().hex[:10]
    admin = f"adm-{prefix}"
    employee = f"emp-{prefix}"
    # Credencial sintética generada en cada ejecución, no registrada.
    password = uuid4().hex + "Aa!"
    digest = password_hasher().hash(password)
    with psycopg.connect(url) as conn:
        admin_id = conn.execute(
            "INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES (%s,%s,'administrador',false) RETURNING id",
            (admin, digest),
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES (%s,%s,'empleado',false)",
            (employee, digest),
        )

    async def scenario():
        app = create_app(Settings(database_url=url, auth_secret=uuid4().hex + uuid4().hex,
                                  app_origin="https://atelier.test"))
        today = datetime.now(ZoneInfo("America/Guayaquil")).date()
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                         base_url="https://atelier.test") as client:
                async def login(username):
                    response = await client.post("/api/v1/auth/android/login",
                                                 json={"username": username, "password": password})
                    assert response.status_code == 200, response.status_code
                    return {"Authorization": "Bearer " + response.json()["access_token"]}

                A, E = await login(admin), await login(employee)

                async def reauth(purpose):
                    response = await client.post("/api/v1/auth/reauthenticate", headers=A,
                        json={"current_password": password, "purpose": purpose})
                    assert response.status_code == 200, response.status_code
                    return {**A, "X-Reauth-Token": response.json()["reauth_token"]}

                base = "/api/v1"
                assert (await client.get(base + "/models")).status_code == 401
                customer = {"name": "Persona sintética " + prefix, "phone": "0990000012"}
                response = await client.post(base + "/customers", headers=E, json=customer)
                assert response.status_code == 201
                cid = response.json()["id"]
                detail = await client.get(base + "/customers/" + cid, headers=A)
                assert detail.status_code == 200
                assert detail.json() == {"id": cid, **customer, "email": None}
                assert (await client.get(base + "/customers/" + str(uuid4()), headers=E)).status_code == 404
                # El cliente anterior no enviaba model_id. El cursor conserva
                # la misma identidad y criterios, nunca autoriza otro filtro.
                from types import SimpleNamespace
                from app.catalog import page as catalog_page
                legacy = dict(sku=None, size=None, category=None, state=None,
                              **{"from": str(today), "to": str(today)})
                sample = [{"id": uuid4()}, {"id": uuid4()}]
                previous = catalog_page(SimpleNamespace(app=app), sample, 1, "units",
                                        legacy, SimpleNamespace(user_id=admin_id), dict)
                params = {"cursor": previous["next_cursor"], "from": str(today), "to": str(today)}
                assert (await client.get(base + "/units", headers=A, params=params)).status_code == 200
                assert (await client.get(base + "/units", headers=E, params=params)).status_code == 422
                assert (await client.get(base + "/units", headers=A,
                                         params={**params, "model_id": str(uuid4())})).status_code == 422

                # Listado no expone teléfono ni correo completo.
                # Usar una página suficientemente grande para localizar fixture limitado.
                listing = await client.get(base + "/customers", headers=E, params={"limit": 100})
                assert listing.status_code == 200
                assert all(set(x) == {"id", "name", "masked_phone"} for x in listing.json()["items"])
                assert all(x["masked_phone"] != customer["phone"] for x in listing.json()["items"] if x["id"] == cid)
                assert (await client.post(base + "/customers", headers=E, json={**customer, "role": "administrador"})).status_code == 422

                category = "Vestuario-" + prefix
                model = {"name": "Modelo sintético", "category": category, "description": "Prueba"}
                response = await client.post(base + "/models", headers=E, json=model)
                assert response.status_code == 201
                mid = response.json()["id"]
                second = await client.post(base + "/models", headers=E, json={**model, "name": "Otro"})
                assert second.status_code == 201
                page = await client.get(base + "/models", headers=E, params={"category": category, "limit": 1})
                assert page.status_code == 200
                first_item, cursor = page.json()["items"][0], page.json()["next_cursor"]
                assert cursor
                next_page = await client.get(base + "/models", headers=E, params={"category": category, "limit": 1, "cursor": cursor})
                assert next_page.status_code == 200 and next_page.json()["items"][0]["id"] != first_item["id"]
                assert (await client.get(base + "/models", headers=E, params={"category": category+"X", "cursor": cursor})).status_code == 422

                unit = {"sku": "SKU-" + prefix.upper(), "model_id": mid, "size": "M", "components": []}
                response = await client.post(base + "/units", headers=E, json=unit)
                assert response.status_code == 201 and response.json()["version"] == 1
                uid = response.json()["id"]
                units_url = base + "/units"
                assert (await client.get(units_url, params={"model_id": mid})).status_code == 401
                for headers in (E,A):
                    selected = await client.get(units_url, headers=headers, params={"model_id": mid})
                    assert selected.status_code == 200
                    assert [u["id"] for u in selected.json()["items"]] == [uid]
                    assert selected.json()["items"][0]["pricing_ready"] is False
                    other = await client.get(units_url, headers=headers, params={"model_id": second.json()["id"]})
                    assert other.json()["items"] == []
                    assert (await client.get(units_url, headers=headers, params={"model_id":"bad"})).status_code == 422
                assert (await client.post(base + "/units", headers=E, json=unit)).status_code == 409
                piece = {"name": "Capa", "expected_qty": 2, "condition": "bueno", "replacement_cost": "12.30"}
                assert (await client.post(base + "/units", headers=E,
                       json={**unit, "sku": unit["sku"]+"C", "components": [piece]})).status_code == 403

                # Versiones, autorización y la baja lógica de piezas.
                response = await client.post(base + "/units/" + uid + "/components", headers=await reauth("createComponent"),
                                             json={**piece, "version": 1})
                assert response.status_code == 201 and response.json()["version"] == 2
                pid = response.json()["id"]
                response = await client.patch(base + "/units/" + uid + "/components/" + pid,
                                              headers=await reauth("updateComponent"), json={"version": 2, "replacement_cost": "13.50"})
                assert response.status_code == 200 and response.json()["unit_version"] == 3
                assert response.json()["replacement_cost"] == "13.50"
                stale = await client.patch(base + "/units/" + uid, headers=E, json={"version": 2, "size": "L", "reason": "Ajuste"})
                assert stale.status_code == 409
                wrong_piece = await client.patch(base + "/units/" + uid + "/components/" + str(uuid4()), headers=await reauth("updateComponent"),
                                                 json={"active": False, "version": 3})
                assert wrong_piece.status_code == 404

                # Tarifas como cadenas: no se aceptan float ni edición retroactiva.
                tariff = {"model_id": mid, "valid_from": str(today), "base_days": 2, "base_price": "15.00", "extra_day": "5.00",
                          "late_day": "3.00", "cleaning": "2.00", "repair": "4.00", "advance_pct": "30.00", "deposit": "30.00"}
                assert (await client.post(base + "/tariffs", headers=E, json=tariff)).status_code == 403
                assert (await client.post(base + "/tariffs", headers=await reauth("createTariff"), json={**tariff, "base_price": 15.0})).status_code == 422
                response = await client.post(base + "/tariffs", headers=await reauth("createTariff"), json=tariff)
                assert response.status_code == 201
                tariff_id = response.json()["id"]
                assert (await client.post(base + "/tariffs", headers=await reauth("createTariff"), json=tariff)).status_code == 409
                response = await client.get(base + "/tariffs", headers=E, params={"model_id": mid})
                assert response.status_code == 200 and response.json()["items"] == [{"id": tariff_id, **tariff}]

                # Fixture SQL establece condición externa de calendario para verificar el seam HTTP de lectura.
                with psycopg.connect(url) as conn:
                    start = today + timedelta(days=7)
                    tid = conn.execute("INSERT INTO atelier.tickets(customer_id,operator_id,status,pickup_date,due_date) VALUES (%s,%s,'reservado',%s,%s) RETURNING id",
                                      (cid, admin_id, start, start+timedelta(days=1))).fetchone()[0]
                    conn.execute("""INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
                    VALUES (%s,%s,%s,daterange(%s,%s,'[)'),'reservado',%s,15,30,30)""",
                    (tid, uid, mid, start, start+timedelta(days=2), tariff_id))
                current = await client.get(base + "/units/"+uid, headers=E)
                assert current.status_code == 200
                assert current.json()["state"] == "disponible" and current.json()["available"] is True
                assert current.json()["components"][0]["replacement_cost"] == "13.50"
                conflict = await client.get(base + "/units", headers=E,
                     params={"sku": unit["sku"], "from": str(start+timedelta(days=1)), "to": str(start+timedelta(days=1))})
                assert conflict.status_code == 200
                assert conflict.json()["items"][0]["state"] == "reservado"
                assert conflict.json()["items"][0]["available"] is False
                free = await client.get(base + "/units", headers=E,
                     params={"sku": unit["sku"], "from": str(start+timedelta(days=2)), "to": str(start+timedelta(days=2))})
                assert free.status_code == 200 and free.json()["items"][0]["available"] is True
                assert (await client.get(base + "/units", headers=E, params={"from":str(today)})).status_code == 422
                assert (await client.patch(base + "/units/"+uid, headers=E,
                         json={"version":3,"physical_state":"dado_de_baja","reason":"Baja"})).status_code == 403
                assert (await client.patch(base + "/models/"+mid, headers=await reauth("updateModel"),
                         json={"version":1,"active":False})).status_code == 409
                assert (await client.patch(base + "/units/"+uid+"/components/"+pid,
                         headers=await reauth("updateComponent"), json={"version":3,"active":False})).status_code == 409

                # Vías de mutación restantes y límites del contrato.
                assert (await client.get(base + "/models", headers=E, params={"cursor": ("A" if cursor[0] != "A" else "B") + cursor[1:]})).status_code == 422
                assert (await client.get(base + "/units", headers=E, params={"unknown": "1"})).status_code == 422
                assert (await client.post(base+"/customers", headers=E, json={**customer,"email":None})).status_code == 422
                assert (await client.post(base+"/tariffs", headers=await reauth("createTariff"),
                       json={**tariff,"valid_from":str(today-timedelta(days=1))})).status_code == 409
                future = await client.post(base+"/tariffs", headers=await reauth("createTariff"),
                         json={**tariff,"valid_from":str(today+timedelta(days=30)),"base_price":"22.00"})
                assert future.status_code == 201
                tariffs = await client.get(base+"/tariffs", headers=E, params={"model_id":mid})
                assert {(x["valid_from"],x["base_price"]) for x in tariffs.json()["items"]} == {(str(today),"15.00"),(str(today+timedelta(days=30)),"22.00")}

                spare = {**unit, "sku": unit["sku"]+"B", "components": [piece]}
                create_reauth = await reauth("createUnit")
                response = await client.post(base+"/units", headers=create_reauth, json=spare)
                assert response.status_code == 201
                spare_id = response.json()["id"]
                assert (await client.post(base+"/units", headers=create_reauth,
                                          json={**spare,"sku":unit["sku"]+"REPLAY"})).status_code == 403
                response = await client.get(base+"/units/"+spare_id, headers=A)
                spare_piece = response.json()["components"][0]["id"]
                retired_piece = await client.patch(base+"/units/"+spare_id+"/components/"+spare_piece,
                        headers=await reauth("updateComponent"), json={"version":1,"active":False})
                assert retired_piece.status_code == 200
                assert retired_piece.json()["active"] is False and retired_piece.json()["unit_version"] == 2
                changed = await client.patch(base+"/units/"+spare_id, headers=E,
                        json={"version":2,"physical_state":"en_lavanderia","reason":"Lavado sintético"})
                assert changed.status_code == 200 and changed.json()["state"] == "en_lavanderia"
                retired = await client.patch(base+"/units/"+spare_id, headers=await reauth("updateUnit"),
                        json={"version":3,"physical_state":"dado_de_baja","reason":"Baja sintética"})
                assert retired.status_code == 200 and retired.json()["version"] == 4
                assert (await client.patch(base+"/units/"+spare_id, headers=E,
                         json={"version":4,"physical_state":"disponible","reason":"Reactivación"})).status_code == 409
                second_id = second.json()["id"]
                deactivated = await client.patch(base+"/models/"+second_id, headers=await reauth("updateModel"),
                        json={"version":1,"active":False})
                assert deactivated.status_code == 200 and deactivated.json() == {"id":second_id,"active":False,"version":2}
                assert (await client.post(base+"/units",headers=E,
                         json={**unit,"sku":unit["sku"]+"INACTIVE","model_id":second_id})).status_code == 409
                assert (await client.patch(base+"/models/"+second_id,headers=await reauth("updateModel"),
                         json={"version":1,"active":True})).status_code == 409

    asyncio.run(scenario())


def test_customer_creation_idempotency_and_recovery_real_pg():
    url = _laboratory_url()
    from app.security import password_hasher

    prefix = uuid4().hex[:10]
    employee, admin = "cust-e-" + prefix, "cust-a-" + prefix
    password = uuid4().hex + "Aa!"
    digest = password_hasher().hash(password)
    with psycopg.connect(url) as conn:
        employee_id = conn.execute(
            "INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES (%s,%s,'empleado',false) RETURNING id",
            (employee, digest),
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES (%s,%s,'administrador',false)",
            (admin, digest),
        )

    async def scenario():
        app = create_app(Settings(database_url=url, auth_secret=uuid4().hex + uuid4().hex,
                                  app_origin="https://atelier.test"))
        async with app.router.lifespan_context(app):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://atelier.test") as client:
                async def login(username):
                    response = await client.post("/api/v1/auth/android/login", json={"username": username, "password": password})
                    assert response.status_code == 200
                    return {"Authorization": "Bearer " + response.json()["access_token"]}

                e, a = await login(employee), await login(admin)
                base = "/api/v1"
                customer = {"name": "Cliente sintético " + prefix, "phone": "0990000099", "email": prefix + "@example.invalid"}
                key = str(uuid4())
                headers = {**e, "Idempotency-Key": key}
                first = await client.post(base + "/customers", headers=headers, json=customer)
                assert first.status_code == 201
                replay = await client.post(base + "/customers", headers=headers, json=customer)
                assert replay.status_code == 201 and replay.json() == first.json()
                cid = first.json()["id"]
                assert set(first.json()) == {"id"}
                changed = await client.post(base + "/customers", headers=headers, json={**customer, "name": "Otro " + prefix})
                assert changed.status_code == 409 and changed.json()["code"] == "idempotency_conflict"
                result = await client.get(base + "/operations/" + key, headers=e, params={"operation": "createCustomer"})
                assert result.status_code == 200
                assert result.json() == {"status": "completed", "operation": "createCustomer", "resource_type": "customer", "resource_id": cid, "response_code": 201, "ticket_id": None, "return_id": None}
                assert (await client.get(base + "/operations/" + key, headers=a, params={"operation": "createCustomer"})).status_code == 404
                assert (await client.get(base + "/operations/" + key, params={"operation": "createCustomer"})).status_code == 401
                assert (await client.post(base + "/customers", headers={**e, "Idempotency-Key": "invalid"}, json=customer)).status_code == 422
                duplicate_headers = [*e.items(), ("Idempotency-Key", key), ("Idempotency-Key", key)]
                assert (await client.post(base + "/customers", headers=duplicate_headers, json=customer)).status_code == 422
                # HTTP list and audit are the public visibility seams, not mock SQL.
                listing = await client.get(base + "/customers", headers=e, params={"limit": 100})
                matching = [c for c in listing.json()["items"] if c["name"] == customer["name"]]
                assert len(matching) == 1 and matching[0]["id"] == cid
                today = str(datetime.now(ZoneInfo("America/Guayaquil")).date())
                audited = await client.get(base + "/audit", headers=a, params={"from": today, "to": today, "actor_id": str(employee_id), "action": "customer.create", "limit": 100})
                assert audited.status_code == 200
                assert len(audited.json()["items"]) == 1 and audited.json()["items"][0]["entity_id"] == cid
                # Persistence control: ledger uses the keyed digest and only the UUID result,
                # never the name, phone or email in a result snapshot.
                with psycopg.connect(url) as conn:
                    record = conn.execute(
                        "SELECT request_hash,result_snapshot FROM atelier.idempotency_keys WHERE user_id=%s AND operation='createCustomer' AND key=%s",
                        (employee_id, key),
                    ).fetchall()
                    assert len(record) == 1 and record[0][1] == {"id": cid}
                    from app.operations import request_digest
                    expected = request_digest(app.state.settings.auth_secret.encode(), "POST", base + "/customers", customer)
                    assert record[0][0] == expected
                # Legacy client remains allowed; same key belongs to a different authenticated user.
                legacy = await client.post(base + "/customers", headers=e, json={"name": "Legado " + prefix, "phone": "0990000011"})
                assert legacy.status_code == 201 and legacy.json()["id"] != cid
                independent = await client.post(base + "/customers", headers={**a, "Idempotency-Key": key}, json={"name": "Independiente " + prefix, "phone": "0990000012"})
                assert independent.status_code == 201 and independent.json()["id"] != cid
                own_result = await client.get(base + "/operations/" + key, headers=a, params={"operation": "createCustomer"})
                assert own_result.json()["resource_id"] == independent.json()["id"]

    asyncio.run(scenario())
