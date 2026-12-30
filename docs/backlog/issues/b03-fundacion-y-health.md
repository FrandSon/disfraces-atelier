# B03: Fase 4 · Fundación y demostración health

**Qué construir:** El estudiante ejecuta aplicación mínima web/Android que consulta health en entorno autorizado y comprende su pipeline reproducible.

**Bloqueado por:** B02.

**Trazabilidad:** RDS-01–06, RNF-01/03, RS-08/11/12/13, T09 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Compose privado, PostgreSQL real, migración desde cero, build Docker no-root y health correcto/fallo controlado.
- [ ] CI tests/gates, mínimos permisos, SHA de acciones, TS estricto y jsx-a11y desde primer commit; no secretos ni publicación/despliegue no autorizados.
- [ ] Matriz de versiones Android y runner con APK debug firmado/suma cuando disponible (T09); si no hay ejecución, reportar pipeline pendiente.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
