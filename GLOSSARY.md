# Atelier — gestión de alquileres

Un local de disfraces gestiona inventario, agenda, cobros, devoluciones y auditoría de sus operaciones internas.

## Lenguaje

### Personas e inventario
**Usuario**: miembro activo del personal del local con identidad propia y rol de empleado o administrador.
_Evitar_: cliente, cuenta compartida.

**Cliente**: persona que solicita el alquiler y aporta datos mínimos de contacto.
_Evitar_: usuario.

**Modelo**: diseño de disfraz que agrupa atributos comunes y tarifas aplicables.
_Evitar_: unidad física.

**Unidad**: ejemplar físico identificado por SKU, talla y condición, perteneciente a un **Modelo**.
_Evitar_: modelo, stock abstracto.

**Componente**: pieza prevista de una **Unidad** con cantidad, condición y costo de reposición.

**Estado físico**: condición operativa de la **Unidad**, independiente de su agenda. Una unidad pendiente de inspección aún no es apta para entrega.

**Disponibilidad**: posibilidad de asignar una **Unidad** para un período sin conflicto y conforme a su condición; no equivale a la entrega física inmediata.

### Alquiler
**Ticket**: acuerdo interno con un **Cliente**, un período y una o más **Asignaciones**. No es factura tributaria.

**Asignación**: vínculo entre una unidad y un ticket durante un intervalo pactado.

**Cotización**: propuesta calculada de precio, anticipo y garantía; no reserva inventario.

**Reserva**: ticket confirmado para retiro futuro; ocupa agenda, no implica entrega.

**Alquiler**: ticket cuyo disfraz se ha entregado al cliente; puede proceder de reserva o de alquiler directo.
_Evitar_: reserva física.

**Prórroga**: extensión acordada de la fecha límite, con disponibilidad y consentimiento registrados.
_Evitar_: mora.

**Mora**: período posterior al vencimiento pactado sin retorno; no es día adicional acordado.

**Entrega**: paso de custodia de las unidades y piezas al cliente, con cobros pactados.

**Devolución**: retorno físico de todas las unidades de un ticket; inicia inspección.

**Inspección**: constatación de condición y cantidad retornada; determina incidentes y disposición física.

**Incidencia**: atraso, daño, limpieza especial o faltante con detalle y cargo calculado.

**Liquidación**: cierre de la devolución que registra cargos, garantía devuelta o retenida y saldo excedente.

### Dinero y evidencia
**Versión de tarifa**: conjunto aplicable a un modelo desde una fecha, conservado en el acuerdo.

**Anticipo**: pago a cuenta del alquiler que reduce el saldo una sola vez, no garantía.

**Garantía**: importe reembolsable por unidad que cubre incidencias hasta su límite; no es ingreso al recibirlo.

**Retención**: parte de la garantía aplicada a incidencias documentadas.

**Movimiento compensatorio**: corrección registrada sin borrar ni reescribir el movimiento económico original.

**Bitácora de auditoría**: registro de eventos relevantes para responsabilidad, reconstrucción y seguridad.
