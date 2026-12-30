"""Contrato de observabilidad: HTTP auténtico y PostgreSQL desechable, sin datos reales."""
import asyncio
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from uuid import UUID
import secrets

from sqlalchemy import text

from test_auth import settings_real, seed, client_for, login, auth_header, payload
from app.main import create_app


def test_suppressed_and_blocked_activity_survives_restart_without_private_details():
    async def exercise():
        config = settings_real()
        day = datetime.now(ZoneInfo("America/Guayaquil")).date().isoformat()
        query = f"/api/v1/audit?from={day}&to={day}&limit=5"
        app = create_app(config)
        denied_ids = []
        unknown_names = ["unknown-" + secrets.token_hex(8) for _ in range(8)]
        async with app.router.lifespan_context(app):
            admin, _ = await seed(app, "administrador")
            worker, _ = await seed(app)
            async with client_for(app, "127.0.0.81") as administrator:
                admin_token = await login(administrator, admin)
                before = await administrator.get(query, headers=auth_header(admin_token))
                assert before.status_code == 200
                baseline = before.json()["security_activity"]
            async with client_for(app, "127.0.0.82") as anonymous:
                # El presupuesto de 20 eventos permanece intacto, pero las cinco
                # omisiones deben aparecer en la métrica agregada tras el cierre.
                for _ in range(25):
                    response = await anonymous.get("/api/v1/auth/csrf", headers={"Origin": "https://external.invalid"})
                    assert response.status_code == 403
                    denied_ids.append(UUID(response.headers["x-request-id"]))
                for index, name in enumerate(unknown_names):
                    response = await anonymous.post("/api/v1/auth/android/login",
                                                    json=payload(name, "Clave sintética incorrecta"))
                    assert response.status_code == (401 if index < 4 else 429)
            async with client_for(app, "127.0.0.83") as employee:
                employee_token = await login(employee, worker)
                assert (await employee.get(query, headers=auth_header(employee_token))).status_code == 403
            # El límite vigente de filas de bitácora individual no cambia.
            async with app.state.database.engine.begin() as conn:
                count = (await conn.execute(text("""SELECT count(*) FROM atelier.audit_summary
                    WHERE request_id=ANY(CAST(:ids AS uuid[]))"""), {"ids":denied_ids})).scalar_one()
                assert count == 20
        # Cierre ordenado y proceso nuevo: datos agregados no dependen de un
        # objeto en memoria ni de una nueva reserva del presupuesto de auditoría.
        restarted = create_app(config)
        async with restarted.router.lifespan_context(restarted):
            async with client_for(restarted, "127.0.0.81") as administrator:
                result = await administrator.get(query, headers=auth_header(admin_token))
                assert result.status_code == 200
                body = result.json()
                activity = body["security_activity"]
                assert activity["blocked_requests"] == baseline["blocked_requests"] + 3
                assert activity["suppressed_events"] == baseline["suppressed_events"] + 11
                assert activity["covered_from"] == day == activity["covered_to"]
                assert all(name not in result.text for name in unknown_names)
                assert "127.0.0.82" not in result.text
                assert set(activity) == {"blocked_requests", "suppressed_events", "covered_from", "covered_to"}
                # La métrica de período no cambia al filtrar los detalles.
                filtered = await administrator.get(query + "&action=auth.login_success", headers=auth_header(admin_token))
                assert filtered.json()["security_activity"] == activity
                old = (datetime.fromisoformat(day).date() - timedelta(days=35)).isoformat()
                uncovered = await administrator.get(f"/api/v1/audit?from={old}&to={old}", headers=auth_header(admin_token))
                assert uncovered.json()["security_activity"] == {
                    "blocked_requests":0, "suppressed_events":0, "covered_from":None, "covered_to":None}
    asyncio.run(exercise())


