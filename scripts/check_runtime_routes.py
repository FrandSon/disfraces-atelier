#!/usr/bin/env python3
"""Check that every designed API method/path is wired before static fallback."""
from pathlib import Path
import sys
import yaml

root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"backend"))
from app.main import create_app

method_names={"get","post","patch","put","delete","head","options"}
contract=yaml.safe_load((root/"docs/api/openapi.yaml").read_text())
required={(verb,"/api/v1"+path) for path,operations in contract["paths"].items()
          for verb in operations if verb in method_names}
generated=create_app().openapi()
actual={(verb,path) for path,operations in generated["paths"].items()
        for verb in operations if verb in method_names and path.startswith("/api/v1")}
missing=sorted(required-actual)
extra=sorted(actual-required)
print(f"Contract route coverage: {len(required & actual)}/{len(required)}")
if missing: print("Missing:",missing)
if extra: print("Extra:",extra)
# Does not prove DTO schema, auth, response, or behavior; tests verify those separately.
sys.exit(1 if missing or extra else 0)
