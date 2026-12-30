-- SOLO en un proyecto Neon Free desechable y base nueva atelier_pilot.
-- Ejecutar por el administrador de esa base. Roles inicialmente sin credencial;
-- configurar temporales NOLOGIN y rotar via consola antes de activar LOGIN.
BEGIN;
DO $$ BEGIN
 IF current_database() <> 'atelier_pilot' OR current_user <> 'atelier_pilot_owner' THEN RAISE EXCEPTION 'Destino piloto incorrecto'; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('migraciones','app_runtime')) OR EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='atelier') THEN RAISE EXCEPTION 'No es una base nueva'; END IF;
END $$;
CREATE ROLE migraciones LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE app_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT migraciones TO atelier_pilot_owner WITH SET TRUE, INHERIT FALSE;
REVOKE CREATE, TEMPORARY ON DATABASE atelier_pilot FROM PUBLIC, app_runtime;
GRANT CONNECT ON DATABASE atelier_pilot TO migraciones, app_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, app_runtime;
CREATE SCHEMA atelier AUTHORIZATION migraciones;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
-- El operador sólo tiene SET TRUE, INHERIT FALSE; debe actuar como propietario.
SET LOCAL ROLE migraciones;
REVOKE ALL ON SCHEMA atelier FROM PUBLIC, app_runtime;
GRANT USAGE ON SCHEMA atelier TO app_runtime;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES REVOKE USAGE ON TYPES FROM PUBLIC;
RESET ROLE;
ALTER ROLE migraciones SET search_path = pg_catalog, atelier;
ALTER ROLE app_runtime SET search_path = pg_catalog, atelier;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('migraciones','app_runtime') AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls OR rolinherit OR pg_has_role(rolname,'neon_superuser','MEMBER'))) OR pg_has_role('app_runtime','migraciones','MEMBER') OR NOT has_schema_privilege('app_runtime','atelier','USAGE') OR has_schema_privilege('app_runtime','atelier','CREATE') OR has_schema_privilege('app_runtime','public','CREATE') OR has_database_privilege('app_runtime','atelier_pilot','CREATE') OR has_database_privilege('app_runtime','atelier_pilot','TEMP') THEN RAISE EXCEPTION 'Separación o ACL insegura'; END IF;
END $$;
COMMIT;
