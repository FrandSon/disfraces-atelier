# Supuestos y decisiones pendientes

| ID | Supuesto reversible o decisión | Validación y control |
|---|---|---|
| A-01 | Un local, usuarios comparten ámbito de negocio; administrador y empleado son los únicos roles. | SRS §1,2; verificar RBAC y autorización por objeto; no confundir UUID con autorización. |
| A-02 | Solamente nombre, teléfono, correo opcional; no identificación hasta justificar necesidad. | SRS §5; datos sintéticos. |
| A-03 | Todos los días de salida y devolución se incluyen; siguiente entrega desde el día posterior (aunque retorno temprano). | Negocio America/Guayaquil, UTC eventos; T01/T02. |
| A-04 | Disponibilidad de agenda futura y posibilidad de entregar ahora son predicados distintos. Unidad no apta queda fuera de candidatos automáticos; futuro se reevalúa tras recuperar condición. | T02, alertas y reasignación ante moras; no entregar en inspección. |
| A-05 | Anticipo ponderado de unidades por versión pactada, redondeado una vez. | ADR 0003, T03/T04. |
| A-06 | Anticipo tras cancelación/expiración queda pendiente de resolución; no reembolsarlo ni apropiarlo sin política. | SRS §2. Administrador con auditoría, definir antes de uso real. |
| A-07 | APK inicia con sesión nativa solo memoria; requiere nuevo login tras terminar proceso. | ADR 0001; verificar prototipo Android y accesibilidad. |
| A-08 | Importes y costos de piezas pactados se congelan al confirmar, política de modificación de catálogo por administrador. | T04 y API/DDL; rechazar cambios de cotización; revalidar y auditar cambios. |
| A-09 | No fotos, QR opcional no implementado, sin pasarela ni facturación tributaria. | SRS 3.2; solo datos ficticios. |
| A-10 | Entorno académico sin costos, Render/Neon provisionales; no exponer DB ni desplegar hasta autorización. | Verificar cuota, seguridad, latencias, restauración antes de release. |
| A-11 | La rama de trabajo local y borradores no se publican en repo público sin autorización; no cambiar reglas remotas por cuenta propia. | El dueño integra y revisa; CI y despliegue son permisos separados. |
| A-12 | Límites de consulta y de duración (máximo académico 366 días incluidos) ayudan a disponibilidad y tipos, revisar con detalle antes de uso comercial. | Contrato, SQL y tests de límites. |
| A-13 | Usar estándar vigente ISO 9001:2026 para proceso mientras el docente no fije edición distinta, ASVS histórico 4.0 con correspondencia vigente; no afirmar conformidad. | Registro de calidad y defensa. |
| A-14 | Prórroga ordinaria solo antes o durante el último día pactado; no borrar días de mora ya devengados. | V05 y reglas de devolución; excepciones requieren decisión administrativa auditada. |
| A-15 | Una referencia manual de recibo es única por operación; múltiples movimientos del mismo recibo comparten la cabecera. | T03–T05/T11, verificar asiento y compensación, impedir duplicados aunque expire clave de idempotencia. |
| A-16 | Los límites de cantidad de unidades y componentes por ticket deben comprobarse conjuntamente en cotización, confirmación y reasignación. | No permitir reservas imposibles de entregar/retornar según contrato; controles API y pruebas frontera. |

### F7 — Cobro de incidencias y revocación

- Las tarifas de limpieza y reparación pertenecen al modelo y se cobran **como máximo una vez por unidad y tipo** en una recepción; indicar una pieza documenta el alcance del daño, no multiplica el precio. Los faltantes mantienen el costo por pieza y cantidad conservado al entregar. Se rechazan duplicados (422) antes del commit de recepción. Alternativa por componente exige precios de reparación por componente, no definidos en SRS 3.2.
- Las lecturas HTTP protegidas de catálogo y personal vuelven a verificar la sesión/rol dentro de la transacción, evitando acceso admitido con rol obsoleto durante revocación. Las solicitudes ya admitidas y linealizadas antes de revocar pueden finalizar; no se promete retirada retroactiva de datos.
