# Atelier — arquitectura de referencia (fase 2)

## Contexto
Usuario interno (Empleado o Administrador), un local en America/Guayaquil. Cliente externo no accede a cuentas. Pruebas y demostración con datos sintéticos; objetivo $0. El cliente es no confiable. La fuente de decisiones es SRS 3.2 secciones 1–7; apéndice histórico preserva 51 requisitos y revisiones RF-12/13.

```mermaid
flowchart LR
    E[Empleado] --> W[Web PWA]
    A[Administrador] --> W
    E --> N[APK Capacitor]
    A --> N
    W -->|HTTPS mismo origen, cookie y CSRF| API[FastAPI]
    N -->|HTTPS, bridge nativo bearer opaco| API
    API -->|TLS verificado, app_runtime| DB[(PostgreSQL)]
    API -->|insert sin PII| LOG[(Audit)]
    DB --- LOG
    DEV[Estudiante + revisor] --> GIT[GitHub rama de trabajo / PR]
    GIT --> CI[CI sin secretos productivos]
    CI --> ART[Artefactos web / APK debug / SBOM]
    DEV -->|autorización explícita| REL[Entorno de despliegue protegido]
    REL -->|migraciones| DB
    DB -->|backup cifrado autorizado| BK[Destino privado]
```

## Interfaces & seams
| Module | Interface (operaciones) | Invariantes | Seam y verificación |
|---|---|---|---|
| Sesión y acceso | identificar, autenticar, revocar, reautenticar, recuperar | usuario activo, autorización fail-closed, transporte separado | HTTP /auth, DB real para expiración y permisos |
| Catálogo y agenda | crear modelo/unidad, buscar, consultar disponibilidad, actualizar disposición | SKU único, unidad vs modelo, estado vs rango | HTTP /models,/units, SQL exclusión |
| Alquiler | cotizar, confirmar, entregar, prorrogar, cancelar/reasignar | transacción, versión, tarifa pactada, componentes correctos, idempotencia | HTTP /quotes,/tickets; dos conexiones PostgreSQL |
| Devolución y liquidación | recibir, inspeccionar, liquidar, compensar | custodia, movimientos no destructivos, garantías limitadas | HTTP /tickets/.../return,/returns,...,/payments |
| Auditoría y dashboard | anexar evento, consultar proyección, indicadores | actor, recurso, resultado, mínimo detalle, solo Admin | HTTP /dashboard,/audit y SQL grants |
| Infraestructura | compilar, verificar, respaldar, desplegar autorizado | CI reproducible, no secretos en PR, no deploy autónomo | CI y restauración controlada |

API/SQL son contratos de diseño, no aplicación implementada. Ningún cliente decide totales o permisos. Los límites de confianza y STRIDE están en docs/security/stride.md; esquema/roles y rutas exactas en docs/db/model.md, sql/ y docs/api/openapi.yaml. Trazabilidad y evidencia en docs/traceability.md, docs/quality/. Deep modules: encapsular reglas detrás de operaciones de negocio para evitar duplicar cálculo o autorización en controladores web/móvil. La implementación concreta y pruebas por seam se planifican en fases 4–7.

## Reglas de error transversal
Fallos de autenticación uniformes; 403 por rol, 404 por objeto fuera del ámbito, 409 conflicto de versión/concurrencia/clave, 422 campos, 413 límite de cuerpo, 429 tasa, 500/503 genéricos. Conservación accesible de formulario y recuperación segura. Correlación con request_id; no retornar SQL, stack, tokens, PII innecesaria. API no cacheada; sin persistencia local de PII.
