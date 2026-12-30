# CI DevSecOps y APK · Fase 4

**Estado:** preparación local de workflows. No se ha ejecutado ningún workflow en GitHub Actions, publicado una rama, cambiado permisos, protegido `main`, configurado secretos ni desplegado. La autorización del propietario sigue siendo necesaria para las acciones remotas. Entorno gratuito objetivo, no cuota confirmada. Los artefactos y logs de un repositorio público pueden ser públicos; solo datos de prueba sintéticos, nunca PII ni secretos.

## Gates

| Check | Evidencia necesaria | Requisito | Estado |
|---|---|---|---|
| `frontend` | npm ci, ESLint, Vitest, TypeScript/Vite build, npm audit (HIGH/CRITICAL), SBOM CycloneDX | RACC-07, RDS-03/04 | Configurado; ejecución CI NE |
| `postgres-sql` | PostgreSQL 16 real; 00/01/02 roles, esquema y permisos; 03 DB01–06/08 y 04 DB07 concurrencia con dos conexiones | RDS-04, RS-08/14, T01/T02 | Configurado; ejecución CI NE (SQL de F2 local PASS) |
| `backend` | PostgreSQL 16 real y esquema nuevo; pytest; contratos/diseño; pip-audit estricto; CycloneDX | RDS-03/04, RS-07 | Configurado; ejecución CI NE |
| `security` | Gitleaks historial completo con redacción; Semgrep reglas locales ERROR; fallo si hallazgos o herramienta falla | RDS-02/03, RS-08/09/16 | Configurado; ejecución CI NE |
| `container` | docker build; verificar usuario no root; Trivy configuración Dockerfile + CVEs HIGH/CRITICAL imagen; SBOM CycloneDX | RDS-03/04, RNF-01 | Configurado; ejecución CI NE |
| `debug-apk` | JDK 21, plataforma SDK 36/build-tools 36.0.0, Gradle Wrapper + SHA256, npm ci/test/build, sync, assembleDebug, verificación apksigner y SHA256 APK | RF-11, RDS-04, RS-16, T09 | Configurado; no compilado en CI, ninguna evidencia de dispositivo |

Los workflows `.github/workflows/ci.yml` y `.github/workflows/android.yml` se activan por una PR ordinaria o manualmente (CI además en push a main si dicho push ocurre). No usan `pull_request_target` ni `workflow_run` privilegiado, ni secretos del ambiente productivo y no publican imágenes, paquetes o releases. `contents: read`, checkout con `persist-credentials: false`; no se solicita permiso de escritura para bot ni artefactos externos. Trabajo aislado por ref/cancelación de ejecución obsoleta, límites de tiempo. El origen API Android solo usa variable de repositorio pública/no secreta `ATELIER_API_ORIGIN` si la configura el propietario para un origen HTTPS autorizado; en blanco el build de diagnóstico no demuestra conectividad.

### PostgreSQL en CI
Cada uno de los dos jobs recibe su **propia** instancia service PostgreSQL efímera y DB llamada `atelier_lab`, con puerto expuesto únicamente al loopback del runner (`127.0.0.1:54391`), healthcheck y auth `trust` exclusivamente para pruebas sintéticas. Se crean `migraciones`/ `app_runtime` dentro de cada instancia. SQL script 03 y concurrencia 04 se ejecutan con conexión real `app_runtime`, sin asumir privilegios de superusuario. El job backend exige `ATELIER_REQUIRE_PG_TEST=1` para que omitir PostgreSQL no produzca un falso verde y prueba `ATELIER_TEST_DATABASE_URL` y `DATABASE_URL` apuntando solamente al servicio desechable. No sustituir con mocks/SQLite para la prueba de DB; no usar usuarios de Neon ni asumir que las reglas del proveedor sean iguales. Jamás reutilizar `trust` en producción o red compartida.

### Controles de suministro
Se verificaron los SHA completos mediante `git ls-remote` de tags oficiales:

| Acción | Versión | SHA |
|---|---|---|
| actions/checkout | v7.0.1 | `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| actions/setup-node | v7.2.0 | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` |
| actions/setup-python | v7.1.0 | `6d4fd22b20465ccc0f7354476588e8df7c9ca0e0` |
| actions/setup-java | v6.3.0 | `d1374f8ac74474200d16ef8ecee22c7ae7a51880` |
| actions/upload-artifact | v7.0.2 | `cf430e030ddbb5b0abf93d22962f4752f3646cd9` |

