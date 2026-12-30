"""Indicadores de operación y proyección saneada de auditoría, solo administrador."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import UUID4

from .auth import Principal, require_admin, audit, lock_principal
from .catalog import Cursor, Limit, cursor_read, page, parse_business_date, forbid_extra_query
from .returns import transaction, one, rows, money

router=APIRouter(prefix="/api/v1")
Admin=Annotated[Principal,Depends(require_admin)]
From=Annotated[str,Query(alias="from")]
To=Annotated[str,Query(alias="to")]


def range_filters(start,end,max_days):
    first,last=parse_business_date(start),parse_business_date(end)
    if not 0 <= (last-first).days < max_days:
        raise HTTPException(422)
    return {"first":first,"last":last}


@router.get("/dashboard",operation_id="getDashboard")
async def dashboard(request: Request, principal: Admin, start: From, end: To, cursor: Cursor=None, limit: Limit=25):
    forbid_extra_query(request,{"from","to","cursor","limit"})
    filters=range_filters(start,end,366)
    last=cursor_read(request,cursor,"dashboard",filters,principal)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        counters=await one(conn,"""SELECT
          (SELECT count(*) FROM atelier.allocations WHERE status='alquilado') AS rented,
          (SELECT count(*) FROM atelier.allocations a JOIN atelier.tickets t ON t.id=a.ticket_id WHERE a.status='alquilado'
           AND t.due_date < (now() AT TIME ZONE 'America/Guayaquil')::date) AS overdue,
          (SELECT count(*) FROM atelier.units WHERE physical_state='en_lavanderia') AS laundry,
          (SELECT count(*) FROM atelier.units WHERE physical_state='en_reparacion') AS repair""")
        totals=await one(conn,"""WITH ledger AS (
          SELECT CASE WHEN p.kind='reversal' THEN o.kind ELSE p.kind END AS kind,
          CASE WHEN p.kind='reversal' THEN -p.amount ELSE p.amount END AS amount
          FROM atelier.payments p LEFT JOIN atelier.payments o ON o.id=p.reversal_of
          WHERE (p.created_at AT TIME ZONE 'America/Guayaquil')::date BETWEEN :first AND :last
          )
          SELECT COALESCE(sum(amount) FILTER(WHERE kind IN ('advance','rent')),0) AS rental_income,
            COALESCE(sum(amount) FILTER(WHERE kind='deposit_retained'),0) AS retained FROM ledger""",**filters)
        rates=await rows(conn,"""SELECT u.id,COALESCE(round(
           count(DISTINCT a.id) FILTER (WHERE i.id IS NOT NULL)::numeric /
           NULLIF(count(DISTINCT a.id) FILTER (WHERE r.id IS NOT NULL),0),4),0) AS rate
          FROM atelier.units u LEFT JOIN atelier.allocations a ON a.unit_id=u.id AND a.status='devuelto'
          LEFT JOIN atelier.returns r ON r.ticket_id=a.ticket_id
          AND (r.received_at AT TIME ZONE 'America/Guayaquil')::date BETWEEN :first AND :last
          LEFT JOIN atelier.incidents i ON i.allocation_id=a.id AND i.return_id=r.id
          WHERE (CAST(:after AS uuid) IS NULL OR u.id>CAST(:after AS uuid))
          GROUP BY u.id ORDER BY u.id LIMIT :count""",**filters,after=last,count=limit+1)
        pagination=page(request,rates,limit,"dashboard",filters,principal,
                        lambda x:{"unit_id":str(x["id"]),"rate":f"{x['rate']:.4f}"})
        return {**counters,"rental_income":money(totals["rental_income"]),"retained":money(totals["retained"]),
                "incidents_by_unit":pagination["items"],"next_cursor":pagination["next_cursor"]}


@router.get("/audit",operation_id="listAudit")
async def list_audit(request: Request, principal:Admin,start: From,end: To,actor_id: UUID4|None=None,
                    action: Annotated[str|None,Query(min_length=1,max_length=80)]=None,
                    result: Literal["success","denied","failure"]|None=None,cursor:Cursor=None,limit:Limit=25):
    forbid_extra_query(request,{"from","to","actor_id","action","result","cursor","limit"})
    filters={**range_filters(start,end,31),"actor":actor_id,"action":action,"result":result}
    last=cursor_read(request,cursor,"audit",filters,principal)
    async with transaction(request) as conn:
        await lock_principal(conn,principal)
        records=await rows(conn,"""SELECT id,actor_id,action,entity_type,entity_id,result,request_id,occurred_at
          FROM atelier.audit_summary WHERE
          (occurred_at AT TIME ZONE 'America/Guayaquil')::date BETWEEN :first AND :last
          AND (CAST(:actor AS uuid) IS NULL OR actor_id=CAST(:actor AS uuid))
          AND (CAST(:action AS text) IS NULL OR action=:action)
          AND (CAST(:result AS text) IS NULL OR result=:result)
          AND (CAST(:after AS uuid) IS NULL OR id>CAST(:after AS uuid))
          ORDER BY id LIMIT :count""",**filters,after=last,count=limit+1)
        await audit(conn,request,action="audit.list",actor_id=principal.user_id,entity_type="audit",entity_id=None)
        return page(request,records,limit,"audit",filters,principal,lambda record:dict(record))
