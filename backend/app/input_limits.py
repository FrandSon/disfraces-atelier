"""Bound input bytes before JSON parsing in API, including chunked bodies."""
from uuid import uuid4

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

MAX_BODY_BYTES = 1024 * 1024


class BodyLimitMiddleware:
    def __init__(self, app: ASGIApp, limit: int = MAX_BODY_BYTES) -> None:
        self.app = app
        self.limit = limit

    async def _reject(self, scope: Scope, receive: Receive, send: Send, status: int) -> None:
        request_id = scope.setdefault("state", {}).setdefault("request_id", str(uuid4()))
        code, message = (
            ("payload_too_large", "La solicitud supera el tamaño permitido.")
            if status == 413 else ("invalid_request", "Solicitud inválida.")
        )
        await JSONResponse(
            {"code": code, "message": message, "request_id": request_id, "fields": []},
            status_code=status,
            headers={"Cache-Control": "no-store", "X-Request-ID": request_id},
        )(scope, receive, send)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] != "http" or not (path == "/api" or path.startswith("/api/")):
            await self.app(scope, receive, send)
            return
        lengths = [value for name, value in scope.get("headers", []) if name.lower() == b"content-length"]
        if len(lengths) > 1 or (lengths and (not lengths[0].isdigit() or len(lengths[0]) > 12)):
            await self._reject(scope, receive, send, 400)
            return
        if lengths and int(lengths[0]) > self.limit:
            await self._reject(scope, receive, send, 413)
            return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            if message["type"] != "http.request":
                await self._reject(scope, receive, send, 400)
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > self.limit:
                await self._reject(scope, receive, send, 413)
                return
            body.extend(chunk)
            if not message.get("more_body", False):
                break

        if lengths and len(body) != int(lengths[0]):
            await self._reject(scope, receive, send, 400)
            return
        data = bytes(body)
        delivered = False

        async def bounded_receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": data, "more_body": False}
            return await receive()

        await self.app(scope, bounded_receive, send)


# Only field names from the published API contract; never reflect extra keys or input.
_CONTRACT_FIELDS = frozenset(['Idempotency-Key', 'X-CSRF-Token', 'X-Reauth-Token', 'access_token', 'action', 'activation_token', 'active', 'actor_id', 'advance', 'advance_pct', 'affected', 'affected_reasons', 'amount', 'available', 'balance', 'base_days', 'base_price', 'category', 'charges', 'cleaning', 'code', 'challenge', 'mfa_required', 'mfa_enabled', 'mfa_enrollment_required', 'remaining_recovery_codes', 'two_factor', 'suspicious', 'login', 'preferences', 'component_id', 'component_terms', 'components', 'condition', 'condition_out', 'confirmed', 'consent_note', 'consent_recorded', 'csrf', 'current_password', 'cursor', 'customer_id', 'delivered_qty', 'deposit', 'description', 'detail', 'dispositions', 'due_date', 'email', 'entity_id', 'entity_type', 'expected_qty', 'expires_at', 'extra_day', 'field', 'fields', 'from', 'id', 'idle_seconds', 'incidents', 'incidents_by_unit', 'inspections', 'items', 'key', 'kind', 'late_day', 'laundry', 'limit', 'locked', 'masked_phone', 'message', 'mode', 'model_id', 'must_reset', 'name', 'new_due', 'new_password', 'new_unit_id', 'next_cursor', 'occurred_at', 'old_unit_id', 'operation', 'outstanding', 'overdue', 'password', 'payment_reference', 'payments', 'payments_cursor', 'payments_limit', 'payments_next_cursor', 'phone', 'physical_state', 'pickup_date', 'price', 'purpose', 'qty', 'quote_hash', 'rate', 'reason', 'reauth_token', 'receipt_reference', 'reference', 'refund', 'refunded', 'rental_income', 'rented', 'repair', 'replacement_cost', 'replacement_id', 'replacement_receipt_reference', 'request_id', 'reset_token', 'resource_id', 'resource_type', 'response_code', 'result', 'retained', 'return_id', 'reversal_of', 'role', 'settlement', 'settlement_id', 'size', 'sku', 'state', 'status', 'tariff_version_id', 'ticket_component_id', 'ticket_id', 'to', 'token', 'token_type', 'total', 'unit_id', 'unit_ids', 'unit_version', 'units', 'user_id', 'username', 'valid_from', 'version'])

_VAL_CODES = {"missing": "required", "extra_forbidden": "unknown_field", "string_too_long": "too_long", "string_too_short": "too_short", "greater_than_equal": "out_of_range", "less_than_equal": "out_of_range", "literal_error": "invalid_choice", "json_invalid": "invalid_json"}

def safe_validation_fields(errors: list[dict]) -> list[dict[str, str]]:
    result = []
    for error in errors[:50]:
        kind = error.get("type")
        parts = error.get("loc", ())
        # A location from an extra field or malformed JSON may include attacker text.
        if kind in {"extra_forbidden", "json_invalid"}:
            field = "body"
        else:
            safe = [str(p) for p in parts if (isinstance(p, str) and p in _CONTRACT_FIELDS) or (type(p) is int and 0 <= p <= 1000)]
            field = ".".join(safe)[:120] or "request"
        result.append({"field": field, "code": _VAL_CODES.get(kind, "invalid")})
    return result
