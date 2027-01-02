"""Atomic exact-response idempotency for confirmed mutations."""
from dataclasses import dataclass
import hashlib
import hmac
import json
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

OPERATIONS = frozenset({
    "createTicket", "cancelTicket", "deliverTicket", "extendTicket", "reassignUnit",
    "receiveReturn", "settleReturn", "reversePayment", "createCustomer",
})
# Untrusted details must not be embedded in the replay ledger.
_FORBIDDEN = frozenset({"password","current_password","new_password","token","csrf","secret","email","phone","address","receipt_reference","payment_reference","customer_name"})


@dataclass(frozen=True)
class OperationClaim:
    id: UUID
    operation: str
    replay: tuple[int, dict] | None = None


def request_digest(secret: bytes, method: str, path: str, payload: dict) -> str:
    key = hmac.new(secret, b"atelier-idempotency-v1", hashlib.sha256).digest()
    data = json.dumps([method.upper(), path, payload], sort_keys=True, separators=(",", ":"), ensure_ascii=True, allow_nan=False).encode()
    return hmac.new(key, data, hashlib.sha256).hexdigest()


def _key(value: str) -> UUID:
    try:
        key = UUID(value)
        if key.version != 4 or str(key) != value.lower():
            raise ValueError
        return key
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(status_code=422) from None


def _secret(request: Request) -> bytes:
    settings = request.app.state.settings
    raw = settings.auth_secret
    if isinstance(raw, str):
        raw = raw.encode()
    if not isinstance(raw, bytes) or len(raw) < 32:
        raise HTTPException(status_code=503)
    return raw


async def begin_operation(conn: AsyncConnection, request: Request, principal: Any, operation: str,
                          payload: dict | BaseModel) -> OperationClaim:
    """Call in the same transaction as the mutation. Exact replay never mutates."""
    if operation not in OPERATIONS:
        raise ValueError("Unsupported operation")
    key_headers = request.headers.getlist("Idempotency-Key")
    if len(key_headers) != 1:
        raise HTTPException(status_code=422)
    key = _key(key_headers[0])
    if operation == "reversePayment" and principal.role != "administrador":
        raise HTTPException(status_code=403)
    if request.url.query:
        raise HTTPException(status_code=422)
    body = payload.model_dump(mode="json") if isinstance(payload, BaseModel) else payload
    digest = request_digest(_secret(request), request.method, request.url.path, body)
    args = {"user_id": principal.user_id, "operation": operation, "key": str(key), "digest": digest}
    # Unique row insert serializes identical keys across processes; transaction rollback
    # removes an unconfirmed claim. Existing rows are never repurposed or deleted here.
    inserted = (await conn.execute(text("""
        INSERT INTO atelier.idempotency_keys(user_id,operation,key,request_hash,expires_at)
        VALUES (:user_id,:operation,:key,:digest,now()+interval '24 hours')
        ON CONFLICT (user_id,operation,key) DO NOTHING RETURNING id
    """), args)).scalar_one_or_none()
    if inserted is not None:
        return OperationClaim(inserted, operation)
    old = (await conn.execute(text("""
        SELECT id,request_hash,result_status,result_snapshot FROM atelier.idempotency_keys
        WHERE user_id=:user_id AND operation=:operation AND key=:key
    """), args)).mappings().one_or_none()
    if old is None or not hmac.compare_digest(old["request_hash"], digest):
        raise HTTPException(status_code=409, detail="idempotency_conflict")
    if old["result_status"] is None or old["result_snapshot"] is None:
        raise HTTPException(status_code=409, detail="idempotency_conflict")
    return OperationClaim(old["id"], operation, (old["result_status"], old["result_snapshot"]))


def _safe_snapshot(value: Any) -> None:
    if isinstance(value, dict):
        for key, child in value.items():
            if not isinstance(key, str) or key.lower() in _FORBIDDEN:
                raise ValueError("Unsafe replay snapshot")
            _safe_snapshot(child)
    elif isinstance(value, list):
        for child in value:
            _safe_snapshot(child)


