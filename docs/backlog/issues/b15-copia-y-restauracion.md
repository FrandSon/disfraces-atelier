# B15: Fase 8 · Respaldo y recuperación

**Qué construir:** Estudiante demuestra que puede reconstruir la operación desde copia cifrada sin depender del cliente ni de contraseña publicada.

**Bloqueado por:** B14.

**Trazabilidad:** RDS-07,RNF-02,V37 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Backup pg_dump cifrado en entorno sintético, destino privado autorizado, clave privada separada.
- [ ] Restaurar en PostgreSQL desechable, comprobar permisos y datos; medir RPO≤24h/RTO≤2h.
- [ ] No habilitar cron/proveedor remoto sin autorización y cuota; documentar periodicidad y rollback.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
