\set ON_ERROR_STOP on
-- Operador autorizado: conceder lectura al rol dedicado previamente creado
-- NOLOGIN. No crear roles, cambiar otras cuentas, ni provisionar contraseñas.
-- Exigir la base y revisión aprobadas con -v expected_db=... -v expected_revision=...
BEGIN;
SELECT set_config('atelier.backup_expected_db', :'expected_db', true),
       set_config('atelier.backup_expected_revision', :'expected_revision', true);
DO $$
BEGIN
  IF current_database() <> current_setting('atelier.backup_expected_db')
    OR NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='atelier' AND pg_get_userbyid(nspowner)='migraciones')
    OR (SELECT version_num FROM atelier.alembic_version) IS DISTINCT FROM current_setting('atelier.backup_expected_revision') THEN
    RAISE EXCEPTION 'Base o revisión de Atelier no autorizada';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles r WHERE rolname='atelier_backup_reader'
      AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
      AND NOT rolinherit AND NOT rolreplication AND NOT rolbypassrls
      AND NOT EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid OR (m.roleid=r.oid AND (m.set_option OR m.inherit_option OR NOT m.admin_option)))
  ) THEN RAISE EXCEPTION 'Rol de copia debe existir, estar NOLOGIN, sin membresías activas ni atributos elevados'; END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO atelier_backup_reader', current_database());
END $$;
REVOKE ALL PRIVILEGES ON SCHEMA atelier FROM atelier_backup_reader;
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA atelier FROM atelier_backup_reader;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA atelier FROM atelier_backup_reader;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA atelier FROM atelier_backup_reader;
GRANT USAGE ON SCHEMA atelier TO atelier_backup_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA atelier TO atelier_backup_reader;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA atelier TO atelier_backup_reader;
-- No default grants automáticos: después de migración nueva, revalidar permisos.
-- El rol no puede escribir, crear ni ejecutar funciones de aplicación.
DO $$
BEGIN
 IF NOT has_database_privilege('atelier_backup_reader',current_database(),'CONNECT')
   OR has_database_privilege('atelier_backup_reader',current_database(),'CREATE,TEMPORARY')
   OR NOT has_schema_privilege('atelier_backup_reader','atelier','USAGE')
   OR EXISTS (SELECT 1 FROM pg_namespace n WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
              AND has_schema_privilege('atelier_backup_reader',n.oid,'CREATE'))
   OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND c.relkind IN ('r','p','v','m','f')
              AND (pg_get_userbyid(c.relowner)='atelier_backup_reader' OR has_table_privilege('atelier_backup_reader',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                 OR (n.nspname='atelier' AND (NOT has_table_privilege('atelier_backup_reader',c.oid,'SELECT') OR has_table_privilege('atelier_backup_reader',c.oid,'SELECT WITH GRANT OPTION')))))
   OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
              WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND c.relkind='S'
              AND (pg_get_userbyid(c.relowner)='atelier_backup_reader' OR has_sequence_privilege('atelier_backup_reader',c.oid,'USAGE,UPDATE')
                 OR (n.nspname='atelier' AND (NOT has_sequence_privilege('atelier_backup_reader',c.oid,'SELECT') OR has_sequence_privilege('atelier_backup_reader',c.oid,'SELECT WITH GRANT OPTION')))))
   OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='atelier' AND has_function_privilege('atelier_backup_reader',p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'ACL de copia no es lectura completa y exclusiva; transacción rechazada'; END IF;
END $$;
COMMIT;
