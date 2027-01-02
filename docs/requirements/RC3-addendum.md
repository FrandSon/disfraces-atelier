# Adenda técnica de aceptación RC3
La SRS 3.2 permanece como baseline. Esta adenda registra refinamientos de CAPA aprobados en estrategia, sin crear perfiles de negocio ni reemplazar requisitos.

| SRS | Refinamiento | Evidencia / gate |
|---|---|---|
| RF-04/05/06/13, RNF-02 | Selección de inventario transporta rango; conflicto requiere alternativas compatibles y nueva cotización. Inspección/disposición y decisión de cargo explícitas; ninguna modificación monetaria en cliente. | Tests Tickets, Returns, HTTP/PG, T11, navegador. |
| RF-05, RNF-02, RS-14 | Idempotencia alta de cliente opcional compatible con clientes anteriores; misma intención devuelve UUID; distinta carga 409. | OpenAPI, HTTP/PG, bridge nativo y pruebas cliente. |
| RF-10, RS-01/02/05, RACC-05 | Prueba contraseña 403 proof_failed conservando sesión; 401 inválida sigue fail-closed; 422 password_policy en contexto autorizado. Mensajes neutros anónimos, mostrar/ocultar y validación contextual. | TestAuth, App, E2E admin, CI. |
| RF-08, RS-05/14, RDS-04 | Proyección agregada mínima, ventana visible 31 días, cursor auditado firmado con corte, sin PII ni cambio de detalle append-only. | SQL 0005/ACL, test_audit_observability, DashboardUX, restore/contrato. |
| RF-11, RNF-04 | Se conserva un solo frontend React/Capacitor. Empaquetado PWA con generador Vite propio, no dependencia vite-plugin-pwa: mismo objetivo manifest/caché estática controlada, pruebas de instalación pendientes donde soporte. | ADR 0004, build, PWA/logout/offline (E2E); revisión de desviación por responsable y pruebas de instalación PC. |
| RACC-01–07, RCAL-01/04 | Errores vinculados al campo, foco, confirmación, borradores en memoria, tokens CSS, SKU y colores existentes; compatibilidad AT requiere retest físico. | CAPA RC3 y gates. |

La aprobación técnica de mejoras no equivale a permiso de deploy/release, aceptación docente, WCAG completa, seguridad exhaustiva ni validación de datos reales. Ver ADR 0006 y [CAPA RC3](../quality/ux-rc3.md).
