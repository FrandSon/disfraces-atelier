# Fase 5 — Alembic y recuperación de administrador

## Diseño

Se usa Alembic 1.20.1, Mako 1.4.3 y MarkupSafe 3.0.4, fijados en `backend/requirements-migrations.txt`. El runtime FastAPI **no instala** estas dependencias ni recibe credenciales propietarias. La revisión `0001_baseline` reutiliza (sin duplicar) los SQL 01 y 02 de F2 y comprueba SHA-256 de sus bytes; elimina exclusivamente envoltorio psql/BEGIN/COMMIT/SET ROLE de dichos archivos conocidos. Alembic ejecuta transacción DDL real usando conexión autenticada **migraciones**. No usa `DATABASE_URL` del runtime ni acepta login `postgres` seguido de SET ROLE. Todos los objetos nuevos pertenecen a migraciones, no app_runtime. La revisión `0002_preauth_nonces` añade challenge pre-autenticación de un uso (digest, TTL máximo 10 min y marca irreversible), permisos mínimos y limpieza sólo por propietario. No guarda credenciales crudas, cuenta ni PII. La revisión `0003_snapshot_and_revocation` corrige dos defectos de integración: alias `OLD` reservado del trigger originaba SQLSTATE 42703 al reasignar una unidad y `now()` de inicio de transacción podía revocar antes de crear sesión concurrentemente. Se cambia a `previous_terms` y a `GREATEST(clock_timestamp(),created_at)`, conservando el snapshot pactado y orden temporal; no se reescribe el baseline F2. La revisión `0004_login_limit_retention` (CAPA F7) añade índice y función propietaria acotada para purgar contadores HMAC inactivos. No concede DELETE ni EXECUTE al runtime.

`00_roles.sql` queda como bootstrap privilegiado inicial, de una instancia nueva desechable: crea roles limitados, `atelier`, extensión `btree_gist`, revoca CREATE/TEMP heredados de PUBLIC. No contiene contraseñas. No aplicar el script de laboratorio sobre Neon directamente. En un proveedor externo primero verificar capacidades reales, permisos y autorización, adaptar bootstrap bajo revisión humana y establecer propietaria y runtime distintos. Alembic exige `session_user = current_user = migraciones`, rol sin privilegios elevados/herencia, propietario de esquema correcto, ausencia de derechos CREATE/TEMP/membresía del runtime y extensión btree_gist instalada. `atelier.alembic_version` está restringida al propietario; el runtime no la lee ni modifica.

Cada ejecución se serializa mediante advisory transaction lock y plazos de lock/statement acotados; un error revierte DDL y versión. El entorno por defecto rechaza host remoto o base no `atelier_lab*`. Producción requiere setting explícito `ATELIER_MIGRATION_ENV=production` **y** `sslmode=verify-full`; es condición técnica, no autorización. Prohibido migrar/desplegar fuera del laboratorio hasta aprobación del propietario. No se registran secretos en configuración, código o URI de archivos. No se permite modo offline `--sql` porque no verifica ACL, ni downgrade automático destructivo; tampoco usar `stamp` para saltar una migración. Si una base tiene esquema F2 previo creado manualmente sin versión, aborta `0001` (no reaplicar/etiquetar a ciegas). En laboratorio anterior, hacer nuevo proyecto/volumen sintético separado; en instalación real, detener, revisar backup y migración reconciliadora autorizada; no borrar ni reescribir datos.

## Ejecución local

Desde raíz, instancia PostgreSQL nueva local `atelier_lab*` autorizada; `psql` administrador sólo bootstrap `sql/00_roles.sql`, asignar contraseñas fuera del repo en canal privado; nunca imprimir secretos. En runner de pruebas efímero con loopback y trust sólo para datos ficticios, el propósito es separar login SQL sin contraseña real. En entorno local normal se exige SCRAM y usuario/roles independientes.

```bash
# Sólo en base aislada elegida: primero preparar roles y extensión.
psql -X -v ON_ERROR_STOP=1 -f sql/00_roles.sql
cd backend
python -m pip install -r requirements-dev.txt
# MIGRATION_DATABASE_URL debe venir del entorno administrativo, no de archivo versionado.
python -m alembic upgrade head
python -m alembic current
```

En Compose F5, servicio `db` prepara exclusivamente roles/SCRAM; `migrate` (imagen `migration-tools`, UID/GID 10001, filesystem read-only, red privada y sólo MIGRATION_DATABASE_URL) ejecuta Alembic; la app espera `service_completed_successfully` de migrate y salud DB. App y migrador son etapas distintas; no copiar SQL ni herramientas de propietario al runtime, no publicar puerto DB. CI conserva job de SQL F2 crudo; job backend aplica roles, Alembic y pruebas reales. El job container construirá/escanea ambas imágenes con Trivy HIGH/CRITICAL bloqueante sin exclusiones y prueba humo posterior. Trivy de F4 no acredita el resultado de F5; nueva ejecución requerida.

