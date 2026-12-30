\set ON_ERROR_STOP on
-- Ejecutar solo una vez en instancia PostgreSQL desechable nueva, como administrador.
-- No contiene credenciales; no reutilizar en Neon sin adaptar sus permisos.
BEGIN;
CREATE ROLE migraciones LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE app_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
-- Evita que PUBLIC otorgue privilegios de creación al runtime (incl. objetos temporales).
DO $$ BEGIN
  EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM PUBLIC, app_runtime', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO migraciones, app_runtime', current_database());
END $$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, app_runtime;
CREATE SCHEMA atelier AUTHORIZATION migraciones;
REVOKE ALL ON SCHEMA atelier FROM PUBLIC, app_runtime;
GRANT USAGE ON SCHEMA atelier TO app_runtime;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
ALTER DEFAULT PRIVILEGES FOR ROLE migraciones REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE migraciones REVOKE USAGE ON TYPES FROM PUBLIC;
ALTER ROLE migraciones SET search_path = pg_catalog, atelier;
ALTER ROLE app_runtime SET search_path = pg_catalog, atelier;
COMMIT;