async def finish_operation(conn: AsyncConnection, claim: OperationClaim, resource_id: UUID,
                           status_code: int, response: dict | BaseModel) -> None:
    """Persist only validated result DTO, in the same DB transaction."""
    if claim.replay is not None or status_code not in (200, 201):
        raise ValueError("Invalid operation completion")
    data = response.model_dump(mode="json") if isinstance(response, BaseModel) else response
    if not isinstance(data, dict):
        raise ValueError("Expected result object")
    _safe_snapshot(data)
    encoded = json.dumps(data, ensure_ascii=True, separators=(",", ":"), allow_nan=False)
    if len(encoded.encode()) > 1800000:
        raise ValueError("Replay result exceeds safe ledger size")
    outcome = await conn.execute(text("""
        UPDATE atelier.idempotency_keys
        SET result_id=:resource_id,result_status=:status_code,result_snapshot=CAST(:body AS jsonb)
        WHERE id=:id AND result_id IS NULL
    """), {"resource_id": resource_id, "status_code": status_code, "body": encoded, "id": claim.id})
    if outcome.rowcount != 1:
        raise RuntimeError("Operation completion not recorded")


def operation_router() -> APIRouter:
    # Import at composition time to avoid an auth/operations import cycle.
    from .auth import lock_principal, require_user
    router = APIRouter(prefix="/api/v1")

    @router.get("/operations/{key}")
    async def get_operation_result(key: str, operation: str, request: Request,
                                   principal=Depends(require_user)):
        if operation not in OPERATIONS or set(request.query_params.keys()) != {"operation"} or len(request.query_params.getlist("operation")) != 1:
            raise HTTPException(status_code=422)
        if operation == "reversePayment" and principal.role != "administrador":
            raise HTTPException(status_code=403)
        key_value = _key(key)
        engine = request.app.state.database.engine
        if engine is None:
            raise HTTPException(status_code=503)
        async with engine.begin() as conn:
            await lock_principal(conn, principal)
            record = (await conn.execute(text("""
                SELECT result_id,result_status FROM atelier.idempotency_keys
                WHERE user_id=:user_id AND operation=:operation AND key=:key
            """), {"user_id": principal.user_id, "operation": operation, "key": str(key_value)})).mappings().one_or_none()
            if record is None:
                raise HTTPException(status_code=404)
            if record["result_id"] is None or record["result_status"] is None:
                raise HTTPException(status_code=409, detail="idempotency_conflict")
            rid = record["result_id"]
            if operation == "createCustomer":
                typ = "customer"
                result = (await conn.execute(text("SELECT NULL::uuid AS ticket_id,NULL::uuid AS return_id FROM atelier.customers WHERE id=:id"), {"id": rid})).mappings().one_or_none()
            elif operation == "receiveReturn":
                typ = "return"
                result = (await conn.execute(text("SELECT ticket_id,id AS return_id FROM atelier.returns WHERE id=:id"), {"id": rid})).mappings().one_or_none()
            elif operation == "settleReturn":
                typ = "settlement"
                result = (await conn.execute(text("""SELECT r.ticket_id,r.id AS return_id FROM atelier.settlements s JOIN atelier.returns r ON r.id=s.return_id WHERE s.id=:id"""), {"id": rid})).mappings().one_or_none()
            elif operation == "reversePayment":
                typ = "payment"
                result = (await conn.execute(text("SELECT ticket_id,NULL::uuid AS return_id FROM atelier.payments WHERE id=:id"), {"id": rid})).mappings().one_or_none()
            else:
                typ = "ticket"
                result = (await conn.execute(text("SELECT id AS ticket_id,NULL::uuid AS return_id FROM atelier.tickets WHERE id=:id"), {"id": rid})).mappings().one_or_none()
            if result is None:
                raise HTTPException(status_code=404)
            return {"status":"completed","operation":operation,"resource_type":typ,"resource_id":str(rid),
                    "response_code":record["result_status"],"ticket_id":str(result["ticket_id"]) if result["ticket_id"] else None,
                    "return_id":str(result["return_id"]) if result["return_id"] else None}
    return router
