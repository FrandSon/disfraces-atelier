# Evidencia SQL · Fase 2

**Resultado: PASS de los límites SQL comprobados, 30 diciembre 2026 UTC.** No se declara aprobado el comportamiento completo de API, conformidad ni despliegue. Datos sintéticos. No se contactó Neon ni servicio externo de datos. Entorno: PostgreSQL 16.2 x86_64-pc-linux-gnu (64-bit), extensión oficial `btree_gist` 16.2, psql 16.2, instancia efímera de laboratorio en cloud computer, únicamente loopback `127.0.0.1:54391`. El login `app_runtime` fue realmente una nueva conexión, no `SET ROLE` desde superusuario. Se desmontó la instancia al terminar cada prueba. Versiones de scripts: entrega local Fase 2, aún sin commit al ejecutar; hashes SHA-256 al pie identifican los artefactos verificados.

## Resultado observado

El último comando combinado devolvió código **0**. Salida relevante, íntegra y sin datos privados:

```text
waiting for server to start.... done
server started
PostgreSQL 16.2 on x86_64-pc-linux-gnu, compiled by gcc (GCC) 10.2.1 20210130 (Red Hat 10.2.1-11), 64-bit
psql:atelier/sql/03_checks.sql:97: NOTICE:  DB01-DB06 y DB08 OK (UUID, moneda, exclusión, tarifa, ant., idempotencia, liquidación, auditoría/ACL, sesión)
DB07 OK: A confirmó, B recibió SQLSTATE 23P01, count=1; otra unidad aceptó misma fecha.
```

La línea `version()` incluye compilador del binario de prueba; no es versión seleccionada para producción. Scripts 00/01/02 se ejecutaron con ON_ERROR_STOP antes de 03 y 04; cualquier error habría detenido ejecución. Primera prueba detectó limitación de sandbox al crear socket Unix (no falta del DDL); se usó loopback en un único comando efímero para completar. El script `04_concurrency.sh` sincroniza una barrera: sesión A insertó sin confirmar, sesión B intenta mismo intervalo mientras A sigue abierta, A confirma; B termina con exclusión 23P01, el conteo final es 1. Otro ejemplar físico acepta las mismas fechas. No se sustituyó PostgreSQL por SQLite/mock.

| ID | Requisito / expectativa | Observado | Estado |
|---|---|---|---|
| DB01 | UUID v4 y dominio `NUMERIC(12,2)`; rechazar UUID no v4, moneda negativa/NaN | Valores aceptados y violaciones CHECK esperadas | PASS |
| DB02 | T01/T02 exclusión intervalo inclusive, dos unidades independientes, no reservar reparación | 23P01 en fechas solapadas; otra unidad acepta; reparación rechazada | PASS SQL |
| DB03 | T03 cálculo literal 20.00 alquiler, 6.00 anticipo, 44.00 retiro | Comparación SQL exacta, Decimal de PostgreSQL | PASS SQL |
| DB04 | T04 vigencia nueva tarifa, conserva precio pactado y costo pieza aun editada/retirada; recibo/clave no duplican; resultado original immutable | Restricciones/trigger y valores exactos; duplicados rechazados | PASS SQL |
| DB05 | T05 devolución solo tras entrega; depósito recibido, cargo 35.00; retener 30.00 mostrar 5.00; prohibir retener 35.00 | Fixture completo entrega/devolución/inspección/liquidación, rechazo retorno previo, CHECK y conciliación | PASS SQL |
| DB06 | RS-08/14 append-only auditoría; vista lectura; denegar DDL, owner/roles, `PUBLIC` CREATE/TEMP, UPDATE/DELETE/TRUNCATE, alteración tarifas/terms | Con login real runtime, consulta ACL y operaciones de rechazo esperadas. Runtime puede INSERT audit, SELECT audit_summary, sin SELECT detalle bruto, sin grant option | PASS SQL |
| DB07 | T01 dos conexiones reales simultáneas para una unidad, T02 independencia | A confirmó; B error 23P01; count=1; otra unidad acepta | PASS SQL |
| DB08 | RS-04 sesiones web, rotación digest CSRF, revocación y token de un uso irreversibles; no mantenimiento runtime | CSRF cambio comprobado, intento revivir sesión/token rechazado, llamada a purga denegada | PASS SQL |

