# Fase 8 — Ensayo de recuperación y respaldo cifrado (RDS-07, RNF-02)

## Estado y alcance

**Ensayo local PASS**, 30-12-2026 UTC, exclusivamente PostgreSQL real descartable y datos sintéticos. No se accedió a Neon, Render ni almacenamiento externo; no se activó workflow programado, no se publicaron archivos cifrados, no se usaron llaves/credenciales reales. El objetivo del SRS es RPO ≤24 h y RTO ≤2 h en producción, pero este ensayo **no demuestra** que los planes, cuotas, red o el almacenamiento remoto cumplan tales objetivos. Para operar o automatizar remotamente se necesita autorización y verificación previa de destino, política de datos, credenciales y costo. Se conserva el requisito de no despliegue ni publicación automática.

### Controles de diseño y riesgos

- `scripts/backup-create.sh`: `pg_dump --format=custom --schema=atelier` con snapshot consistente, pipe directo a `age --encrypt` usando **sólo destinatario público nativo**. Nunca se escribe dump sin cifrar en disco. `pipefail`, validación del rol de copia dedicado de sólo lectura, DSN descompuesto en variables libpq (sin contraseña en argumentos), directorio privado fuera del repo, `umask 077`, publicación local atómica sin sobrescribir una copia anterior y checksum SHA256 del ciphertext. Si falla alguna etapa, limpia parciales y no publica resultado. La salida es ruta local del ciphertext para transferencia privada posterior, no una transferencia automática.
- `scripts/backup-restore-lab.sh`: exclusivamente base nueva `atelier_lab_restore_*` en loopback, identidad SQL propietaria limitada, extensión y ACL prerequisito; rechaza base poblada y no usa `--clean`, `DROP`, `--create` ni conexión a un servicio externo. Copia sólo ciphertext a temporal privado, valida hash/nombre, autentica todo el ciphertext con age antes de restaurar y nuevamente al hacer streaming a `pg_restore --single-transaction --exit-on-error --no-owner`; conserva ACL, esquema, versión Alembic y datos. Sólo acepta llaves age nativas, no plugins. Nunca publica diagnósticos SQL crudos. No sirve un destino fallido ni restaura sobre origen.
- `pg_dump` de esquema no restaura roles globales, default privileges globales, extensiones ajenas a esquema, parámetros de instancia ni secretos de despliegue; requieren aprovisionamiento previo controlado. Crear destino con roles `migraciones` y `app_runtime` sin elevación/herencia; si el respaldo incluye ACL de copia, crear `atelier_backup_reader` NOLOGIN y sin membresías activas, propietario adecuado, revocar CREATE/TEMP de PUBLIC/runtime, `btree_gist` en public, revocar defaults EXECUTE de funciones y USAGE de tipos al PUBLIC. `--no-owner` crea objetos con propietario real migrations; no eliminar ACL restaurada. Validar pertenencia/permiso efectivos y versión de PostgreSQL. Para destino de producción implementar y aprobar procedimiento específico del proveedor; script de laboratorio no permite esa conexión.
- Una copia antigua puede contener sesiones y tokens válidos que posteriormente fueron revocados. Tras restaurar sin servir, invalidar **todas** las sesiones y challenges/tokens vigentes (session, reset, reauth, preauth), registrar evento auditado y comprobar que no queda ninguno utilizable. En un incidente de secretos, rotar HMAC de aplicación y claves de servicio de forma coordinada/confirmada, considerando que un cambio de HMAC cambia identidad de contadores y exige reforzar límites de acceso. No reutilizar tokens de una copia. No registrar en logs hashes/secretos/PII.
- SHA256 detecta transporte accidental; age autentica ciphertext frente a alteración, pero cualquiera con destinatario público puede fabricar un ciphertext válido. **No aceptar backups de origen no confiable**: un archivo PostgreSQL puede ejecutar SQL privilegiado en restore. Antes de automatizar, exigir almacenamiento privado con identidad de escritura separada, autenticidad/procedencia (manifest firmado o mecanismo autenticado equivalente), integridad verificable, versiones/retención y auditoría de acceso, pruebas de restauración y rotación de claves. El propietario conserva la identidad privada fuera del runner que respalda, en custodia protegida y copia secundaria; la misma ubicación no guarda llave privada y copia accesible. El runner sólo conoce la clave pública para cifrar. La llave de firma APK no se usa para respaldos.

## Ensayo real verificado

