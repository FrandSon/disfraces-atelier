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
