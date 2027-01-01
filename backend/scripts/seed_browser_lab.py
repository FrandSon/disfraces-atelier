"""Fixture ONLY for real HTTP browser tests against an explicitly named loopback DB."""
import os
from urllib.parse import urlsplit
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from app.security import password_hasher

url=os.environ["ATELIER_TEST_DATABASE_URL"]
parsed=urlsplit(url)
if parsed.hostname not in {"127.0.0.1","localhost","::1"} or not parsed.path.startswith("/atelier_lab"):
    raise RuntimeError("Only disposable loopback database permitted")
username=os.environ["ATELIER_E2E_USERNAME"]
password=os.environ["ATELIER_E2E_PASSWORD"]
if not username.startswith("e2e-") or len(password)<16:
    raise RuntimeError("Only synthetic browser fixture allowed")
engine=create_engine(make_url(url).set(drivername="postgresql+psycopg"),hide_parameters=True)
try:
    with engine.begin() as connection:
        uid=uuid4()
        connection.execute(text("""
            INSERT INTO atelier.users(id,username,password_hash,role,active,must_reset)
            VALUES(:id,:username,:hash,'empleado',true,false)
        """),{"id":uid,"username":username,"hash":password_hasher().hash(password)})
        connection.execute(text("""
            INSERT INTO atelier.users(id,username,password_hash,role,active,must_reset)
            VALUES(:id,:username,:hash,'administrador',true,false)
        """),{"id":uuid4(),"username":username+"-admin","hash":password_hasher().hash(password)})
        # Independent synthetic security accounts, one per browser project.
        # Enrolling/disabling MFA here must not change credentials shared by
        # legacy rental/session tests.
        for suffix in ("-mfa-mobile", "-mfa-desktop"):
            connection.execute(text("""
                INSERT INTO atelier.users(id,username,password_hash,role,active,must_reset)
                VALUES(:id,:username,:hash,'empleado',true,false)
            """),{"id":uuid4(),"username":username+suffix,"hash":password_hasher().hash(password)})
        model, customer = uuid4(), uuid4()
        connection.execute(text("INSERT INTO atelier.models(id,name,category) VALUES(:m,:n,'Prueba')"),
                           {"m":model,"n":"Modelo E2E "+username})
        connection.execute(text("INSERT INTO atelier.customers(id,name,phone) VALUES(:c,:name,'0000000000')"),
                           {"c":customer,"name":"Cliente E2E "+username})
        connection.execute(text("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
            VALUES(:m,(now() AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,10,10,0,30,:u)"""),{"m":model,"u":uid})
        for suffix in ("M","D","K"):
            unit=uuid4()
            connection.execute(text("INSERT INTO atelier.units(id,model_id,sku,size) VALUES(:id,:m,:sku,'M')"),{"id":unit,"m":model,"sku":username.upper()+"-"+suffix})
            connection.execute(text("INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost) VALUES(:u,'Pieza E2E',1,'bueno',35)"),{"u":unit})
        # T11: unidades independientes con anticipo positivo, para probar respuesta
        # perdida sin alterar tarifas/fixtures de los demás recorridos.
        t11_model=uuid4()
        connection.execute(text("INSERT INTO atelier.models(id,name,category) VALUES(:m,:n,'Prueba')"),
                           {"m":t11_model,"n":"Modelo T11 "+username})
        connection.execute(text("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
            VALUES(:m,(now() AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,10,10,30,30,:u)"""),{"m":t11_model,"u":uid})
        for suffix in ("T11-M","T11-D"):
            connection.execute(text("INSERT INTO atelier.units(id,model_id,sku,size) VALUES(:id,:m,:sku,'M')"),
                               {"id":uuid4(),"m":t11_model,"sku":username.upper()+"-"+suffix})
        # Conflicto UX-04: pares del mismo modelo y talla por viewport, aislados de T11.
        for device in ("M","D"):
            conflict_model=uuid4()
            connection.execute(text("INSERT INTO atelier.models(id,name,category) VALUES(:m,:n,'Prueba')"),
                               {"m":conflict_model,"n":"Conflicto E2E "+device+" "+username})
            connection.execute(text("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
                VALUES(:m,(now() AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,10,10,30,30,:u)"""),{"m":conflict_model,"u":uid})
            for alternative in ("A","B","C"):
                connection.execute(text("INSERT INTO atelier.units(id,model_id,sku,size) VALUES(:id,:m,:sku,'M')"),
                                   {"id":uuid4(),"m":conflict_model,"sku":username.upper()+"-CF-"+device+"-"+alternative})
finally:
    engine.dispose()
