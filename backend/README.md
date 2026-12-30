# Backend · fundación de Fase 4

Este módulo FastAPI es una fundación mínima: `GET /api/v1/health` y servicio de archivos del build web. **No implementa autenticación, permisos funcionales, alquileres ni los demás métodos de OpenAPI.** Esos métodos se desarrollan con TDD en las fases 5–7. El contrato de diseño de Fase 2 permanece separado.

## Configuración

| Variable | Propósito |
|---|---|
| `DATABASE_URL` | PostgreSQL del laboratorio dedicado o servicio autorizado; admite `postgresql://` y `postgresql+psycopg://`. Inyectar desde entorno, nunca escribir secretos en código o logs. |
| `APP_WEB_DIR` | Directorio confiable e inmutable del build web, p. ej. `/app/web` en contenedor o `frontend/dist` en entorno local. Si no existe, la API health sigue disponible y la web devuelve 404. |
| `APP_ENV` | `local` (predeterminado) o `test` para laboratorio privado; otros valores, incluido `production`, exigen `sslmode=verify-full` en la URI PostgreSQL. Validar CA/trust store y terminación TLS reales antes de desplegar. |
| `ATELIER_TEST_DATABASE_URL` | Solo suite de pruebas, exige host loopback y BD `atelier_*` desechable. No usar base real de ninguna persona. |
| `ATELIER_REQUIRE_PG_TEST` | Establecer `1` para que CI falle si no se configuró PostgreSQL real de prueba. |

Python 3.12; requisitos runtime y dev fijados a versiones directas/transitivas resueltas en ambiente limpio. En un entorno de laboratorio:

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements-dev.txt
python -m pip check

# Proveer DATABASE_URL mediante configuración local/gestor; nunca pegar un secreto.
PYTHONPATH=backend APP_WEB_DIR=frontend/dist python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
curl -i http://127.0.0.1:8000/api/v1/health

# Después de iniciar PostgreSQL aislado y configurar ATELIER_TEST_DATABASE_URL:
ATELIER_REQUIRE_PG_TEST=1 PYTHONPATH=backend python -m pytest backend/tests -q
```

## Controles y alcance

- Health ejecuta `SELECT 1` a través de SQLAlchemy asíncrono con psycopg; no se acepta SQLite. Tiempo máximo de conexión 2 s, statement timeout 1 s, plazo global 3 s y dos conexiones de comprobación concurrentes. Sin DB válida/alcanzable, responde 503 con formato de error controlado, no simula disponibilidad.
- `X-Request-ID` UUIDv4 generado en servidor (no se confía en cabecera entrante) y `Cache-Control: no-store`. Errores HTTP manejados sin detalles de URI, SQL o trazas; la señal de fallo interna consta de código de evento y request_id. El límite de payload, RBAC, CSRF y rate limiting de negocio quedan para fase 5. El health público limita sus conexiones concurrentes.
- CSP sin unsafe-inline/eval, nosniff, DENY, Referrer-Policy y Permissions-Policy restrictivos. HSTS solo cuando la petición se identifica como HTTPS. El proxy de producción deberá configurarse/verificarse como confianza explícita, sin confiar en cabeceras reenviadas de cualquier cliente. No se activa CORS.
- Archivos estáticos limitados a extensiones de build, bajo raíz resuelta: rechaza rutas ocultas, escapes y symlinks fuera de raíz. Fallback a index.html únicamente en navegación HTML sin extensión; `/api` y subrutas jamás usan fallback. Directorio de build confiable no modificable por clientes; sin source maps ni configuración privada. CSP y no-store también en web. No se expone documentación dinámica de FastAPI.
- No se realiza despliegue ni contacta bases externas. La configuración de SSL y el modelo de permisos de PostgreSQL en producción deberán comprobarse en fase 8.

## Evidencia ejecutada en el equipo cloud

Python 3.12.16. PostgreSQL **16.2 real**, instancia temporal dedicada en loopback, rol sintético `app_runtime` sin privilegios de administrador; se detuvo y eliminó el clúster de prueba al terminar. No cadenas de producción.

| ID | Prueba observable | Estado |
|---|---|---|
| F4-HTTP-01 | TDD rojo: health sin configuración recibió 200 cuando debía ser 503. Verde: devuelve 503, error cerrado, mensaje genérico, UUIDv4 correlacionado y no-store. | PASS |
| F4-HTTP-02 | Configuración inválida/no PostgreSQL, puerto local cerrado, URI sintética: indisponibilidad sin detalle filtrado. | PASS |
| F4-HTTP-03 | Socket local acepta TCP sin responder a protocolo: respuesta 503 dentro del umbral de 4,5 s (plazo configurado 3 s). | PASS |
| F4-HTTP-04 | Configuración de producción sslmode=require no verifica host: se niega a conectar y responde 503. | PASS |
| F4-HTTP-05 | PostgreSQL de laboratorio real, dos GET; ambos retornan 200 `{"status":"ok"}`, UUIDv4 distintos y no-store. | PASS |
| F4-HTTP-06 | Raíz, asset JS y fallback navegación HTML; 404 si no existe build; API nunca devuelve HTML ni archivo bajo api. Rojo antes de implementar estáticos, verde al corregir. | PASS |
| F4-HTTP-07 | Rutas ocultas/traversal, symlink fuera de raíz, asset faltante y método incorrecto de health; rechazo seguro, formato 405 controlado. | PASS |
| F4-HTTP-08 | CSP, HSTS en HTTPS (no en HTTP), nosniff, XFO, Referrer-Policy y Permissions-Policy; CORS no abierto. | PASS |

Último resultado real: **11 passed in 3.21s**, `pip check`: No broken requirements found; compilación Python (`compileall`): éxito. Si no hay BD de prueba y no se exige gate, el test real se marca skipped (no se cuenta como aprobado). Estas pruebas usan seam HTTP ASGI y PostgreSQL real, no mocks de SQL. No acreditan aún pruebas de seguridad de la aplicación completa, carga, APK, contenedor o producción.
