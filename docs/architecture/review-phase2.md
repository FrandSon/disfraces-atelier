# Revisión independiente — fase 2

**Base:** origin/main, 911cb11caebe667d5008d23dfbfa5e98d72bab4c. Dos revisiones en paralelo: Standards (AGENTS y prácticas) y Spec (SRS 3.2 §1–7). Los hallazgos se produjeron mientras se generaban artefactos; verificar cierres contra la versión integrada, no tratar observaciones preliminares como fallos finales. No se revisó código de aplicación porque no existe.

## Standards
| ID | Hallazgo | Corrección/reverificación |
|---|---|---|
| STD-01 alto | Fixture de cálculo de liquidación no era secuencia real de entrega/garantía/devolución. | Revisar pruebas DB y marcar aritmética parcial vs flujo HTTP pendiente. |
| STD-02 alto | result_id mutable no preservaba respuesta idempotente. | Añadir snapshot de respuesta no PII/status y guardia de escritura única; test negativo, API define replay exacto. |
| STD-03 medio | Runtime podía insertar directamente términos congelados. | Restringir a trigger propietario con search_path fijo, sin EXECUTE público; verificar rechazo de INSERT directo. |
| STD-04 medio | Logout offline no puede confirmar revocación remota. | ADR corregido; limpieza local y aviso, no guardar bearer ni prometer revocación. Conectado revoca en servidor. |
| STD-05 heurística | Posible duplicación de esquemas cerrados Ticket/TicketDetail y ReturnResult/ReturnDetail. | Prueba automática de divergencias de campos compartidos; no usar DTO abierto. |

## Spec
| ID | Hallazgo y criterio SRS | Corrección/reverificación |
|---|---|---|
| SPC-01 | §7 respuesta idempotente estable tras cambio de ticket. | Igual a STD-02; ver contrato y SQL. |
| SPC-02 | §2 totales de prórroga inconsistentes en ejemplo. | Ejemplo precio + tarifa verificado; aritmética backend T03/T04. |
| SPC-03 | §7 recibo único y reconciliable: varias filas por recibo pueden duplicarse. | Cabecera de recibo único y movimientos relacionados; revisar y probar. |
| SPC-04 | §5.1 edición obsoleta de modelo/pieza. | Control de versión o serialización explícita; pruebas de edición y recotización. |
| SPC-05 | §2/§7 coherencia transaccional de ticket/agenda/cobros/inventario. | SQL impone invariantes representables; documentar transacciones de API y pruebas pendientes. |
| SPC-06 | §5.4 CSRF rotado vs permisos columna. | Alinear grant, regeneración y contrato. |
| SPC-07 | RF-02 activación sin contraseña inicial / propósito de reautenticación. | Hash de valor aleatorio no utilizable, must_reset; token propósito exacto. |
| SPC-08 | §2 prórroga después de vencimiento puede borrar mora. | Rechazar prórroga ordinaria posterior al vencimiento; excepción futura explícita auditada. |
| SPC-09 | §7 ticket permitido con más piezas que el límite de devolución y snapshot demasiado pequeño. | Límite conjunto, tamaño de respuesta documentado y prueba de frontera. |
| SPC-10 | T08 revocación offline imposible. | Igual a STD-04. |
| SPC-11 | §2 alertas de reservas afectadas visibles a empleados antes de reasignar. | Filtro/indicador derivado en contrato de consulta de tickets, sin auto cancelación. |

| SPC-12 | RF-03 baja lógica de accesorio sin borrar histórico. | Marca activo y actualización administrativa versionada; congelar solo piezas activas en nuevos términos. |
| SPC-13 | RF-06/T12 recuperación de devolución pendiente tras recargar. | GET /returns/{id}, referencia de devolución accesible desde ticket. |

Las pruebas de integración de producto permanecen no ejecutadas; el cierre documental no equivale al cierre de riesgos. Mantener trazabilidad y CAPA al implementar.
