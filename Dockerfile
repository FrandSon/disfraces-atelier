# syntax=docker/dockerfile:1
# Web + API same-origin. No production variables/secrets during build.
FROM node:24.24.0-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS frontend-build
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# El build de producción no importa fixtures backend de las pruebas.
# CI sigue ejecutando npm run build (typecheck completo) y npm test.
RUN npx --no-install tsc --noEmit --project tsconfig.build.json && npx --no-install vite build

# Remediación RDS-03: Alpine 3.25 oficial, Python 3.12.16, digest OCI verificado.
# Las ruedas CP312 musllinux de requirements.txt se verificaron sin compilador.
FROM python:3.12-alpine3.25@sha256:3ed2b2d6f92e4b4fce1ae0ea0e6759f05799626387ec288962e947565ab7d3dc AS python-base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    APP_WEB_DIR=/app/web
WORKDIR /app
COPY backend/requirements.txt ./requirements.txt
# Trivy sobre el digest base detectó dos CVE HIGH en cuatro paquetes.
# Parches exactos del repositorio estable oficial v3.25; apk verifica firmas.
# Mirror oficial adicional de la misma rama estable para índices CDN desfasados.
RUN apk add --no-cache --repository https://dl-3.alpinelinux.org/alpine/v3.25/main \
      busybox=1.38.0-r13 \
      busybox-binsh=1.38.0-r13 \
      ssl_client=1.38.0-r13 \
      sqlite-libs=3.54.1-r2
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt \
    && addgroup -S -g 10001 atelier \
    && adduser -S -D -H -u 10001 -G atelier atelier
# Herramientas de migración independientes: no se copian a la imagen runtime.
FROM python-base AS migration-tools
WORKDIR /migration/backend
COPY backend/requirements-migrations.txt ./requirements-migrations.txt
RUN pip install --no-cache-dir --only-binary=:all: -r requirements-migrations.txt
COPY --chown=10001:10001 backend/alembic.ini ./alembic.ini
COPY --chown=10001:10001 backend/migrations/ ./migrations/
COPY --chown=10001:10001 sql/01_schema.sql sql/02_grants.sql /migration/sql/
COPY --chown=10001:10001 backend/app/ ./app/
USER 10001:10001
HEALTHCHECK NONE
CMD ["python", "-m", "alembic", "upgrade", "head"]

# La última etapa siempre es app runtime: no herramientas ni SQL de migración.
FROM python-base AS runtime
COPY --chown=10001:10001 backend/app/ ./app/
COPY --chown=10001:10001 --from=frontend-build /build/frontend/dist/ ./web/
USER 10001:10001
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["python", "-c", "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.getenv('PORT','8000')+'/api/v1/health', timeout=3).close()"]
# Render puede configurar PORT, sin necesidad de cambiar el paquete.
# Solo valores numéricos se aceptan por el parser de uvicorn; no usamos eval.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
