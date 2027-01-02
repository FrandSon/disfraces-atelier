"""Devolución completa, liquidación y compensación del libro append-only."""
from contextlib import asynccontextmanager
from decimal import Decimal
from typing import Annotated, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, UUID4, model_validator
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, DBAPIError

from .auth import Principal, require_user, require_admin, consume_reauth, audit, lock_principal
from .operations import begin_operation, finish_operation

router = APIRouter(prefix="/api/v1")
Version = Annotated[int, Field(strict=True, ge=1, le=2147483647)]
Reason = Annotated[str, Field(min_length=3, max_length=500, strict=True)]
Reference = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$")]
Condition = Literal["bueno", "manchado", "danado", "faltante"]
ZERO = Decimal("0.00")


class DTO(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    @model_validator(mode="before")
    @classmethod
    def reject_null_and_coerced_confirmation(cls, data):
        if isinstance(data,dict):
            if any(v is None for v in data.values()) or ("confirmed" in data and data["confirmed"] is not True):
                raise ValueError("Campos explícitos inválidos")
        return data


class Item(DTO):
    ticket_component_id: UUID4
    qty: Annotated[int, Field(strict=True, ge=0, le=1000)]
    condition: Condition


class Incident(DTO):
    unit_id: UUID4
    ticket_component_id: UUID4 | None = None
    kind: Literal["late", "cleaning", "repair", "missing"]
    detail: Reason


class Receive(DTO):
    version: Version
    items: Annotated[list[Item], Field(max_length=500)]
    incidents: Annotated[list[Incident], Field(max_length=500)]


class Disposition(DTO):
    unit_id: UUID4
    physical_state: Literal["disponible", "en_lavanderia", "en_reparacion", "danado", "dado_de_baja"]
    reason: Reason


class Settle(DTO):
    version: Version
    confirmed: Literal[True]
    reference: Reference | None = None
    dispositions: Annotated[list[Disposition], Field(min_length=1, max_length=50)]


class Reverse(DTO):
    reason: Reason
    reference: Reference
    replacement_receipt_reference: Reference | None = None


def amounts(deposit: Decimal, charges: Decimal) -> tuple[Decimal, Decimal, Decimal]:
    retained = min(deposit, charges)
    return retained, deposit-retained, charges-retained


def money(value: Decimal) -> str:
    return f"{value:.2f}"


def check_query(request: Request):
    if request.query_params:
        raise HTTPException(422)


@asynccontextmanager
async def transaction(request):
    engine = request.app.state.database.engine
    if engine is None:
        raise HTTPException(503)
    try:
        async with engine.begin() as conn:
            yield conn
    except IntegrityError as exc:
        raise HTTPException(409, "payment_reference_conflict" if getattr(exc.orig, "sqlstate", "") == "23505" else "invalid_transition") from None
    except DBAPIError as exc:
        if getattr(exc.orig, "sqlstate", "") in {"55P03", "57014", "40P01", "40001"}:
            raise HTTPException(409) from None
        raise HTTPException(503) from None


async def one(conn, statement, **params):
    return (await conn.execute(text(statement), params)).mappings().first()


async def rows(conn, statement, **params):
    return (await conn.execute(text(statement), params)).mappings().all()


async def execute(conn, statement, **params):
    return await conn.execute(text(statement), params)


async def lock_ticket(conn, ticket_id, version=None, state=None):
    ticket = await one(conn, """SELECT *, (now() AT TIME ZONE 'America/Guayaquil')::date AS today
        FROM atelier.tickets WHERE id=:id FOR UPDATE""", id=ticket_id)
    if not ticket:
        raise HTTPException(404)
    if version is not None and ticket["version"] != version:
        raise HTTPException(409, "version_conflict")
    if state is not None and ticket["status"] != state:
        raise HTTPException(409, "invalid_transition")
    return ticket


async def allocations(conn, ticket_id, state):
    return await rows(conn, """SELECT a.id,a.unit_id,v.late_day,v.cleaning,v.repair,u.physical_state
      FROM atelier.allocations a JOIN atelier.tariff_versions v ON v.id=a.tariff_version_id
      JOIN atelier.units u ON u.id=a.unit_id WHERE a.ticket_id=:ticket AND a.status=:state
      ORDER BY a.unit_id FOR UPDATE OF u""", ticket=ticket_id, state=state)


async def deposit_total(conn, ticket_id):
    return await conn.scalar(text("""SELECT COALESCE(sum(p.amount),0) FROM atelier.payments p
        WHERE p.ticket_id=:ticket AND p.kind='deposit_received'
        AND NOT EXISTS(SELECT 1 FROM atelier.payments r WHERE r.reversal_of=p.id)"""), {"ticket":ticket_id})


async def return_result(conn, return_id, ticket, detail=False):
    charges = await rows(conn, """SELECT a.unit_id,i.ticket_component_id,i.kind,i.amount
      FROM atelier.incidents i JOIN atelier.allocations a ON a.id=i.allocation_id
      WHERE i.return_id=:rid ORDER BY a.unit_id,i.kind,i.ticket_component_id""", rid=return_id)
    labels = {"late":"Mora pactada", "cleaning":"Limpieza especial", "repair":"Reparación", "missing":"Piezas faltantes"}
    # Descripciones calculadas: no propagar texto libre a snapshot/recibo.
    result = [{"unit_id": str(c["unit_id"]), "ticket_component_id":str(c["ticket_component_id"]) if c["ticket_component_id"] else None,
               "kind":c["kind"], "amount":money(c["amount"]), "detail":labels[c["kind"]]} for c in charges]
    total = sum((c["amount"] for c in charges), ZERO)
    if total > Decimal("9999999999.99"):
        raise HTTPException(422)
    settlement = await one(conn, "SELECT * FROM atelier.settlements WHERE return_id=:rid", rid=return_id)
    if settlement:
        retained, refund, outstanding = (settlement[k] for k in ("retained","refunded","outstanding"))
    else:
        retained, refund, outstanding = amounts(await deposit_total(conn,ticket["id"]),total)
    data = {"return_id":str(return_id), "ticket_id":str(ticket["id"]), "version":ticket["version"],
            "charges":result, "retained":money(retained), "refund":money(refund), "outstanding":money(outstanding)}
    if detail:
        ins = await rows(conn,"""SELECT ticket_component_id,returned_qty,condition_in FROM atelier.inspections
             WHERE return_id=:rid ORDER BY ticket_component_id""",rid=return_id)
        data.update(status=ticket["status"], settlement=settlement_response(settlement,ticket) if settlement else None,
                    inspections=[{"ticket_component_id":str(i["ticket_component_id"]),"qty":i["returned_qty"],"condition":i["condition_in"]} for i in ins])
    return data


def settlement_response(s, ticket):
    return {"id":str(s["id"]), "retained":money(s["retained"]), "refunded":money(s["refunded"]),
            "outstanding":money(s["outstanding"]), "ticket_id":str(ticket["id"]), "version":ticket["version"]}


async def insert_incident(conn,rid,ticket,allocation,component,kind,detail,amount):
    if amount > Decimal("9999999999.99"):
        raise HTTPException(422)
    await execute(conn,"""INSERT INTO atelier.incidents(return_id,ticket_id,allocation_id,ticket_component_id,kind,detail,amount)
      VALUES(:rid,:ticket,:allocation,:component,:kind,:detail,:amount)""",rid=rid,ticket=ticket,allocation=allocation,
      component=component,kind=kind,detail=detail,amount=amount)


async def change_unit(conn, unit, actor, old, state, reason, received=False):
    if received:
        await execute(conn,"""UPDATE atelier.units SET physical_state=:state,last_return_date=(now() AT TIME ZONE 'America/Guayaquil')::date,
           version=version+1 WHERE id=:unit""",state=state,unit=unit)
    else:
        await execute(conn,"UPDATE atelier.units SET physical_state=:state,version=version+1 WHERE id=:unit",state=state,unit=unit)
    if old != state:
        await execute(conn,"""INSERT INTO atelier.unit_events(unit_id,actor_id,old_state,new_state,reason)
          VALUES(:unit,:actor,:old,:state,:reason)""",unit=unit,actor=actor,old=old,state=state,reason=reason)


async def receipt(conn,ticket,reference,actor):
    await execute(conn,"INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(:ticket,:reference,:actor)",
                  ticket=ticket,reference=reference,actor=actor)


async def payment(conn,ticket,kind,amount,actor,reference,reversal_of=None):
    pid=uuid4()
    await execute(conn,"""INSERT INTO atelier.payments(id,ticket_id,kind,amount,actor_id,reference,receipt_reference,reversal_of)
      VALUES(:id,:ticket,:kind,:amount,:actor,:internal,:reference,:original)""",id=pid,ticket=ticket,kind=kind,amount=amount,
      actor=actor,internal=str(pid),reference=reference,original=reversal_of)
    return pid


@router.post("/tickets/{id}/return")
async def receive_return(id: UUID4, payload: Receive, request: Request, principal: Principal=Depends(require_user)):
    check_query(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"receiveReturn",payload)
        if claim.replay:
            return JSONResponse(claim.replay[1],status_code=claim.replay[0])
        ticket=await lock_ticket(conn,id,payload.version,"alquilado")
        units=await allocations(conn,id,"alquilado")
        by_unit={a["unit_id"]:a for a in units}
        delivered=await rows(conn,"""SELECT c.id,c.allocation_id,c.unit_id,c.delivered_qty,c.replacement_cost
          FROM atelier.ticket_components c JOIN atelier.allocations a ON a.id=c.allocation_id
          WHERE a.ticket_id=:id AND a.status='alquilado'""",id=id)
        pieces={c["id"]:c for c in delivered}
        submitted={i.ticket_component_id:i for i in payload.items}
        if not units or len(submitted)!=len(payload.items) or submitted.keys()!=pieces.keys():
            raise HTTPException(422)
        for item in payload.items:
            if item.qty>pieces[item.ticket_component_id]["delivered_qty"] or (item.condition=="faltante" and item.qty!=0):
                raise HTTPException(422)
        rid=uuid4()
        await execute(conn,"INSERT INTO atelier.returns(id,ticket_id,actor_id) VALUES(:rid,:id,:actor)",rid=rid,id=id,actor=principal.user_id)
        missing={}
        for item in payload.items:
            piece=pieces[item.ticket_component_id]
            await execute(conn,"""INSERT INTO atelier.inspections(return_id,ticket_id,allocation_id,ticket_component_id,returned_qty,condition_in)
              VALUES(:rid,:ticket,:allocation,:component,:qty,:condition)""",rid=rid,ticket=id,allocation=piece["allocation_id"],
              component=item.ticket_component_id,qty=item.qty,condition=item.condition)
            if piece["delivered_qty"]>item.qty:
                missing[item.ticket_component_id]=(piece["delivered_qty"]-item.qty)*piece["replacement_cost"]
        seen=set()
        missing_notes={}
        for i in payload.incidents:
            # Tariffs for cleaning/repair are model-wide, so charge once per
            # unit and kind, not once per selected component. Missing pieces
            # retain their individually snapshotted replacement cost.
            key=(i.unit_id,i.ticket_component_id if i.kind=="missing" else None,i.kind)
            piece=pieces.get(i.ticket_component_id)
            if key in seen or i.unit_id not in by_unit or (i.ticket_component_id and (not piece or piece["unit_id"]!=i.unit_id)) or i.kind=="late":
                raise HTTPException(422)
            seen.add(key)
            if i.kind=="missing":
                if i.ticket_component_id not in missing:
                    raise HTTPException(422)
                missing_notes[i.ticket_component_id]=i.detail
                continue
            a=by_unit[i.unit_id]
            await insert_incident(conn,rid,id,a["id"],i.ticket_component_id,i.kind,i.detail,a[i.kind])
        for cid,amount in missing.items():
            await insert_incident(conn,rid,id,pieces[cid]["allocation_id"],cid,"missing",missing_notes.get(cid,"Cantidad faltante calculada"),amount)
        late=max(0,(ticket["today"]-ticket["due_date"]).days)
        for a in units:
            if late:
                await insert_incident(conn,rid,id,a["id"],None,"late","Días de mora calculados",late*a["late_day"])
            await change_unit(conn,a["unit_id"],principal.user_id,a["physical_state"],"pendiente_inspeccion","Recepción del alquiler",True)
        await execute(conn,"UPDATE atelier.allocations SET status='devuelto' WHERE ticket_id=:id AND status='alquilado'",id=id)
        await execute(conn,"UPDATE atelier.tickets SET status='en_inspeccion',version=version+1 WHERE id=:id",id=id)
        updated=await lock_ticket(conn,id)
        data=await return_result(conn,rid,updated)
        await audit(conn,request,action="return.receive",actor_id=principal.user_id,entity_type="return",entity_id=rid)
        await finish_operation(conn,claim,rid,200,data)
        return data


@router.get("/returns/{id}")
async def get_return(id: UUID4, request: Request, principal: Principal=Depends(require_user)):
    check_query(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        r=await one(conn,"SELECT ticket_id FROM atelier.returns WHERE id=:rid",rid=id)
        if not r:
            raise HTTPException(404)
        ticket=await lock_ticket(conn,r["ticket_id"])
        return await return_result(conn,id,ticket,True)


@router.post("/returns/{id}/settle")
async def settle_return(id: UUID4, payload: Settle, request: Request, principal: Principal=Depends(require_user)):
    check_query(request)
    if any(d.physical_state=="dado_de_baja" for d in payload.dispositions) and principal.role!="administrador":
        raise HTTPException(403)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"settleReturn",payload)
        if claim.replay:
            return JSONResponse(claim.replay[1],status_code=claim.replay[0])
        r=await one(conn,"SELECT ticket_id FROM atelier.returns WHERE id=:rid",rid=id)
        if not r:
            raise HTTPException(404)
        tid=r["ticket_id"]
        ticket=await lock_ticket(conn,tid,payload.version,"en_inspeccion")
        units=await allocations(conn,tid,"devuelto")
        dispositions={d.unit_id:d for d in payload.dispositions}
        if len(dispositions)!=len(payload.dispositions) or dispositions.keys()!={a["unit_id"] for a in units} or not units:
            raise HTTPException(422)
        if any(a["physical_state"]!="pendiente_inspeccion" for a in units):
            raise HTTPException(409,"invalid_transition")
        if any(d.physical_state=="dado_de_baja" for d in dispositions.values()):
            await consume_reauth(conn,request,principal,"settleReturn")
        deposit=await deposit_total(conn,tid)
        charges=await conn.scalar(text("SELECT COALESCE(sum(amount),0) FROM atelier.incidents WHERE return_id=:rid"),{"rid":id})
        retained,refund,outstanding=amounts(deposit,charges)
        if deposit and not payload.reference:
            raise HTTPException(422)
        sid=uuid4()
        await execute(conn,"""INSERT INTO atelier.settlements(id,return_id,deposit_received,charges,retained,refunded,outstanding,approved_by)
          VALUES(:sid,:rid,:deposit,:charges,:retained,:refund,:outstanding,:actor)""",
          sid=sid,rid=id,deposit=deposit,charges=charges,retained=retained,refund=refund,outstanding=outstanding,actor=principal.user_id)
        if deposit:
            await receipt(conn,tid,payload.reference,principal.user_id)
            for kind,amount in (("deposit_retained",retained),("deposit_refunded",refund)):
                if amount:
                    await payment(conn,tid,kind,amount,principal.user_id,payload.reference)
        for a in units:
            d=dispositions[a["unit_id"]]
            await execute(conn,"""INSERT INTO atelier.settlement_units(settlement_id,return_id,ticket_id,allocation_id,final_state)
              VALUES(:sid,:rid,:ticket,:allocation,:state)""",sid=sid,rid=id,ticket=tid,allocation=a["id"],state=d.physical_state)
            await change_unit(conn,a["unit_id"],principal.user_id,a["physical_state"],d.physical_state,d.reason)
        await execute(conn,"UPDATE atelier.tickets SET status='liquidado',closed_at=now(),version=version+1 WHERE id=:id",id=tid)
        data=settlement_response({"id":sid,"retained":retained,"refunded":refund,"outstanding":outstanding},{"id":tid,"version":ticket["version"]+1})
        await audit(conn,request,action="return.settle",actor_id=principal.user_id,entity_type="return",entity_id=id)
        await finish_operation(conn,claim,sid,200,data)
        return data


@router.post("/payments/{id}/reverse")
async def reverse_payment(id: UUID4, payload: Reverse, request: Request, principal: Principal=Depends(require_admin)):
    check_query(request)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        claim=await begin_operation(conn,request,principal,"reversePayment",payload)
        if claim.replay:
            return JSONResponse(claim.replay[1],status_code=claim.replay[0])
        p=await one(conn,"SELECT * FROM atelier.payments WHERE id=:id",id=id)
        if not p:
            raise HTTPException(404)
        ticket=await lock_ticket(conn,p["ticket_id"])
        if p["kind"]=="reversal" or await one(conn,"SELECT id FROM atelier.payments WHERE reversal_of=:id",id=id):
            raise HTTPException(409,"invalid_transition")
        standalone=p["kind"]=="advance" and ticket["status"] in ("cancelado","expirado")
        replacement=payload.replacement_receipt_reference
        if (not standalone and not replacement) or (replacement and replacement==payload.reference):
            raise HTTPException(422)
        await consume_reauth(conn,request,principal,"reversePayment")
        tid=ticket["id"]
        await receipt(conn,tid,payload.reference,principal.user_id)
        pid=await payment(conn,tid,"reversal",p["amount"],principal.user_id,payload.reference,id)
        new=None
        if replacement:
            await receipt(conn,tid,replacement,principal.user_id)
            new=await payment(conn,tid,p["kind"],p["amount"],principal.user_id,replacement)
        await audit(conn,request,action="payment.reverse",actor_id=principal.user_id,entity_type="payment",entity_id=id,safe_details={"reason_code":"receipt_correction" if replacement else "advance_refund"})
        data={"id":str(pid),"amount":money(p["amount"]),"reversal_of":str(id),"replacement_id":str(new) if new else None}
        await finish_operation(conn,claim,pid,200,data)
        return data
