# B16: Fase 8 · Promoción y piloto autorizado

**Qué construir:** Estudiante revisa candidato y, si lo autoriza de forma explícita, demuestra servicio HTTPS con datos ficticios y rollback.

**Bloqueado por:** B14,B15.

**Trazabilidad:** RDS-05/06,RNF-01,RS-11/12,V36 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Confirmar aprobación manual, coste y secretos separados antes de migraciones/despliegue.
- [ ] Sin auto-deploy no autorizado, gates verdes, validar TLS/health por uso normal, registrar configuración y plan rollback.
- [ ] Si no hay autorización o cuota, dejar candidato/entorno local y no publicar.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
