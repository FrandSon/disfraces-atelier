"""Idempotency helpers must bind path and canonical request, not persist PII."""
from app.operations import request_digest
from uuid import UUID

def test_canonical_digest_is_order_independent_and_path_bound():
    secret = b"x" * 32
    a = request_digest(secret, "POST", "/api/v1/tickets", {"mode":"reservation","units":[1,2]})
    b = request_digest(secret, "POST", "/api/v1/tickets", {"units":[1,2],"mode":"reservation"})
    assert a == b
    assert a != request_digest(secret,"POST","/api/v1/other",{"mode":"reservation","units":[1,2]})
    assert a != request_digest(secret,"POST","/api/v1/tickets",{"mode":"reservation","units":[2,1]})
    assert len(a)==64 and "reservation" not in a


def test_atomic_claim_replay_and_changed_body_real_postgres():
    import asyncio
    import os
    from types import SimpleNamespace
    from urllib.parse import urlsplit,parse_qs
    from uuid import uuid4
    import pytest
    from fastapi import HTTPException, Request
    from sqlalchemy import text
    from sqlalchemy.engine import make_url
    from sqlalchemy.ext.asyncio import create_async_engine
    from app.operations import begin_operation, finish_operation

    url=os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST")=="1":
            pytest.fail("Falta PostgreSQL desechable")
        pytest.skip("Requiere PostgreSQL local de laboratorio")
    parsed=urlsplit(url)
    assert parsed.hostname in {"localhost","127.0.0.1","::1"} and parsed.path.startswith("/atelier_")
    assert set(parse_qs(parsed.query)) <= {"sslmode"}

    async def exercise():
        engine=create_async_engine(make_url(url).set(drivername="postgresql+psycopg"),hide_parameters=True)
        user, key, rid=uuid4(),uuid4(),uuid4()
        principal=SimpleNamespace(user_id=user, role="empleado")
        request=Request({"type":"http","method":"POST","path":"/api/v1/tickets","query_string":b"",
                         "headers":[(b"idempotency-key",str(key).encode())],
                         "scheme":"https","server":("atelier.test",443),
                         "app":SimpleNamespace(state=SimpleNamespace(settings=SimpleNamespace(auth_secret=b"d"*32)))})
        try:
            async with engine.begin() as connection:
                await connection.execute(text("INSERT INTO atelier.users(id,username,password_hash,role) VALUES (:id,:username,:hash,'empleado')"),{"id":user,"username":f"test-{user.hex[:20]}","hash":"$argon2id$test-fixture"})
                claim=await begin_operation(connection,request,principal,"createTicket",{"mode":"reservation"})
                assert claim.replay is None
                await finish_operation(connection,claim,rid,201,{"id":str(rid)})
            async with engine.begin() as connection:
                replay=await begin_operation(connection,request,principal,"createTicket",{"mode":"reservation"})
                assert replay.replay==(201,{"id":str(rid)})
                with pytest.raises(HTTPException) as exc:
                    await begin_operation(connection,request,principal,"createTicket",{"mode":"immediate"})
                assert exc.value.status_code==409 and exc.value.detail=="idempotency_conflict"
                assert await connection.scalar(text("SELECT count(*) FROM atelier.idempotency_keys WHERE user_id=:u"),{"u":user})==1
        finally:
            await engine.dispose()
    asyncio.run(exercise())