Reverificación independiente posterior: se corrigió un posible NULL parcial de result_status en idempotency_keys, se añadió caso negativo a DB04 y se repitieron los cinco scripts en clúster nuevo. Código 0; DB01–DB08 siguen aprobadas. Hashes siguientes corresponden a la revisión final.

**No ejecutado / completar F5**: cobertura adicional de extensión, caducidad, reassign, varios modelos con % distintos, disponibilidad posterior a devolución, compensación real, 0% sin pago a través de API, bloqueo de fuerza bruta concurrente, detección de último administrador, Argon2id calibrado, expiración idle, autorización empleado/admin y a nivel objeto, atomicidad de todos los efectos del ticket, devolución con muchos componentes y errores accesibles, persistencia de session/token en reinicio real, validación contrato FastAPI. El owner de backend verificará estas pruebas; F4 validará versión parche y políticas `btree_gist`/roles/CI y F8 permisos reales autorizados del proveedor. `app_runtime` comparte SQL entre perfiles; privilegios de DB no demuestran T06. Sin prueba sobre Render/Neon. No se midieron p95, respaldo ni recuperación.

## Reproducir con PostgreSQL local instalado (o servicio de prueba en CI)

Necesita instancia nueva, no una base con roles/datos reales. Nunca usar credenciales de producción. Preferir red interna Docker/servicio CI o socket Unix privado; puerto loopback solo si la instancia de pruebas está aislada de otros usuarios. Usar psql que corresponda a la versión PostgreSQL soportada con extensión `btree_gist` instalada. Desde raíz del repo, crear clúster independiente con `initdb` y permisos restrictivos, arrancar, crear `atelier_lab`, ejecutar:

```bash
# Instancia de prueba ya arrancada; variables explícitas, sin DSN externo.
export PGHOST=/ruta/a/socket/privado PGPORT=54391 PGDATABASE=atelier_lab
createdb -U postgres atelier_lab
psql -X -U postgres -f sql/00_roles.sql
psql -X -U postgres -f sql/01_schema.sql
psql -X -U postgres -f sql/02_grants.sql
psql -X -U app_runtime -f sql/03_checks.sql
ATELIER_SQL_TEST=1 PGUSER=app_runtime bash sql/04_concurrency.sh
# Detener y descartar clúster desechable completo. 04 conserva fixtures; no repetir en BD poblada.
```

Para este entorno efímero sin herramientas instaladas se usó sin privilegios de sistema `pip install --target /tmp/atelier-pg --no-cache-dir pgserver==0.1.4`; sus binarios incluyen PostgreSQL 16.2 pero no btree_gist. Se descargó solo código fuente oficial PostgreSQL 16.2 con su SHA256 ([fuente](https://ftp.postgresql.org/pub/source/v16.2/)), se verificó `sha256sum -c postgresql-16.2.tar.bz2.sha256`, se compiló únicamente `contrib/btree_gist` con `make USE_PGXS=1 PG_CONFIG=<pgserver-install>/bin/pg_config`, instalando en la distribución temporal, no sistema. No depender de esta versión antigua para producción. Se ejecutó una sola shell para cada ciclo, con `trap` para detener/descartar. PostgreSQL arrancó con `-c unix_socket_directories='' -p 54391 -c listen_addresses='127.0.0.1'`, `initdb -A trust` solo para el proceso aislado desechable, sin datos reales, sin exponer TCP fuera de loopback. CI puede usar autenticación de prueba efímera y red interna. El runtime nunca recibe contraseña de propietario. El entorno normal no necesita usar esta ruta alternativa si dispone de PostgreSQL con contrib.

## Identidad de archivos ejecutados

```text
4aeb9552bb9ce26a698ae7baf69ac386f35f9a2730b6bc79c9af9dcffb39e003  sql/00_roles.sql
b1c427ed791b991b96af2ec500e8915d3afc512f3158e9a3311af0260806be64  sql/01_schema.sql
27cb888ffe8b6210bd59eafdd2bbbc600954fa7f8df726e46a0bae3d181a5f89  sql/02_grants.sql
e911ad8b61cfe1cc33a450befb864f2eee5efe71e3bc73f818a30dc8b26f6919  sql/03_checks.sql
c93839c61b42a7c035b0bcf3deacbf0862412640ff6ea64afc71ada2d87ae92f  sql/04_concurrency.sh

```
