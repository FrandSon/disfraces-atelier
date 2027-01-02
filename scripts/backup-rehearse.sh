#!/usr/bin/env bash
# Ensayo reproductible SIN infraestructura externa: clúster y claves temporales sintéticas.
set -euo pipefail
umask 077
source "$(dirname -- "${BASH_SOURCE[0]}")/backup-common.sh"
[[ ${ATELIER_RUN_BACKUP_REHEARSAL:-} = 1 ]] || backup_fail 'Confirmar laboratorio sintético: ATELIER_RUN_BACKUP_REHEARSAL=1'
root=$(backup_repo_root)
if [[ -n ${PG_BIN:-} ]]; then export PATH="$PG_BIN:$PATH"; fi
if [[ -n ${AGE_BIN_DIR:-} ]]; then export PATH="$AGE_BIN_DIR:$PATH"; fi
PYTHON=${PYTHON:-python3}
for tool in initdb pg_ctl createdb psql pg_dump pg_restore age age-keygen "$PYTHON"; do
  command -v "$tool" >/dev/null || backup_fail "Falta herramienta de laboratorio: $tool"
done
# No heredar rutas, contraseña ni destino externo alguno.
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGPASSFILE PGREQUIRESSL PGSSLROOTCERT
export PGHOST=127.0.0.1 PGPORT=${ATELIER_REHEARSAL_PORT:-54446} PGSSLMODE=disable PGDATABASE=atelier_lab_backup_src PGUSER=postgres
[[ $PGPORT =~ ^[0-9]{1,5}$ ]] && ((10#$PGPORT>=1024 && 10#$PGPORT<=65535)) || backup_fail 'Puerto de laboratorio inválido'
export ATELIER_BACKUP_MODE=local ATELIER_MIGRATION_ENV=local
work=$(mktemp -d /tmp/atelier-backup-drill.XXXXXX)
stop_and_remove() { pg_ctl -D "$work/pgdata" -m immediate stop >/dev/null 2>&1 || true; rm -rf -- "$work"; }
trap stop_and_remove EXIT
mkdir -m 700 "$work/backups" "$work/tamper"
initdb -D "$work/pgdata" -A trust --no-locale -E UTF8 -U postgres >/dev/null
pg_ctl -D "$work/pgdata" -l "$work/pg.log" -o "-c unix_socket_directories='' -p $PGPORT -c listen_addresses='127.0.0.1'" start >/dev/null
createdb -U postgres "$PGDATABASE"
psql -X -v ON_ERROR_STOP=1 -q -f "$root/sql/00_roles.sql"
export MIGRATION_DATABASE_URL="postgresql://migraciones@127.0.0.1:${PGPORT}/${PGDATABASE}"
(cd "$root/backend" && "$PYTHON" -m alembic upgrade 0005_audit_observability && "$PYTHON" -m alembic current)
# Fixture exclusivamente sintético, incluyendo términos, dinero y sesiones/tokens.
PGUSER=app_runtime psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO atelier.users(username,password_hash,role,must_reset) VALUES('restore_fixture','$argon2id$fixture-no-login','empleado',false) RETURNING id AS u \gset
INSERT INTO atelier.customers(name,phone) VALUES('Synthetic fixture','0000000000') RETURNING id AS c \gset
INSERT INTO atelier.models(name,category) VALUES('Synthetic model','Test') RETURNING id AS m \gset
INSERT INTO atelier.units(model_id,sku,size) VALUES(:'m','RESTORE-A','M') RETURNING id AS unit \gset
INSERT INTO atelier.components(unit_id,name,expected_qty,condition,replacement_cost) VALUES(:'unit','Synthetic piece',1,'bueno',35);
INSERT INTO atelier.tariff_versions(model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id)
VALUES(:'m',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,0,0,30,30,:'u') RETURNING id AS tariff \gset
INSERT INTO atelier.tickets(customer_id,operator_id,status,pickup_date,due_date)
VALUES(:'c',:'u','reservado',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+1,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+1) RETURNING id AS ticket \gset
INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
SELECT id,:'unit',:'m',daterange(pickup_date,due_date+1,'[)'),'reservado',:'tariff',15,30,30 FROM atelier.tickets WHERE id=:'ticket';
INSERT INTO atelier.payment_receipts(ticket_id,receipt_reference,actor_id) VALUES(:'ticket','DRILL-RECEIPT',:'u');
INSERT INTO atelier.payments(ticket_id,kind,amount,actor_id,reference,receipt_reference) VALUES(:'ticket','advance',4.50,:'u','DRILL-ADVANCE','DRILL-RECEIPT');
INSERT INTO atelier.sessions(user_id,token_hash,client,expires_at) VALUES(:'u',repeat('7',64),'android',now()+interval '8 hours') RETURNING id AS sess \gset
INSERT INTO atelier.reset_tokens(user_id,digest,expires_at) VALUES(:'u',repeat('8',64),now()+interval '10 minutes');
INSERT INTO atelier.reauth_tokens(session_id,digest,expires_at,purpose) VALUES(:'sess',repeat('9',64),now()+interval '5 minutes','createTariff');
INSERT INTO atelier.preauth_nonces(nonce_digest,expires_at) VALUES(repeat('0',64),now()+interval '10 minutes');
INSERT INTO atelier.audit_logs(actor_id,action,entity_type,entity_id,result,request_id,safe_details)
VALUES(:'u','fixture.before_backup','ticket',:'ticket','success',gen_random_uuid(),'{"synthetic":true}');
SELECT atelier.add_audit_security_counts((clock_timestamp() AT TIME ZONE 'America/Guayaquil')::date,0,3,2);
COMMIT;
SQL
# Simular una base 0005 ya usada, en vez de comprobar sólo una instalación
# nueva. Los datos y sesiones de ejemplo anteriores deben sobrevivir intactos.
domain_before=$(PGUSER=migraciones psql -X -qAt -F '|' -c "SELECT (SELECT count(*) FROM atelier.users),(SELECT count(*) FROM atelier.models),(SELECT count(*) FROM atelier.units),(SELECT count(*) FROM atelier.customers),(SELECT count(*) FROM atelier.tickets),(SELECT count(*) FROM atelier.payments),(SELECT count(*) FROM atelier.sessions WHERE revoked_at IS NULL)")
(cd "$root/backend" && "$PYTHON" -m alembic upgrade head && "$PYTHON" -m alembic current)
domain_after=$(PGUSER=migraciones psql -X -qAt -F '|' -c "SELECT (SELECT count(*) FROM atelier.users),(SELECT count(*) FROM atelier.models),(SELECT count(*) FROM atelier.units),(SELECT count(*) FROM atelier.customers),(SELECT count(*) FROM atelier.tickets),(SELECT count(*) FROM atelier.payments),(SELECT count(*) FROM atelier.sessions WHERE revoked_at IS NULL)")
[[ $domain_before = "$domain_after" ]] || backup_fail 'Migración de seguridad alteró conteos del esquema 0005'
[[ $(PGUSER=migraciones psql -X -qAt -c "SELECT NOT must_reset AND mfa_secret IS NULL AND cardinality(mfa_recovery_hashes)=0 FROM atelier.users WHERE username='restore_fixture'") = t ]] || backup_fail 'La cuenta histórica fue bloqueada o inscrita por migración'
printf '%s\n' 'SECURITY MIGRATION PASS: 0005 poblada a head, datos y acceso previo preservados.'
[[ $(PGUSER=migraciones psql -X -qAt -v ON_ERROR_STOP=1 -f "$root/scripts/check-security-acl.sql") = t ]] || backup_fail 'ACL de seguridad no verificadas'
# Nueva seguridad: datos estrictamente sintéticos con forma válida de cifrado/
# digest (no se utilizan para autenticar; la integración MFA prueba AEAD real).
# Comprobar que restaurar no revive códigos consumidos, retos ni consentimiento.
source_version=$(PGUSER=migraciones psql -X -qAt -c 'SELECT version_num FROM atelier.alembic_version')
if [[ $source_version = 0007_telegram_alerts ]]; then
  PGUSER=migraciones psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
UPDATE atelier.users SET mfa_secret=decode(repeat('ab',60),'hex'),mfa_last_step=1,
  mfa_recovery_hashes=ARRAY[repeat('a',64)],version=version+1 WHERE username='restore_fixture';
UPDATE atelier.sessions SET mfa_verified=true WHERE user_id=(SELECT id FROM atelier.users WHERE username='restore_fixture');
INSERT INTO atelier.mfa_login_challenges(user_id,client,challenge_digest,user_version,expires_at)
  SELECT id,'android',repeat('b',64),version,now()+interval '2 minutes' FROM atelier.users WHERE username='restore_fixture';
INSERT INTO atelier.telegram_links(user_id,bot_id,chat_id)
  SELECT id,1,1 FROM atelier.users WHERE username='restore_fixture';
INSERT INTO atelier.telegram_outbox(binding_id,event_type,occurred_at,available_at)
  SELECT id,'login',now(),now() FROM atelier.telegram_links;
INSERT INTO atelier.telegram_link_pending(user_id,session_id,nonce_digest,bot_id,expires_at)
  SELECT user_id,id,repeat('c',64),1,now()+interval '2 minutes' FROM atelier.sessions WHERE mfa_verified;
COMMIT;
SQL
fi
# Counts pre snapshot to compare every domain/security table (audit has intentional +1 restore event).
counts() {
  PGUSER=migraciones psql -X -qAt -F '|' -v ON_ERROR_STOP=1 <<'SQL'
SELECT format('SELECT %L, count(*) FROM %I.%I',tablename,schemaname,tablename)
  FROM pg_tables WHERE schemaname='atelier' AND tablename NOT IN ('audit_logs','telegram_links','telegram_link_pending','telegram_outbox') ORDER BY tablename \gexec
SQL
}
counts > "$work/source.counts"
source_audit=$(PGUSER=migraciones psql -X -qAt -c 'SELECT count(*) FROM atelier.audit_logs')
source_version=$(PGUSER=migraciones psql -X -qAt -c 'SELECT version_num FROM atelier.alembic_version')
age-keygen -o "$work/identity.txt" > /dev/null 2> "$work/keygen.log"
age-keygen -y "$work/identity.txt" > "$work/public.txt" 2>/dev/null
# RPO aproximado conservador: inicio dump (snapshot no posterior) a incidente simulado.
# El proceso de respaldo diario no debe tener rol de migraciones. Comprobar el
# seam público (CLI de copia y restauración) con un login separado y ACL real.
psql -X -q -v ON_ERROR_STOP=1 -c 'CREATE ROLE atelier_backup_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS'
# PostgreSQL 16 gestionado puede dar al creador sólo ADMIN OPTION (sin SET
# ni INHERIT), que permite gestionar la identidad pero no leer mediante ella.
psql -X -q -v ON_ERROR_STOP=1 -c 'CREATE ROLE atelier_role_admin_fixture NOLOGIN NOCREATEROLE NOINHERIT'
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT atelier_backup_reader TO atelier_role_admin_fixture WITH ADMIN TRUE, INHERIT FALSE, SET FALSE'
if psql -X -q -v ON_ERROR_STOP=1 -v expected_db=wrong_database -v expected_revision="$source_version" -f "$root/sql/05_backup_reader_grants.sql" >"$work/reader-wrong-db.log" 2>&1; then backup_fail 'ERROR: se configuró rol en base no aprobada'; fi
grep -q 'Base o revisión de Atelier no autorizada' "$work/reader-wrong-db.log" || backup_fail 'Error inesperado al rechazar base no aprobada'
[[ $(psql -X -qAt -c "SELECT NOT has_schema_privilege('atelier_backup_reader','atelier','USAGE')") = t ]] || backup_fail 'Se concedió ACL al fallar guard base'
psql -X -q -v ON_ERROR_STOP=1 -v expected_db="$PGDATABASE" -v expected_revision="$source_version" -f "$root/sql/05_backup_reader_grants.sql"
psql -X -q -v ON_ERROR_STOP=1 -c 'ALTER ROLE atelier_backup_reader LOGIN'
[[ $(PGUSER=atelier_backup_reader psql -X -qAt -c 'SELECT count(*) FROM atelier.tickets') = 1 ]] || backup_fail 'El rol copia no puede leer los datos de ensayo'
if PGUSER=atelier_backup_reader psql -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "BEGIN; DELETE FROM atelier.tickets; ROLLBACK;" >"$work/reader-write.log" 2>&1; then backup_fail 'El rol copia pudo borrar datos'; fi
grep -q 42501 "$work/reader-write.log" || backup_fail 'Negativa DELETE no fue de permisos'
if PGUSER=atelier_backup_reader psql -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "BEGIN; CREATE TABLE atelier.unexpected(id integer); ROLLBACK;" >"$work/reader-ddl.log" 2>&1; then backup_fail 'El rol copia pudo crear tabla'; fi
grep -q 42501 "$work/reader-ddl.log" || backup_fail 'Negativa DDL no fue de permisos'
# Una cuenta llamada correctamente pero excesiva/incompleta no es un rol de copia válido.
reject_reader_backup() {
  if PGUSER=atelier_backup_reader "$root/scripts/backup-create.sh" "$work/backups" "$work/public.txt" >"$work/unsafe-role.log" 2>&1; then backup_fail 'ERROR: se aceptó rol incorrecto'; fi
  grep -q 'El rol de copia debe ser lectura completa' "$work/unsafe-role.log" || backup_fail 'Razón inesperada al rechazar rol de copia'
  [[ -z $(find "$work/backups" -maxdepth 1 -type f -print -quit) ]] || backup_fail 'Rol incorrecto dejó archivo'
}
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT UPDATE ON atelier.tickets TO atelier_backup_reader'
reject_reader_backup
psql -X -q -v ON_ERROR_STOP=1 -c 'REVOKE UPDATE ON atelier.tickets FROM atelier_backup_reader'
psql -X -q -v ON_ERROR_STOP=1 -c 'REVOKE SELECT ON atelier.tickets FROM atelier_backup_reader'
reject_reader_backup
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT SELECT ON atelier.tickets TO atelier_backup_reader'
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT app_runtime TO atelier_backup_reader'
reject_reader_backup
psql -X -q -v ON_ERROR_STOP=1 -c 'REVOKE app_runtime FROM atelier_backup_reader'
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT atelier_backup_reader TO atelier_role_admin_fixture WITH SET TRUE'
reject_reader_backup
psql -X -q -v ON_ERROR_STOP=1 -c 'GRANT atelier_backup_reader TO atelier_role_admin_fixture WITH SET FALSE'
printf '%s\n' 'BACKUP READER NEGATIVE PASS: escrituras, DDL, privilegio excesivo, lectura incompleta y membresía rechazados.'
snapshot_start=$(date +%s)
backup=$(PGUSER=atelier_backup_reader "$root/scripts/backup-create.sh" "$work/backups" "$work/public.txt")
copy_bytes=$(stat -c %s -- "$backup")
# Un último evento pos-snapshot simula pérdida esperable de cambios posteriores.
PGUSER=app_runtime psql -X -q -v ON_ERROR_STOP=1 -c "INSERT INTO atelier.audit_logs(action,entity_type,result,request_id,safe_details) VALUES('fixture.after_backup','ticket','success',gen_random_uuid(),'{\"synthetic\":true}')"
incident=$(date +%s)
restore_start=$SECONDS
# Nueva base vacía del laboratorio, mismo clúster; roles globales ya existentes,
# defaults/extension por DB se preparan antes de restaurar como migraciones.
createdb -U postgres -O migraciones atelier_lab_restore_drill
export PGDATABASE=atelier_lab_restore_drill
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
REVOKE CREATE, TEMPORARY ON DATABASE atelier_lab_restore_drill FROM PUBLIC, app_runtime;
GRANT CONNECT ON DATABASE atelier_lab_restore_drill TO migraciones, app_runtime;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, app_runtime;
CREATE EXTENSION btree_gist WITH SCHEMA public;
ALTER DEFAULT PRIVILEGES FOR ROLE migraciones REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE migraciones REVOKE USAGE ON TYPES FROM PUBLIC;
SQL
# El dump conserva ACL del lector: una cuenta de copia activa no debe
# recuperar acceso por el mero restore de esas ACL a una base descartable.
if PGUSER=migraciones "$root/scripts/backup-restore-lab.sh" "$backup" "$backup.sha256" "$work/identity.txt" >"$work/reader-active-restore.log" 2>&1; then backup_fail 'ERROR: restore aceptó rol copia LOGIN activo'; fi
grep -q 'Destino no vacío o permisos/preparación incorrectos' "$work/reader-active-restore.log" || backup_fail 'Razón inesperada al rechazar restore con rol copia activo'
[[ $(PGUSER=migraciones psql -X -qAt -c "SELECT to_regnamespace('atelier') IS NULL") = t ]] || backup_fail 'Se modificó destino durante rechazo de lector activo'
psql -X -q -v ON_ERROR_STOP=1 -c 'ALTER ROLE atelier_backup_reader NOLOGIN PASSWORD NULL'
# Negativos: ciphertext alterado y checksum falsificado; destino nunca se toca.
cp -- "$backup" "$backup.sha256" "$work/tamper/"
altered="$work/tamper/${backup##*/}"
"$PYTHON" - "$altered" <<'PY'
import pathlib,sys
p=pathlib.Path(sys.argv[1]); b=bytearray(p.read_bytes()); b[len(b)//2]^=1; p.write_bytes(b)
PY
if PGUSER=migraciones "$root/scripts/backup-restore-lab.sh" "$altered" "$altered.sha256" "$work/identity.txt" >"$work/negative1.log" 2>&1; then backup_fail 'ERROR: se aceptó checksum alterado'; fi
grep -q 'Checksum no coincide' "$work/negative1.log" || { cat "$work/negative1.log"; backup_fail 'Fallo inesperado en prueba de checksum'; }
(cd "$work/tamper" && sha256sum -- "${altered##*/}" > "${altered##*/}.sha256")
if PGUSER=migraciones "$root/scripts/backup-restore-lab.sh" "$altered" "$altered.sha256" "$work/identity.txt" >"$work/negative2.log" 2>&1; then backup_fail 'ERROR: se aceptó ciphertext manipulado'; fi
grep -q 'Autenticación age falló' "$work/negative2.log" || backup_fail 'Fallo inesperado en prueba age'
[[ $(PGUSER=migraciones psql -X -qAt -c "SELECT to_regnamespace('atelier') IS NULL") = t ]] || backup_fail 'Se modificó destino durante prueba negativa'
printf '%s\n' 'BACKUP NEGATIVE PASS: checksum y autenticación age rechazados; DB destino intacta.'
# Medición RTO de restauración positiva (incluye preparación previa de destino,
# se excluyen negativos midiendo segundos reales positivos aparte).
positive_start=$SECONDS
PGUSER=migraciones "$root/scripts/backup-restore-lab.sh" "$backup" "$backup.sha256" "$work/identity.txt"
counts > "$work/target.counts"
diff -u "$work/source.counts" "$work/target.counts" || backup_fail 'Conteos no coinciden'
if [[ $source_version = 0007_telegram_alerts ]]; then
  [[ $(PGUSER=migraciones psql -X -qAt -c "SELECT mfa_secret=decode(repeat('ab',60),'hex') AND mfa_last_step>=floor(extract(epoch FROM clock_timestamp())/30)::bigint AND cardinality(mfa_recovery_hashes)=0 AND mfa_pending_secret IS NULL FROM atelier.users WHERE username='restore_fixture'") = t ]] || backup_fail 'MFA restaurado de forma insegura'
  [[ $(PGUSER=migraciones psql -X -qAt -c "SELECT NOT EXISTS(SELECT 1 FROM atelier.mfa_login_challenges WHERE NOT used) AND NOT EXISTS(SELECT 1 FROM atelier.telegram_links) AND NOT EXISTS(SELECT 1 FROM atelier.telegram_link_pending) AND NOT EXISTS(SELECT 1 FROM atelier.telegram_outbox)") = t ]] || backup_fail 'Reto/consentimiento restaurado de forma insegura'
  printf '%s\n' 'SECURITY RESTORE PASS: factor cifrado conservado, códigos/retos invalidados, consentimiento Telegram no revivido.'
fi
[[ $(PGUSER=migraciones psql -X -qAt -c 'SELECT version_num FROM atelier.alembic_version') = "$source_version" ]] || backup_fail 'Versión restaurada distinta'
[[ $(PGUSER=migraciones psql -X -qAt -c 'SELECT count(*) FROM atelier.audit_logs') = $((source_audit+1)) ]] || backup_fail 'Bitácora restaurada inesperada'
[[ $(PGUSER=migraciones psql -X -qAt -c "SELECT NOT EXISTS(SELECT 1 FROM atelier.audit_logs WHERE action='fixture.after_backup') AND EXISTS(SELECT 1 FROM atelier.audit_logs WHERE action='recovery.restore_lab')") = t ]] || backup_fail 'Marcador RPO/restore incorrecto'
[[ $(PGUSER=app_runtime psql -X -qAt -c "SELECT NOT EXISTS(SELECT 1 FROM atelier.sessions WHERE revoked_at IS NULL) AND NOT EXISTS(SELECT 1 FROM atelier.reset_tokens WHERE used_at IS NULL AND expires_at>now()) AND NOT EXISTS(SELECT 1 FROM atelier.reauth_tokens WHERE used_at IS NULL AND expires_at>now()) AND NOT EXISTS(SELECT 1 FROM atelier.preauth_nonces WHERE used_at IS NULL AND expires_at>now()) AND NOT has_function_privilege(current_user,'atelier.purge_stale_login_limits(integer)','EXECUTE') AND NOT has_table_privilege(current_user,'atelier.alembic_version','SELECT')") = t ]] || backup_fail 'Credenciales/ACL restaurados incorrectamente'
# La revisión 0005 debe restaurar señales y mantener acceso solamente a proyecciones/función.
[[ $(PGUSER=app_runtime psql -X -qAt -c "SELECT sum(blocked_requests)=3 AND sum(suppressed_events)=2 FROM atelier.audit_security_daily") = t ]] || backup_fail 'Agregado restaurado incorrecto'
[[ $(PGUSER=app_runtime psql -X -qAt -c "SELECT has_function_privilege(current_user,'atelier.add_audit_security_counts(date,integer,integer,integer)','EXECUTE') AND NOT has_table_privilege(current_user,'atelier.audit_security_counts','SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege(current_user,'atelier.audit_security_tracking','SELECT,INSERT,UPDATE,DELETE')") = t ]] || backup_fail 'ACL de agregado restaurado incorrecta'
printf '%s\n' 'AGGREGATE RESTORE PASS: valores y permisos mínimos preservados.'
# Regresión real de restricciones y ACL como runtime, fixture rollback.
PGUSER=app_runtime psql -X -q -v ON_ERROR_STOP=1 -f "$root/sql/03_checks.sql"
count_tables=$(wc -l < "$work/source.counts")
printf 'BACKUP RESTORE PASS: %s tablas coinciden; versión %s; +1 evento restauración, marcador posterior ausente; sesiones/tokens invalidados; %s bytes CIFRADOS.\n' "$count_tables" "$source_version" "$copy_bytes"
printf 'Muestra RPO conservador=%ss; RTO restore+verificación positiva=%ss; preparación+negativos+restore=%ss (laboratorio únicamente).\n' "$((incident-snapshot_start))" "$((SECONDS-positive_start))" "$((SECONDS-restore_start))"
