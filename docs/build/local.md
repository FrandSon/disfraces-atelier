# Fundación local Docker — F4/F5

## Alcance y estado

La entrega incluye el contenedor web/API (misma procedencia), PostgreSQL de laboratorio y desde F5 un servicio propietario de migración efímero independiente. **La imagen y Compose no se han construido/arrancado aquí**: no se encontró `docker`, `podman` ni `docker-compose`; se realizó validación estática YAML/shell. Los agentes desarrollan el hilo funcional mínimo independientemente. No se instaló nada en el equipo del estudiante ni se accedió a Neon/Render. Validación de CI, Trivy y prueba de contenedores mantienen sus propios criterios y evidencias. Cero gasto, datos ficticios.

- `Dockerfile`: construye React/TypeScript/Vite con `npm ci`, copia sólo `frontend/dist` en runtime Python/FastAPI. SDK/Gradle/Android no intervienen. Usuario UID/GID 10001 no-root, no toolchain Node en runtime, puerto 8000 por defecto/`PORT`, `APP_WEB_DIR=/app/web`, health HTTP `/api/v1/health`. Backend `backend/app`, `backend/requirements.txt`; no se incluyen credenciales en build. Versionar `frontend/package-lock.json`.
- `compose.yaml`: `db_private` es bridge `internal: true`, DB sin puertos publicados; sólo app usa `app_edge` además. Host `127.0.0.1:8000` exclusivamente. `app` sólo posee `DATABASE_URL` de `app_runtime`, no contraseñas de administrador/migraciones, y `APP_WEB_DIR`/`PORT`/secreto HMAC de aplicación/origen de laboratorio. El servicio `migrate` recibe sólo credenciales migraciones, está en red DB interna y termina antes de que app arranque. FS app read-only (tmpfs `/tmp`), `cap_drop: ALL`, `no-new-privileges`. El contenedor DB oficial inicializa y ejecuta como usuario `postgres`; no se le aplica read-only ni drop de las capacidades requeridas por su entrypoint.
- `scripts/bootstrap-lab-db.sh`: inicialización sólo en base nueva `atelier_lab`; monta `sql/` read-only, ejecuta `00_roles` → credenciales de lab SCRAM vía entorno ; Alembic en contenedor propietario separado aplica `01_schema`/`02_grants` mediante baseline verificado y revisiones posteriores. Roles independientes; `migraciones` es propietario y runtime no. `psql \getenv` recibe variables y las cita como literales, no muestra valores ni los pasa por argumentos. Se usa peer únicamente en socket del contenedor inicializador, SCRAM para TCP. Health DB TCP autentica runtime con SELECT 1 tras init; app espera éxito de Alembic antes de iniciar. Ver [migraciones y CLI](../db/migrations.md). No carga cuentas reales, fixtures de datos ni DDL de producción.
- `.env.example`: marcadores sintéticos, sólo laboratorio. `.env` excluido de Git y del contexto de Docker. El script requiere secretos diferentes y 16–128 caracteres alfanuméricos, `_` o `-` (compatibles con URI). Un admin que puede inspeccionar Docker tiene acceso a los entornos de contenedores: aceptable para laboratorio local sin datos reales, no es gestión de secretos de producción. Mantener secretos de Render/Neon y firma sólo en sus canales autorizados. No usar Docker CLI para imprimir entorno con valores reales.

## Versiones e integridad de imágenes

Consulta HEAD oficial Docker Registry de manifiestos OCI, HTTP 200, 30-12-2026 UTC. Los SHA representan índices multiplataforma y quedan fijados (no confundir con SHA de capas individuales); metadatos config linux/amd64 verificados para Node, Python y PostgreSQL. Fuente `auth.docker.io`/`registry-1.docker.io/v2/library/{node,python,postgres}`. Sin pull ni ejecución en Docker.

| Imagen | Versión verificada | Digest índice fijado |
|---|---|---|
| `node:24.24.0-bookworm-slim` | NODE_VERSION=24.24.0 | `sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202` |
| `python:3.12-alpine3.25` | PYTHON_VERSION=3.12.16 | `sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc` |
| `postgres:16-bookworm` | PG_VERSION=16.16-1.pgdg12+1 | `sha256:13549a9e842d6c688c77087e518976f54fa998fb961eeb642e9f86ff0af27caa` |

