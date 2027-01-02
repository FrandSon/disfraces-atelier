#!/usr/bin/env python3
"""RNF-03 / ST-INV-D: carga local sintética, no usar contra servicios externos."""
from __future__ import annotations

import argparse
import asyncio
from collections import Counter
from datetime import datetime
import json
import math
import hashlib
import os
from pathlib import Path
import platform
import socket
import subprocess
import sys
from time import perf_counter
from urllib.parse import urlsplit
from uuid import uuid4
from zoneinfo import ZoneInfo

import httpx
import psycopg
import uvicorn

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.main import create_app
from app.security import password_hasher
from app.settings import Settings

CLIENTS = 5
UNITS = 1000
INTERVAL = 5.0
TARGET = 500.0


def lab_url() -> str:
    url = os.environ.get("ATELIER_TEST_DATABASE_URL", "")
    parsed = urlsplit(url)
    if (os.getenv("ATELIER_PERFORMANCE_LAB") != "1" or
        parsed.scheme not in {"postgresql", "postgres"} or
        parsed.hostname not in {"127.0.0.1", "::1"} or
        parsed.username != "app_runtime" or
        not parsed.path.startswith("/atelier_lab_performance") or
        parsed.query or parsed.fragment):
        raise SystemExit("Solo base PostgreSQL nueva/desechable de rendimiento y loopback; exige ATELIER_PERFORMANCE_LAB=1.")
    return url


def seed(url: str):
    day = datetime.now(ZoneInfo("America/Guayaquil")).date()
    users, inventory = [], []
    with psycopg.connect(url) as conn:
        counts = conn.execute("""SELECT (SELECT count(*) FROM atelier.users),
          (SELECT count(*) FROM atelier.units),(SELECT count(*) FROM atelier.tickets),
          (SELECT count(*) FROM atelier.models),(SELECT count(*) FROM atelier.customers)""").fetchone()
        if any(counts):
            raise SystemExit("La base no está vacía; usa otra base desechable migrada.")
        for n in range(CLIENTS):
            username, password = f"rendimiento-{n}", uuid4().hex + "Aa!"
            uid = conn.execute("""INSERT INTO atelier.users(username,password_hash,role,must_reset)
                 VALUES (%s,%s,'empleado',false) RETURNING id""", (username, password_hasher().hash(password))).fetchone()[0]
            cid = conn.execute("""INSERT INTO atelier.customers(name,phone)
                VALUES ('Cliente sintético','0990000000') RETURNING id""").fetchone()[0]
            users.append((username,password,uid,str(cid)))
        for model_index in range(10):
            mid = conn.execute("""INSERT INTO atelier.models(name,category) VALUES (%s,'Rendimiento') RETURNING id""",
                               (f"Modelo sintético {model_index}",)).fetchone()[0]
            conn.execute("""INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,
               late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES (%s,%s,1,15,5,3,4,5,30,30,%s)""",
                         (mid,day,users[0][2]))
            for unit_index in range(100):
                sku = f"PERF-{model_index:02d}-{unit_index:03d}"
                unit = conn.execute("""INSERT INTO atelier.units(model_id,sku,size) VALUES (%s,%s,'M') RETURNING id""", (mid,sku)).fetchone()[0]
                piece = conn.execute("""INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost)
                  VALUES (%s,'Pieza sintética',1,'bueno',10) RETURNING id""",(unit,)).fetchone()[0]
                inventory.append((str(unit),str(piece),sku))
        version = conn.execute("SHOW server_version").fetchone()[0]
        count = conn.execute("SELECT count(*) FROM atelier.units").fetchone()[0]
        assert count == UNITS
    return users,inventory,str(day),version


def summarize(samples):
    values = sorted(s[0] for s in samples)
    statuses = Counter(str(s[1]) for s in samples)
    if not values:
        return {"count":0,"statuses":dict(statuses),"p95_ms":None}
    return {"count":len(values),"statuses":dict(statuses),
            "p50_ms":round(values[math.ceil(.5*len(values))-1],3),
            "p95_ms":round(values[math.ceil(.95*len(values))-1],3),
            "max_ms":round(values[-1],3)}


