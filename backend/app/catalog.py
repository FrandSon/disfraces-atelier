"""Catálogo, clientes, disponibilidad y tarifas (B06/B07).

El local único es el ámbito de autorización. Identidad/rol/CSRF se verifican
mediante auth; los cambios sensibles consumen reautenticación en su transacción.
La disponibilidad de lectura nunca sustituye los locks y exclusión de alquiler.
"""
from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date, datetime
import base64
import hashlib
import hmac
import json
import re
from typing import Annotated, Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, UUID4, field_validator, model_validator
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError, SQLAlchemyError

from .auth import Principal, audit, consume_reauth, lock_principal, require_admin, require_user
from .operations import begin_operation, finish_operation

router = APIRouter(prefix="/api/v1", tags=["Catálogo"])
BUSINESS_TZ = ZoneInfo("America/Guayaquil")
Name = Annotated[str, Field(min_length=1, max_length=120, strict=True)]
Category = Annotated[str, Field(min_length=1, max_length=80, strict=True)]
Size = Annotated[str, Field(min_length=1, max_length=30, strict=True)]
SKU = Annotated[str, Field(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,39}$", strict=True)]
Version = Annotated[int, Field(ge=1, le=2_147_483_647, strict=True)]
Money = Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,9})\.[0-9]{2}$", strict=True)]
Percent = Annotated[str, Field(pattern=r"^(100\.00|(?:0|[1-9][0-9]?)\.[0-9]{2})$", strict=True)]
Quantity = Annotated[int, Field(ge=1, le=1000, strict=True)]
Reason = Annotated[str, Field(min_length=3, max_length=500, strict=True)]
Description = Annotated[str, Field(max_length=1000, strict=True)]
StrictBoolean = Annotated[bool, Field(strict=True)]
PhysicalDisposition = Literal["disponible", "en_lavanderia", "en_reparacion", "danado", "dado_de_baja"]
InventoryState = Literal["disponible", "reservado", "alquilado", "en_lavanderia", "en_reparacion", "danado", "dado_de_baja", "pendiente_inspeccion"]
Condition = Literal["bueno", "manchado", "danado", "faltante"]
DateString = Annotated[str, Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$", strict=True)]
Cursor = Annotated[str | None, Query(min_length=1, max_length=512, pattern=r"^[A-Za-z0-9_-]+$")]
Limit = Annotated[int, Query(ge=1, le=100)]
User = Annotated[Principal, Depends(require_user)]
Admin = Annotated[Principal, Depends(require_admin)]


def fail(status: int, code: str | None = None):
    raise HTTPException(status_code=status, detail=code)


def today() -> date:
    return datetime.now(BUSINESS_TZ).date()


def parse_business_date(value: str) -> date:
    try:
        if not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            raise ValueError
        result = date.fromisoformat(value)
        # El rango inclusivo debe poder expresarse como un intervalo PostgreSQL.
        if result == date.max:
            raise ValueError
        return result
    except (ValueError, TypeError):
        fail(422, "validation_error")


class DTO(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def no_explicit_null(cls, values):
        # Los campos opcionales del contrato se omiten; no admiten null en entradas.
        if isinstance(values, dict):
            if any(v is None for v in values.values()):
                raise ValueError("Omitir campos opcionales vacíos")
            if any(isinstance(v, str) and "\x00" in v for v in values.values()):
                raise ValueError("Texto inválido")
        return values

    @field_validator("name", "category", "size", "reason", check_fields=False)
    @classmethod
    def visible_text(cls, value):
        if value is not None and (not value.strip() or any(ord(c) < 32 or ord(c) == 127 for c in value)):
            raise ValueError("Se requiere texto")
        return value


class CreateCustomer(DTO):
    name: Name
    phone: Annotated[str, Field(pattern=r"^[+0-9][0-9 ()-]{6,23}$", strict=True)]
    email: Annotated[str, Field(min_length=3, max_length=254, strict=True)] | None = None

    @field_validator("email")
    @classmethod
    def email_shape(cls, value):
        if value is not None:
            # Dirección convencional; no consulta externa ni envío de PII.
            if not re.fullmatch(r"[^@\s<>]+@[^@\s<>.]+(?:\.[^@\s<>.]+)+", value) or len(value.split("@")[0]) > 64 or any(ord(c) < 32 or ord(c) == 127 for c in value):
                raise ValueError("Correo inválido")
        return value


class CreateModel(DTO):
    name: Name
    category: Category
    description: Description


class UpdateModel(DTO):
    name: Name | None = None
    category: Category | None = None
    description: Description | None = None
    active: StrictBoolean | None = None
    version: Version

    @model_validator(mode="after")
    def has_changes(self):
        if self.model_fields_set == {"version"}:
            raise ValueError("Indique al menos un cambio")
        return self


class CreateComponent(DTO):
    name: Name
    expected_qty: Quantity
    condition: Condition
    replacement_cost: Money


class CreateComponentOnUnit(CreateComponent):
    version: Version


class UpdateComponent(DTO):
    name: Name | None = None
    expected_qty: Quantity | None = None
    condition: Condition | None = None
    replacement_cost: Money | None = None
    active: StrictBoolean | None = None
    version: Version

    @model_validator(mode="after")
    def has_changes(self):
        if self.model_fields_set == {"version"}:
            raise ValueError("Indique al menos un cambio")
        return self


class CreateUnit(DTO):
    sku: SKU
    model_id: UUID4
    size: Size
    components: Annotated[list[CreateComponent], Field(max_length=100)]

    @model_validator(mode="after")
    def unique_pieces(self):
        names = [p.name for p in self.components]
        if len(set(names)) != len(names):
            raise ValueError("Nombres de componentes repetidos")
        return self


class UpdateUnit(DTO):
    size: Size | None = None
    physical_state: PhysicalDisposition | None = None
    reason: Reason
    version: Version

    @model_validator(mode="after")
    def has_changes(self):
        if self.size is None and self.physical_state is None:
            raise ValueError("Indique al menos un cambio")
        if len(self.reason.strip()) < 3:
            raise ValueError("Motivo requerido")
        return self


class CreateTariff(DTO):
    model_id: UUID4
    valid_from: DateString
    base_days: Annotated[int, Field(ge=1, le=366, strict=True)]
    base_price: Money
    extra_day: Money
    late_day: Money
    cleaning: Money
    repair: Money
    advance_pct: Percent
    deposit: Money


@asynccontextmanager
async def transaction(request: Request):
    engine = request.app.state.database.engine
    if engine is None:
        fail(503)
    try:
        async with engine.begin() as conn:
            yield conn
    except IntegrityError:
        fail(409, "conflict")
    except DBAPIError as exc:
        code = getattr(exc.orig, "sqlstate", None)
        if code in {"40001", "40P01", "55P03", "57014"}:
            fail(409, "conflict")
        fail(503)
    except SQLAlchemyError:
        fail(503)


async def one(conn, sql, params):
    result = await conn.execute(text(sql), params)
    return result.mappings().one_or_none()


async def required(conn, sql, params):
    row = await one(conn, sql, params)
    if row is None:
        fail(404)
    return row


async def many(conn, sql, params):
    result = await conn.execute(text(sql), params)
    return list(result.mappings().all())


def forbid_extra_query(request: Request, allowed: set[str]):
    pairs = request.query_params.multi_items()
    names = [k for k, _ in pairs]
    if len(names) != len(set(names)) or not set(names) <= allowed:
        fail(422, "validation_error")


def _cursor_key(request: Request) -> bytes:
    settings = request.app.state.auth.settings if hasattr(request.app.state, "auth") else request.app.state.settings
    secret = settings.auth_secret
    if not isinstance(secret, str) or len(secret) < 32:
        fail(503)
    return hmac.digest(secret.encode(), b"atelier-catalog-cursor-v1", "sha256")


def _b64(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def _unb64(value: str) -> bytes:
    return base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)


def _filter_signature(route: str, filters: dict, principal: Principal) -> str:
    payload = {"route": route, "filters": filters, "user": str(principal.user_id), "order": "uuid-asc"}
    encoded = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str).encode()
    return hashlib.sha256(encoded).hexdigest()


def cursor_read(request, cursor, route, filters, principal):
    if cursor is None:
        return None
    key = _cursor_key(request)
    try:
        raw = _unb64(cursor)
        payload, tag = raw[:-32], raw[-32:]
        if not hmac.compare_digest(hmac.digest(key, payload, "sha256"), tag):
            raise ValueError
        data = json.loads(payload)
        if set(data) != {"f", "last"} or data["f"] != _filter_signature(route, filters, principal):
            raise ValueError
        uid = UUID(data["last"])
        if uid.version != 4:
            raise ValueError
        return uid
    except (ValueError, TypeError, KeyError, OverflowError):
        fail(422, "validation_error")


def page(request, rows, limit, route, filters, principal, serialize):
    next_cursor = None
    if len(rows) > limit:
        payload = json.dumps({"f": _filter_signature(route, filters, principal),
                              "last": str(rows[limit-1]["id"])},
                             separators=(",", ":")).encode()
        next_cursor = _b64(payload + hmac.digest(_cursor_key(request), payload, "sha256"))
    return {"items": [serialize(r) for r in rows[:limit]], "next_cursor": next_cursor}


def masked_phone(phone: str) -> str:
    # Evita devolver el número completo o formas de contacto alternativas.
    digits = "".join(c for c in phone if c.isascii() and c.isdigit())
    return "***" + digits[-3:] if len(digits) >= 4 else "***"


def row_dict(row):
    return dict(row)


def component_dict(row):
    return {**dict(row), "replacement_cost": f"{row['replacement_cost']:.2f}"}


def tariff_dict(row):
    result = dict(row)
    for key in ("base_price", "extra_day", "late_day", "cleaning", "repair", "advance_pct", "deposit"):
        result[key] = f"{row[key]:.2f}"
    return result


def check_version(row, version):
    if row["version"] != version:
        fail(409, "version_conflict")
    if version >= 2_147_483_647:
        fail(409, "version_conflict")


async def lock_model(conn, model_id):
    return await required(conn, "SELECT id,active,version FROM atelier.models WHERE id=:id FOR UPDATE", {"id": model_id})


async def lock_unit(conn, unit_id, version=None):
    row = await required(conn, """SELECT id,model_id,size,physical_state::text AS physical_state,version
        FROM atelier.units WHERE id=:id FOR UPDATE""", {"id": unit_id})
    if version is not None:
        check_version(row, version)
    return row


async def active_allocations(conn, unit_id):
    return await many(conn, """SELECT status::text AS status FROM atelier.allocations
          WHERE unit_id=:id AND status IN ('reservado','alquilado')""", {"id": unit_id})


@router.post("/customers", status_code=201, operation_id="createCustomer")
async def create_customer(request: Request, dto: CreateCustomer, principal: User):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        # Optional for older clients; any supplied header is validated and bound
        # to the authenticated user and exact DTO by the existing operation ledger.
        key_present = bool(request.headers.getlist("Idempotency-Key"))
        claim = await begin_operation(conn, request, principal, "createCustomer", dto) if key_present else None
        if claim is not None and claim.replay is not None:
            return claim.replay[1]
        uid = uuid4()
        await conn.execute(text("INSERT INTO atelier.customers(id,name,phone,email) VALUES (:id,:name,:phone,:email)"),
                           {"id": uid, **dto.model_dump()})
        await audit(conn, request, action="customer.create", actor_id=principal.user_id, entity_type="customer", entity_id=uid)
        result = {"id": str(uid)}
        if claim is not None:
            await finish_operation(conn, claim, uid, 201, result)
    return result


@router.get("/customers", operation_id="listCustomers")
async def list_customers(request: Request, principal: User, cursor: Cursor = None, limit: Limit = 25):
    forbid_extra_query(request, {"cursor", "limit"})
    filters = {}
    last = cursor_read(request, cursor, "customers", filters, principal)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        rows = await many(conn, """SELECT id,name,phone FROM atelier.customers
           WHERE active AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid))
           ORDER BY id LIMIT :count""", {"last": last, "count": limit+1})
    return page(request, rows, limit, "customers", filters, principal,
                lambda r: {"id": r["id"], "name": r["name"], "masked_phone": masked_phone(r["phone"])})


@router.get("/customers/{id}", operation_id="getCustomer")
async def get_customer(request: Request, id: UUID4, principal: User):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        row = await required(conn, "SELECT id,name,phone,email FROM atelier.customers WHERE id=:id AND active", {"id": id})
    return dict(row)


@router.get("/models", operation_id="listModels")
async def list_models(request: Request, principal: User, category: Annotated[str | None, Query(min_length=1, max_length=80)] = None,
                      cursor: Cursor = None, limit: Limit = 25):
    forbid_extra_query(request, {"category", "cursor", "limit"})
    filters = {"category": category}
    last = cursor_read(request, cursor, "models", filters, principal)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        rows = await many(conn, """SELECT id,name,category,description,active,version FROM atelier.models
            WHERE (CAST(:category AS text) IS NULL OR category=:category)
              AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid))
            ORDER BY id LIMIT :count""", {"category": category, "last": last, "count": limit+1})
    return page(request, rows, limit, "models", filters, principal, row_dict)


@router.post("/models", status_code=201, operation_id="createModel")
async def create_model(request: Request, dto: CreateModel, principal: User):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        uid = uuid4()
        await conn.execute(text("INSERT INTO atelier.models(id,name,category,description) VALUES (:id,:name,:category,:description)"),
                           {"id": uid, **dto.model_dump()})
        await audit(conn, request, action="model.create", actor_id=principal.user_id, entity_type="model", entity_id=uid)
    return {"id": uid}


@router.patch("/models/{id}", operation_id="updateModel")
async def update_model(request: Request, id: UUID4, dto: UpdateModel, principal: Admin):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        old = await lock_model(conn, id)
        check_version(old, dto.version)
        if dto.active is False and old["active"]:
            # Modelo se bloquea antes de catálogo/unidades y transacciones de confirmación.
            pending = await one(conn, """SELECT a.id FROM atelier.allocations a
               WHERE a.model_id=:id AND a.status IN ('reservado','alquilado') LIMIT 1""", {"id": id})
            if pending is not None:
                fail(409, "invalid_transition")
        await consume_reauth(conn, request, principal, "updateModel")
        row = await required(conn, """UPDATE atelier.models SET name=COALESCE(:name,name),
            category=COALESCE(:category,category),description=COALESCE(:description,description),
            active=COALESCE(:active,active),version=version+1 WHERE id=:id
            RETURNING id,active,version""", {"id": id, **dto.model_dump()})
        await audit(conn, request, action="model.update", actor_id=principal.user_id, entity_type="model", entity_id=id,
                    safe_details={"version": row["version"], "after_active": row["active"]})
    return dict(row)


# Consulta parametrizada y común al detalle, listado y resultado de modificación.
# Rango inclusivo [inicio, fin]; PostgreSQL normaliza daterange a [inicio, fin+1).
UNIT_READ = """WITH inventory AS (
 SELECT u.id,u.sku,u.model_id,u.size,u.physical_state::text AS physical_state,u.version,
    CASE
      WHEN u.physical_state<>'disponible' THEN u.physical_state::text
      WHEN EXISTS(SELECT 1 FROM atelier.allocations a WHERE a.unit_id=u.id AND a.status='alquilado'
        AND (a.period && daterange(CAST(:start AS date),CAST(:end AS date),'[]')
          OR (CAST(:start AS date)<=CAST(:today AS date) AND CAST(:end AS date)>=CAST(:today AS date)
            AND upper(a.period)<=CAST(:today AS date)))) THEN 'alquilado'
      WHEN EXISTS(SELECT 1 FROM atelier.allocations a WHERE a.unit_id=u.id AND a.status='reservado'
        AND a.period && daterange(CAST(:start AS date),CAST(:end AS date),'[]')) THEN 'reservado'
      ELSE 'disponible'
    END AS state,
    m.active AS model_active,u.last_return_date
 FROM atelier.units u JOIN atelier.models m ON m.id=u.model_id
 WHERE (CAST(:id AS uuid) IS NULL OR u.id=CAST(:id AS uuid))
   AND (CAST(:model_id AS uuid) IS NULL OR u.model_id=CAST(:model_id AS uuid))
   AND (CAST(:sku AS text) IS NULL OR u.sku=:sku)
   AND (CAST(:size AS text) IS NULL OR u.size=:size)
   AND (CAST(:category AS text) IS NULL OR m.category=:category)
   AND (CAST(:last AS uuid) IS NULL OR u.id>CAST(:last AS uuid))
)
SELECT id,sku,model_id,size,state,physical_state,
 model_active,
 EXISTS (SELECT 1 FROM atelier.tariff_versions tv WHERE tv.model_id=inventory.model_id
         AND tv.valid_from<=CAST(:today AS date)) AS pricing_ready,
 (state='disponible' AND model_active AND (last_return_date IS NULL OR last_return_date<CAST(:start AS date))) AS available,
 version
FROM inventory WHERE (CAST(:state AS text) IS NULL OR state=:state)
ORDER BY id LIMIT :count"""


def range_params(start: str | None, end: str | None):
    current = today()
    if (start is None) != (end is None):
        fail(422, "validation_error")
    first = parse_business_date(start) if start else current
    last = parse_business_date(end) if end else current
    if last < first or (last-first).days > 365:
        fail(422, "validation_error")
    return first, last, current


def unit_args(*, id=None, model_id=None, sku=None, size=None, category=None, state=None, last=None, count=1,
              start=None, end=None, current=None):
    return {"id": id, "model_id": model_id, "sku": sku, "size": size, "category": category, "state": state,
            "last": last, "count": count, "start": start or today(), "end": end or today(), "today": current or today()}


async def unit_state(conn, id):
    return await required(conn, UNIT_READ, unit_args(id=id))


@router.get("/units", operation_id="listUnits")
async def list_units(request: Request, principal: User, model_id: UUID4 | None = None,
                     sku: Annotated[str | None, Query(pattern=r"^[A-Z0-9][A-Z0-9_-]{0,39}$")] = None,
                     size: Annotated[str | None, Query(min_length=1, max_length=30)] = None,
                     category: Annotated[str | None, Query(min_length=1, max_length=80)] = None,
                     state: InventoryState | None = None,
                     from_date: Annotated[str | None, Query(alias="from", pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")] = None,
                     to_date: Annotated[str | None, Query(alias="to", pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")] = None,
                     cursor: Cursor = None, limit: Limit = 25):
    forbid_extra_query(request, {"model_id","sku","size","category","state","from","to","cursor","limit"})
    first, final, current = range_params(from_date, to_date)
    filters = {"sku": sku, "size": size, "category": category, "state": state, "from": str(first), "to": str(final)}
    # Conservar la forma anterior de la consulta sin filtro de modelo.
    if model_id is not None:
        filters["model_id"] = str(model_id)
    last = cursor_read(request, cursor, "units", filters, principal)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        rows = await many(conn, UNIT_READ,
             unit_args(model_id=model_id,sku=sku,size=size,category=category,state=state,last=last,count=limit+1,
                       start=first,end=final,current=current))
    return page(request, rows, limit, "units", filters, principal, row_dict)


async def insert_component(conn, unit_id, dto):
    cid = uuid4()
    await conn.execute(text("""INSERT INTO atelier.components(id,unit_id,name,expected_qty,condition,replacement_cost)
          VALUES (:id,:unit_id,:name,:expected_qty,CAST(:condition AS atelier.piece_condition),CAST(:replacement_cost AS numeric))"""),
          {"id": cid, "unit_id": unit_id, **dto.model_dump(exclude={"version"})})
    return cid


@router.post("/units", status_code=201, operation_id="createUnit")
async def create_unit(request: Request, dto: CreateUnit, principal: User):
    if dto.components and principal.role != "administrador":
        async with transaction(request) as conn:
            await audit(conn, request, action="unit.create.denied", actor_id=principal.user_id,
                        entity_type="unit", result="denied")
        fail(403)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        model = await lock_model(conn, dto.model_id)
        if not model["active"]:
            fail(409, "invalid_transition")
        if dto.components:
            await consume_reauth(conn, request, principal, "createUnit")
        uid = uuid4()
        await conn.execute(text("INSERT INTO atelier.units(id,model_id,sku,size) VALUES (:id,:model_id,:sku,:size)"),
                           {"id":uid,"model_id":dto.model_id,"sku":dto.sku,"size":dto.size})
        for piece in dto.components:
            await insert_component(conn, uid, piece)
        await audit(conn, request, action="unit.create", actor_id=principal.user_id, entity_type="unit", entity_id=uid)
    return {"id": uid, "version": 1}


@router.get("/units/{id}", operation_id="getUnit")
async def get_unit(request: Request, id: UUID4, principal: User):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        unit = await unit_state(conn, id)
        components = await many(conn, """SELECT id,name,expected_qty,condition::text AS condition,replacement_cost,active
            FROM atelier.components WHERE unit_id=:id ORDER BY id LIMIT 100""", {"id":id})
    return {**dict(unit), "components": [component_dict(r) for r in components]}


@router.patch("/units/{id}", operation_id="updateUnit")
async def update_unit(request: Request, id: UUID4, dto: UpdateUnit, principal: User):
    if dto.physical_state == "dado_de_baja" and principal.role != "administrador":
        async with transaction(request) as conn:
            await audit(conn, request, action="unit.retire.denied", actor_id=principal.user_id,
                        entity_type="unit", entity_id=id, result="denied")
        fail(403)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        old = await lock_unit(conn, id, dto.version)
        old_state = old["physical_state"]
        if old_state in {"pendiente_inspeccion","dado_de_baja"}:
            fail(409, "invalid_transition")
        allocations = await active_allocations(conn, id)
        state_changed = dto.physical_state is not None and dto.physical_state != old_state
        size_changed = dto.size is not None and dto.size != old["size"]
        if (allocations and (size_changed or dto.physical_state == "dado_de_baja")
                or any(a["status"] == "alquilado" for a in allocations) and state_changed):
            fail(409, "invalid_transition")
        if dto.physical_state == "dado_de_baja":
            await consume_reauth(conn, request, principal, "updateUnit")
        await conn.execute(text("""UPDATE atelier.units SET size=COALESCE(:size,size),
           physical_state=COALESCE(CAST(:physical_state AS atelier.physical_state),physical_state),
           version=version+1 WHERE id=:id"""),
           {"id":id,"size":dto.size,"physical_state":dto.physical_state})
        if state_changed:
            await conn.execute(text("""INSERT INTO atelier.unit_events(unit_id,actor_id,old_state,new_state,reason)
             VALUES (:id,:actor,CAST(:old AS atelier.physical_state),CAST(:new AS atelier.physical_state),:reason)"""),
             {"id":id,"actor":principal.user_id,"old":old_state,"new":dto.physical_state,"reason":dto.reason})
        row = await unit_state(conn, id)
        await audit(conn, request, action="unit.update", actor_id=principal.user_id, entity_type="unit", entity_id=id,
                    safe_details={"version":row["version"],"to_state":row["physical_state"]})
    return {k: row[k] for k in ("id","state","physical_state","version")}


async def editable_components(conn, unit_id, version):
    row = await lock_unit(conn, unit_id, version)
    if row["physical_state"] in {"pendiente_inspeccion","dado_de_baja"} or await active_allocations(conn, unit_id):
        fail(409, "invalid_transition")
    return row


async def advance_unit_version(conn, id):
    row = await required(conn, "UPDATE atelier.units SET version=version+1 WHERE id=:id RETURNING version", {"id":id})
    return row["version"]


@router.post("/units/{id}/components", status_code=201, operation_id="createComponent")
async def create_component(request: Request, id: UUID4, dto: CreateComponentOnUnit, principal: Admin):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        await editable_components(conn, id, dto.version)
        count = await conn.scalar(text("SELECT count(*) FROM atelier.components WHERE unit_id=:id"), {"id":id})
        if count >= 100:
            fail(409, "conflict")
        await consume_reauth(conn, request, principal, "createComponent")
        cid = await insert_component(conn, id, dto)
        version = await advance_unit_version(conn, id)
        await audit(conn, request, action="component.create", actor_id=principal.user_id, entity_type="component", entity_id=cid,
                    safe_details={"version":version})
    return {"id": cid, "version": version}


@router.patch("/units/{id}/components/{component_id}", operation_id="updateComponent")
async def update_component(request: Request, id: UUID4, component_id: UUID4, dto: UpdateComponent, principal: Admin):
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        await editable_components(conn, id, dto.version)
        await required(conn, "SELECT id FROM atelier.components WHERE id=:cid AND unit_id=:uid", {"cid":component_id,"uid":id})
        await consume_reauth(conn, request, principal, "updateComponent")
        row = await required(conn, """UPDATE atelier.components SET name=COALESCE(:name,name),
            expected_qty=COALESCE(:expected_qty,expected_qty),
            condition=COALESCE(CAST(:condition AS atelier.piece_condition),condition),
            replacement_cost=COALESCE(CAST(:replacement_cost AS numeric),replacement_cost),
            active=COALESCE(:active,active)
            WHERE id=:cid AND unit_id=:uid RETURNING id,name,expected_qty,condition::text AS condition,replacement_cost,active""",
            {"cid":component_id,"uid":id,**dto.model_dump()})
        version = await advance_unit_version(conn, id)
        await audit(conn, request, action="component.update", actor_id=principal.user_id, entity_type="component", entity_id=component_id,
                    safe_details={"version":version,"after_active":row["active"]})
    return {**component_dict(row),"unit_version":version}


@router.get("/tariffs", operation_id="listTariffs")
async def list_tariffs(request: Request, model_id: UUID4, principal: User, cursor: Cursor = None, limit: Limit = 25):
    forbid_extra_query(request, {"model_id","cursor","limit"})
    filters = {"model_id":str(model_id)}
    last = cursor_read(request, cursor, "tariffs", filters, principal)
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        await required(conn, "SELECT id FROM atelier.models WHERE id=:id", {"id":model_id})
        rows = await many(conn, """SELECT id,model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit
         FROM atelier.tariff_versions WHERE model_id=:model_id
           AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid)) ORDER BY id LIMIT :count""",
         {"model_id":model_id,"last":last,"count":limit+1})
    return page(request, rows, limit, "tariffs", filters, principal, tariff_dict)


@router.post("/tariffs", status_code=201, operation_id="createTariff")
async def create_tariff(request: Request, dto: CreateTariff, principal: Admin):
    valid_from = parse_business_date(dto.valid_from)
    if valid_from < today():
        fail(409, "invalid_transition")
    async with transaction(request) as conn:
        await lock_principal(conn, principal)
        model = await lock_model(conn, dto.model_id)
        if not model["active"]:
            fail(409, "invalid_transition")
        await consume_reauth(conn, request, principal, "createTariff")
        tid = uuid4()
        await conn.execute(text("""INSERT INTO atelier.tariff_versions(id,model_id,valid_from,base_days,base_price,
            extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
            VALUES (:id,:model_id,:valid_from,:base_days,CAST(:base_price AS numeric),CAST(:extra_day AS numeric),
            CAST(:late_day AS numeric),CAST(:cleaning AS numeric),CAST(:repair AS numeric),
            CAST(:advance_pct AS numeric),CAST(:deposit AS numeric),:author_id)"""),
            {**dto.model_dump(),"valid_from":valid_from,"id":tid,"author_id":principal.user_id})
        await audit(conn, request, action="tariff.create", actor_id=principal.user_id, entity_type="tariff", entity_id=tid)
    return {"id":tid}
