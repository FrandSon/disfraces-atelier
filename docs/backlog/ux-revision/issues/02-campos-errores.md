# 02: Errores exactos y validación contextual

**Qué construir:** Errores exactos y validación contextual para los usuarios de Atelier.

**Bloqueado por:** None.

**Trazabilidad:** UX-03, UX-08, UX-26.

**Estado:** Implementación y evidencia local; gate CI y aceptación RC3 pendientes (ticket local; no issue remoto).

## Aceptación
- [x] Solo la fila inválida recibe aria-invalid y texto accionable; foco al error y valores válidos conservados; 120/121 y teléfono correcto/incorrecto; corrección después del blur y sin petición por tecla.
- [x] Evidencia red/green y regresión, sin credenciales ni PII ni cambios no autorizados.

**Evidencia y pendientes:** [CAPA RC3](../../../quality/ux-rc3.md). Las comprobaciones locales no equivalen a CI nativo ni aceptación.