async def run(url: str, seconds: int) -> dict:
    root=Path(__file__).resolve().parents[1]
    commit=subprocess.check_output(["git","rev-parse","HEAD"],cwd=root,text=True).strip()
    backend_paths=sorted((root/"backend"/"app").glob("*.py"))+sorted((root/"backend"/"migrations"/"versions").glob("*.py"))
    fingerprint=hashlib.sha256()
    for path in backend_paths:
        fingerprint.update(str(path.relative_to(root)).encode()+b"\0")
        fingerprint.update(path.read_bytes())
    backend_digest=fingerprint.hexdigest()
    users,inventory,day,pg_version = seed(url)
    clock = perf_counter()
    sock = socket.socket(socket.AF_INET,socket.SOCK_STREAM)
    sock.bind(("127.0.0.1",0))
    host,port = sock.getsockname()
    base = f"http://{host}:{port}"
    app = create_app(Settings(database_url=url,auth_secret=uuid4().hex+uuid4().hex,app_origin=base))
    server = uvicorn.Server(uvicorn.Config(app,host=host,port=port,log_level="error",access_log=False))
    task = asyncio.create_task(server.serve(sockets=[sock]))
    samples = {kind:[] for kind in ("availability","quote","emission","availability_to_emission")}
    failures = Counter()
    mode_counts = Counter()
    arrivals = Counter()
    async def timed(client,method,path,kind,expected,**kwargs):
        start=perf_counter()
        try:
            response=await client.request(method,path,**kwargs)
        except httpx.HTTPError:
            samples[kind].append(((perf_counter()-start)*1000,"transport_error"))
            failures[kind+":transport_error"]+=1
            return None
        samples[kind].append(((perf_counter()-start)*1000,response.status_code))
        if response.status_code!=expected:
            failures[kind+":"+str(response.status_code)]+=1
            return None
        try:
            return response.json()
        except ValueError:
            failures[kind+":invalid_json"]+=1
            return None
    try:
        for _ in range(200):
            if server.started: break
            if task.done(): raise RuntimeError("Servidor de laboratorio no disponible")
            await asyncio.sleep(.05)
        if not server.started: raise RuntimeError("Servidor de laboratorio no disponible")
        async with httpx.AsyncClient(base_url=base,trust_env=False,timeout=10) as probe:
            response=await probe.get("/api/v1/health")
            if response.status_code!=200: raise RuntimeError("Health inicial falló")
            startup_health=(perf_counter()-clock)*1000
        async with asyncio.TaskGroup() as group:
            # All five clients log in and perform one warm availability request before shared time zero.
            ready=asyncio.Barrier(CLIENTS+1)
            start_gate=asyncio.Event()
            start_time=0.0
            async def worker(n):
                username,password,_,cid=users[n]
                async with httpx.AsyncClient(base_url=base,trust_env=False,timeout=10) as client:
                    login=await client.post("/api/v1/auth/android/login",json={"username":username,"password":password})
                    if login.status_code!=200: raise RuntimeError(f"Login sintético falló: HTTP {login.status_code}")
                    auth={"Authorization":"Bearer "+login.json()["access_token"]}
                    warm=await client.get("/api/v1/units",headers=auth,params={"from":day,"to":day,"state":"disponible","limit":100})
                    if warm.status_code!=200: raise RuntimeError(f"Warmup falló: HTTP {warm.status_code}")
                    await ready.wait()
                    await start_gate.wait()
                    rounds=math.ceil(seconds/INTERVAL)
                    for cycle in range(rounds):
                        due=start_time+cycle*INTERVAL
                        await asyncio.sleep(max(0,due-perf_counter()))
                        if perf_counter()>=start_time+seconds:
                            failures["missed_round"]+=1
                            continue
                        arrivals[n]+=1
                        unit,piece,_=inventory[n+CLIENTS*cycle]
                        flow_start=perf_counter()
                        availability=await timed(client,"GET","/api/v1/units","availability",200,headers=auth,
                          params={"from":day,"to":day,"state":"disponible","limit":100})
                        if availability is None: continue
                        if not isinstance(availability.get("items"),list):
                            failures["availability:invalid_schema"]+=1;continue
                        mode="reservation" if cycle%2==0 else "immediate"
                        quote_body={"unit_ids":[unit],"pickup_date":day,"due_date":day,"mode":mode}
                        quote=await timed(client,"POST","/api/v1/quotes","quote",200,headers=auth,json=quote_body)
                        if quote is None: continue
                        if not isinstance(quote.get("quote_hash"),str):
                            failures["quote:invalid_schema"]+=1;continue
                        body={**quote_body,"customer_id":cid,"quote_hash":quote["quote_hash"],"payment_reference":"PERF-"+uuid4().hex}
                        if mode=="immediate":
                            body["components"]=[{"component_id":piece,"qty":1,"condition":"bueno"}]
                        result=await timed(client,"POST","/api/v1/tickets","emission",201,headers={**auth,"Idempotency-Key":str(uuid4())},json=body)
                        if result is not None:
                            if result.get("status") not in {"reservado","alquilado"} or not result.get("id"):
                                failures["emission:invalid_schema"]+=1
                            else:
                                mode_counts[mode]+=1
                                samples["availability_to_emission"].append(((perf_counter()-flow_start)*1000,201))
            for n in range(CLIENTS): group.create_task(worker(n))
            await ready.wait()
            start_time=perf_counter()
            start_gate.set()
            print(f"Inicio de medición: {CLIENTS} usuarios, {UNITS} unidades, {seconds}s, intervalos {INTERVAL}s.",flush=True)
            await asyncio.sleep(seconds)
        elapsed=perf_counter()-start_time
    finally:
        server.should_exit=True
        await task
        sock.close()
    report={"duration_requested_s":seconds,"duration_elapsed_s":round(elapsed,3),"concurrent_users":CLIENTS,
            "inventory_units":UNITS,"round_interval_s":INTERVAL,"rounds_by_user":dict(arrivals),
            "mode_successes":dict(mode_counts),"failures":dict(failures),
            "http_loopback":True,"postgresql_version":pg_version,"python":platform.python_version(),
            "platform":platform.platform(),"git_commit_at_start":commit,"backend_snapshot_sha256":backend_digest,
            "startup_plus_first_health_ms":round(startup_health,3),
            "samples":{name:summarize(data) for name,data in samples.items()}}
    expected=CLIENTS*math.ceil(seconds/INTERVAL)
    report["pass_thresholds"]=(seconds==600 and elapsed>=600 and not failures and
       sum(mode_counts.values())==expected and
       all(report["samples"][k]["count"]==expected and report["samples"][k]["p95_ms"]<TARGET for k in ("availability","emission")))
    return report


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--duration",type=int,default=600,choices=[15,600],help="15 s solo smoke; 600 s criterio RNF-03")
    parser.add_argument("--output",type=Path,required=True)
    args=parser.parse_args()
    result=asyncio.run(run(lab_url(),args.duration))
    args.output.write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(result,indent=2))
    return 0 if result["pass_thresholds"] or (args.duration==15 and not result["failures"]) else 1


if __name__=="__main__":
    raise SystemExit(main())
