#!/usr/bin/env python3
"""Static contract + synthetic fixture checks. Does not call any server."""
from copy import deepcopy
from pathlib import Path
import yaml
from jsonschema import Draft202012Validator, FormatChecker
from openapi_spec_validator import validate

path = Path(__file__).with_name("openapi.yaml")
spec = yaml.safe_load(path.read_text(encoding="utf-8"))
validate(spec)
print("PASS OpenAPI 3.1 meta-validation")

components = spec["components"]
schemas = components["schemas"]
operations = {
    (method, route): op
    for route, methods in spec["paths"].items()
    for method, op in methods.items()
}
def validator(schema):
    return Draft202012Validator(
        {"$schema": "https://json-schema.org/draft/2020-12/schema",
         "components": components, **schema}, format_checker=FormatChecker()
    )

def resolve(node):
    if "$ref" in node:
        ref = node["$ref"]
        assert ref.startswith("#/"), f"External reference: {ref}"
        result = spec
        for part in ref[2:].split("/"):
            result = result[part.replace("~1", "/").replace("~0", "~")]
        return result
    return node

def walk(value):
    if isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk(child)
    elif isinstance(value, list):
        for child in value:
            yield from walk(child)

def check_all_refs():
    count = 0
    for node in walk(spec):
        if "$ref" in node:
            resolve(node)
            count += 1
    return count

print(f"PASS {check_all_refs()} internal references")
for schema in schemas.values():
    Draft202012Validator.check_schema(schema)
    for node in walk(schema):
        if node.get("type") == "object":
            assert node.get("additionalProperties") is False, node
print(f"PASS {len(schemas)} component schemas; nested objects closed")

# Confirm baseline path/method coverage independent of the generated operations.
baseline = """
get /health
get /auth/csrf
post /auth/login
get /auth/me
post /auth/logout
post /auth/password
post /auth/reset
get /users
post /users
patch /users/{id}
post /users/{id}/unlock
post /users/{id}/reset
post /customers
get /customers
get /customers/{id}
get /models
post /models
patch /models/{id}
get /units
get /units/{id}
post /units
patch /units/{id}
get /tariffs
post /tariffs
post /quotes
post /tickets
get /tickets
get /tickets/{id}
post /tickets/{id}/cancel
post /tickets/{id}/deliver
post /tickets/{id}/extend
post /tickets/{id}/return
post /returns/{id}/settle
post /payments/{id}/reverse
get /dashboard
get /audit
"""
mandatory = [tuple(line.split()) for line in baseline.strip().splitlines()]
assert set(mandatory) <= set(operations)
assert len({op["operationId"] for op in operations.values()}) == len(operations)
print(f"PASS all {len(mandatory)} SRS original operations; {len(operations)} total")

count = 0
for key, op in operations.items():
    for section in [op.get("requestBody", {}), *op["responses"].values()]:
        media = resolve(section).get("content", {}).get("application/json")
        if not media:
            continue
        checker = validator(media["schema"])
        examples = []
        if "example" in media:
            examples.append(media["example"])
        examples.extend(entry["value"] for entry in media.get("examples", {}).values())
        for example in examples:
            errors = sorted(checker.iter_errors(example), key=lambda err: str(err.path))
            assert not errors, (key, *(err.message for err in errors))
            count += 1
print(f"PASS {count} application/json request and response examples")

for (method, route), op in operations.items():
    roles = op["x-roles"]
    security = op["security"]
    assert roles
    if "publico" not in roles:
        assert security and security != [{}], (method, route)
        assert {"androidBearer": []} in security
        assert ({"webCookie": [], "csrfHeader": []} if method != "get" else {"webCookie": []}) in security
    assert {"webCookie": [], "androidBearer": []} not in security
    if op.get("x-idempotency"):
        assert any(p["name"] == "Idempotency-Key" and p["required"] and p["schema"] == {"$ref": "#/components/schemas/UUIDv4"}
                   for p in op["parameters"]), (method, route)
    if op.get("x-reauthentication") is True:
        assert any(p["name"] == "X-Reauth-Token" and p["required"] for p in op["parameters"])
    assert op.get("x-reject-unknown-query") is True
