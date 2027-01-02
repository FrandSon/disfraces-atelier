# 05: Observabilidad agregada acotada

**Qué construir:** Observabilidad agregada acotada para los usuarios de Atelier.

**Bloqueado por:** None.

**Trazabilidad:** UX-07, UX-14, UX-15, UX-16, UX-18.

**Estado:** Implementación y evidencia local; gate CI y aceptación RC3 pendientes (ticket local; no issue remoto).

## Aceptación
- [x] Contadores de bloqueados y suprimidos con cobertura/retención acotadas; runtime sin acceso directo a tablas, detalle append-only; protección no relajada, resumen sin datos sensibles; UI por etiqueta humana y filtros estables.
- [x] Evidencia red/green y regresión, sin credenciales ni PII ni cambios no autorizados.

**Evidencia y pendientes:** [CAPA RC3](../../../quality/ux-rc3.md). Las comprobaciones locales no equivalen a CI nativo ni aceptación.
