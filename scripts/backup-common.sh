#!/usr/bin/env bash
# Funciones compartidas; los llamadores deben activar set -euo pipefail.
# No aceptar DSN ejecutables o parámetros libpq que sustituyan host/rol.
backup_fail() { printf '%s\n' "$1" >&2; exit 1; }
backup_repo_root() { (cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P); }
backup_outside_repo() {
  local resolved root
  resolved=$(realpath -e -- "$1") || backup_fail 'Ruta explícita no disponible'
  root=$(backup_repo_root)
  [[ "$resolved" != "$root" && "$resolved" != "$root/"* ]] || backup_fail 'Respaldos, archivos de claves y temporales deben quedar fuera del repositorio'
  printf '%s\n' "$resolved"
}
backup_private_path() {
  local resolved mode owner
  resolved=$(backup_outside_repo "$1")
  mode=$(stat -c %a -- "$resolved")
  owner=$(stat -c %u -- "$resolved")
  [[ "$owner" = "$(id -u)" && "$mode" =~ ^[0-7]{3,4}$ ]] || backup_fail 'Ruta privada debe pertenecer al operador'
  (( (8#$mode & 077) == 0 )) || backup_fail 'Ruta privada no puede tener permisos de grupo/otros'
  printf '%s\n' "$resolved"
}
backup_check_pg_env() {
  local expected_role=${1:-migraciones}
  [[ "$expected_role" = migraciones || "$expected_role" = atelier_backup_reader ]] || backup_fail 'Rol de respaldo desconocido'
  [[ ${PGHOST:-} && ${PGPORT:-} =~ ^[0-9]{1,5}$ && ${PGDATABASE:-} =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ && ${PGUSER:-} = "$expected_role" ]] || backup_fail "Definir PGHOST, PGPORT, PGDATABASE explícitos y PGUSER=$expected_role"
  ((10#$PGPORT >= 1 && 10#$PGPORT <= 65535)) || backup_fail 'Puerto inválido'
  [[ -z ${PGSERVICE:-} && -z ${PGSERVICEFILE:-} && -z ${PGHOSTADDR:-} && -z ${PGOPTIONS:-} && -z ${PGPASSWORD:-} && -z ${PGREQUIRESSL:-} ]] || backup_fail 'No usar PGSERVICE/PGSERVICEFILE/PGHOSTADDR/PGOPTIONS/PGPASSWORD; credenciales sólo archivo privado'
  if [[ -n ${PGPASSFILE:-} ]]; then
    PGPASSFILE=$(backup_private_path "$PGPASSFILE")
    [[ -f "$PGPASSFILE" ]] || backup_fail 'PGPASSFILE no es archivo regular'
    export PGPASSFILE
  fi
  export PGCONNECT_TIMEOUT=5
}
backup_local_target() {
  [[ $PGHOST = 127.0.0.1 || $PGHOST = ::1 ]] || backup_fail 'Laboratorio requiere dirección loopback literal'
  [[ $PGDATABASE = atelier_lab* ]] || backup_fail 'Laboratorio requiere base atelier_lab*'
}
backup_check_role() {
  local ok
  ok=$(psql -X --no-password -v ON_ERROR_STOP=1 -qAt -c "SELECT session_user='migraciones' AND current_user='migraciones' AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit FROM pg_roles WHERE rolname=current_user" 2>/dev/null) || backup_fail 'No se pudo verificar identidad SQL; revisar canal autorizado'
  [[ $ok = t ]] || backup_fail 'Se exige login propietario limitado, no runtime o superusuario'
}

# Copia programada: capacidad de lectura de datos, nunca propietario/migraciones.
# Comprobar permisos efectivos (incl. PUBLIC), no sólo atributos nominales.
backup_check_reader_role() {
  local ok
  ok=$(psql -X --no-password -v ON_ERROR_STOP=1 -qAt 2>/dev/null <<'SQL'
SELECT session_user='atelier_backup_reader' AND current_user='atelier_backup_reader'
 AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb AND NOT rolcreaterole
 AND NOT rolreplication AND NOT rolbypassrls AND NOT rolinherit
 AND NOT EXISTS (SELECT 1 FROM pg_auth_members WHERE member = r.oid OR (roleid = r.oid AND (set_option OR inherit_option OR NOT admin_option)))
 AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMPORARY')
 AND NOT EXISTS (SELECT 1 FROM pg_namespace n
                 WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
                   AND has_schema_privilege(current_user,n.oid,'CREATE'))
 AND has_schema_privilege(current_user,'atelier','USAGE')
 AND NOT EXISTS (
   SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast')
     AND c.relkind IN ('r','p','v','m','f')
     AND (c.relowner=r.oid OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       OR (n.nspname='atelier' AND (NOT has_table_privilege(current_user,c.oid,'SELECT')
          OR has_table_privilege(current_user,c.oid,'SELECT WITH GRANT OPTION')))))
 AND NOT EXISTS (
   SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND c.relkind='S'
     AND (c.relowner=r.oid OR has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE')
       OR (n.nspname='atelier' AND (NOT has_sequence_privilege(current_user,c.oid,'SELECT')
          OR has_sequence_privilege(current_user,c.oid,'SELECT WITH GRANT OPTION')))))
 AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
                 WHERE n.nspname='atelier' AND has_function_privilege(current_user,p.oid,'EXECUTE'))
FROM pg_roles r WHERE rolname=current_user;
SQL
) || backup_fail 'No se pudo verificar permisos efectivos del rol de copia'
  [[ "$ok" = t ]] || backup_fail 'El rol de copia debe ser lectura completa de Atelier, sin propietario, DDL, escrituras, funciones ni membresías'
}
