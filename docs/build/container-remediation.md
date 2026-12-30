# CAPA técnica — imagen runtime y RDS-03 (PR #1)

**Estado: corrección candidata, gate pendiente de retest del artefacto final.**

## No conformidad y causa

El build Docker anterior de F4 pasó en CI, pero el escaneo Trivy de la imagen final produjo 89 hallazgos HIGH/CRITICAL, incluidos `libsqlite3-0` (CVE-2025-7458) y `zlib1g` (CVE-2023-45853) en el runtime Debian 12 / Python slim fijado. Varios hallazgos carecían de parche aplicable en esa imagen. La imagen fue rechazada por el pipeline; no autorizó publicación de una versión ni despliegue. Dependencias del sistema de la distribución base son parte de la cadena de suministro aunque no figuren en `requirements.txt`. La revisión de imágenes base debe ocurrir antes de su integración y repetirse con cada cambio.

## Corrección propuesta

Cambiar **sólo** la etapa runtime a la imagen oficial `python:3.12-alpine3.25@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc`, manteniendo la etapa Node, Python 3.12.16, dependencias fijadas, UID/GID 10001, health, puerto, read-only y políticas de red. Alpine 3.25 estable fue publicado el 03-12-2026 y su soporte se anuncia hasta 01-11-2028 ([ciclo oficial de Alpine](https://alpinelinux.org/releases/), consultado 30-12-2026). La imagen comprimida linux/amd64 ocupa ~18 MB (capas OCI), frente a ~43 MB de `3.12-slim-trixie` candidato. Menor superficie de paquetes no constituye prueba de ausencia de CVE.

- OCI index digest exacto confirmado en Docker Registry `registry-1.docker.io/v2/library/python/manifests/3.12-alpine3.25`, manifiesto linux/amd64 SHA `8c37df459620ab644e3142a181e01740087b8ad1b0fe52b82529949098fb8e10`, configuración `PYTHON_VERSION=3.12.16`. Alternativa oficial Debian 13: `python:3.12-slim-trixie@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76`, misma versión Python; reconsiderar si pruebas funcionales o futuras actualizaciones de dependencias muestran incompatibilidad musl.
- Escaneo adicional **real de la imagen base**, con Trivy 0.77.0 (SHA del binario comprimido verificado según CI) y misma regla HIGH/CRITICAL sin ignorar: retornó código 1, OS Alpine 3.25.1, 38 paquetes de sistema inspeccionados, cuatro hallazgos HIGH. No aceptar la base sin actualizar los paquetes siguientes:

  | CVE | Paquete | Detectado | Corrección mínima Trivy | Pin oficial v3.25 main comprobado |
  |---|---|---|---|---|
  | CVE-2026-124747 | busybox, busybox-binsh, ssl_client (tres hallazgos) | 1.38.0-r9 | 1.38.0-r12 | 1.38.0-r13 cada uno |
  | CVE-2026-119586 | sqlite-libs | 3.54.1-r0 | 3.54.1-r1 | 3.54.1-r1 |

  El índice `https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/APKINDEX.tar.gz` publicado por Alpine contiene las versiones exactas anteriores (30-12-2026 UTC). Se fijan únicamente estos cuatro paquetes mediante `apk add --no-cache paquete=versión` usando repositorios estables y verificación de firmas normal de apk (no `--allow-untrusted`, no repos externos ni actualización indiscriminada). Si el repositorio estable retira una versión fijada al reemplazarla por un parche más reciente, el build deberá fallar; revisar índice, cambiar pin y repetir las pruebas. Este resultado no acredita que la imagen construida esté libre de HIGH/CRITICAL.
- Alpine usa musl, no glibc. Para no instalar compiladores ni ampliar superficie de runtime, obligar `pip install --only-binary=:all:` y comprobar disponibilidad de ruedas para CPython 3.12 linux/amd64 con Python/pip actuales del entorno, antes del build.
- Usar `addgroup`/`adduser` del runtime Alpine en lugar de herramientas Debian; mantener `USER 10001:10001`. Los cuatro paquetes sólo actualizan versiones ya presentes; no instalar paquetes auxiliares ni retirar dependencias a ciegas. Node permanece en etapa de construcción, no se copia su sistema operativo en runtime.
- No se modificó el workflow: Trivy `--severity HIGH,CRITICAL --exit-code 1` incluyendo CVE sin corrección, ni filtros, listas de exclusión o bypass. El SBOM se sigue generando para imagen final.

## Evidencia disponible y retest obligatorio

| Prueba | Estado | Evidencia |
|---|---|---|
| Registry oficial / digest de índice y config CPython | PASS | Identidad OCI verificada arriba |
| Disponibilidad de ruedas nativas y puras de todo `requirements.txt` | PASS | `pip download` código 0: 17 wheels; greenlet, psycopg-binary, pydantic-core y SQLAlchemy `musllinux_1_1/1_2_x86_64`; las demás `py3-none-any` |
| Trivy base OCI directo (sin Docker) | FAIL esperado | Alpine 3.25.1: 4 HIGH / 2 CVE, arriba; salida 1. Confirmados parches exactos en índice main v3.25. |
| Mantener UID/GID no-root, health y gate Trivy | PASS estático | Revisión de diff Dockerfile; no cambios en Compose ni workflows en esta corrección |
| Importar/iniciar aplicación y comprobar `/api/v1/health` bajo Alpine musl | Pendiente | Ejecutar imagen final real en CI; la rueda disponible no acredita que la biblioteca cargue/SSL funcione |
| Trivy de imagen final, config y SBOM | Pendiente | CI existente debe pasar HIGH/CRITICAL con base actual de vulnerabilidades. Conservar salida e identificar commit/digest |

Comando que verificó las 17 dependencias fijadas usando sólo ruedas, sin instalar en sistema:

```bash
python -m pip download --dest /tmp/atelier-musl-wheels --only-binary=:all: \
  --platform musllinux_1_2_x86_64 --platform musllinux_1_1_x86_64 \
  --python-version 3.12 --implementation cp --abi cp312 \
  --no-cache-dir -r backend/requirements.txt
```

Reproducción del escaneo adicional base (no incluye app ni sus dependencias, no sustituye el gate final):

```bash
trivy image --image-src remote --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
 python:3.12-alpine3.25@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc
```

**Cierre CAPA:** sólo tras build e integración real de la imagen final, verificación del UID, importación y salud HTTP/DB, y escaneo Trivy sin hallazgo HIGH/CRITICAL. La corrección no autoriza merge ni despliegue. Si aparecen CVE en Alpine, analizar el paquete/versión y parche oficialmente soportado, actualizar digest o reconsiderar una base oficial mínima soportada; no ocultar, reducir severidad ni omitir CVE no corregidas para aparentar aprobación. Responsable: ingeniería/DevSecOps; revisión humana previa a cualquier entrega.

## RC3: rotación de paquete estable (30-12-2026)
Run 52841050905, job container 163574516208: falló al resolver sqlite-libs=3.54.1-r1; el índice alcanzado por el runner devolvió r0 (no volver a versión vulnerable). Comprobación directa de los índices oficiales v3.25 main x86_64 de dl-cdn, dl-3 y dl-4 reporta sqlite-libs **3.54.1-r2** y los tres paquetes busybox 1.38.0-r13. Se descargó el .apk r2 desde los tres mirrors oficiales, los tres coincidieron SHA-256 81474c3a0f78efab97c95c3043e6fe6db4248fc5d4fac37a98c57603731b112d (892.017 bytes). Fuentes: [índice oficial Alpine](https://dl-cdn.alpinelinux.org/alpine/v3.25/main/x86_64/APKINDEX.tar.gz), [mirror oficial alterno](https://dl-3.alpinelinux.org/alpine/v3.25/main/x86_64/APKINDEX.tar.gz). Se actualiza pin a r2 y se añade mirror oficial de igual branch/arquitectura como fallback; apk sigue exigiendo firma, Trivy sin exclusiones. No se afirma gate aprobado hasta nueva ejecución.
