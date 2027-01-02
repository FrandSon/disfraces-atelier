"""Prueba de comportamiento de health en el seam HTTP; no mocks SQL."""
import asyncio
import os
import socket
from threading import Event, Thread
from time import monotonic
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

import httpx
import pytest

from app.main import create_app
from app.settings import Settings


async def requests(settings, *paths, base_url="http://atelier.test"):
    app = create_app(settings)
    async with app.router.lifespan_context(app):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url=base_url
        ) as client:
            return [await client.get(path, headers={"X-Request-ID": "untrusted"}) for path in paths]


def get(settings, path="/api/v1/health", base_url="http://atelier.test"):
    return asyncio.run(requests(settings, path, base_url=base_url))[0]


def assert_unavailable(response):
    assert response.status_code == 503
    body = response.json()
    assert set(body) == {"code", "message", "request_id", "fields"}
    assert body["code"] == "unavailable"
    assert body["message"] == "Servicio temporalmente no disponible."
    assert body["fields"] == []
    assert UUID(body["request_id"]).version == 4
    assert body["request_id"] == response.headers["x-request-id"]
    assert response.headers["cache-control"] == "no-store"


def test_health_without_database_is_controlled_unavailable():
    assert_unavailable(get(Settings()))


def test_invalid_database_configuration_does_not_leak_details():
    for uri in ["not-a-uri", "sqlite:///demo.db", "postgresql+invalid://example"]:
        assert_unavailable(get(Settings(database_url=uri)))


def test_health_lost_connection_is_controlled_without_credentials():
    with socket.socket() as port:
        port.bind(("127.0.0.1", 0))
        uri = f"postgresql://synthetic:DEMO_NOT_SECRET@127.0.0.1:{port.getsockname()[1]}/atelier_lab"
        response = get(Settings(database_url=uri))
    assert_unavailable(response)
    assert "DEMO_NOT_SECRET" not in response.text
    assert "127.0.0.1" not in response.text


def test_health_has_deadline_if_peer_accepts_tcp_without_reply():
    accepted, finished = Event(), Event()
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen(1)
        listener.settimeout(4)

        def hold():
            try:
                with listener.accept()[0]:
                    accepted.set()
                    finished.wait(5)
            except TimeoutError:
                pass

        thread = Thread(target=hold, daemon=True)
        thread.start()
        uri = f"postgresql://synthetic@127.0.0.1:{listener.getsockname()[1]}/atelier_lab?sslmode=disable"
        start = monotonic()
        try:
            response = get(Settings(database_url=uri))
            elapsed = monotonic() - start
        finally:
            finished.set()
            thread.join(5)
        assert accepted.is_set(), "cliente debe haber llegado a TCP local"
    assert_unavailable(response)
    assert elapsed < 4.5


def test_production_does_not_connect_without_verified_tls():
    with socket.socket() as port:
        port.bind(("127.0.0.1", 0))
        port.listen(1)
        port.settimeout(0.1)
        uri = f"postgresql://synthetic@127.0.0.1:{port.getsockname()[1]}/atelier_lab?sslmode=require"
        response = get(Settings(database_url=uri, production=True))
        assert_unavailable(response)
        with pytest.raises(TimeoutError):
            port.accept()


def test_production_rejects_owner_or_uri_overrides_without_connecting():
    # No remote connection: engine rejects before constructing any network client.
    from app.database import DatabaseHealth
    uris = [
        "postgresql://migraciones@127.0.0.1/atelier_lab?sslmode=verify-full",
        "postgresql://app_runtime@127.0.0.1/atelier_lab?sslmode=verify-full&user=migraciones",
        "postgresql://app_runtime@127.0.0.1/atelier_lab?sslmode=verify-full&host=other.invalid",
    ]
    for uri in uris:
        assert DatabaseHealth(Settings(database_url=uri, production=True)).engine is None


def test_health_queries_real_disposable_postgresql():
    url = os.getenv("ATELIER_TEST_DATABASE_URL")
    if not url:
        if os.getenv("ATELIER_REQUIRE_PG_TEST") == "1":
            pytest.fail("Falta URL explícita de PostgreSQL desechable para el gate CI.")
        pytest.skip("Requiere ATELIER_TEST_DATABASE_URL para PostgreSQL desechable.")
    parsed = urlsplit(url)
    assert parsed.hostname in {"localhost", "127.0.0.1", "::1"}, "Solo PostgreSQL de laboratorio en loopback."
    assert parsed.path.startswith("/atelier_"), "Nombre de BD dedicado al laboratorio."
    assert set(parse_qs(parsed.query)) <= {"sslmode"}, "No permitir reemplazo de host/BD de pruebas en query."
    first, second = asyncio.run(requests(Settings(database_url=url), "/api/v1/health", "/api/v1/health"))
    for response in [first, second]:
        assert response.status_code == 200
        assert response.json() == {"status":"ok"}
        assert response.headers["cache-control"] == "no-store"
        assert UUID(response.headers["x-request-id"]).version == 4
    assert first.headers["x-request-id"] != second.headers["x-request-id"]