Herramientas: PostgreSQL 16.2 portátil x86_64 64-bit con extensión `btree_gist` 16.2 compilada de fuente oficial verificada SHA256; age v1.4.0 Linux amd64, archivo oficial `age-v1.4.0-linux-amd64.tar.gz` SHA-256 `63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd`, obtenido del digest de [la entrega oficial de age](https://github.com/FiloSottile/age/releases/tag/v1.4.0) y verificado antes de ejecutar. `age-keygen` generó identidad híbrida nativa ML-KEM-768 + X25519 en directorio temporal privado (no se imprimió identidad ni destinatario), todas las llaves y ciphertext se eliminaron al terminar. Clúster efímero con trust sólo en loopback aislado para fixtures, no credenciales reales; normalmente usar SCRAM. El script exige puerto loopback y base con prefijo de laboratorio, inicializa clúster, aplica Alembic `0004_login_limit_retention`, siembra cliente, modelo, unidad, piezas, tarifa, reserva, anticipo, registro auditado y sesiones/tokens sintéticos. Ningún archivo de datos, clave, checksum o backup termina en repo; `trap` detiene clúster y retira la carpeta temporal creada por el ensayo.

| Control probado | Resultado observado |
|---|---|
| Copia consistente cifrada age, sin dump plano | PASS, ciphertext 134.127 bytes |
| Alteración del archivo conservando SHA original | PASS negativo; checksum rechazado, destino nuevo sin schema atelier |
| Alteración más SHA recalculado por adversario | PASS negativo; autenticación age rechazó antes del restore, destino intacto |
| Restaurar a DB nueva como `migraciones` | PASS, restauración transaccional, head `0004_login_limit_retention` |
| Comparar conteo de 26 tablas (todas menos audit_logs) | PASS exacto; incluye versión, seguridad, inventario, financieros |
| Audit histórico | PASS, count origen +1 evento de restauración; marcador posterior a snapshot ausente (pérdida esperable de evento no incluido en backup) |
| Revocación tras restore | PASS, cero sesiones sin revocar, reset/reauth/preauth vigentes sin invalidar: cero |
| Roles/ACL y reglas financieras de SQL03 sobre DB restaurada | PASS DB01–DB06, DB08 (runtime sin DDL/DELETE a audit, no acceso a herramientas de migración/retención, constraints y auditoría/roles) |
| RPO aproximado muestra | 1 s desde inicio de dump hasta incidente simulado, resolución de segundos; no peor caso real |
| RTO aproximado muestra | 1 s restauración positiva+revocación+verificación, 1 s preparación+pruebas negativas+restore (medición entera de segundos, fixture pequeño local); no incluye detección humana ni descarga externa ni reconfiguración/servicio real |

Salida final saneada, exit 0:

```text
0004_login_limit_retention (head)
BACKUP NEGATIVE PASS: checksum y autenticación age rechazados; DB destino intacta.
Restauración de laboratorio completada; credenciales de sesión invalidadas. Validar ACL y datos antes de una prueba de uso.
DB01-DB06 y DB08 OK (UUID, moneda, exclusión, tarifa, ant., idempotencia, liquidación, auditoría/ACL, sesión)
BACKUP RESTORE PASS: 26 tablas coinciden; versión 0004_login_limit_retention; +1 evento restauración, marcador posterior ausente; sesiones/tokens invalidados; 134127 bytes CIFRADOS.
Muestra RPO conservador=1s; RTO restore+verificación positiva=1s; preparación+negativos+restore=1s (laboratorio únicamente).
```

Durante preparación, se corrigió la validación de identidad híbrida que age 1.4.0 usa por defecto y se evitaron colisiones entre identificadores sintéticos del fixture y SQL03. Ningún fallo de prueba se trata como aprobación; el ciclo final íntegro anterior fue el que pasó. Repetir con volumen representativo y verificar funciones de negocio/HTTP tras restore antes de certificar recuperación de producción. El SRS permite revisar presupuesto antes de elegir plan de almacenamiento.

## Reproducir en laboratorio

Requiere binarios PostgreSQL (cliente/servidor `initdb`, `pg_ctl`, `pg_dump`, `pg_restore`, `psql`) con contrib `btree_gist`, age + age-keygen oficiales verificados y Python con `backend/requirements-dev.txt`. Sin Android Studio, sin cloud externo. Desde raíz repo, usar proceso aislado sin exponer la base a otros usuarios. No iniciar otro servicio con mismo puerto:

```bash
# Rutas opcionales si herramientas no están en PATH; venv con Alembic/pyscopg.
ATELIER_RUN_BACKUP_REHEARSAL=1 \
  PG_BIN=/ruta/bin/postgres AGE_BIN_DIR=/ruta/bin/age PYTHON=/ruta/venv/bin/python \
  ATELIER_REHEARSAL_PORT=54446 bash scripts/backup-rehearse.sh
```

El script crea DB origen y destino en clúster exclusivamente local, genera llave nueva y limpia temporales. No reutiliza `.env`, `PGPASSWORD`, identidad real ni DSNs del usuario. Para ensayo manual, `backup-create.sh` recibe carpeta fuera repo propiedad del operador con modo 700 y archivo sólo destinatarios públicos `age1...`; variables `PGHOST=127.0.0.1`, `PGPORT`, `PGDATABASE=atelier_lab*`, `PGUSER=atelier_backup_reader`, opcional `PGPASSFILE` privado 600, sin `PGPASSWORD`, `PGSERVICE`, `PGHOSTADDR` ni opciones de red que sobreescriban destino. En restore, archivo `.age`, sidecar `.sha256` e identidad age nativa modos privados, y destino nuevo `atelier_lab_restore_*` preparado previamente por admin conforme al preflight. Ejemplo local, no pegar contraseñas reales:

```bash
# Sólo directorio privado ya creado fuera del repositorio y DB de prueba preparada.
backup_path=$(bash scripts/backup-create.sh /ruta/privada/copias /ruta/privada/destinatarios.txt)
# Cambiar PGDATABASE a nueva atelier_lab_restore_prueba, no a origen.
PGUSER=migraciones PGDATABASE=atelier_lab_restore_prueba bash scripts/backup-restore-lab.sh \
  "$backup_path" "$backup_path.sha256" /ruta/privada/identidad.txt
# Verificar ACL, versión, counts, invalidación y pruebas SQL/HTTP con datos sintéticos.
```

## Procedimiento operativo propuesto (pendiente de autorización)

**Backup diario (RDS-07):** seleccionar con el propietario proveedor privado/retención/cupo y confirmación del costo máximo (objetivo $0), destino exacto, región y permisos. Verificar plan Neon y recuperación del proveedor en el momento de autorización, sin asumir RPO/RTO/retención gratuitos. Configurar job protegido (no PRs/untrusted forks) con alcance sólo backup, secrets cifrados, conexión `sslmode=verify-full`, CA accedida mediante canal seguro, credencial del rol exclusivo `atelier_backup_reader` para runner de respaldo revisado; `pg_dump` necesita acceso a todos los objetos protegidos, nunca reutilizar runtime si le falta SELECT auditoría. El rol dedicado de lectura se preaprovisiona NOLOGIN con `sql/05_backup_reader_grants.sql` y se valida antes de habilitar acceso, sin usar el rol propietario. PostgreSQL 16 gestionado puede asignar al creador ADMIN-only sin INHERIT/SET; se admite únicamente esa membresía administrativa sin acceso efectivo. El script acepta modo `approved-remote` solo tras aprobación real y `ATELIER_APPROVED_BACKUP_HOST`, `ATELIER_APPROVED_BACKUP_DATABASE`, `ATELIER_BACKUP_APPROVAL_REF`, `PGSSLMODE=verify-full`, `PGSSLROOTCERT`, `PGPASSFILE` privado. Estas variables son controles de seguridad, **no sustituyen el permiso del propietario**. No invocadas aquí.

1. Ejecutar `backup-create.sh` con destinatario público y carpeta temporal privada fuera de repo. Fallo/no transferencia verificada = backup no válido. No almacenar identidad privada en CI.
2. Transferir sólo `.dump.age` y `.sha256` a almacenamiento privado, por canal/credenciales y ruta específicos autorizados; registrar manifest autenticado/cifrado según política, fecha snapshot UTC, versión/hash, bytes, resultado, validación y referencia de aprobación. Asegurar lectura/descarga posterior mediante comprobación autenticada del objeto, control de ACL y verificación del hash (no exponer públicamente logs con PII o nombres internos). Nunca anexar artefacto al repo público ni GitHub Actions artifacts públicos.
3. Mantener última copia **verificada** con antigüedad <24 h. Proponer horario diario con margen de chequeo/reintento, aviso de fallo dentro de la ventana; si no hay copia buena antes de 24 h, tratar como incidente de RPO (no prometer cumplimiento). Seleccionar retención según almacenamiento realmente disponible y requisitos de PII; prohibido purgar sin política aprobada y backup alterno verificado. Revisar capacidad/costes antes de programar. Registrar CAPA ante error.
4. Ensayo mensual: recuperar ciphertext del almacén privado y verificar procedencia/hash/age; ambiente descartable aislado, identidad privada custodiada por operador, `pg_restore` transaccional, comparar conteos e invariantes/ACL/auth y mediciones en volumen representativo. Descartar entorno/temporales al finalizar; documentar resultado y lo pendiente (no datos reales en reportes). Medir RTO completo desde detección/decisión hasta app+DB sanos; este ensayo en loopback sólo midió un tramo. La programación diaria y mensual no se declara activada hasta comprobar la primera copia externa y su custodia.

**Incidente y restauración real:** 1) congelar escrituras y obtener autorización de responsable, determinar punto de fallo/de recuperación; conservar origen para análisis sin borrarlo. 2) localizar última copia verificada y otra alternativa, estimar pérdida de cambios posteriores y comunicar RPO observado. 3) preparar destino nuevo y aislado con roles/ACL/tls/extensión correctos, identificar versión de app y Alembic. 4) restaurar por procedimiento aprobado, no `--clean` sobre base activa, validar snapshots financieros, counts, integridad, auditoría y migraciones; reactivar controles de versión y secreto. 5) invalidar todas las sesiones/tokens y revisar contadores/riesgo de secretos, ejecutar smoke HTTP protegido, validar rol runtime por separado, no devolver tráfico mientras haya dudas. 6) obtener aprobación explícita para cambiar endpoint/secretos de aplicación y reanudar escrituras, medir RTO y confirmar resultados; revertir a origen/copia alternativa sólo mediante decisión autorizada. Gestionar CAPA si objetivos superados o pérdida de datos. No se ejecutó ninguno de estos pasos sobre producción.