Para crear revisiones futuras: escribir una nueva revisión con `down_revision` al head, cambios DDL + ACL explícitas; no modificar SQL baseline (LF fijo) ni revisiones aplicadas. Preparar restauración local de copia antes de cualquier cambio irreversible; preferir migraciones aditivas expand-contract y corrección hacia delante. Rollback operativo autorizado usa backup probado, ventana de mantenimiento y restablecimiento de aplicación compatible, no `downgrade` indiscriminado.

## Alta inicial y recuperación administrativa (RF-10)

`python -m app.admin_cli bootstrap --username <cuenta>` sólo crea el primer administrador si tabla usuarios realmente vacía, bloqueando el alta concurrente. `recover --username <cuenta>` sólo opera administrador existente; no crea otro ni eleva empleados. Solicita nueva contraseña dos veces vía terminal `getpass`, rechaza stdin no interactivo, sin password en argv, logs ni respuesta. Política y Argon2id son exactamente las primitivas del servidor. La nueva contraseña queda hash Argon2id, no se muestra. La operación se registra con id de usuario y motivo enumerado en bitácora sin contraseña, token, nombre usuario ni detalles privados. La recuperación reactiva al administrador, incrementa versión, revoca sesiones, consume tokens de reset/reauth vigentes y libera sólo su contador por cuenta en la misma transacción; conserva límite IP global. El `APP_AUTH_SECRET` debe ser **el mismo** del servicio para calcular digest del contador de cuenta; no cambiarlo sólo para recuperar acceso.

Requiere `ADMIN_DATABASE_URL` explícita con rol migraciones y base aislada (no se usa otra URI ni se expone endpoint). `ATELIER_ADMIN_ENV=production` exige TLS verify-full. En Compose, usar canal de terminal del servicio propietario temporal, no app runtime; pasar variables sensibles de entorno previamente configuradas sin valores en la línea de comando (nunca en chat, historial ni salida):

```bash
# ADMIN_DATABASE_URL y APP_AUTH_SECRET configurados PRIVADAMENTE en shell autorizada.
# Usar cuenta ficticia en laboratorio; -e pasa sólo el nombre de variable de entorno.
docker compose run --rm --no-deps -e ADMIN_DATABASE_URL -e APP_AUTH_SECRET migrate \
  python -m app.admin_cli bootstrap --username admin.lab
# Recuperación sólo si ya existe esa cuenta; misma autorización y controles.
docker compose run --rm --no-deps -e ADMIN_DATABASE_URL -e APP_AUTH_SECRET migrate \
  python -m app.admin_cli recover --username admin.lab
```

No ejecutar sobre usuarios reales sin autorización explícita. El CLI no omite controles de liberación de producción ni acredita por sí solo cumplimiento ASVS/MASVS. La calibración Argon2 local en módulo `app.security` usa 19 MiB, 2 iteraciones, una lane de inicio; calibración local aislada real: 10 verificaciones seriales, mediana 31,3 ms/máx. 41,6 ms; 20 verificaciones en 10 pares concurrentes (2 hilos), mediana por llamada 34,0 ms/máx. 136,2 ms, mediana por pareja 35,2 ms/máx. 137,7 ms. `ru_maxrss` total del proceso Python pasó de pico previo 16.696 KiB a pico final 75.092 KiB; no es memoria aislada por hash ni medición de servidor ASGI. Calibración en plataforma real, bajo carga de aplicación, sigue pendiente; no reducir parámetros sin revisión.

## Evidencia real (30-12-2026 UTC)

PostgreSQL 16.2 x86_64 portátil real + btree_gist oficial compilada de fuente 16.2 verificada SHA256, clúster temporal loopback sin datos reales, procesos y base descartados tras pruebas; no se contactó Neon/Render. `00_roles.sql` como admin, `upgrade head` login migraciones, `current` observó `0003_snapshot_and_revocation (head)`; no mocks. Se clonó base migrada vacía a `atelier_lab_admin` y se revocó CREATE/TEMP heredado de PUBLIC para CLI, aislada del resto de fixtures.

| Prueba | Resultado |
|---|---|
| Alembic desde esquema vacío, head, reaplicación idempotente, rechazo downgrade y runtime/sin DSN, ACL versión y purga, nonce consume único/TTL/no edición o borrado (`tests/test_migrations.py`) | PASS (2 casos) |
| CLI primera cuenta, no segunda, rechaza elevar empleado; recupera administrador existente inactivo/bloqueado, verifica hash nuevo, revoca sesión y tokens, desbloquea contador, audit exacto sin secretos, rechaza stdin no interactivo (`tests/test_admin_cli.py`) | PASS (2 casos) |
| CAPA reasignación copia costo pactado 35.00 con costo catálogo nuevo 100.00; revocación de sesión insertada después de comenzar transacción de reset (dos conexiones reales) | PASS (2 casos) |
| Regresión de SQL F2 sobre esquema ya migrado | DB01–DB06 y DB08 PASS; DB07 dos conexiones reales: A confirmó B SQLSTATE 23P01 count=1, otra unidad acepta fecha |
| YAML/shell de Compose y CI: separación de credenciales y servicio que migra antes de app | PASS estático; ejecución real CI pendiente F5 |

