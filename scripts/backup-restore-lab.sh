#!/usr/bin/env bash
# Restaura solamente una NUEVA base descartable loopback; nunca production/overwrite.
set -euo pipefail
umask 077
source "$(dirname -- "${BASH_SOURCE[0]}")/backup-common.sh"
[[ $# = 3 ]] || backup_fail 'Uso: backup-restore-lab.sh RESPALDO.age RESPALDO.age.sha256 IDENTIDAD_PRIVADA'
for tool in pg_restore psql age sha256sum realpath stat; do command -v "$tool" >/dev/null || backup_fail "Falta herramienta: $tool"; done
backup_check_pg_env
backup_local_target
[[ $PGDATABASE = atelier_lab_restore_* ]] || backup_fail 'Restaurar sólo a base nueva atelier_lab_restore_*'
archive=$(backup_private_path "$1")
checksum=$(backup_private_path "$2")
identity=$(backup_private_path "$3")
[[ -f "$archive" && -f "$checksum" && -f "$identity" ]] || backup_fail 'Se exigen tres archivos privados regulares'
awk 'BEGIN{n=0} /^[[:space:]]*($|#)/{next} /^AGE-SECRET-KEY-(PQ-)?1[0-9A-Z]+$/{n++;next} {exit 1} END{if(n==0) exit 1}' "$identity" || backup_fail 'Usar identidad age nativa X25519/híbrida del operador autorizado'
backup_check_role
# Debe ser DB nueva sin atelier ni relaciones de usuario, btree_gist preparado y
# app_runtime sin privilegios heredados. No ejecutar DROP / --clean / --create.
ready=$(psql -X --no-password -v ON_ERROR_STOP=1 -qAt -c "SELECT pg_get_userbyid(datdba)='migraciones' AND NOT EXISTS(SELECT 1 FROM pg_namespace WHERE nspname='atelier') AND EXISTS(SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='btree_gist' AND n.nspname='public') AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema','pg_toast') AND c.relkind IN ('r','p','m','v','S','f')) AND NOT has_database_privilege('app_runtime',current_database(),'CREATE') AND NOT has_database_privilege('app_runtime',current_database(),'TEMP') AND NOT has_schema_privilege('app_runtime','public','CREATE') AND NOT pg_has_role('app_runtime','migraciones','MEMBER') AND NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname='atelier_backup_reader' AND (r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls OR r.rolinherit OR EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid OR (m.roleid=r.oid AND (m.set_option OR m.inherit_option OR NOT m.admin_option))))) FROM pg_database WHERE datname=current_database()" 2>/dev/null) || backup_fail 'Destino sin precondiciones de restauración'
[[ $ready = t ]] || backup_fail 'Destino no vacío o permisos/preparación incorrectos; no se modificó'
work=$(mktemp -d /tmp/atelier-restore.XXXXXX)
trap 'rm -rf -- "$work"' EXIT
# Copiar sólo ciphertext a directorio privado para evitar cambios entre validación y restore.
cp -- "$archive" "$work/archive.age"
read -r expected name extra < "$checksum" || backup_fail 'Checksum ilegible'
[[ $expected =~ ^[a-f0-9]{64}$ && $name = "${archive##*/}" && -z ${extra:-} ]] || backup_fail 'Formato checksum no válido'
actual=$(sha256sum -- "$work/archive.age" | awk '{print $1}')
[[ $actual = "$expected" ]] || backup_fail 'Checksum no coincide; no se modificó el destino'
# age autentica totalmente copia antes de ejecutar SQL; no plaintext en disco
# y ningún pg_restore sobre archive alterado/no autenticado.
age --decrypt -i "$identity" "$work/archive.age" >/dev/null 2>"$work/age.err" || backup_fail 'Autenticación age falló; destino intacto'
if ! age --decrypt -i "$identity" "$work/archive.age" 2>"$work/age.err" | pg_restore --no-password --exit-on-error --single-transaction --no-owner --dbname="$PGDATABASE" 2>"$work/restore.err"; then
  backup_fail 'Restauración rechazada/fallida; no servir este destino descartable; no publicar diagnósticos SQL privados'
fi
# Fail-closed: un respaldo antiguo puede revivir sesiones revocadas después de
# su snapshot. Invalidar TODA sesión/token vigente antes de permitir uso de lab.
if ! psql -X --no-password -v ON_ERROR_STOP=1 -q -d "$PGDATABASE" >"$work/post.out" 2>"$work/post.err" <<'SQL'
BEGIN;
UPDATE atelier.sessions SET revoked_at=greatest(clock_timestamp(),created_at) WHERE revoked_at IS NULL;
UPDATE atelier.reset_tokens SET used_at=greatest(statement_timestamp(),created_at) WHERE used_at IS NULL AND expires_at>statement_timestamp();
UPDATE atelier.reauth_tokens SET used_at=greatest(statement_timestamp(),created_at) WHERE used_at IS NULL AND expires_at>statement_timestamp();
UPDATE atelier.preauth_nonces SET used_at=greatest(statement_timestamp(),created_at) WHERE used_at IS NULL AND expires_at>statement_timestamp();
-- A restored snapshot can revive spent codes and revoked consent.
-- Keep enrolled TOTP secrets encrypted, fail closed, invalidate outstanding
-- challenges, recovery codes, incomplete enrollment and restored Telegram
-- consent. Re-enroll notification consent and generate fresh recovery codes
-- after testing the retained factor; never serve a restored snapshot blindly.
DO $$
BEGIN
  IF to_regclass('atelier.mfa_login_challenges') IS NOT NULL THEN
    UPDATE atelier.mfa_login_challenges SET used=true WHERE NOT used;
    UPDATE atelier.users SET mfa_pending_secret=NULL,mfa_pending_session=NULL,
      mfa_pending_version=NULL,mfa_pending_expires=NULL,
      mfa_recovery_hashes='{}'::text[],version=version+1,
      mfa_last_step=CASE WHEN mfa_secret IS NOT NULL
        THEN greatest(mfa_last_step,floor(extract(epoch FROM clock_timestamp())/30)::bigint+1)
        ELSE NULL END
      WHERE mfa_secret IS NOT NULL OR mfa_pending_secret IS NOT NULL;
  END IF;
  IF to_regclass('atelier.telegram_links') IS NOT NULL THEN
    DELETE FROM atelier.telegram_link_pending;
    DELETE FROM atelier.telegram_links; -- outbox cascades; opt-in again explicitly
  END IF;
END $$;
INSERT INTO atelier.audit_logs(id,action,entity_type,result,request_id,safe_details)
VALUES (gen_random_uuid(),'recovery.restore_lab','database','success',gen_random_uuid(),'{"source":"restore_lab","sessions":"invalidated"}');
COMMIT;
SQL
then backup_fail 'Restaurado pero invalidación de sesiones no confirmada: no servir el destino'; fi
printf '%s\n' 'Restauración de laboratorio completada; credenciales de sesión invalidadas. Validar ACL y datos antes de una prueba de uso.'
