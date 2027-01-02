# Exclusión PostgreSQL y custodia física
**Estado:** decisión de diseño; verificar contra PostgreSQL real.

La agenda se expresa por unidad en un rango de fechas de negocio [salida, devolución+1), inclusivo para el cliente. Un EXCLUDE GiST con btree_gist impide solapamientos de estados activos aun bajo concurrencia. La consulta de disponibilidad previa es orientativa. La emisión bloquea unidades en orden UUID, valida disponibilidad, recalcula cotización y crea asignaciones, pagos y auditoría en una transacción. PostgreSQL rechaza conflictos (SQLSTATE 23P01 → HTTP 409). La creación de múltiples asignaciones es todo o nada.

La custodia física tiene reglas separadas: una renta vencida permanece en custodia aunque el rango pactado haya concluido; no entregar de nuevo. Una devolución libera agenda y marca físicamente pendiente de inspección; finalizar disposición antes de otra entrega. Una unidad puede reservarse para semana próxima si cabe en agenda, sujeto a inspección y disponibilidad para retiro. Un conflicto por mora exige aviso y reasignación auditada. Reasignar no debe borrar historial y solo se permite hacia unidad compatible y disponible.

## Alternativas
- Consultar disponibilidad y luego insertar sin bloqueo: carrera TOCTOU; descartado.
- Lock de toda la tabla: serializa operaciones no relacionadas; evita colisiones a costa de rendimiento.
- Lock de fila sin exclusión: puede servir si todos los writers cumplen protocolo, pero un acceso futuro puede omitir el lock. Se conserva exclusión declarativa además del lock por unidad.
- Calcular disponibilidad mediante estado físico único: las reservas futuras inutilizarían el resto del calendario.

## Consecuencias
Fechas negocio America/Guayaquil; UTC para instantes. La cancelación/expiración libera agenda y conserva registro, anticipo queda por resolver. T01 y T02 con dos conexiones; incluir mismo día, contiguidad, solapamiento, rollback múltiple, mora y transición pendiente de inspección. No usar SQLite ni mocks como prueba.
