# B08: Fases 5–6 · Reserva sin doble cobro

**Qué construir:** Empleado cotiza y confirma reserva con cliente, fechas y unidades; si otro usuario reserva simultáneamente, recibe alternativas sin perder datos.

**Bloqueado por:** B06,B07.

**Trazabilidad:** RF-04/05/12,RS-06/07/10,T01/T03/T04/T11 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Cotización no bloquea, confirmación atómica todas unidades, snapshot tarifa, anticipo 0 o una vez, idempotencia.
- [ ] PostgreSQL real dos conexiones; API devuelve conflicto y no cobro parcial; probar cambio cotización y replay.
- [ ] UI accesible permite confirmar y recuperar conflicto, sin pedir importe arbitrario.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
