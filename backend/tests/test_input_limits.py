"""F5 RS-07/RS-10: enforce the byte cap at the HTTP boundary."""
import asyncio
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
import httpx

from app.input_limits import BodyLimitMiddleware, MAX_BODY_BYTES

def application():
    api = FastAPI()
    api.add_middleware(BodyLimitMiddleware)
    @api.post("/api/v1/test")
    async def echo(request: Request):
        return {"length": len(await request.body())}
    return api

def test_accepts_exact_limit_and_rejects_larger():
    client=TestClient(application())
    assert client.post("/api/v1/test",content=b"x"*MAX_BODY_BYTES).json()=={"length":MAX_BODY_BYTES}
    response=client.post("/api/v1/test",content=b"x"*(MAX_BODY_BYTES+1))
    assert response.status_code==413
    assert response.json()["code"]=="payload_too_large"
    assert response.json()["fields"]==[]

def test_streamed_body_without_length_is_bounded():
    async def perform():
        async def chunks():
            yield b"x"*(MAX_BODY_BYTES//2)
            yield b"y"*(MAX_BODY_BYTES//2)
            yield b"z"
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application()),base_url="http://test") as client:
            response=await client.post("/api/v1/test",content=chunks())
            assert response.status_code==413
            assert response.json()["code"]=="payload_too_large"
    asyncio.run(perform())


def test_field_errors_do_not_reflect_secret_value_or_untrusted_names():
    from app.input_limits import safe_validation_fields
    result=safe_validation_fields([
        {"loc":("body","username"),"type":"string_too_short","input":"secret-in-value"},
        {"loc":("body","secret-in-name"),"type":"extra_forbidden","input":"secret-in-value"},
    ])
    assert result==[{"field":"username","code":"too_short"},{"field":"body","code":"unknown_field"}]