La variante runtime Alpine sustituye Debian 12 tras fallo Trivy en PR #1; ver [remediación](container-remediation.md). Mantiene Python 3.12 y usuarios/health/puertos; cuatro paquetes de la base Alpine se actualizan a versiones firmadas fijadas tras escaneo directo de base (4 HIGH); no altera el umbral. Actualizar digests mediante PR revisado, escaneo vulnerabilidades y retest; no congelar parche indefinidamente. PG16.2 fue sólo la versión local portable que verificó SQL F2. Este digest PG16.16 debe verificarse en integración/CI y no acredita automáticamente compatibilidad de Neon.

## Probar en entorno Docker autorizado

Desde raíz del repositorio cuando existan los archivos de frontend/backend completos. No se necesita Android Studio ni SDK. Si Docker no está disponible, usar runner autorizado (no instalar dependencias del estudiante sin permiso). Preparar valores de laboratorio en un `.env` privado, por ejemplo `cp .env.example .env` **sólo si no existe**; sustituir marcadores por valores aleatorios locales, no reales. No ejecutar sobre base externa. Después:

```bash
# Validación de Compose sin imprimir variables (los marcadores son de laboratorio).
docker compose config --quiet
# Construir imagen y levantar servicios de prueba; no despliega ni publica en internet.
docker compose up --build -d --wait
docker compose ps
curl --fail --silent http://127.0.0.1:8000/api/v1/health
curl --fail --silent http://127.0.0.1:8000/ >/dev/null
# Usuario runtime no-root:
docker compose exec -T app id
# Confirmar DB SIN publicación host:
docker compose port db 5432   # esperado: ningún puerto publicado / salida no cero
# Confirmar DB PRIVATE internal:true; usar inspección de red si hace falta:
docker network inspect "$(docker compose ps -q db | xargs docker inspect --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}')" --format '{{.Internal}}'
```

Resultado esperado: `migrate` termina código 0, DB y app sanas, HTTP 200 salud/API+web, UID 10001, red interna `true`, ningún host 5432, app sólo loopback. Comprobar también `/api/v1/health` 503 al parar DB; restaurarla. Limpiar **sin borrar volumen** con `docker compose down`; si se necesita reinicializar, usar nombre de proyecto nuevo con volumen independiente (nunca `down -v` sin confirmar eliminación del laboratorio). El init del contenedor oficial sólo corre al crear volumen sin datos; si falla, diagnosticar logs saneados y crear otro volumen ficticio nuevo, no asumir que repetir `up` reejecuta bootstrap. Alembic se ejecuta desde el servicio temporal y aplica solamente revisiones pendientes; un volumen F4 manual no etiquetado se rechaza intencionalmente. No usar health como sustituto de pruebas de roles y API.

### Pruebas y seguridad local

La app usa HTTP sólo para el health y pantalla mínima de F4 en loopback, no para autenticar usuarios reales. Las pruebas de sesión web posteriores deben usar HTTPS local o un entorno de pruebas equivalente sin relajar Secure/SameSite/HttpOnly. No abrir otras interfaces ni túneles, ni usar el laboratorio como servidor accesible desde Android físico; la prueba de APK y API HTTPS pertenece a F4/F6 con protocolo nativo y destino autorizado. En laboratorio, ejecutar pruebas defensivas sólo sobre datos sintéticos; SQL `03_checks`/`04_concurrency` requieren instancia desechable nueva, no el volumen de trabajo ni datos de negocio. Los paquetes Linux, web y Android tienen su propia matriz de versiones/CI.

## Evidencia estática del 30-12-2026

- PASS `bash -n scripts/bootstrap-lab-db.sh`.
- PASS validación `compose.yaml` contra [JSON Schema oficial de Compose](https://github.com/compose-spec/compose-spec/blob/master/schema/compose-spec.json), SHA256 `49eb9a1e1de41315949f302f8e6221bb42acd6038977f7c0974e38596ec4cdf6`.
- PASS `yaml.safe_load(compose.yaml)` y aserciones: DB sin ports, red internal, host loopback, dependencia healthy, credencial sólo runtime, read-only/cap_drop, bind mounts read-only y usuario no-root en Dockerfile.
- PASS metadatos HTTP 200/digests oficiales arriba.
- **No ejecutado localmente con los cambios F5** Dockerfile build, `docker compose config` nativo, init container oficial, health HTTP de contenedores, Trivy, red efectiva. Bloqueador: no hay ejecutables Docker/Podman/Compose. Preparar y ejecutar las pruebas en CI y registrar resultados, no etiquetar estos controles como verificados en runtime.