## Reensayo RC3 (30-12-2026, local)
PostgreSQL 16.2 + btree_gist, age 1.4.0 (SHA verificado), revisión 0005. Se añadió señal sintética (3 bloqueos, 2 suprimidos), restaurada con permisos de proyección/función y sin privilegios directos sobre tablas. **PASS:** 28 tablas comparadas (excluye audit_logs, donde se espera +1 evento), versión 0005, marcador posterior ausente, sesiones/tokens invalidados, pruebas negativas checksum y manipulación cifrada, DB01–06/08. Ciphertext 141.828 bytes; muestra RPO 0 s y RTO restore/verificación 1 s, no SLA. No backup externo ni prueba con datos reales. Próximo gate: copia operativa autorizada y recuperación compatible antes de cualquier cambio del piloto.

## RC3 · Rol dedicado para RDS-07 (30-12-2026)
Se adoptó un rol de copia específico sin DDL, escritura, funciones sensibles ni acceso a otros roles. Se prohíbe login propietario en backup-create, tanto local como remoto; restore-lab sigue requiriendo propietario y sólo base descartable. Validación por atributo y ACL efectiva, rechaza membresía saliente, SET/INHERIT entrante, permiso incompleto o excesivo. Se tolera ADMIN-only del creador PostgreSQL 16 (sin SET ni INHERIT), no acceso de lectura por pertenencia. El restore rechaza un lector con LOGIN activo antes de modificar el destino; en la nueva base se prepara lector NOLOGIN y se preservan ACL, con sesiones invalidadas.

