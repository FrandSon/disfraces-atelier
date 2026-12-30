#!/usr/bin/env bash
# docker-entrypoint-initdb.d: se ejecuta una sola vez, como postgres; sólo DB de laboratorio.
set -euo pipefail
[[ ${POSTGRES_DB:-} = atelier_lab && ${POSTGRES_USER:-} = postgres ]] || { echo 'Error: bootstrap reservado al laboratorio atelier_lab' >&2; exit 2; }
# Evitar caracteres reservados en URI y secretos ambiguos. No registrar valores.
for name in POSTGRES_PASSWORD ATELIER_MIGRATIONS_PASSWORD ATELIER_RUNTIME_PASSWORD; do
  [[ ${!name:-} =~ ^[A-Za-z0-9_-]{16,128}$ ]] || { echo "Error: variable ${name} debe tener 16–128 caracteres alfanuméricos, _ o -" >&2; exit 2; }
done
[[ $POSTGRES_PASSWORD != "$ATELIER_RUNTIME_PASSWORD" && $POSTGRES_PASSWORD != "$ATELIER_MIGRATIONS_PASSWORD" && $ATELIER_RUNTIME_PASSWORD != "$ATELIER_MIGRATIONS_PASSWORD" ]] || { echo 'Error: roles deben tener credenciales distintas' >&2; exit 2; }
# Login administrador local por peer; no pasa contraseña como argumento.
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /atelier/sql/00_roles.sql
# psql recibe valores desde entorno, los cita como literal SQL; no muestra ni interpola shell.
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv migration_password ATELIER_MIGRATIONS_PASSWORD
\getenv runtime_password ATELIER_RUNTIME_PASSWORD
SET password_encryption = 'scram-sha-256';
ALTER ROLE migraciones PASSWORD :'migration_password';
ALTER ROLE app_runtime PASSWORD :'runtime_password';
SQL
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /atelier/sql/01_schema.sql
psql -X -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /atelier/sql/02_grants.sql
