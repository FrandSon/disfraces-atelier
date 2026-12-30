# Evidencia de Fase 4 (parcial) · 30-12-2026 UTC

PASS local:
- Backend FastAPI: 11/11 Pytest con PostgreSQL 16.2 desechable, app_runtime real, fallos controlados, static traversal/headers/no-store, pip check. Ver backend/README.md.
- Frontend: prueba red por ausencia de App; verde 3/3 Vitest, eslint jsx-a11y PASS, TypeScript strict y Vite build PASS, lockfile. npm audit 0 hallazgos (snapshot puntual).
- Integración web real: GET /api/v1/health devuelve 200 status ok; React servido por FastAPI, petición desde Chromium y SELECT 1 real; dos tamaños 320/1280, foco inicial/teclado y axe-core sin violación seria/crítica detectada: 2/2 Playwright.
- Android: cap add/sync, archivos nativos y manifest verificados; wrapper/distribution checksums oficiales y AGP/SDK acordes. No APK compilado.
- Dockerfile/Compose: schema oficial y comprobaciones estáticas PASS; imagen no construida por ausencia Docker/Podman. Bootstrap rol y DB sintético preparado.
- CI: actionlint PASS, permisos contents:read y referencias de acciones por SHA oficial; Semgrep local sin hallazgos en reglas iniciales. Gitleaks historial final se ejecuta después del commit.
- Entorno local para E2E se detuvo con trap. Pruebas sin datos reales, sin Render/Neon.

## Reproducción
Después de preparar instancia local desechable conforme docs/db/verification.md (NO producción), asignar DATABASE_URL de app_runtime a loopback y APP_WEB_DIR=frontend/dist, ejecutar npm ci y npm run build en frontend; instalar backend/requirements de forma aislada, PYTHONPATH=backend python -m uvicorn app.main:app --host 127.0.0.1 --port 8000. En frontend: npx playwright install chromium y ATELIER_E2E_URL=http://127.0.0.1:8000 npm run test:e2e (ATELIER_CHROMIUM opcional si binario existente). Ver backend tests para fallo DB. Parar y descartar servicio. CI hará instalación del navegador y mismas pruebas.

## Gate pendiente
No se declaró Fase 4 cerrada: GitHub Actions no se ejecutó, imagen Docker/Trivy y pruebas de cadena remota no verificadas, APK debug no generado ni instalado. Repo público y el propietario prohibió publicaciones sin autorización; no se ejecuta push, merge, release ni despliegue. El usuario debe autorizar publicación de una rama técnica revisable SIN documentos privados ni datos, PR y ejecución de CI en runners estándar gratuitos, verificar que no haya cobros de almacenamiento. Solo entonces se puede cerrar evidencia de Fase 4 y avanzar, con pruebas en Android a completar en entorno autorizado (no instalar IDE/SDK en PC). Si APK no dispone backend HTTPS autorizado, puede comprobar apertura y estado de conexión pendiente, no certificar health remoto.

Gitleaks 8.30.1 final checkpoint (commit 61382b3 y 3 predecesores) escaneó 4 commits, ~871 KB de historial: exit 0, no leaks found. actionlint posterior al E2E PASS. Evidencia no implica ausencia de secretos/vulnerabilidades en futuras versiones.

## CI alojado: intento 1 (30-12-2026)
PR #1 (commit de cabecera 79f2a98): workflows estándar Ubuntu 24.04. [CI 52663076177](https://github.com/FrandSon/disfraces-atelier/actions/runs/52663076177): frontend, postgres-sql, backend (incl. integración E2E/axe), y security concluyeron éxito. Construcción Docker concluyó antes del escaneo; Trivy rechazó la imagen Debian 12.15 con 87 HIGH y 2 CRITICAL del SO. Se mantiene gate bloqueante, sin excepciones. [Android 52663076160](https://github.com/FrandSon/disfraces-atelier/actions/runs/52663076160): JDK/Node correctos; el runner no tenía sdkmanager en PATH. Se prepara instalación explícita del SDK con acción fijada por SHA. No hubo APK ni despliegue. Retención 1 día y subida de artefactos desactivada por defecto mientras no se conozca cuota de almacenamiento de la cuenta. F4 no cerrada.

## CI alojado: intento 2 (30-12-2026) — PASS de los jobs
PR #1 cabecera cd1e9563ea87e04881c969c2320bb82ef706a5a8. [Atelier CI #2](https://github.com/FrandSon/disfraces-atelier/actions/runs/52663657382): los cinco jobs success, incluidos Docker build, Trivy estricto (sin hallazgos HIGH/CRITICAL reportados; exit 0 sin bypass) y arranque Compose real (db/app Healthy; health JSON y estáticos, recursos de laboratorio eliminados). [Android #2](https://github.com/FrandSon/disfraces-atelier/actions/runs/52663657334): BUILD SUCCESSFUL (1m6s), APK debug existe, apksigner verifica v2 y checksum calculado. Límite 50 MiB aprobado. No se publicó el artefacto (cuota de cuenta no confirmada); la descarga e instalación física/health móvil están pendientes, no confundir con compilación aprobada. No se despliega ni fusiona. Se puede avanzar en backend local sin depender de dispositivo ni almacenamiento remoto, conservando esos pendientes de la entrega híbrida.
