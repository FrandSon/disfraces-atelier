"""B08/B09. Precio, agenda y operación de tickets se deciden en PostgreSQL/API.

Los comandos financieros son transaccionales e idempotentes. El orden de locks
compartido con el catálogo es modelos, unidades (UUID ascendente); las acciones de
un ticket también bloquean su cabecera antes de leer las asignaciones.
"""
from __future__ import annotations

import base64
import hmac
import json
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError, IntegrityError, SQLAlchemyError

from .auth import Principal, audit, lock_principal, require_user
from .catalog import cursor_read, page, forbid_extra_query
from .operations import begin_operation, finish_operation

router = APIRouter(prefix="/api/v1", tags=["Alquileres"])
User = Annotated[Principal, Depends(require_user)]
Identifier = Annotated[str, Field(strict=True, pattern=r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")]
Date = Annotated[str, Field(strict=True, pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$")]
Version = Annotated[int, Field(strict=True, ge=1, le=2147483647)]
Reason = Annotated[str, Field(strict=True, min_length=3, max_length=500)]
Reference = Annotated[str, Field(strict=True, pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$")]
QuoteHash = Annotated[str, Field(strict=True, min_length=43, max_length=128, pattern=r"^[A-Za-z0-9_-]+$")]
Condition = Literal["bueno", "manchado", "danado", "faltante"]
State = Literal["reservado", "alquilado", "en_inspeccion", "liquidado", "cancelado", "expirado"]
Cursor = Annotated[str | None, Query(min_length=1, max_length=512, pattern=r"^[A-Za-z0-9_-]+$")]
Limit = Annotated[int, Query(ge=1, le=100)]
CENT = Decimal("0.01")
ZERO = Decimal("0.00")
MAX_MONEY = Decimal("9999999999.99")


def fail(status: int, code: str | None = None):
    raise HTTPException(status_code=status, detail=code)


def business_date(value: str) -> date:
    try:
        d = date.fromisoformat(value)
        if d == date.max or d.isoformat() != value:
            raise ValueError
        return d
    except (TypeError, ValueError):
        fail(422)


class DTO(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @model_validator(mode="before")
    @classmethod
    def omit_null(cls, obj):
        if isinstance(obj, dict) and any(value is None for value in obj.values()):
            raise ValueError("Omita campos opcionales vacíos")
        return obj

    @field_validator("reason", "consent_note", check_fields=False)
    @classmethod
    def reason_text(cls, value):
        if len(value.strip()) < 3:
            raise ValueError("Motivo requerido")
        return value


class Quote(DTO):
    unit_ids: Annotated[list[Identifier], Field(min_length=1, max_length=50)]
    pickup_date: Date
    due_date: Date
    mode: Literal["reservation", "immediate"]

    @model_validator(mode="after")
    def check_dates(self):
        if len(set(self.unit_ids)) != len(self.unit_ids):
            raise ValueError("Unidades repetidas")
        try:
            pickup = date.fromisoformat(self.pickup_date)
            due = date.fromisoformat(self.due_date)
        except ValueError:
            raise ValueError("Fecha inválida") from None
        if due == date.max or not 0 <= (due-pickup).days <= 365:
            raise ValueError("Período inválido")
        return self


class DeliveryComponent(DTO):
    component_id: Identifier
    qty: Annotated[int, Field(strict=True, ge=0, le=1000)]
    condition: Condition


class ReservationRequest(Quote):
    customer_id: Identifier
    quote_hash: QuoteHash
    payment_reference: Reference | None = None
    mode: Literal["reservation"]


class ImmediateRequest(Quote):
    customer_id: Identifier
    quote_hash: QuoteHash
    payment_reference: Reference | None = None
    mode: Literal["immediate"]
    components: Annotated[list[DeliveryComponent], Field(max_length=500)]


TicketRequest = Annotated[ReservationRequest | ImmediateRequest, Field(discriminator="mode")]


class Cancel(DTO):
    version: Version
    reason: Reason


class Deliver(DTO):
    version: Version
    components: Annotated[list[DeliveryComponent], Field(max_length=500)]
    payment_reference: Reference | None = None


class Extend(DTO):
    version: Version
    new_due: Date
    consent_recorded: Annotated[bool, Field(strict=True)]
    consent_note: Reason
    payment_reference: Reference | None = None

    @field_validator("consent_recorded")
    @classmethod
    def consent_required(cls, value):
        if value is not True:
            raise ValueError("Consentimiento obligatorio")
        return value


class Reassign(DTO):
    version: Version
    old_unit_id: Identifier
    new_unit_id: Identifier
    reason: Reason


@asynccontextmanager
async def transaction(request: Request):
    engine = request.app.state.database.engine
    if engine is None:
        fail(503)
    try:
        async with engine.begin() as conn:
            yield conn
    except IntegrityError as exc:
        sqlstate = getattr(exc.orig, "sqlstate", None)
        constraint = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
        if sqlstate == "23P01" or constraint == "allocation_one_active_rental":
            fail(409, "unit_unavailable")
        if sqlstate == "23505" and ("payment_receipts" in constraint or "payments" in constraint):
            fail(409, "payment_reference_conflict")
        if sqlstate == "22003":
            fail(422)
        fail(409, "invalid_transition")
    except DBAPIError as exc:
        code = getattr(exc.orig, "sqlstate", None)
        if code == "22003":
            fail(422)
        if code in {"40001","40P01","55P03","57014"}:
            fail(409, "conflict")
        fail(503)
    except SQLAlchemyError:
        fail(503)


async def one(conn, statement, **params):
    return (await conn.execute(text(statement), params)).mappings().one_or_none()


async def many(conn, statement, **params):
    return list((await conn.execute(text(statement), params)).mappings().all())


async def execute(conn, statement, **params):
    return await conn.execute(text(statement), params)


async def current_day(conn):
    return (await conn.scalar(text("SELECT (now() AT TIME ZONE 'America/Guayaquil')::date")))


async def expire(request):
    # Una transacción corta separada, nunca retiene locks mientras se cotiza o cobra.
    async with transaction(request) as conn:
        await execute(conn, "SELECT atelier.expire_reservations()")


def checked_money(value: Decimal) -> Decimal:
    if not value.is_finite() or not ZERO <= value <= MAX_MONEY:
        fail(422)
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def money(value: Decimal) -> str:
    return f"{checked_money(value):.2f}"


def ids(values):
    return [UUID(str(v)) for v in values]


def normalized_secret(request):
    value = request.app.state.settings.auth_secret
    if not isinstance(value, str) or len(value) < 32:
        fail(503)
    return hmac.digest(value.encode(), b"atelier-quote-v1", "sha256")


async def lock_units(conn, unit_ids):
    unit_ids = sorted(set(ids(unit_ids)))
    model_ids = await many(conn, """SELECT DISTINCT model_id FROM atelier.units
             WHERE id=ANY(CAST(:ids AS uuid[])) ORDER BY model_id""", ids=unit_ids)
    mids = [r["model_id"] for r in model_ids]
    if not mids:
        fail(404)
    await many(conn, """SELECT id FROM atelier.models
             WHERE id=ANY(CAST(:ids AS uuid[])) ORDER BY id FOR UPDATE""", ids=mids)
    rows = await many(conn, """SELECT u.id,u.model_id,u.size,u.physical_state::text AS physical_state,
              u.last_return_date,u.version,m.active AS model_active
          FROM atelier.units u JOIN atelier.models m ON m.id=u.model_id
          WHERE u.id=ANY(CAST(:ids AS uuid[])) ORDER BY u.id FOR UPDATE OF u""", ids=unit_ids)
    if len(rows) != len(unit_ids):
        fail(404)
    return {r["id"]: r for r in rows}


async def check_available(conn, unit, pickup, due, today, *, own_allocation=None, physical_now=False):
    if (not unit["model_active"] or unit["physical_state"] != "disponible"
          or (unit["last_return_date"] is not None and pickup <= unit["last_return_date"])):
        fail(409, "unit_unavailable")
    conflict = await one(conn, """SELECT id FROM atelier.allocations
      WHERE unit_id=:unit AND status IN ('reservado','alquilado')
        AND (CAST(:own AS uuid) IS NULL OR id<>CAST(:own AS uuid))
        AND (period && daterange(:pickup,:due,'[]')
             OR (status='alquilado' AND (:physical_now OR (:pickup<=:today AND upper(period)<=:today))))
      LIMIT 1""", unit=unit["id"], own=own_allocation, pickup=pickup, due=due,
      physical_now=physical_now, today=today)
    if conflict:
        fail(409, "unit_unavailable")


async def quote_data(conn, dto: Quote):
    today = await current_day(conn)
    pickup, due = business_date(dto.pickup_date), business_date(dto.due_date)
    if pickup < today or (dto.mode == "immediate" and pickup != today):
        fail(422)
    units = await lock_units(conn, dto.unit_ids)
    model_ids = list({u["model_id"] for u in units.values()})
    tariffs = await many(conn, """SELECT DISTINCT ON (model_id) id,model_id,base_days,
        base_price,extra_day,advance_pct,deposit FROM atelier.tariff_versions
        WHERE model_id=ANY(CAST(:ids AS uuid[])) AND valid_from<=:today
        ORDER BY model_id,valid_from DESC""", ids=model_ids, today=today)
    by_model = {r["model_id"]:r for r in tariffs}
    components = await many(conn, """SELECT id,unit_id,expected_qty,condition::text AS condition,
        name,replacement_cost FROM atelier.components WHERE active AND unit_id=ANY(CAST(:ids AS uuid[]))
        ORDER BY unit_id,id""", ids=list(units))
    if len(components) > 500:
        fail(422)
    for unit in units.values():
        if (not unit["model_active"] or unit["physical_state"] != "disponible"
            or (unit["last_return_date"] is not None and pickup <= unit["last_return_date"])):
            fail(409,"unit_unavailable")
    conflict=await one(conn,"""SELECT id FROM atelier.allocations
        WHERE unit_id=ANY(CAST(:ids AS uuid[])) AND status IN ('reservado','alquilado')
        AND (period && daterange(:pickup,:due,'[]') OR
             (status='alquilado' AND (:physical_now OR (:pickup<=:today AND upper(period)<=:today))))
        LIMIT 1""",ids=list(units),pickup=pickup,due=due,today=today,
        physical_now=dto.mode=="immediate")
    if conflict:
        fail(409,"unit_unavailable")
    lines = []
    days = (due-pickup).days + 1
    for unit in units.values():
        tariff = by_model.get(unit["model_id"])
        if not tariff:
            fail(409, "quote_changed")
        price = checked_money(tariff["base_price"] + max(0, days-tariff["base_days"])*tariff["extra_day"])
        lines.append({"unit_id":unit["id"],"model_id":unit["model_id"],"tariff_id":tariff["id"],
                      "price":price,"deposit":tariff["deposit"],"advance_pct":tariff["advance_pct"],
                      "version":unit["version"]})
    total = checked_money(sum((r["price"] for r in lines), ZERO))
    deposits = checked_money(sum((r["deposit"] for r in lines), ZERO))
    advance = checked_money(sum((r["price"]*r["advance_pct"]/Decimal(100) for r in lines), ZERO)) if dto.mode == "reservation" else ZERO
    checked_money(total + deposits)
    return {"pickup":pickup,"due":due,"today":today,"lines":lines,"total":total,
            "advance":advance,"deposits":deposits,"components":components}


def signed_quote(request, principal, dto, data, deadline: int):
    # El cliente no puede modificar precio, fecha, modo, versión física ni términos.
    canonical = json.dumps(
        {"user":str(principal.user_id),"ids":sorted(dto.unit_ids),"pickup":dto.pickup_date,
         "due":dto.due_date,"mode":dto.mode,"today":str(data["today"]),"deadline":deadline,
         "lines":data["lines"],"terms":[dict(c) for c in data["components"]]},
        sort_keys=True,separators=(",",":"),default=str,ensure_ascii=True,
    ).encode()
    sig = hmac.digest(normalized_secret(request),canonical,"sha256")
    return base64.urlsafe_b64encode(deadline.to_bytes(8,"big")+sig).decode().rstrip("=")


def check_quote(request, principal, dto, data):
    try:
        raw = base64.b64decode(dto.quote_hash+"="*(-len(dto.quote_hash)%4),altchars=b"-_",validate=True)
        if len(raw) != 40:
            raise ValueError
        deadline = int.from_bytes(raw[:8],"big")
        now = int(datetime.now(timezone.utc).timestamp())
        if not now < deadline <= now+900 or not hmac.compare_digest(
            signed_quote(request,principal,dto,data,deadline),dto.quote_hash
        ):
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        fail(409, "quote_changed")


@router.post("/quotes", operation_id="createQuote")
async def create_quote(request: Request, dto: Quote, principal: User):
    forbid_extra_query(request,set())
    await expire(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        data = await quote_data(conn,dto)
        deadline = int(datetime.now(timezone.utc).timestamp())+900
        token = signed_quote(request,principal,dto,data,deadline)
    return {"total":money(data["total"]),"advance":money(data["advance"]),
            "deposit":money(data["deposits"]),"balance":money(data["total"]-data["advance"]),
            "quote_hash":token,"expires_at":datetime.fromtimestamp(deadline,timezone.utc).isoformat().replace("+00:00","Z")}


# Lista/reconstrucción de Ticket. Consultas por lote; no N+1 para resumen de listados.
TICKET_SELECT = """SELECT t.id,t.status::text AS status,t.version,t.customer_id,t.pickup_date,t.due_date,
    (t.status='alquilado' AND t.due_date<:today) AS overdue,
    (t.status='reservado' AND EXISTS(SELECT 1 FROM atelier.allocations a JOIN atelier.units u ON u.id=a.unit_id
      WHERE a.ticket_id=t.id AND a.status='reservado' AND (
       u.physical_state<>'disponible' OR EXISTS(SELECT 1 FROM atelier.allocations old
            WHERE old.unit_id=a.unit_id AND old.status='alquilado' AND upper(old.period)<=:today)
      ))) AS affected
    FROM atelier.tickets t"""


async def ticket_rows(conn, ticket_ids, today):
    return await many(conn,TICKET_SELECT+" WHERE t.id=ANY(CAST(:ids AS uuid[])) ORDER BY t.id",ids=ticket_ids,today=today)


async def ticket_summaries(conn, tickets, today):
    if not tickets:
        return []
    keys = [r["id"] for r in tickets]
    allocations = await many(conn, """SELECT a.ticket_id,a.unit_id,a.agreed_price,a.deposit,a.tariff_version_id,
       u.physical_state::text AS physical_state,
       EXISTS(SELECT 1 FROM atelier.allocations old WHERE old.unit_id=a.unit_id AND old.status='alquilado'
              AND upper(old.period)<=:today) AS previous_overdue
       FROM atelier.allocations a JOIN atelier.units u ON u.id=a.unit_id
       WHERE a.ticket_id=ANY(CAST(:ids AS uuid[])) AND NOT EXISTS(
            SELECT 1 FROM atelier.allocations successor WHERE successor.replaces_allocation_id=a.id)
       ORDER BY a.ticket_id,a.unit_id""",ids=keys,today=today)
    paid = await many(conn, """SELECT p.ticket_id,p.kind::text AS kind,sum(p.amount) AS amount
      FROM atelier.payments p WHERE p.ticket_id=ANY(CAST(:ids AS uuid[])) AND p.kind IN ('advance','rent')
       AND NOT EXISTS(SELECT 1 FROM atelier.payments rev WHERE rev.reversal_of=p.id)
      GROUP BY p.ticket_id,p.kind""",ids=keys)
    by_ticket = {tid:[] for tid in keys}
    for r in allocations:
        by_ticket[r["ticket_id"]].append(r)
    sums = {(r["ticket_id"],r["kind"]):r["amount"] for r in paid}
    result = []
    for ticket in tickets:
        tid = ticket["id"]
        rows = by_ticket[tid]
        # Cabecera y asignaciones se crean juntas; cero filas indica incoherencia de datos.
        if not rows:
            fail(503)
        total = checked_money(sum((r["agreed_price"] for r in rows),ZERO))
        deposit = checked_money(sum((r["deposit"] for r in rows),ZERO))
        advance = sums.get((tid,"advance"),ZERO)
        rent = sums.get((tid,"rent"),ZERO)
        reasons = set()
        if ticket["status"] == "reservado":
            for r in rows:
                if r["previous_overdue"]:
                    reasons.add("overdue_previous_rental")
                if r["physical_state"] == "pendiente_inspeccion":
                    reasons.add("pending_inspection")
                elif r["physical_state"] != "disponible":
                    reasons.add("unsuitable_physical_state")
        result.append({
            "id":str(tid),"status":ticket["status"],"version":ticket["version"],
            "customer_id":str(ticket["customer_id"]),"pickup_date":str(ticket["pickup_date"]),
            "due_date":str(ticket["due_date"]),"units":[{"unit_id":str(r["unit_id"]),
                "price":money(r["agreed_price"]),"deposit":money(r["deposit"]),
                "tariff_version_id":str(r["tariff_version_id"])} for r in rows],
            "total":money(total),"advance":money(advance),"balance":money(max(ZERO,total-rent-advance)),
            "deposit":money(deposit),"overdue":bool(ticket["overdue"]),
            "affected":bool(reasons),"affected_reasons":sorted(reasons),
        })
    return result


async def summary(conn, tid):
    today = await current_day(conn)
    tickets = await ticket_rows(conn,[tid],today)
    if not tickets:
        fail(404)
    return (await ticket_summaries(conn,tickets,today))[0]


@router.get("/tickets",operation_id="listTickets")
async def list_tickets(request: Request, principal: User, status: State | None = None,
    affected: bool | None = None, from_date: Annotated[str | None, Query(alias="from")] = None,
    to_date: Annotated[str | None, Query(alias="to")] = None, customer_id: Identifier | None = None,
    cursor: Cursor = None, limit: Limit = 25):
    forbid_extra_query(request,{"status","affected","from","to","customer_id","cursor","limit"})
    if "affected" in request.query_params and request.query_params["affected"] not in {"true","false"}:
        fail(422)
    first = business_date(from_date) if from_date is not None else None
    final = business_date(to_date) if to_date is not None else None
    if first is not None and final is not None and final<first:
        fail(422)
    filters = {"status":status,"affected":affected,"from":from_date,"to":to_date,"customer_id":customer_id}
    last = cursor_read(request,cursor,"tickets",filters,principal)
    await expire(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        today = await current_day(conn)
        rows = await many(conn,"WITH filtered AS ("+TICKET_SELECT+""")
          SELECT filtered.*, (SELECT name FROM atelier.customers c WHERE c.id=filtered.customer_id) AS customer_name
          FROM filtered WHERE (CAST(:status AS text) IS NULL OR status=:status)
          AND (CAST(:affected AS bool) IS NULL OR affected=:affected)
          AND (CAST(:first AS date) IS NULL OR due_date>=CAST(:first AS date))
          AND (CAST(:final AS date) IS NULL OR pickup_date<=CAST(:final AS date))
          AND (CAST(:customer AS uuid) IS NULL OR customer_id=CAST(:customer AS uuid))
          AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid))
          ORDER BY id LIMIT :count""",status=status,affected=affected,first=first,final=final,
          customer=UUID(customer_id) if customer_id else None,last=last,count=limit+1,today=today)
        summaries = await ticket_summaries(conn,rows[:limit],today)
        # Sólo listado autenticado. No persistir nombres en respuestas idempotentes.
        for summary_row, ticket_row in zip(summaries, rows[:limit], strict=True):
            summary_row["customer_name"] = ticket_row["customer_name"]
        continuation = page(request,rows,limit,"tickets",filters,principal,lambda r:None)["next_cursor"]
    return {"items":summaries,"next_cursor":continuation}


@router.get("/tickets/{id}",operation_id="getTicket")
async def get_ticket(request: Request, id: Identifier, principal: User,
                     payments_cursor: Cursor = None, payments_limit: Limit = 25):
    forbid_extra_query(request,{"payments_cursor","payments_limit"})
    filters = {"ticket_id":id}
    last = cursor_read(request,payments_cursor,"payments",filters,principal)
    await expire(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        tid = UUID(id)
        result = await summary(conn,tid)
        terms = await many(conn, """SELECT c.id,c.component_id,c.unit_id,c.name_snapshot AS name,
         c.expected_qty,c.replacement_cost FROM atelier.allocation_component_terms c JOIN atelier.allocations a ON a.id=c.allocation_id
         WHERE a.ticket_id=:id AND a.status NOT IN ('cancelado','expirado') ORDER BY c.id""",id=tid)
        components = await many(conn, """SELECT c.id,c.component_id,c.unit_id,c.name_snapshot AS name,
          c.delivered_qty,c.condition_out::text AS condition_out,c.replacement_cost
          FROM atelier.ticket_components c JOIN atelier.allocations a ON a.id=c.allocation_id
          WHERE a.ticket_id=:id ORDER BY c.id""",id=tid)
        payments = await many(conn, """SELECT id,kind::text AS kind,amount,receipt_reference,reversal_of
          FROM atelier.payments WHERE ticket_id=:id AND (CAST(:last AS uuid) IS NULL OR id>CAST(:last AS uuid))
          ORDER BY id LIMIT :count""",id=tid,last=last,count=payments_limit+1)
        returned = await one(conn, """SELECT r.id AS return_id,s.id AS settlement_id FROM atelier.returns r
          LEFT JOIN atelier.settlements s ON s.return_id=r.id WHERE r.ticket_id=:id""",id=tid)
        def component(r):
            return {**dict(r),"id":str(r["id"]),"component_id":str(r["component_id"]),
                    "unit_id":str(r["unit_id"]),"replacement_cost":money(r["replacement_cost"])}
        def payment(r):
            return {**dict(r),"id":str(r["id"]),"amount":money(r["amount"]),
                    "reversal_of":str(r["reversal_of"]) if r["reversal_of"] else None}
        p = page(request,payments,payments_limit,"payments",filters,principal,payment)
        result.update(component_terms=[component(r) for r in terms],components=[component(r) for r in components],
          payments=p["items"],payments_next_cursor=p["next_cursor"],
          return_id=str(returned["return_id"]) if returned else None,
          settlement_id=str(returned["settlement_id"]) if returned and returned["settlement_id"] else None)
    return result


async def locked_ticket(conn, tid, version, state):
    row = await one(conn,"""SELECT id,status::text AS status,version,pickup_date,due_date FROM atelier.tickets
        WHERE id=:id FOR UPDATE""",id=tid)
    if not row:
        fail(404)
    if row["version"] != version:
        fail(409, "version_conflict")
    if row["status"] != state:
        fail(409, "invalid_transition")
    return row


async def active_allocations(conn, tid, state):
    return await many(conn,"""SELECT a.id,a.unit_id,a.model_id,a.tariff_version_id,a.agreed_price,a.deposit,a.advance_pct,
         lower(a.period) AS pickup,upper(a.period)-1 AS due,t.base_days,t.extra_day,t.base_price
      FROM atelier.allocations a JOIN atelier.tariff_versions t ON t.id=a.tariff_version_id
      WHERE a.ticket_id=:id AND a.status::text=:state ORDER BY a.unit_id""",id=tid,state=state)


async def insert_allocation(conn, tid, row, pickup, due, state, replacement=None):
    aid = uuid4()
    await execute(conn, """INSERT INTO atelier.allocations
      (id,ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct,replaces_allocation_id)
      VALUES (:id,:ticket,:unit,:model,daterange(:pickup,:due,'[]'),CAST(:state AS atelier.allocation_state),
              :tariff,:price,:deposit,:advance_pct,:replacement)""",
      id=aid,ticket=tid,unit=row["unit_id"],model=row["model_id"],pickup=pickup,due=due,
      state=state,tariff=row.get("tariff_id",row.get("tariff_version_id")),
      price=row.get("price",row.get("agreed_price")),deposit=row["deposit"],advance_pct=row["advance_pct"],
      replacement=replacement)
    return aid


async def add_payments(conn, tid, actor, reference, lines):
    items = [(kind,checked_money(amount)) for kind,amount in lines if amount>ZERO]
    if not items:
        if reference is not None:
            fail(422)
        return
    if reference is None:
        fail(422)
    await execute(conn,"""INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id)
      VALUES (:ticket,:receipt,:actor)""",ticket=tid,receipt=reference,actor=actor)
    for kind,amount in items:
        await execute(conn,"""INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference)
          VALUES (:ticket,CAST(:kind AS atelier.payment_kind),:amount,:actor,:ref,:receipt)""",
          ticket=tid,kind=kind,amount=amount,actor=actor,ref=str(uuid4()),receipt=reference)


async def record_components(conn, tid, components):
    terms = await many(conn,"""SELECT c.allocation_id,c.component_id,c.unit_id,c.name_snapshot,c.expected_qty,c.replacement_cost
       FROM atelier.allocation_component_terms c JOIN atelier.allocations a ON a.id=c.allocation_id
       WHERE a.ticket_id=:id AND a.status='alquilado' ORDER BY c.component_id""",id=tid)
    sent = {UUID(c.component_id):c for c in components}
    if len(sent)!=len(components) or set(sent)!={r["component_id"] for r in terms}:
        fail(422)
    for r in terms:
        piece=sent[r["component_id"]]
        if piece.qty>r["expected_qty"] or (piece.condition=="faltante" and piece.qty>0):
            fail(422)
        await execute(conn,"""INSERT INTO atelier.ticket_components
          (allocation_id,unit_id,component_id,name_snapshot,delivered_qty,condition_out,replacement_cost)
          VALUES (:allocation,:unit,:component,:name,:qty,CAST(:condition AS atelier.piece_condition),:cost)""",
          allocation=r["allocation_id"],unit=r["unit_id"],component=r["component_id"],name=r["name_snapshot"],
          qty=piece.qty,condition=piece.condition,cost=r["replacement_cost"])


def replay(claim):
    status, body = claim.replay
    return JSONResponse(body,status_code=status)


@router.post("/tickets",operation_id="createTicket",status_code=201)
async def create_ticket(request: Request,dto: TicketRequest,principal: User):
    await expire(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim = await begin_operation(conn,request,principal,"createTicket",dto.model_dump(mode="json",exclude_unset=True))
        if claim.replay is not None:
            return replay(claim)
        data = await quote_data(conn,dto)
        check_quote(request,principal,dto,data)
        cid = UUID(dto.customer_id)
        if not await one(conn,"SELECT id FROM atelier.customers WHERE id=:id AND active FOR SHARE",id=cid):
            fail(404)
        tid = uuid4()
        direct = dto.mode=="immediate"
        state = "alquilado" if direct else "reservado"
        await execute(conn,"""INSERT INTO atelier.tickets(id,customer_id,operator_id,status,pickup_date,due_date,delivered_at)
          VALUES (:id,:customer,:actor,CAST(:state AS atelier.ticket_state),:pickup,:due,
                  CASE WHEN :direct THEN now() ELSE NULL END)""",
          id=tid,customer=cid,actor=principal.user_id,state=state,pickup=data["pickup"],due=data["due"],direct=direct)
        for row in data["lines"]:
            await insert_allocation(conn,tid,row,data["pickup"],data["due"],state)
        if direct:
            await record_components(conn,tid,dto.components)
            lines=[("rent",data["total"]),("deposit_received",data["deposits"])]
        else:
            lines=[("advance",data["advance"])]
        await add_payments(conn,tid,principal.user_id,dto.payment_reference,lines)
        await audit(conn,request,action="ticket.create",actor_id=principal.user_id,
                    entity_type="ticket",entity_id=tid,safe_details={"operation":dto.mode,"count":len(data["lines"])})
        result = await summary(conn,tid)
        await finish_operation(conn,claim,tid,201,result)
    return JSONResponse(result,status_code=201)


@router.post("/tickets/{id}/cancel",operation_id="cancelTicket")
async def cancel_ticket(request: Request,id: Identifier,dto: Cancel,principal: User):
    await expire(request)
    tid=UUID(id)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"cancelTicket",dto)
        if claim.replay is not None:
            return replay(claim)
        await locked_ticket(conn,tid,dto.version,"reservado")
        rows=await active_allocations(conn,tid,"reservado")
        if not rows:
            fail(409,"invalid_transition")
        await lock_units(conn,[r["unit_id"] for r in rows])
        for r in rows:
            await execute(conn,"UPDATE atelier.allocations SET status='cancelado' WHERE id=:id",id=r["id"])
        await execute(conn,"""UPDATE atelier.tickets SET status='cancelado',closed_at=now(),version=version+1 WHERE id=:id""",id=tid)
        await audit(conn,request,action="ticket.cancel",actor_id=principal.user_id,entity_type="ticket",entity_id=tid,
                    safe_details={"reason_code":"operator_requested"})
        result=await summary(conn,tid)
        await finish_operation(conn,claim,tid,200,result)
    return result


@router.post("/tickets/{id}/deliver",operation_id="deliverTicket")
async def deliver_ticket(request: Request,id: Identifier,dto: Deliver,principal: User):
    await expire(request)
    tid=UUID(id)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"deliverTicket",dto.model_dump(mode="json",exclude_unset=True))
        if claim.replay is not None:
            return replay(claim)
        ticket=await locked_ticket(conn,tid,dto.version,"reservado")
        today=await current_day(conn)
        if ticket["pickup_date"]!=today:
            fail(409,"invalid_transition")
        rows=await active_allocations(conn,tid,"reservado")
        if not rows:
            fail(409,"invalid_transition")
        units=await lock_units(conn,[r["unit_id"] for r in rows])
        for r in rows:
            await check_available(conn,units[r["unit_id"]],r["pickup"],r["due"],today,own_allocation=r["id"],physical_now=True)
            await execute(conn,"UPDATE atelier.allocations SET status='alquilado' WHERE id=:id",id=r["id"])
        await record_components(conn,tid,dto.components)
        initial=await summary(conn,tid)
        balance=Decimal(initial["balance"])
        deposit=Decimal(initial["deposit"])
        await add_payments(conn,tid,principal.user_id,dto.payment_reference,[("rent",balance),("deposit_received",deposit)])
        await execute(conn,"UPDATE atelier.tickets SET status='alquilado',delivered_at=now(),version=version+1 WHERE id=:id",id=tid)
        await audit(conn,request,action="ticket.deliver",actor_id=principal.user_id,entity_type="ticket",entity_id=tid)
        result=await summary(conn,tid)
        await finish_operation(conn,claim,tid,200,result)
    return result


@router.post("/tickets/{id}/extend",operation_id="extendTicket")
async def extend_ticket(request: Request,id: Identifier,dto: Extend,principal: User):
    tid=UUID(id)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"extendTicket",dto.model_dump(mode="json",exclude_unset=True))
        if claim.replay is not None:
            return replay(claim)
        ticket=await locked_ticket(conn,tid,dto.version,"alquilado")
        today=await current_day(conn)
        new_due=business_date(dto.new_due)
        if today>ticket["due_date"] or new_due<=ticket["due_date"]:
            fail(409,"invalid_transition")
        if (new_due-ticket["pickup_date"]).days>365:
            fail(422)
        rows=await active_allocations(conn,tid,"alquilado")
        if not rows:
            fail(409,"invalid_transition")
        units=await lock_units(conn,[r["unit_id"] for r in rows])
        additional=ZERO
        for r in rows:
            await check_available(conn,units[r["unit_id"]],r["pickup"],new_due,today,own_allocation=r["id"])
            price=checked_money(r["base_price"]+max(0,(new_due-r["pickup"]).days+1-r["base_days"])*r["extra_day"])
            additional+=price-r["agreed_price"]
            await execute(conn,"""UPDATE atelier.allocations SET period=daterange(:pickup,:due,'[]'),
                agreed_price=:price WHERE id=:id""",pickup=r["pickup"],due=new_due,price=price,id=r["id"])
        additional=checked_money(additional)
        await execute(conn,"""INSERT INTO atelier.extensions(ticket_id,old_due,new_due,amount,actor_id,consent_note)
           VALUES(:id,:old,:new,:amount,:actor,:note)""",id=tid,old=ticket["due_date"],new=new_due,
           amount=additional,actor=principal.user_id,note=dto.consent_note)
        await add_payments(conn,tid,principal.user_id,dto.payment_reference,[("rent",additional)])
        await execute(conn,"UPDATE atelier.tickets SET due_date=:due,version=version+1 WHERE id=:id",due=new_due,id=tid)
        await audit(conn,request,action="ticket.extend",actor_id=principal.user_id,entity_type="ticket",entity_id=tid,
                    safe_details={"operation":"extension_consent","version":dto.version+1})
        result=await summary(conn,tid)
        checked_money(Decimal(result["total"])+Decimal(result["deposit"]))
        await finish_operation(conn,claim,tid,200,result)
    return result


@router.post("/tickets/{id}/reassign",operation_id="reassignUnit")
async def reassign_ticket(request: Request,id: Identifier,dto: Reassign,principal: User):
    await expire(request)
    tid=UUID(id)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"reassignUnit",dto)
        if claim.replay is not None:
            return replay(claim)
        await locked_ticket(conn,tid,dto.version,"reservado")
        rows=await active_allocations(conn,tid,"reservado")
        old_id,new_id=UUID(dto.old_unit_id),UUID(dto.new_unit_id)
        old=next((r for r in rows if r["unit_id"]==old_id),None)
        if old is None or new_id==old_id or any(r["unit_id"]==new_id for r in rows):
            fail(422)
        units=await lock_units(conn,[old_id,new_id])
        if units[old_id]["model_id"]!=units[new_id]["model_id"] or units[old_id]["size"]!=units[new_id]["size"]:
            fail(409,"unit_unavailable")
        await check_available(conn,units[new_id],old["pickup"],old["due"],await current_day(conn))
        await execute(conn,"UPDATE atelier.allocations SET status='cancelado' WHERE id=:id",id=old["id"])
        await insert_allocation(conn,tid,{**dict(old),"unit_id":new_id},old["pickup"],old["due"],"reservado",old["id"])
        await execute(conn,"UPDATE atelier.tickets SET version=version+1 WHERE id=:id",id=tid)
        await audit(conn,request,action="ticket.reassign",actor_id=principal.user_id,entity_type="ticket",entity_id=tid,
                    safe_details={"reason_code":"replacement_requested","version":dto.version+1})
        result=await summary(conn,tid)
        await finish_operation(conn,claim,tid,200,result)
    return result
