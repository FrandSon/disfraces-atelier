#!/usr/bin/env bash
# Crea sólo ciphertext age y SHA256 fuera del repo; no publica ni sube nada.
set -euo pipefail
umask 077
source "$(dirname -- "${BASH_SOURCE[0]}")/backup-common.sh"
[[ $# = 2 ]] || backup_fail 'Uso: backup-create.sh DIRECTORIO_PRIVADO ARCHIVO_RECIPIENTES_PUBLICOS'
for tool in pg_dump psql age sha256sum realpath stat; do command -v "$tool" >/dev/null || backup_fail "Falta herramienta: $tool"; done
backup_check_pg_env atelier_backup_reader
case ${ATELIER_BACKUP_MODE:-local} in
  local) backup_local_target ;;
  approved-remote)
    # Estas condiciones técnicas no son autorización: el operador debe haber
    # obtenido aprobación explícita para host/base/costo/retención previamente.
    [[ ${ATELIER_APPROVED_BACKUP_HOST:-} = "$PGHOST" && ${ATELIER_APPROVED_BACKUP_DATABASE:-} = "$PGDATABASE" && -n ${ATELIER_BACKUP_APPROVAL_REF:-} ]] || backup_fail 'Falta referencia de aprobación y destino explícito'
    [[ ${PGSSLMODE:-} = verify-full && -n ${PGPASSFILE:-} && -n ${PGSSLROOTCERT:-} ]] || backup_fail 'Destino externo requiere TLS verify-full, CA y pgpass privado'
    [[ -r "$PGSSLROOTCERT" || "$PGSSLROOTCERT" = system ]] || backup_fail 'CA no disponible'
    ;;
  *) backup_fail 'Modo de respaldo inválido' ;;
esac
out=$(backup_private_path "$1")
[[ -d "$out" ]] || backup_fail 'Directorio de destino no existe'
recipients=$(backup_outside_repo "$2")
[[ -f "$recipients" ]] || backup_fail 'Archivo de destinatarios inválido'
# Sólo identidad pública age nativa: nunca claves privadas/plugins en runner de copia.
awk 'BEGIN{n=0} /^[[:space:]]*($|#)/{next} /^age1[0-9a-z]+$/{n++;next} {exit 1} END{if(n==0) exit 1}' "$recipients" || backup_fail 'Usar destinatario público age nativo X25519/híbrido explícito'
backup_check_reader_role
schema_ok=$(psql -X --no-password -v ON_ERROR_STOP=1 -qAt -c "SELECT pg_get_userbyid(nspowner)='migraciones' AND to_regclass('atelier.alembic_version') IS NOT NULL FROM pg_namespace WHERE nspname='atelier'" 2>/dev/null) || backup_fail 'El origen no parece esquema Atelier migrado'
[[ $schema_ok = t ]] || backup_fail 'El origen no tiene esquema Atelier migrado/propietario esperado'
partial=$(mktemp -- "$out/.atelier-encrypted.XXXXXX")
sidecar_tmp=$(mktemp -- "$out/.atelier-checksum.XXXXXX")
err=$(mktemp -- "$out/.atelier-diagnostics.XXXXXX")
final="$out/atelier-$(date -u +%Y%m%dT%H%M%SZ)-${partial##*.}.dump.age"
linked=0
complete=0
cleanup() {
  rm -f -- "$partial" "$sidecar_tmp" "$err"
  if [[ $linked = 1 && $complete = 0 ]]; then rm -f -- "$final"; fi
}
trap cleanup EXIT
# Stream: no se escribe ningún dump SQL/custom sin cifrar, incluso en fallos.
if ! pg_dump --no-password --format=custom --schema=atelier --lock-wait-timeout=10s --dbname="$PGDATABASE" 2>"$err" | age --encrypt -R "$recipients" >"$partial" 2>>"$err"; then
  backup_fail 'Falló dump/cifrado; no se conserva artefacto parcial ni se muestran datos SQL de diagnóstico'
fi
[[ -s "$partial" ]] || backup_fail 'Copia cifrada vacía'
hash=$(sha256sum -- "$partial" | awk '{print $1}')
printf '%s  %s\n' "$hash" "${final##*/}" > "$sidecar_tmp"
# Hard links atómicos sin sobrescribir respaldos existentes; archivos modo privado.
ln -- "$partial" "$final" || backup_fail 'Nombre de respaldo ya existe o destino no permite publicación atómica local'
linked=1
ln -- "$sidecar_tmp" "$final.sha256" || backup_fail 'No se pudo publicar checksum local'
complete=1
# Única salida estándar: ruta de ciphertext para transferencia privada posterior.
printf '%s\n' "$final"