Salida terminal final:

```text
0003_snapshot_and_revocation (head)
6 passed in 0.92s
DB01-DB06 y DB08 OK (UUID, moneda, exclusión, tarifa, ant., idempotencia, liquidación, auditoría/ACL, sesión)
DB07 OK: A confirmó, B recibió SQLSTATE 23P01, count=1; otra unidad aceptó misma fecha.
```

Para repetir todo el seam CLI en CI, clonar sólo base de laboratorio vacía recién migrada: `createdb -T atelier_lab atelier_lab_admin`; revocar CREATE/TEMP heredado en nueva base, y `ATELIER_TEST_ADMIN_URL` al login migraciones de esa base loopback. `ATELIER_REQUIRE_ADMIN_TEST=1` hace fallar CI si falta fixture. Las pruebas de autenticación HTTP, compilación/Trivy de imágenes actualizadas, seguridad de producción y dispositivos reales son gates independientes; no declarados por esta prueba.

## CAPA F7 — Retención de contadores de autenticación

La limitación persistente por cuenta/IP evita brute force, pero filas de nombres de cuenta arbitrarios podían crecer indefinidamente. La API primero verifica bloqueo IP antes de crear fila de cuenta. El DDL `0004_login_limit_retention` añade `purge_stale_login_limits(p_limit integer DEFAULT 500)`: conserva filas cuya ventana tenga menos de 7 días y locks activos o vencidos hace menos de 7 días; sólo elimina filas anteriores a ambos límites, con lotes de 1..1000 y `FOR UPDATE SKIP LOCKED` para no bloquear login concurrente. Puerto de mantenimiento propietario exclusivo, no SECURITY DEFINER ni privilegios DELETE/EXECUTE al runtime. Revisar tamaño e índice antes de una política de limpieza real; no automatizar sin operación autorizada. Se propone mantenimiento periódico explícito del propietario (un lote por invocación y evaluación de backlog), con registro de cantidad sin identificadores:

```bash
# Desde canal autorizado con ADMIN_DATABASE_URL de propietario, no servidor HTTP.
python -m app.admin_cli purge-login-limits --limit 500
```

**Evidencia adicional real**, 30-12-2026 UTC: PostgreSQL 16.2 local descartable; `0004_login_limit_retention (head)`, `7 passed in 1.47s` (migrations+admin CLI). La nueva prueba verificó lote 1, límite 1001 rechazado, fila en uso saltada, retención de ventana reciente/lock activo/lock recién vencido, eliminación posterior de 2 filas antiguas, denegación de ejecución y DELETE al runtime y auditoría del lote CLI. Regresión F2 DB01–DB08 y concurrencia 23P01 PASS. No cron ni purga sobre datos externos. Para recuperación cifrada de una base migrada ver [ensayo local y operación propuesta](recovery.md).

## RC3 — Observabilidad agregada (0005)
La migración `0005_audit_observability` es aditiva, se aplica sobre 0004; no cambia los SQL base congelados. `audit_security_counts` (UUID v4, slot 0..30/shard 0..7 únicos, fecha de Ecuador, dos BIGINT saturados a 2^31−1) y `audit_security_tracking` (singleton con fecha de inicio) pertenecen a migraciones. `audit_security_daily` y `audit_security_coverage` ofrecen SELECT al runtime; sólo se concede EXECUTE a `add_audit_security_counts(date,integer,integer,integer)`, SECURITY DEFINER con search_path fijo y validación de fecha y cantidades. Runtime no accede a las dos tablas. El límite 248 filas evita crecimiento por identidad de atacante; resúmenes de 31 días, filas antiguas pueden permanecer hasta reutilización. No se borra audit_logs. Reinicio no borra conteo persistido; posible último lote perdido. Downgrade explícitamente rechazado. Ver ADR 0006.

Evidencia PostgreSQL 16.2 local (30-12-2026): migraciones 0001→0005 y pruebas de permisos, anillo, saturación, conteos y alcance; ensayo cifrado de restauración valida conteo no cero y ACL. Ninguna migración 0005 ejecutada en piloto remoto. Para promover, revisar copia/rollback, permiso de propietario limitado TLS y head actual; los scripts de instalación inicial no se ejecutan ciegamente en base no vacía.
