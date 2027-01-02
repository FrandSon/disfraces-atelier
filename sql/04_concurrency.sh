#!/usr/bin/env bash
# Ejecutar en la BD vacía desechable *después* de 00,01,02,03.
# No ejecutar en instancias externas. Requiere psql y login local app_runtime.
set -euo pipefail
[[ ${ATELIER_SQL_TEST:-} = 1 && ${PGDATABASE:-} = atelier_lab* && ${PGUSER:-} = app_runtime ]] || { echo 'Requiere ATELIER_SQL_TEST=1 PGDATABASE=atelier_lab* PGUSER=app_runtime'; exit 2; }
[[ ${PGHOST:-} = 127.0.0.1 || ${PGHOST:-} = localhost || ${PGHOST:-} = /* ]] || { echo 'Solo loopback/socket local explícito'; exit 2; }
[[ -z ${PGSERVICE:-} && -z ${PGHOSTADDR:-} ]] || { echo 'Sin PGSERVICE ni PGHOSTADDR'; exit 2; }
PSQL=${PSQL:-psql}
D=$(mktemp -d /tmp/atelier-concurrency.XXXXXX)
trap 'rm -rf "$D"' EXIT
"$PSQL" -X -q -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO atelier.users(id,username,password_hash,role) VALUES('a1000000-0000-4000-8000-000000000001','concurrency_fixture','$argon2id$fixture-no-login','empleado');
INSERT INTO atelier.customers(id,name,phone) VALUES('a1000000-0000-4000-8000-000000000002','Cliente sintético','0000000000');
INSERT INTO atelier.models(id,name,category) VALUES('a1000000-0000-4000-8000-000000000003','Modelo sintético','Prueba');
INSERT INTO atelier.units(id,model_id,sku,size) VALUES ('a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000003','RACE-A','M'),('a1000000-0000-4000-8000-000000000005','a1000000-0000-4000-8000-000000000003','RACE-B','M');
INSERT INTO atelier.tariff_versions(id,model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit,author_id) VALUES ('a1000000-0000-4000-8000-000000000006','a1000000-0000-4000-8000-000000000003',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date,1,15,5,5,0,0,0,30,'a1000000-0000-4000-8000-000000000001');
INSERT INTO atelier.tickets(id,customer_id,operator_id,status,pickup_date,due_date)
SELECT id,'a1000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000001','reservado',(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+10,(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+10
FROM unnest(ARRAY['a1000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000008'::uuid,'a1000000-0000-4000-8000-000000000009'::uuid]) AS id;
COMMIT;
SQL
# La barrera de archivo confirma que A ya insertó sin confirmar. B usa otra sesión real.
"$PSQL" -X -q -v ON_ERROR_STOP=1 >"$D/a.log" 2>&1 <<SQL &
BEGIN;
INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
SELECT id,'a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000003',daterange(pickup_date,due_date+1,'[)'),'reservado','a1000000-0000-4000-8000-000000000006',15,30,0 FROM atelier.tickets WHERE id='a1000000-0000-4000-8000-000000000007';
\! touch '$D/ready'
SELECT pg_sleep(3);
COMMIT;
SQL
pid=$!
for _ in {1..60}; do [[ -f "$D/ready" ]] && break; sleep 0.1; done
[[ -f "$D/ready" ]] || { cat "$D/a.log"; wait "$pid" || true; exit 1; }
set +e
"$PSQL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose >"$D/b.log" 2>&1 <<'SQL'
BEGIN;
SET LOCAL statement_timeout='10s';
INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
SELECT id,'a1000000-0000-4000-8000-000000000004','a1000000-0000-4000-8000-000000000003',daterange(pickup_date,due_date+1,'[)'),'reservado','a1000000-0000-4000-8000-000000000006',15,30,0 FROM atelier.tickets WHERE id='a1000000-0000-4000-8000-000000000008';
COMMIT;
SQL
rc=$?
set -e
wait "$pid"
[[ $rc -ne 0 ]] && grep -q '23P01' "$D/b.log" || { cat "$D/b.log"; echo 'Se esperaba SQLSTATE 23P01'; exit 1; }
count=$("$PSQL" -X -qAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM atelier.allocations WHERE unit_id='a1000000-0000-4000-8000-000000000004' AND status='reservado'")
[[ $count = 1 ]] || { echo "Se esperaba 1 reserva; observado $count"; exit 1; }
# Otra unidad física idéntica acepta las mismas fechas sin conflicto.
"$PSQL" -X -q -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO atelier.allocations(ticket_id,unit_id,model_id,period,status,tariff_version_id,agreed_price,deposit,advance_pct)
SELECT id,'a1000000-0000-4000-8000-000000000005','a1000000-0000-4000-8000-000000000003',daterange(pickup_date,due_date+1,'[)'),'reservado','a1000000-0000-4000-8000-000000000006',15,30,0 FROM atelier.tickets WHERE id='a1000000-0000-4000-8000-000000000009';
SQL
printf 'DB07 OK: A confirmó, B recibió SQLSTATE 23P01, count=1; otra unidad aceptó misma fecha.\n'
