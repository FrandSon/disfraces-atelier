"""The staging initializer must never admit RC3 or a foreign host."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import pytest

spec = spec_from_file_location('redesign_pilot_init', Path(__file__).resolve().parents[2] / 'scripts' / 'redesign-pilot-init.py')
module = module_from_spec(spec)
spec.loader.exec_module(module)
HOST = 'ep-test.c-1.us-east-2.aws.neon.tech'
BASE = f'postgresql://migraciones:fake-fixture@{HOST}/atelier_redesign_test?sslmode=verify-full'


def test_redesign_target_accepts_explicit_isolated_destination():
    assert module.validate_url(BASE, 'migraciones', HOST).database == 'atelier_redesign_test'
    assert module.validate_url(BASE.replace('migraciones', 'app_runtime'), 'app_runtime', HOST).username == 'app_runtime'


@pytest.mark.parametrize('invalid', [BASE.replace('atelier_redesign_test','atelier_pilot'),
    BASE.replace(HOST,'other.neon.tech'), BASE.replace('migraciones','admin'),
    BASE.replace('verify-full','require'), BASE+'&host=other.neon.tech',
    BASE.replace('fake-fixture@',''), BASE.replace('postgresql://','postgresql+psycopg://'),
    BASE.replace(HOST,HOST+':5433')])
def test_redesign_target_denies_unsafe_destination(invalid):
    with pytest.raises(RuntimeError):
        module.validate_url(invalid, 'migraciones', HOST)