assert operations[("post", "/auth/login")]["security"] == [{"preAuthCookie": [], "csrfHeader": []}]
for route in ["/audit", "/dashboard", "/users"]:
    assert operations[("get", route)]["x-roles"] == ["administrador"]
print("PASS declared RBAC, cookie/CSRF AND, bearer alternative, idempotency and reauth headers")

# Deliberately invalid specimens; these tests exercise the contract, not runtime authorization or SQL.
negatives = 0
def reject(schema, example):
    global negatives
    assert not validator(schema).is_valid(example), (schema, "unexpectedly accepted invalid fixture")
    negatives += 1

create = operations[("post", "/tickets")]["requestBody"]["content"]["application/json"]
reservation = create["examples"]["reservation"]["value"]
immediate = create["examples"]["immediate"]["value"]
reject(create["schema"], {**reservation, "components": []})
reject(create["schema"], {k:v for k,v in immediate.items() if k != "components"})
reject(create["schema"], {**reservation, "total":"0.01"})
reject(create["schema"], {**reservation, "role":"administrador"})
reject(create["schema"], {**reservation, "unit_ids":[reservation["unit_ids"][0]] * 2})
reject(create["schema"], {**reservation, "unit_ids":["11111111-1111-1111-8111-111111111111"]})
immediate_bad = deepcopy(immediate)
immediate_bad["components"][0]["replacement_cost"] = "0.01"
reject(create["schema"], immediate_bad)
for invalid in [0.01, "-0.01", "1", "0001.00", "12.001", "10000000000.00"]:
    reject({"$ref":"#/components/schemas/Money"}, invalid)
for invalid in ["-1.00", "100.01", "101.00", 30, "30"]:
    reject({"$ref":"#/components/schemas/Percent"}, invalid)
reject({"$ref":"#/components/schemas/CreateCustomer"},{"name":"Ficticio","phone":"+5930000000","dni":"000"})
reject({"$ref":"#/components/schemas/UpdateModel"},{"name":"Sin versión"})
reject({"$ref":"#/components/schemas/UpdateComponent"},{"replacement_cost":"1.00"})
reject({"$ref":"#/components/schemas/ExtendTicket"},{"version":1,"new_due":"2027-01-18","consent_recorded":True})
reject({"$ref":"#/components/schemas/Reauthenticate"},{"current_password":"Prueba de acceso","purpose":"anything"})
# New security boundaries: pending response cannot be mistaken for a session;
# status never carries chat ID, token, encrypted factor or recovery code.
mfa_pending = {"mfa_required":True,"challenge":"A"*43,"expires_at":"2027-01-01T12:00:00Z"}
assert validator({"$ref":"#/components/schemas/MfaChallenge"}).is_valid(mfa_pending)
reject({"$ref":"#/components/schemas/MfaChallenge"},{**mfa_pending,"access_token":"B"*43})
reject({"$ref":"#/components/schemas/MfaChallenge"},{**mfa_pending,"user_id":"11111111-1111-4111-8111-111111111111"})
reject({"$ref":"#/components/schemas/MfaStatus"},{"available":True,"enabled":True,"required":False,"remaining_recovery_codes":8,"secret":"dummy"})
reject({"$ref":"#/components/schemas/TelegramStatus"},{"available":True,"linked":True,"pending":False,"preferences":{"login":True,"suspicious":True,"password":True,"two_factor":True},"chat_id":1})
reject({"$ref":"#/components/schemas/TelegramConfirm"},{"code":"123456"})
reject({"$ref":"#/components/schemas/TelegramLink"},{"url":"https://example.invalid/?start=demo","expires_at":"2027-01-01T12:00:00Z"})
assert operations[("post","/telegram/webhook")]["security"]==[{"telegramWebhookSecret":[]}]
assert validator({"$ref":"#/components/schemas/TelegramWebhookResult"}).is_valid({"method":"sendMessage","chat_id":1,"text":"Prueba sintética","allow_paid_broadcast":False})
reject({"$ref":"#/components/schemas/TelegramWebhookResult"},{"method":"sendMessage","chat_id":1,"text":"Prueba sintética","allow_paid_broadcast":True})
print(f"PASS {negatives} negative contract specimens")
print("NOT RUN: HTTP server behavior, RBAC enforcement, SQL/concurrency, runtime error redaction, PWA or Android sessions. Phase 5–7.")
