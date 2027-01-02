"""One-shot migration gate: exact PR CI, standard free runner, no secrets printed."""
import json
import os
import re
import sys
import time
from urllib.request import Request, urlopen

REPO = "FrandSon/disfraces-atelier"
REQUIRED = {"backend", "frontend", "security", "postgres-sql", "container"}
BASE = "https://api.github.com/repos/" + REPO + "/actions/"


def get(path, token):
    req = Request(BASE + path, headers={"Authorization": "Bearer " + token,
        "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"})
    with urlopen(req, timeout=10) as response:
        return json.load(response)


def main():
    sha = os.environ.get("GITHUB_SHA", "")
    token = os.environ.get("CI_READ_TOKEN", "")
    if (os.getenv("GITHUB_REPOSITORY") != REPO or os.getenv("GITHUB_REF") != "refs/heads/work/atelier-redesign"
            or not re.fullmatch(r"[0-9a-f]{40}", sha) or not token):
        raise RuntimeError("Contexto CI no permitido")
    deadline = time.monotonic() + 720
    while time.monotonic() < deadline:
        runs = get(f"runs?head_sha={sha}&event=pull_request&per_page=30", token)["workflow_runs"]
        exact = [r for r in runs if r.get("name") == "Atelier CI" and r.get("head_sha") == sha
                 and r.get("event") == "pull_request"]
        if exact:
            run = max(exact, key=lambda r:r["id"])
            if run.get("status") == "completed":
                if run.get("conclusion") != "success":
                    raise RuntimeError("CI completa no exitosa; no ejecutar DDL")
                jobs = get(f"runs/{run['id']}/jobs?per_page=100",token)["jobs"]
                states = {j["name"]:j.get("conclusion") for j in jobs}
                if not all(states.get(name) == "success" for name in REQUIRED):
                    raise RuntimeError("Controles requeridos ausentes o fallidos")
                print("Migration gate PASS: five exact-SHA PR jobs successful",flush=True)
                return
        time.sleep(15)
    raise RuntimeError("Plazo de CI agotado; no ejecutar DDL")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Migration gate FAILED: {type(exc).__name__}",file=sys.stderr)
        raise SystemExit(1) from None
