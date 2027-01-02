"""Acceptance seams: business calculation and HTTP validation; DB lifecycle fixture below."""
import secrets
from decimal import Decimal

from app.returns import amounts


def test_t05_deposit_cap_and_outstanding():
    assert amounts(Decimal("30.00"), Decimal("35.00")) == (
        Decimal("30.00"), Decimal("0.00"), Decimal("5.00")
    )


def test_deposit_refund_with_zero_charges():
    assert amounts(Decimal("30.00"), Decimal("0.00")) == (
        Decimal("0.00"), Decimal("30.00"), Decimal("0.00")
    )


def test_return_settlement_real_postgres():
    """T05, repeated idempotent receipt/settlement and PG-protected accounting."""
    import asyncio
    import os
    from urllib.parse import urlsplit
    from uuid import uuid4
    import httpx
    import pytest
    from sqlalchemy import text
    from sqlalchemy.engine import make_url
    from sqlalchemy.ext.asyncio import create_async_engine
    from app.main import create_app
    from app.settings import Settings
    from app.security import password_hasher

    url=os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST")=="1":
            pytest.fail("Falta PostgreSQL desechable")
        pytest.skip("Requiere PostgreSQL local")
    parsed=urlsplit(url)
    assert parsed.hostname in {"localhost","127.0.0.1","::1"} and parsed.path.startswith("/atelier_")

    async def exercise():
        engine=create_async_engine(make_url(url).set(drivername="postgresql+psycopg"),hide_parameters=True)
        u,c,m,unit,component,tariff,ticket,allocation,tc=(uuid4() for _ in range(9))
        uname=f"returns-{u.hex[:16]}"
        admin=uuid4()
        admin_name=f"returns-admin-{admin.hex[:10]}"
        pwd="Ficticia de retorno 2027!"
        async with engine.begin() as conn:
            async def run(s,**params):
                await conn.execute(text(s),params)
            await run("INSERT INTO atelier.users(id,username,password_hash,role,must_reset) VALUES(:id,:name,:hash,'empleado',false)",
                      id=u,name=uname,hash=password_hasher().hash(pwd))
            await run("INSERT INTO atelier.users(id,username,password_hash,role,must_reset) VALUES(:id,:name,:hash,'administrador',false)",id=admin,name=admin_name,hash=password_hasher().hash(pwd))
            await run("INSERT INTO atelier.customers(id,name,phone) VALUES(:id,'Fixture','0000000000')",id=c)
            await run("INSERT INTO atelier.models(id,name,category) VALUES(:id,'Fixture','Test')",id=m)
            await run("INSERT INTO atelier.units(id,model_id,sku,size) VALUES(:id,:m,:sku,'M')",id=unit,m=m,sku="RET-"+unit.hex[:10].upper())
            await run("INSERT INTO atelier.components(id,unit_id,name,expected_qty,condition,replacement_cost) VALUES(:id,:u,'Fixture',1,'bueno',35)",id=component,u=unit)
            await run("""INSERT INTO atelier.tariff_versions(id,model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
              VALUES(:id,:m,(now() AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,10,10,0,30,:u)""",id=tariff,m=m,u=u)
            await run("""INSERT INTO atelier.tickets(id,customer_id,operator_id,status,pickup_date,due_date,delivered_at)
              VALUES(:id,:c,:u,'alquilado',(now() AT TIME ZONE 'America/Guayaquil')::date,(now() AT TIME ZONE 'America/Guayaquil')::date,now())""",id=ticket,c=c,u=u)
            await run("""INSERT INTO atelier.allocations(id,ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
              VALUES(:id,:t,:unit,:m,daterange((now() AT TIME ZONE 'America/Guayaquil')::date,(now() AT TIME ZONE 'America/Guayaquil')::date+1,'[)'),'alquilado',:tariff,15,30,0)""",id=allocation,t=ticket,unit=unit,m=m,tariff=tariff)
            await run("""INSERT INTO atelier.ticket_components(id,allocation_id,unit_id,component_id,name_snapshot,delivered_qty,condition_out,replacement_cost)
              VALUES(:id,:a,:unit,:cp,'Fixture',1,'bueno',35)""",id=tc,a=allocation,unit=unit,cp=component)
            await run("INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(:t,:ref,:u)",t=ticket,ref="ret-start-"+ticket.hex,u=u)
            await run("""INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference)
              VALUES(:t,'deposit_received',30,:u,:r,:ref)""",t=ticket,u=u,r=str(uuid4()),ref="ret-start-"+ticket.hex)
        app=create_app(Settings(database_url=url,auth_secret=secrets.token_urlsafe(32),app_origin="https://atelier.test"))
        try:
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="https://atelier.test") as client:
                    login=await client.post("/api/v1/auth/android/login",json={"username":uname,"password":pwd})
                    assert login.status_code==200
                    token=login.json()["access_token"]
                    headers={"Authorization":"Bearer "+token,"Idempotency-Key":str(uuid4())}
                    body={"version":1,"items":[{"ticket_component_id":str(tc),"qty":0,"condition":"faltante"}],"incidents":[]}
                    duplicate={**body,"incidents":[
                        {"unit_id":str(unit),"kind":"cleaning","detail":"Fixture general"},
                        {"unit_id":str(unit),"ticket_component_id":str(tc),"kind":"cleaning","detail":"Fixture componente"},
                    ]}
                    denied=await client.post(f"/api/v1/tickets/{ticket}/return",json=duplicate,
                                             headers={**headers,"Idempotency-Key":str(uuid4())})
                    assert denied.status_code==422,denied.json()
                    received=await client.post(f"/api/v1/tickets/{ticket}/return",json=body,headers=headers)
                    assert received.status_code==200,received.json()
                    data=received.json()
                    assert (data["retained"],data["refund"],data["outstanding"])==("30.00","0.00","5.00")
                    retry=await client.post(f"/api/v1/tickets/{ticket}/return",json=body,headers=headers)
                    assert retry.json()==data
                    rid=data["return_id"]
                    headers["Idempotency-Key"]=str(uuid4())
                    settle={"version":data["version"],"confirmed":True,"reference":"RET-END-"+ticket.hex,
                            "dispositions":[{"unit_id":str(unit),"physical_state":"en_reparacion","reason":"Fixture"}]}
                    contender={**headers,"Idempotency-Key":str(uuid4())}
                    matches=await asyncio.gather(
                        client.post(f"/api/v1/returns/{rid}/settle",json=settle,headers=headers),
                        client.post(f"/api/v1/returns/{rid}/settle",json=settle,headers=contender))
                    assert sorted(response.status_code for response in matches)==[200,409]
                    if matches[1].status_code==200:
                        headers=contender
                    settled=next(response for response in matches if response.status_code==200)
                    assert settled.json()["retained"]=="30.00"
                    again=await client.post(f"/api/v1/returns/{rid}/settle",json=settle,headers=headers)
                    assert again.json()==settled.json()
                    details=await client.get(f"/api/v1/returns/{rid}",headers={"Authorization":"Bearer "+token})
                    assert details.json()["status"]=="liquidado"
                    denied=await client.get("/api/v1/audit?from=2026-12-01&to=2026-12-02",headers={"Authorization":"Bearer "+token})
                    assert denied.status_code==403
                    login=await client.post("/api/v1/auth/android/login",json={"username":admin_name,"password":pwd})
                    assert login.status_code==200
                    admin_headers={"Authorization":"Bearer "+login.json()["access_token"]}
                    from datetime import datetime
                    from zoneinfo import ZoneInfo
                    day=datetime.now(ZoneInfo("America/Guayaquil")).date().isoformat()
                    # El orden por UUID no garantiza que la nueva unidad esté en la primera página.
                    params = {"from": day, "to": day, "limit": 100}
                    seen = set()
                    while True:
                        dashboard = await client.get("/api/v1/dashboard", headers=admin_headers, params=params)
                        assert dashboard.status_code == 200, dashboard.json()
                        data = dashboard.json()
                        match = next((r for r in data["incidents_by_unit"] if r["unit_id"] == str(unit)), None)
                        if match:
                            assert match["sku"] == "RET-" + unit.hex[:10].upper()
                            assert match["rate"] == "1.0000"
                            break
                        cursor = data["next_cursor"]
                        assert cursor and cursor not in seen, "Unidad ausente o cursor repetido"
                        seen.add(cursor)
                        params["cursor"] = cursor
                    logs=await client.get(f"/api/v1/audit?from={day}&to={day}&actor_id={u}",headers=admin_headers)
                    assert logs.status_code==200,logs.json()
                    assert any(row["action"]=="return.settle" for row in logs.json()["items"])
                    assert all("safe_details" not in row for row in logs.json()["items"])
                    async with engine.connect() as check:
                        pay=await check.scalar(text("SELECT id FROM atelier.payments WHERE ticket_id=:id AND kind='deposit_retained'"),{"id":ticket})
                    reauth=await client.post("/api/v1/auth/reauthenticate",json={"current_password":pwd,"purpose":"reversePayment"},headers=admin_headers)
                    assert reauth.status_code==200,reauth.json()
                    admin_headers.update({"X-Reauth-Token":reauth.json()["reauth_token"],"Idempotency-Key":str(uuid4())})
                    undo={"reason":"Corrección de referencia","reference":"REV-"+ticket.hex,"replacement_receipt_reference":"NEW-"+ticket.hex}
                    reverse=await client.post(f"/api/v1/payments/{pay}/reverse",json=undo,headers=admin_headers)
                    assert reverse.status_code==200,reverse.json()
                    assert reverse.json()["amount"]=="30.00" and reverse.json()["replacement_id"]
                    replay=await client.post(f"/api/v1/payments/{pay}/reverse",json=undo,headers=admin_headers)
                    assert replay.json()==reverse.json()
                    # Anticipo de un período anterior, compensación en el período actual.
                    cancelled,advance=uuid4(),uuid4()
                    async with engine.begin() as check:
                        await check.execute(text("""INSERT INTO atelier.tickets(id,customer_id,operator_id,status,pickup_date,due_date,closed_at)
                          VALUES(:id,:c,:u,'cancelado',(now() AT TIME ZONE 'America/Guayaquil')::date,(now() AT TIME ZONE 'America/Guayaquil')::date,now())"""),{"id":cancelled,"c":c,"u":u})
                        await check.execute(text("INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(:t,:ref,:u)"),{"t":cancelled,"ref":"OLD-"+cancelled.hex,"u":u})
                        await check.execute(text("""INSERT INTO atelier.payments(id,ticket_id,kind,amount,actor_id,reference,receipt_reference,created_at)
                          VALUES(:id,:t,'advance',6,:u,:r,:ref,now()-interval '1 day')"""),
                          {"id":advance,"t":cancelled,"u":u,"r":str(advance),"ref":"OLD-"+cancelled.hex})
                    admin_headers.pop("X-Reauth-Token")
                    reauth=await client.post("/api/v1/auth/reauthenticate",json={"current_password":pwd,"purpose":"reversePayment"},headers=admin_headers)
                    assert reauth.status_code==200
                    admin_headers.update({"X-Reauth-Token":reauth.json()["reauth_token"],"Idempotency-Key":str(uuid4())})
                    reversed_advance=await client.post(f"/api/v1/payments/{advance}/reverse",json={"reason":"Cancelado","reference":"REF-"+cancelled.hex},headers=admin_headers)
                    assert reversed_advance.status_code==200,reversed_advance.json()
                    assert reversed_advance.json()["replacement_id"] is None
                    after=await client.get(f"/api/v1/dashboard?from={day}&to={day}&limit=100",headers=admin_headers)
                    assert after.status_code==200,after.json()
                    assert Decimal(after.json()["rental_income"])==Decimal(dashboard.json()["rental_income"])-Decimal("6.00")
            async with engine.connect() as conn:
                assert await conn.scalar(text("SELECT count(*) FROM atelier.payments WHERE ticket_id=:id AND kind='deposit_retained' AND NOT EXISTS(SELECT 1 FROM atelier.payments r WHERE r.reversal_of=payments.id)"),{"id":ticket})==1
                assert await conn.scalar(text("SELECT physical_state FROM atelier.units WHERE id=:id"),{"id":unit})=="en_reparacion"
        finally:
            await engine.dispose()
    asyncio.run(exercise())
