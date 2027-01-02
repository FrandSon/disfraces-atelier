# B12: Fase 6 · Web instalable y recuperación offline

**Qué construir:** Personal ejecuta procesos completos en navegador y PWA compatible, mutación offline bloqueada y datos eliminados al terminar sesión.

**Bloqueado por:** B04,B06,B08,B10,B11.

**Trazabilidad:** RF-11,RNF-04,RS-09/16,RACC-01–07,T08/T10/T11 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Servicio worker solo estáticos versionados, nunca API; revisar caché, navegación y no exponer cuenta anterior.
- [ ] Estados offline y recuperación idempotente; teclado/reflow, pruebas web.
- [ ] Validar PWA instalada donde compatible y navegador normal donde no; reportar versiones.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
