"""Demostración optativa local. Nunca se incluye en la imagen de runtime."""
from datetime import timedelta
from getpass import getpass
import json
import os
from pathlib import Path
import secrets
from uuid import uuid4

from fastapi.testclient import TestClient
import psycopg
from sqlalchemy.engine import make_url

from app.main import create_app
from app.security import password_hasher
from app.settings import Settings

PRODUCTS = Path(__file__).with_name("demo_collection.json")
CUSTOMERS = tuple((name, f"000000000{i}", f"cliente{i}@example.test")
                  for i, name in enumerate(("Luna Telar", "Sol Botón", "Nube Seda", "Mar Lino", "Alba Hilo")))
MODEL_IDS = json.loads(Path(__file__).with_name("demo_models.json").read_text())
STAFF = {"admin.demo": "administrador", "empleado.demo": "empleado"}
STAFF_IDS = {"admin.demo": "a72acb26-033a-4eee-9ab7-d0fb7c3e0803",
             "empleado.demo": "7c5bcdb5-28af-45fd-aefd-e1dd6add50ae"}
SCENARIOS = ("reserva", "alquiler", "inspeccion", "liquidacion", "limpieza")
LOCAL_SCENARIOS = (*SCENARIOS, "reserva-ensayo", "alquiler-escena", "reparacion", "limpieza-especial")
LOCAL_CUSTOMERS = (*CUSTOMERS, *((name, f"000000000{i}", f"cliente{i}@example.test")
                                  for i, name in enumerate(("Iris Trama", "Ámbar Raso", "Luz Satén", "Duna Tul"), 5)))


def collection(expanded):
    products = json.loads(PRODUCTS.read_text(encoding="utf8"))
    if expanded:
        products.extend([
            dict(id=16, name="Astrónomo de medianoche", category="Fantasía",
                 description="Túnica azul petróleo con constelaciones bordadas en cobre y puños marfil.",
                 sizes=["S", "M", "L"]),
            dict(id=17, name="Capa de viajera", category="Época",
                 description="Capa de paño ocre con pliegues, cuello de terciopelo y broche de latón.",
                 sizes=["M", "L", "XL"]),
        ])
    return products


def target():
    raw = os.environ["ATELIER_DEMO_URL"]
    url = make_url(raw)
    if (os.getenv("APP_ENV") != "local" or url.drivername != "postgresql"
            or url.username != "app_runtime" or url.host != "127.0.0.1"
            or url.database != "atelier_lab_demo" or url.query
            or any(os.getenv(k) for k in ("PGHOSTADDR", "PGSERVICE", "PGOPTIONS"))):
        raise RuntimeError("Se requiere atelier_lab_demo local con app_runtime")
    return url.render_as_string(hide_password=False)