def test_aggregate_write_seam_has_bounded_partition_and_rejects_old_or_future_dates():
    import pytest
    from sqlalchemy.exc import DBAPIError
    from sqlalchemy import create_engine
    from sqlalchemy.engine import make_url
    config = settings_real()
    runtime = create_engine(make_url(config.database_url).set(drivername="postgresql+psycopg"), hide_parameters=True)
    try:
        with runtime.connect() as conn:
            tx = conn.begin()
            try:
                conn.execute(text("""
                    SELECT atelier.add_audit_security_counts(
                        (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date - days, shard, 1, 1)
                    FROM generate_series(0,30) AS days CROSS JOIN generate_series(0,7) AS shard
                """))
                assert conn.scalar(text("""
                    SELECT count(*) FROM atelier.audit_security_daily WHERE event_day BETWEEN
                        (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date-30 AND
                        (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date
                """)) == 31
                for offset in (-31,1):
                    with pytest.raises(DBAPIError), conn.begin_nested():
                        conn.execute(text("""
                            SELECT atelier.add_audit_security_counts(
                                (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date+:offset, 0, 1, 0)
                        """), {"offset":offset})
                with pytest.raises(DBAPIError), conn.begin_nested():
                    conn.execute(text("""
                        SELECT atelier.add_audit_security_counts(
                            (clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date, 8, 1, 0)
                    """))
            finally:
                tx.rollback()
    finally:
        runtime.dispose()


def test_audit_chronological_cursor_is_bounded_and_scope_signed():
    """Same timestamp, intervening writes, and audit.list's own writes."""
    from uuid import uuid4
    from datetime import timezone

    async def exercise():
        config = settings_real()
        app = create_app(config)
        async with app.router.lifespan_context(app):
            admin, actor = await seed(app, "administrador")
            other, _ = await seed(app, "administrador")
            async with client_for(app, "127.0.0.84") as administrator:
                token = await login(administrator, admin)
                other_token = await login(administrator, other)
                headers = auth_header(token)
                async with app.state.database.engine.begin() as conn:
                    now = (await conn.execute(text("SELECT clock_timestamp()"))).scalar_one()
                    ids = sorted(uuid4() for _ in range(3))
                    older = uuid4()
                    for id_, timestamp in [(id_, now-timedelta(seconds=1)) for id_ in ids]+[(older,now-timedelta(seconds=2))]:
                        await conn.execute(text("""INSERT INTO atelier.audit_logs(id,actor_id,action,
                            entity_type,result,request_id,occurred_at)
                            VALUES (:id,:actor,'audit.list','audit','success',:request,:stamp)"""),
                            {"id":id_, "actor":actor, "request":uuid4(), "stamp":timestamp})
                day=now.astimezone(ZoneInfo("America/Guayaquil")).date()
                query=(f"/api/v1/audit?from={day-timedelta(days=1)}&to={day}"
                       f"&actor_id={actor}&action=audit.list&limit=2")
                response=await administrator.get(query,headers=headers)
                assert response.status_code==200,response.text
                first=response.json()
                assert [item["id"] for item in first["items"]]==[str(id_) for id_ in ids[:2]]
                cursor=first["next_cursor"]
                assert cursor and len(cursor)<=512
                cutoff=datetime.fromisoformat(first["events_before"])
                assert cutoff.tzinfo is not None
                assert cutoff >= now.astimezone(timezone.utc)

                async def add_after_cutoff():
                    async with app.state.database.engine.begin() as conn:
                        await conn.execute(text("""INSERT INTO atelier.audit_logs(id,actor_id,action,
                            entity_type,result,request_id) VALUES
                            (:id,:actor,'audit.list','audit','success',:request)"""),
                            {"id":uuid4(), "actor":actor, "request":uuid4()})
                await asyncio.gather(add_after_cutoff(),add_after_cutoff())
                other_scope=await administrator.get(query+"&result=success&cursor="+cursor,headers=headers)
                assert other_scope.status_code==422
                wrong_user=await administrator.get(query+"&cursor="+cursor,headers=auth_header(other_token))
                assert wrong_user.status_code==422
                # Change a character in the payload, not base64 padding bits.
                tampered=("B" if cursor[0]!="B" else "C")+cursor[1:]
                rejected=await administrator.get(query+"&cursor="+tampered,headers=headers)
                assert rejected.status_code==422
                second_response=await administrator.get(query+"&cursor="+cursor,headers=headers)
                assert second_response.status_code==200,second_response.text
                second=second_response.json()
                assert second["events_before"]==first["events_before"]
                assert [item["id"] for item in second["items"]]==[str(ids[2]),str(older)]
                assert second["next_cursor"] is None
                # Fresh query includes writes since initial cutoff, including
                # our own append-only list events, but not the new own event.
                refreshed=(await administrator.get(query,headers=headers)).json()
                assert refreshed["events_before"]>first["events_before"]
                assert not {item["id"] for item in refreshed["items"]}&{str(i) for i in ids+[older]}
    asyncio.run(exercise())
