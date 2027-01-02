# 04: Prueba de contraseña distinta de sesión inválida

**Qué construir:** Prueba de contraseña distinta de sesión inválida para los usuarios de Atelier.

**Bloqueado por:** None.

**Trazabilidad:** UX-06, UX-09, UX-10, UX-11, UX-12, UX-13, UX-19, UX-27.

**Estado:** Implementación y evidencia local; gate CI y aceptación RC3 pendientes (ticket local; no issue remoto).

## Aceptación
- [x] 403 prueba fallida mantiene sesión/draft y no emite token; 401 inválida purga. Toggle accesible, reglas, busy y reauth claro; código purgado al salir, cuenta propia no ofrece acciones prohibidas, diagnóstico GET tolera frío.
- [x] Evidencia red/green y regresión, sin credenciales ni PII ni cambios no autorizados.

**Evidencia y pendientes:** [CAPA RC3](../../../quality/ux-rc3.md). Las comprobaciones locales no equivalen a CI nativo ni aceptación.
