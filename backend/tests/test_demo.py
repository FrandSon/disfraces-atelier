"""El guardián se ejecuta antes de abrir conexiones."""
import pytest
from scripts.seed_demo import target

LOCAL = "postgresql://app_runtime@127.0.0.1:5432/atelier_lab_demo"


@pytest.mark.parametrize("url", [LOCAL.replace("127.0.0.1", "example.test"),
                                 LOCAL + "?host=example.test", LOCAL + "_other",
                                 LOCAL.replace("app_runtime", "migraciones")])
def test_demo_rejects_other_targets(monkeypatch, url):
    monkeypatch.setenv("APP_ENV", "local")
    monkeypatch.setenv("ATELIER_DEMO_URL", url)
    with pytest.raises(RuntimeError):
        target()


def test_demo_explicit_local_only(monkeypatch):
    monkeypatch.setenv("ATELIER_DEMO_URL", LOCAL)
    for env in ("", "production", "pilot"):
        monkeypatch.setenv("APP_ENV", env)
        with pytest.raises(RuntimeError):
            target()
    monkeypatch.setenv("APP_ENV", "local")
    assert target() == LOCAL


def test_seed_rejects_existing_business_data():
    """No debe bastar con que la tabla de personal esté vacía."""
    import os
    import psycopg
    from sqlalchemy.engine import make_url
    from scripts.seed_demo import already_seeded

    raw = os.getenv("ATELIER_EMPTY_DEMO_TEST")
    if not raw:
        pytest.skip("Requiere un laboratorio desechable vacío")
    url = make_url(raw)
    assert url.host == '127.0.0.1' and url.database.startswith('atelier_lab_') and not url.query
    with psycopg.connect(raw) as conn:
        assert not already_seeded(conn)
        for sql in ("INSERT INTO atelier.models(name,category) VALUES('Prueba','Prueba')",
                    "INSERT INTO atelier.customers(name,phone) VALUES('Ejemplo','0000000000')",
                    "INSERT INTO atelier.users(username,password_hash,role) VALUES('admin.demo','$argon2id$example','administrador')"):
            conn.execute(sql)
            with pytest.raises(RuntimeError):
                already_seeded(conn)
            conn.rollback()