def populate(conn, passwords, today, *, expanded=False):
    def insert(sql, args):
        return conn.execute(sql, args).fetchone()[0]

    with conn.transaction():
        for name, role in STAFF.items():
            user = insert("""INSERT INTO atelier.users(id,username,password_hash,role,must_reset)
                VALUES(%s,%s,%s,%s,false) RETURNING id""",
                          (STAFF_IDS[name], name, password_hasher().hash(passwords[name]), role))
            if role == "administrador":
                admin = user
        for customer in (LOCAL_CUSTOMERS if expanded else CUSTOMERS):
            insert("INSERT INTO atelier.customers(name,phone,email) VALUES(%s,%s,%s) RETURNING id",
                   customer)
        for p in collection(expanded):
            model = insert("""INSERT INTO atelier.models(id,name,category,description)
                VALUES(%s,%s,%s,%s) RETURNING id""", (MODEL_IDS[str(p["id"])], p["name"], p["category"], p["description"]))
            conn.execute("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,
                base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
                VALUES(%s,%s,2,%s,5,7,8,12,25,30,%s)""",
                         (model, today, 10 + p["id"] * 2, admin))
            for size in p["sizes"]:
                unit = insert("INSERT INTO atelier.units(model_id,sku,size) VALUES(%s,%s,%s) RETURNING id",
                              (model, f"AT-{p['id']:02}-{size}", size))
                conn.execute("""INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost)
                    VALUES(%s,'Funda de vestuario',1,'bueno',12)""", (unit,))


def scenario(client, conn, today, i, kind):
    def call(path, body=None):
        headers = {"Idempotency-Key": str(uuid4())}
        response = client.get(path) if body is None else client.post(path, json=body, headers=headers)
        if response.status_code not in (200, 201):
            raise RuntimeError(f"Operación de demostración {kind} HTTP {response.status_code}")
        return response.json()

    unit, piece = conn.execute("""SELECT u.id,c.id FROM atelier.units u JOIN atelier.components c
        ON c.unit_id=u.id WHERE u.sku LIKE %s ORDER BY u.sku LIMIT 1""", (f"AT-{i+1:02}-%",)).fetchone()
    customer = conn.execute("SELECT id FROM atelier.customers WHERE email=%s",
                            (f"cliente{i}@example.test",)).fetchone()[0]
    ref = "DEMO-" + kind.upper()
    operation = kind.split("-")[0] if kind in {"reserva-ensayo", "alquiler-escena"} else kind
    existing = conn.execute("SELECT ticket_id FROM atelier.payment_receipts WHERE receipt_reference=%s",
                            (ref,)).fetchone()
    if not existing:
        start = today + timedelta(days=3 if operation == "reserva" else 0)
        terms = dict(unit_ids=[str(unit)], pickup_date=str(start), due_date=str(start + timedelta(days=i%3)),
                     mode="reservation" if operation == "reserva" else "immediate")
        quote = call("/quotes", terms)
        if operation != "reserva":
            terms["components"] = [dict(component_id=str(piece), qty=1, condition="bueno")]
        ticket = call("/tickets", dict(**terms, customer_id=str(customer),
                      quote_hash=quote["quote_hash"], payment_reference=ref))["id"]
    else:
        ticket = str(existing[0])
    if operation in {"reserva", "alquiler"}:
        return
    detail = call("/tickets/" + ticket)
    if detail["settlement_id"]:
        return
    if detail["return_id"]:
        result = call("/returns/" + detail["return_id"])
    else:
        item = dict(ticket_component_id=detail["components"][0]["id"],
                    qty=0 if kind == "liquidacion" else 1, condition="faltante" if kind == "liquidacion" else "bueno")
        incidents = []
        if kind in {"reparacion", "limpieza-especial"}:
            repair = kind == "reparacion"
            item["condition"] = "danado" if repair else "manchado"
            incidents.append(dict(unit_id=str(unit), ticket_component_id=item["ticket_component_id"],
                                  kind="repair" if repair else "cleaning",
                                  detail="Costura de la funda abierta" if repair else "Mancha en la funda"))
        result = call("/tickets/" + ticket + "/return",
                      dict(version=detail["version"], items=[item], incidents=incidents))
    if kind in {"liquidacion", "limpieza", "limpieza-especial"}:
        disposition = dict(unit_id=str(unit), physical_state="en_reparacion" if kind == "liquidacion" else "en_lavanderia",
                           reason="Reponer funda" if kind == "liquidacion" else ("Tratar mancha de la funda" if kind == "limpieza-especial" else "Lavado ordinario"))
        call("/returns/" + result["return_id"] + "/settle",
             dict(version=result["version"], confirmed=True, reference=ref+"-FIN", dispositions=[disposition]))


def already_seeded(conn, *, expanded=False):
    """Solo escribir en una base vacía. Una muestra parcial requiere otra base."""
    users = conn.execute("SELECT username,role,id::text FROM atelier.users LIMIT 3").fetchall()
    if not users:
        occupied = conn.execute("""
            SELECT EXISTS(SELECT FROM atelier.customers) OR EXISTS(SELECT FROM atelier.models)
                OR EXISTS(SELECT FROM atelier.units) OR EXISTS(SELECT FROM atelier.tickets)
                OR EXISTS(SELECT FROM atelier.audit_summary) OR EXISTS(SELECT FROM atelier.login_limits)
                OR EXISTS(SELECT FROM atelier.payment_receipts)
        """).fetchone()[0]
        if not occupied:
            return False
    elif set(users) == {(name, role, STAFF_IDS[name]) for name, role in STAFF.items()}:
        products = collection(expanded)
        expected_customers = LOCAL_CUSTOMERS if expanded else CUSTOMERS
        models = {row[0] for row in conn.execute("SELECT id::text FROM atelier.models")}
        units = {row for row in conn.execute("SELECT sku,model_id::text FROM atelier.units")}
        customers = conn.execute("SELECT name,phone,email FROM atelier.customers LIMIT %s", (len(expected_customers) + 1,)).fetchall()
        receipts = {row[0] for row in conn.execute("SELECT receipt_reference FROM atelier.payment_receipts")}
        expected = {"DEMO-" + kind.upper() for kind in (LOCAL_SCENARIOS if expanded else SCENARIOS)}
        if expanded:
            expected.add("DEMO-LIMPIEZA-ESPECIAL-FIN")
        if (models == {MODEL_IDS[str(p["id"])] for p in products}
                and units == {(f"AT-{p['id']:02}-{size}", MODEL_IDS[str(p["id"])]) for p in products for size in p["sizes"]}
                and len(customers) == len(expected_customers) and set(customers) == set(expected_customers)
                and receipts == expected | {"DEMO-LIMPIEZA-FIN", "DEMO-LIQUIDACION-FIN"}):
            return True
    raise RuntimeError("Datos ajenos o muestra incompleta. Usa una base local de demostración nueva.")


def seed(passwords):
    url = target()
    parsed = make_url(url)
    with psycopg.connect(host="127.0.0.1", port=parsed.port or 5432, user=parsed.username,
                         dbname=parsed.database, password=parsed.password, autocommit=True) as conn:
        db, user, today = conn.execute("""SELECT current_database(),current_user,
            (now() AT TIME ZONE 'America/Guayaquil')::date""").fetchone()
        if db != "atelier_lab_demo" or user != "app_runtime":
            raise RuntimeError("Destino inesperado")
        conn.execute("SELECT pg_advisory_lock(408272)")
        if already_seeded(conn, expanded=True):
            print("Demostración ya cargada.")
            return
        populate(conn, passwords, today, expanded=True)
        app = create_app(Settings(database_url=url, auth_secret=secrets.token_urlsafe(48),
                                  app_origin="https://atelier.test"))
        with TestClient(app, base_url="https://atelier.test/api/v1/") as client:
            login = client.post("/auth/android/login", json={"username":"empleado.demo",
                                "password":passwords["empleado.demo"]})
            login.raise_for_status()
            client.headers["Authorization"] = "Bearer " + login.json()["access_token"]
            try:
                for i, kind in enumerate(LOCAL_SCENARIOS):
                    scenario(client, conn, today, i, kind)
            finally:
                client.post("/auth/logout").raise_for_status()
    print("Demostración local cargada.")


if __name__ == "__main__":
    target()
    credentials = {name: os.getenv("DEMO_" + name.split(".")[0].upper()) or getpass(name + " · contraseña local ") for name in STAFF}
    if len(set(credentials.values())) != 2 or any(not 20 <= len(p) <= 128 for p in credentials.values()):
        raise SystemExit("Usa dos contraseñas aleatorias distintas de 20 a 128 caracteres.")
    seed(credentials)
