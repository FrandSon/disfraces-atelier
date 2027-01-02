#!/usr/bin/env python3
"""Structural verification of Phase 2 design (not functional or compliance proof)."""
from pathlib import Path
import re
import sys
import yaml

root=Path(__file__).resolve().parents[1]
srs=(root/"docs/requirements/Atelier_SRS_3.2.md").read_text()
matrix=(root/"docs/traceability.md").read_text()
stride=(root/"docs/security/stride.md").read_text()
api=yaml.safe_load((root/"docs/api/openapi.yaml").read_text())
failures=[]
def check(ok, message):
    print(("PASS " if ok else "FAIL ")+message)
    if not ok: failures.append(message)
historical=set(re.findall(r"^### ((?:RF|RS|RACC|RCAL|RDS|RNF)-\d{2})\s+·",srs,re.M))
expected=historical|{"RF-12","RF-13"}
rows=re.findall(r"^\| ((?:RF|RS|RACC|RCAL|RDS|RNF)-\d{2})\s+·",matrix,re.M)
check(len(historical)==51, f"SRS historical IDs: {len(historical)}/51")
check(set(rows)==expected and len(rows)==53,"traceability: each historic ID + RF-12/13 exactly once")
threats={f"STR-{f}-{c}" for f in ("ACC","INV","TIC","DEV","ADM") for c in "STRIDE"}
tests={x.replace("STR-","ST-",1) for x in threats}
check(set(re.findall(r"\bSTR-(?:ACC|INV|TIC|DEV|ADM)-[STRIDE]\b",stride))==threats,"30 distinct STRIDE threat IDs")
check(set(re.findall(r"\bST-(?:ACC|INV|TIC|DEV|ADM)-[STRIDE]\b",stride))==tests,"30 corresponding STRIDE test IDs")
check(str(api.get("openapi","")).startswith("3.1."),"OpenAPI 3.1")
expected_routes={(m.lower(),p) for m,p in re.findall(r"^\| (GET|POST|PATCH|PUT|DELETE) (/[a-zA-Z0-9/{}/_-]+) \|",srs,re.M)}
ops={(m,p):o for p,v in api["paths"].items() for m,o in v.items() if m in ("get","post","patch","put","delete")}
check(expected_routes<=set(ops),f"all {len(expected_routes)} SRS API operations represented; {len(ops)} total")
check(len({o.get("operationId") for o in ops.values()})==len(ops),"unique API operationId")
check(all(set(o.get("x-roles",[])) and "security" in o for o in ops.values()),"every operation declares roles and security")
refs=[]
def walk(x):
    if isinstance(x,dict):
        if "$ref" in x: refs.append(x["$ref"])
        for v in x.values(): walk(v)
    elif isinstance(x,list):
        for v in x: walk(v)
walk(api)
bad=[]
for ref in refs:
    try:
        assert ref.startswith("#/")
        node=api
        for tok in ref[2:].split("/"): node=node[tok.replace("~1","/").replace("~0","~")]
    except (AssertionError,KeyError,TypeError,IndexError): bad.append(ref)
check(not bad,f"OpenAPI internal references resolve ({len(refs)} references)")
files=["AGENTS.md","GLOSSARY.md","HANDOFF.md","docs/db/model.md","docs/security/stride.md","docs/api/openapi.yaml","docs/traceability.md",*[f"sql/{s}" for s in ("00_roles.sql","01_schema.sql","02_grants.sql","03_checks.sql")]]
check(all((root/p).is_file() and (root/p).stat().st_size for p in files),"all required Phase 2 artifacts exist and are non-empty")
check((root/"scripts/check-security-acl.sql").is_file(),"security ACL gate SQL present")
workflow_files=sorted((root/".github/workflows").glob("*.yml"))
valid_workflows=True
for path in workflow_files:
    try:
        valid_workflows=valid_workflows and isinstance(yaml.safe_load(path.read_text()),dict)
    except yaml.YAMLError:
        valid_workflows=False
        print(f"FAIL YAML parse: {path.name}")
check(valid_workflows,f"GitHub workflow YAML syntax ({len(workflow_files)} files)")
sys.exit(1 if failures else 0)
