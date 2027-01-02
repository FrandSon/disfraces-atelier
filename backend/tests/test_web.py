"""Comportamiento HTTP de archivos estáticos, cabeceras y rutas reservadas."""
import asyncio
from uuid import UUID

import httpx

from app.main import create_app
from app.settings import Settings


async def exercise(web_dir, *requests, base_url="http://atelier.test"):
    app = create_app(Settings(web_dir=str(web_dir)))
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url=base_url
        ) as client:
            return [await client.request(method, target, headers=headers)
                    for method, target, headers in requests]


def fixture_web(tmp_path):
    web = tmp_path / "web"
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<h1>Atelier sintético</h1>", encoding="utf-8")
    (web / "assets" / "demo.js").write_text("console.log('demo')", encoding="utf-8")
    return web


def test_web_build_served_only_when_present(tmp_path):
    web = fixture_web(tmp_path)
    root, asset, route = asyncio.run(exercise(
        web, ("GET", "/", {}), ("GET", "/assets/demo.js", {}),
        ("GET", "/inventario", {"Accept":"text/html"})
    ))
    assert root.status_code == route.status_code == 200
    assert "Atelier sintético" in root.text and route.text == root.text
    assert asset.status_code == 200 and "console.log" in asset.text
    assert "javascript" in asset.headers["content-type"]
    absent = asyncio.run(exercise(tmp_path / "absent", ("GET", "/", {})))[0]
    assert absent.status_code == 404


def test_api_paths_never_fall_back_to_web(tmp_path):
    web = fixture_web(tmp_path)
    (web / "api").mkdir()
    (web / "api" / "internal.html").write_text("NO SERVIR")
    api_missing, fake_file, api_root, health = asyncio.run(exercise(
        web, ("GET", "/api/v1/no-such-route", {"Accept":"text/html"}),
        ("GET", "/api/internal.html", {}), ("GET", "/api", {}),
        ("GET", "/api/v1/health", {})
    ))
    for response in [api_missing, fake_file, api_root]:
        assert response.status_code == 404
        assert response.headers["cache-control"] == "no-store"
        assert response.json()["code"] == "not_found"
        assert UUID(response.json()["request_id"]).version == 4
        assert response.json()["request_id"] == response.headers["x-request-id"]
    assert health.status_code == 503 and health.json()["code"] == "unavailable"


def test_static_does_not_expose_hidden_traversal_or_nonexistent_asset(tmp_path):
    web = fixture_web(tmp_path)
    outside = tmp_path / "outside.txt"
    outside.write_text("contenido privado sintético")
    (web / ".env").write_text("secreto ficticio")
    (web / "escape.txt").symlink_to(outside)
    targets = ["/%2Eenv", "/%2e%2e/outside.txt", "/escape.txt",
               "/assets/absent.js", "/unknown-route"]
    responses = asyncio.run(exercise(
        web, *(("GET", target, {}) for target in targets)
    ))
    assert all(r.status_code == 404 for r in responses)
    assert all("contenido privado" not in r.text for r in responses)


def test_security_headers_and_https_hsts(tmp_path):
    web = fixture_web(tmp_path)
    secure = asyncio.run(exercise(web, ("GET", "/", {}), base_url="https://atelier.test"))[0]
    local = asyncio.run(exercise(web, ("GET", "/", {})))[0]
    assert secure.status_code == 200
    csp = secure.headers["content-security-policy"]
    assert "default-src 'self'" in csp and "frame-ancestors 'none'" in csp
    assert "'unsafe-inline'" not in csp and "'unsafe-eval'" not in csp
    assert secure.headers["x-content-type-options"] == "nosniff"
    assert secure.headers["x-frame-options"] == "DENY"
    assert secure.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in secure.headers["permissions-policy"]
    assert secure.headers["strict-transport-security"] == "max-age=31536000; includeSubDomains"
    assert "strict-transport-security" not in local.headers
    assert "access-control-allow-origin" not in secure.headers


def test_health_method_not_allowed_has_json_error(tmp_path):
    web = fixture_web(tmp_path)
    response = asyncio.run(exercise(web, ("POST", "/api/v1/health", {})))[0]
    assert response.status_code == 405
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["code"] == "invalid_request"