Ejemplo de reverificación: `git ls-remote https://github.com/actions/checkout.git refs/tags/v7.0.1`. También se verificó Python `3.12.16` para Ubuntu 24.04 x64 en [manifest oficial del runner](https://github.com/actions/python-versions/blob/main/versions-manifest.json); Node `24.24.0` en [índice oficial de releases](https://nodejs.org/dist/index.json). PostgreSQL `postgres:16-bookworm@sha256:13549a9e842d6c688c77087e518976f54fa998fb961eeb642e9f86ff0af27caa`, índice OCI oficial de Docker Hub consultado el 30-12-2026 UTC. Se fija este digest reproducible, no se da por seguro para siempre: revisión de parches/Dependabot.

Gitleaks CLI `8.30.1` y Trivy CLI `0.77.0` descargados de releases oficiales, comprobación SHA256 antes de extraer/ejecutar (valores en los workflows, contrastados con checksums publicados por cada release):
- [Gitleaks checksums](https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_checksums.txt)
- [Trivy checksums](https://github.com/aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_checksums.txt)

Versiones de herramientas Python comprobadas en el índice PyPI: Semgrep `1.190.0`, pip-audit `2.10.1`, cyclonedx-bom `9.0.2`. Son herramientas de CI, no dependencias del runtime. Para elevar la reproducibilidad de herramientas, generar sus locks transitivos y hashes antes de release. `.semgrep.yml` ofrece reglas locales transparentes para evaluación dinámica, shell, interpolación SQL, inyección DOM y almacenamiento web. Es una primera cobertura, no reemplaza ASVS completo, revisión humana ni pruebas; ampliar ruleset con una revisión de riesgo y reglas versionadas verificadas. `--metrics off` y `--disable-version-check` impiden la telemetría y el aviso externo de versiones; no se usa `semgrep ci` conectado a cuenta de terceros. No subir informes de secretos; sólo log redactado. Los artefactos SBOM / APK se retienen 1 día y no son releases.

Dependabot preparado en `.github/dependabot.yml`: npm, pip, GitHub Actions, Docker, Gradle. **No habilitado ni comprobado remotamente**; cuando se autorice la integración se revisarán los PR, modificaciones de SHA y alertas. Los avisos y escaneos de CVE cambian con la fecha, no se equiparan a una certificación. npm y Trivy bloquean HIGH/CRITICAL; pip-audit falla por vulnerabilidades detectadas sin umbral de severidad fiable, criterio conservador. Si un scanner no puede obtener su base de avisos, el job falla; no hay bypass automático.

### Android
Capacitor 8.7.2, proyecto nativo versionado bajo `frontend/android`, AGP 8.13.0, distribución Gradle 8.14.3-all con checksum oficial `ed1a8d686605fd7c23bdf62c7fc7add1c5b23b2bbc3721e661934ef4a4911d7c`. Java 21 Temurin, SDK compile/target 36 y mínimo 26. El wrapper JAR se comparó localmente con [hash oficial](https://services.gradle.org/distributions/gradle-8.14.3-wrapper.jar.sha256): `7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172`. El workflow vuelve a validar el wrapper antes de ejecutarlo, y Gradle verifica el hash de la distribución. SDK instalado en runner, no en equipo del estudiante; si falta aceptación de licencias estándar del runner, falla y se revisa sin simular compilación. No se requiere Android Studio. El APK esperado aparece como `atelier-debug.apk` con su SHA-256 y commit en `commit.txt`; firma **debug**, no producción ni clave compartida. Aún no existe APK de CI ni se verificó apertura, uso de red o TalkBack en dispositivo. Próximos T09/T10/T12: obtener artefacto, comprobar instalación física y registrar evidencia. Prohibido firmar release o publicar sin autorización.

## Validación local
`actionlint 1.7.12` descargado de release oficial y verificado por SHA256 publicado. Ejecutar:
```bash
actionlint .github/workflows/ci.yml .github/workflows/android.yml
```
**Resultado observado:** exit 0, sin errores. PyYAML parseó ambos workflows, Dependabot y reglas Semgrep. Revisión de permisos/triggers: `contents: read`, `pull_request` presente, `pull_request_target` ausente. Gitleaks CLI 8.30.1 se ejecutó localmente contra 3 commits existentes: exit 0, no leaks found (no cubre los cambios aún sin commit). No demuestra ejecución de jobs, compatibilidad de servicios en GitHub, disponibilidad de SDK, toolchain ni verificación de Android.
Para validar Semgrep localmente tras instalación:
```bash
semgrep scan --config .semgrep.yml --metrics off --disable-version-check --strict --error backend/app frontend/src
```

## Integración y despliegue, todavía sin autorización
1. Revisar cambios locales y cuota GitHub Actions/almacenamiento efectiva del repositorio; no se confirmó acceso/cuota, no activar servicios de pago.
2. Autorizar explícitamente publicación de una rama, nunca push directo a main. Abrir PR y observar todos checks; ajustar antes de merge.
3. En otra acción autorizada configurar protección real de main, requerir PR, aprobación y gates CI (RDS-05). Los YAML no imponen esas protecciones.
4. Si no hay vulnerabilidades HIGH/CRITICAL ni fallos, aprobar integración (no autoriza automáticamente despliegue).
5. Despliegue futuro debe tener un gate manual independiente, entorno protegido, rollback, credenciales separadas y datos ficticios. No se ha implementado ni activado un workflow de deploy que pueda ejecutar operaciones remotas; F8 exige autorización explícita y evidencia de ambiente.
6. Actualizar HANDOFF/evidencias (SHA, versión, resultado, ruta de artifact y riesgo residual) al ejecutar checks. El estado de producto y las pruebas completas se conservan NE.

## Evidencia adicional de integración local
- Semgrep 1.190.0: 6 reglas locales, 9 archivos de app, salida 0 y sin hallazgos. Cobertura limitada; no ASVS completo.
- Backend/React/Pg real: Playwright + axe-core, 2 pruebas (320 y 1280) contra HTTP loopback y PostgreSQL desechable, éxito. Confirma solo vista health y ausencia de violaciones serias/críticas detectadas automáticamente para esa vista, no conformidad WCAG. CI backend ahora incluye este test; el workflow modificado pasa actionlint local y requiere ejecución real en GitHub.
- npm audit final: 0 hallazgos reportados, sin equiparar a seguridad general.

Presupuesto: runners estándar públicos, sin caché externa; retención de artefactos 1 día. Carga de artefactos desactivada por defecto hasta verificar cuota de almacenamiento de la cuenta y establecer ATELIER_ARTIFACTS_OK=true. Los jobs siguen construyendo y verificando el APK; el resumen contiene SHA-256 de la compilación y commit. Límite APK 50 MiB. No activar almacenamiento facturable.
