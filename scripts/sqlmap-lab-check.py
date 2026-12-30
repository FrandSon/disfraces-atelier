"""Focused defensive injection detection against the disposable browser fixture only.

No enumeration, extraction, writes, takeover features, external targets or raw
scanner output. A negative result covers one parameter, not the whole API.
"""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request


def main():
    if os.getenv("ATELIER_SQLMAP_LAB") != "1":
        raise SystemExit("Se exige autorización explícita del laboratorio desechable")
    username=os.environ["ATELIER_E2E_USERNAME"]
    password=os.environ["ATELIER_E2E_PASSWORD"]
    if not username.startswith("e2e-") or len(password)<16 or os.environ.get("APP_ORIGIN")!="http://127.0.0.1:8000":
        raise SystemExit("Sólo fixture ficticio y loopback fijo")
    scanner=shutil.which("sqlmap")
    if not scanner:
        raise SystemExit("No se encuentra sqlmap verificado")
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):
            return None
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
    base="http://127.0.0.1:8000"
    data=json.dumps({"username":username,"password":password}).encode()
    req=urllib.request.Request(base+"/api/v1/auth/android/login",data=data,headers={"Content-Type":"application/json"})
    with opener.open(req,timeout=5) as r:
        token=json.load(r)["access_token"]
    if len(token)!=43:
        raise SystemExit("Credencial sintética inválida")
    path="/api/v1/models?category=Prueba"
    with opener.open(urllib.request.Request(base+path,headers={"Authorization":"Bearer "+token}),timeout=5) as r:
        assert r.status==200 and isinstance(json.load(r)["items"],list)
    # Temporary request and scanner state remain private; no stdout logs from tool.
    with tempfile.TemporaryDirectory(prefix="atelier-sqlmap-") as td:
        os.chmod(td,0o700)
        request=Path(td)/"request.txt"
        request.write_text(f"GET {path} HTTP/1.1\nHost: 127.0.0.1:8000\nAuthorization: Bearer {token}\nAccept: application/json\n\n")
        request.chmod(0o600)
        env={**os.environ,"NO_PROXY":"127.0.0.1","no_proxy":"127.0.0.1"}
        result=subprocess.run([scanner,"-r",str(request),"-p","category","--batch",
            "--level=1","--risk=1","--technique=BE","--threads=1","--timeout=5","--retries=0",
            "--ignore-code=422","--disable-coloring","--output-dir="+td+"/state"],
            env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,timeout=180,check=False)
        output=result.stdout.lower()
        if "all tested parameters do not appear to be injectable" in output and "identified the following injection point" not in output:
            print("SQLMap: no detectó inyección en category de GET /models; alcance mínimo, sin extracción.")
        else:
            raise SystemExit("SQLMap: resultado no negativo inequívoco; requiere revisión local, sin publicar salida ni tokens")


if __name__=="__main__":
    main()
