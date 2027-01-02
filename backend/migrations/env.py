"""Migraciones exclusivamente desde un canal administrativo, PostgreSQL real."""
from logging.config import fileConfig
import os

from alembic import context
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.pool import NullPool

config = context.config
if config.config_file_name:
    fileConfig(config.config_file_name)


def owner_url():
    """Separar propietario de runtime y no aceptar destino remoto implícito."""
    raw = os.environ.get("MIGRATION_DATABASE_URL")
    if not raw:
        raise RuntimeError("MIGRATION_DATABASE_URL requerido; no se utiliza DATABASE_URL")
    try:
        url = make_url(raw)
    except (ValueError, TypeError, SQLAlchemyError):
        raise RuntimeError("URI de migración inválida") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise RuntimeError("Migraciones requieren PostgreSQL")
    if url.username != "migraciones" or not url.host or not url.database:
        raise RuntimeError("Conectar explícitamente como rol propietario migraciones")
    # Evita opciones libpq que sustituyan el host/usuario/db declarados en la URI.
    allowed_query = {"sslmode", "sslrootcert"}
    if set(url.query) - allowed_query:
        raise RuntimeError("Parámetros URI no permitidos para migración")
    mode = os.environ.get("ATELIER_MIGRATION_ENV", "local")
    if mode == "local":
        if url.host not in {"127.0.0.1", "localhost", "::1", "db"} or not url.database.startswith("atelier_lab"):
            raise RuntimeError("Laboratorio sólo en loopback/red Compose y base atelier_lab*")
    elif mode == "production":
        if url.query.get("sslmode") != "verify-full":
            raise RuntimeError("Migración de producción exige TLS con sslmode=verify-full")
    else:
        raise RuntimeError("ATELIER_MIGRATION_ENV debe ser local o production")
    return url.set(drivername="postgresql+psycopg")


def assert_owner_and_acl(connection):
    """No se permite simular propietario mediante SET ROLE de un superusuario."""
    role = connection.execute(text("""
        SELECT session_user = 'migraciones' AND current_user = 'migraciones'
            AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit
        FROM pg_roles WHERE rolname = current_user
    """)).scalar_one_or_none()
    if role is not True:
        raise RuntimeError("Login SQL no es el propietario limitado requerido")
    schema_owner = connection.execute(text("""
        SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname='atelier'
    """)).scalar_one_or_none()
    runtime = connection.execute(text("""
        SELECT NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
            AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit
            AND NOT pg_has_role(rolname, 'migraciones', 'MEMBER')
            AND has_schema_privilege(rolname, 'atelier', 'USAGE')
            AND NOT has_schema_privilege(rolname, 'atelier', 'CREATE')
            AND NOT has_schema_privilege(rolname, 'public', 'CREATE')
            AND NOT has_database_privilege(rolname, current_database(), 'CREATE')
            AND NOT has_database_privilege(rolname, current_database(), 'TEMP')
        FROM pg_roles WHERE rolname='app_runtime'
    """)).scalar_one_or_none() if schema_owner == "migraciones" else False
    if schema_owner != "migraciones" or runtime is not True:
        raise RuntimeError("Bootstrap SQL/ACL ausente o inseguro; no aplicar DDL")
    extension = connection.execute(text("""
        SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
        WHERE e.extname='btree_gist' AND n.nspname='public'
    """)).scalar_one_or_none()
    if extension != 1:
        raise RuntimeError("Extensión btree_gist no preparada por administrador autorizado")


def run_migrations_online():
    engine = create_engine(owner_url(), poolclass=NullPool, hide_parameters=True,
                           connect_args={"connect_timeout": 5})
    try:
        # Transacción externa única: el lock y todas las revisiones/versionado
        # permanecen atómicos; un error revierte el conjunto sin tocar datos previos.
        with engine.begin() as connection:
            assert_owner_and_acl(connection)
            connection.execute(text("SET LOCAL lock_timeout = '10s'"))
            connection.execute(text("SET LOCAL statement_timeout = '120s'"))
            # Serializa dos operadores de migración legítimos de esta base.
            connection.execute(text("SELECT pg_advisory_xact_lock(8194307900250)"))
            context.configure(connection=connection, target_metadata=None,
                              version_table="alembic_version", version_table_schema="atelier",
                              transactional_ddl=True, compare_type=True)
            with context.begin_transaction():
                context.run_migrations()
            # Versionado no consultable/alterable por runtime ni PUBLIC, aunque
            # futuras revisiones otorguen ACL a tablas de dominio explícitamente.
            if connection.execute(text("SELECT to_regclass('atelier.alembic_version') IS NOT NULL")).scalar_one():
                connection.execute(text("REVOKE ALL ON atelier.alembic_version FROM PUBLIC, app_runtime"))
    finally:
        engine.dispose()


if context.is_offline_mode():
    raise RuntimeError("Modo --sql deshabilitado: no se pueden verificar identidad y ACL sin conexión")
run_migrations_online()
