"""Baseline F2: DDL y permisos SQL verificados, reutilizados sin duplicarlos."""
from hashlib import sha256
from pathlib import Path

from alembic import op

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None

# Artefactos congelados F2. Una modificación invalida el upgrade, no se aplica
# a instalaciones nuevas silenciosamente. Futuras alteraciones viven en otra revisión.
_FILES = {
    "01_schema.sql": "b1c427ed791b991b96af2ec500e8915d3afc512f3158e9a3311af0260806be64",
    "02_grants.sql": "27cb888ffe8b6210bd59eafdd2bbbc600954fa7f8df726e46a0bae3d181a5f89",
}


def _body(name: str) -> str:
    path = Path(__file__).resolve().parents[3] / "sql" / name
    # line endings fixed LF in .gitattributes; preserve byte-level evidence.
    data = path.read_bytes()
    if sha256(data).hexdigest() != _FILES[name]:
        raise RuntimeError("Baseline SQL modificado; requiere nueva revisión, no sobrescribir F2")
    lines = data.decode("utf-8").splitlines()
    if lines[0] != r"\set ON_ERROR_STOP on" or lines[-1] != "COMMIT;":
        raise RuntimeError("Envoltorio baseline inválido")
    # Sólo se extraen las líneas externas verificadas. Los BEGIN internos de
    # funciones, triggers y DO se conservan íntegros. Alembic ya maneja transacción.
    begin = lines.index("BEGIN;")
    role = begin + 1
    if lines[role] != "SET LOCAL ROLE migraciones;":
        raise RuntimeError("Rol baseline inesperado")
    return "\n".join(lines[role + 1:-1])


def upgrade() -> None:
    bind = op.get_bind()
    # Base ya cargada a mano (F2/lab anterior) nunca se etiqueta automáticamente.
    # Sólo un owner con esquema vacío y extension previamente preparada puede aplicar.
    existing = bind.exec_driver_sql("""
        SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='atelier' AND c.relname NOT IN ('alembic_version','alembic_version_pkc')
    """).scalar_one()
    if existing:
        raise RuntimeError("Esquema Atelier no vacío sin versión; no aplicar ni stamp automático")
    bodies = [_body(name) for name in _FILES]
    # psycopg sin parámetros usa protocolo simple multisentencia. La cadena es un
    # artefacto local fijo validado por hash, jamás entrada de usuario/URI.
    with bind.connection.driver_connection.cursor() as cursor:
        for sql_body in bodies:
            cursor.execute(sql_body, prepare=False)


def downgrade() -> None:
    raise RuntimeError("Baseline no reversible automáticamente: evitar pérdida de datos; usar revisión correctiva")