Evidencia TDD real: RED inicial rechazo de nuevo rol en CLI, GREEN. RED restore aceptaba rol lector LOGIN activo y creó datos en base descartable, se corrigió; GREEN. RED guard exigía ausencia absoluta de membresías; ensayo Neon con transacción rollback mostró ADMIN-only, 0 membresías activas/salientes; se reprodujo con PostgreSQL 16.2 local, GREEN más prueba SET activa rechazada. Pruebas negativas 42501 DELETE y DDL, UPDATE excesivo, SELECT ausente, membresía de runtime, SET del admin, base no aprobada, restore con lector activo, checksum y age manipulados. Restore PASS 28 tablas, ACL agregado y sesiones, DB01–06/08; 144.646 bytes cifrados; RPO 0s y RTO restauración+validación 1s (resolución de segundos del laboratorio, no SLA).

El propietario autorizó preparación del piloto sintético; rol remoto creado NOLOGIN (sin password), ACL comprobadas tras COMMIT sobre PostgreSQL 16.16: 29 tablas legibles, sin escritura ni DDL, dueño migraciones sigue NOLOGIN, runtime separado, sin membresías activas. El respaldo externo periódico aún no ejecutado: falta destinatario público bajo custodia del propietario, secreto restringido y primera transferencia privada. No activar credencial hasta comprobar destino/custodia y presupuesto.
