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
  [[ ${PGHOST:-} && ${PGPORT:-} =~ ^[0-9]{1,5}$ && ${PGDATABASE:-} =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ && ${PGUSER:-} = migraciones ]] || backup_fail 'Definir PGHOST, PGPORT, PGDATABASE explícitos y PGUSER=migraciones'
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
