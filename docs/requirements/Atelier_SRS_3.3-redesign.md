# Atelier 3.3 · revisión de interfaz y demostración

Propuesta para revisión. [3.2](Atelier_SRS_3.2.md), [RC3](RC3-addendum.md), las reglas monetarias y los ADR continúan vigentes. Se mantienen un local, USD y America/Guayaquil. El [inventario](../redesign/inventario.md) describe la referencia, incluida la separación móvil y escritorio. Cada fila siguiente es un incremento con criterio de aceptación. Los prefijos E y A indican empleado y administrador. P indica visitante sin sesión.

| ID y clase | Actor y precondición | Flujo y alternativa | Regla, riesgo y aceptación observable | Prueba |
|---|---|---|---|---|
| RD01 · rediseño RF-01/10/11 | P, aplicación abierta | Ingresar o activar con código. Ante rechazo corregir el campo o respetar la espera | Evitar revelación y doble envío. Mostrar el estado real, remascarar y conservar recuperación por código | App.test, health, session |
| RD02 · rediseño y seguridad RS-04/05 | E/A autenticado | Alternar menú y módulos. Ocultar el área privada al perder visibilidad y revalidar antes del retorno | Sin permisos de gestión en E. Cambio de clave obligatorio tiene prioridad. Evitar fuga de sesiones | admin, session, test_auth |
| RD03 · ampliación RF-03/04/05 | E/A con modelos registrados | Buscar en modelos cargados, abrir ficha, consultar fechas y talla, elegir unidad para ticket. Sin foto conservar texto. Sin resultados cargar más o modificar búsqueda | Filtrar en servidor por model_id UUIDv4, ligado al cursor. Distinguir agenda, estado físico, modelo inactivo y ausencia de tarifa. El servidor valida al cotizar y al emitir | Catalog.test, test_catalog, test_tickets, conflict-recovery |
| RD04 · corrección RF-03 | E/A con sesión, red y permisos de la acción | Abrir detalle o alta en panel, validar datos y guardar. Ante conflicto conservar campos y permitir consulta | Prevenir cierre accidental por Escape durante envío. Al cerrar devolver foco. Solo A registra accesorios con reautenticación | redesign, test_catalog |
| RD05 · ampliación RF-05/06 | E/A con tickets | Filtrar, limpiar, abrir detalle, entregar o inspeccionar según estado. Reconciliar respuestas perdidas | Mostrar nombre solo en listado interno, evitar copiarlo al resultado idempotente. Mantener recibos, UUID para operaciones y versión interna | test_tickets, Tickets.test, rental, keyboard, t11-lost-response |
| RD06 · ampliación RF-07/08 | A con período válido | Consultar indicadores, avisos derivados, tasas por SKU y auditoría. Sin incidencias omitir aviso. Recuperar consultas fallidas | Evitar doble conteo. Avisos de mantenimiento suman lavandería y reparación. Sin alertas push ni nueva bitácora | ReturnsDashboard.test, DashboardUX.test, test_returns, admin |
| RD07 · nueva vista | P en acceso | Explorar colección, filtrar sin distinguir tildes, elegir talla, ver fotos y regresar. Limpiar al quedar sin resultados | No hay lectura de API de personal. Tallas ilustrativas, sin identificadores internos ni promesa de stock | Showroom.test, redesign |
| RD08 · nueva simulación | P con una selección | Añadir por modelo y talla, modificar cantidades y simular. Sin red conservar selección y bloquear escritura. Al salir descartar datos | Importes de ejemplo en centavos. Carrito vacío sin confirmación. Comprobante en memoria sin orden, pago, PII ni reserva | Showroom.test, redesign |
| RD09 · cambio de entorno de prueba | Responsable con PostgreSQL de laboratorio vacío y migrado | Preparar credenciales locales, sembrar y repetir. Rechazar entorno o destino inesperado | No duplicar tickets, cobros ni auditoría al repetir. Exclusión del runtime y bloqueo local en seed | test_demo, recuentos del handoff |

## Cobertura y dependencias

- V-01 a V-04 usan App, AuthFields, servicio de sesión y diagnóstico. V-05a a V-05c usan Catalog, contactos enmascarados y los dos paneles. Catálogo visual y detalle amplían V-05b. En listados grandes se filtra lo cargado y se conserva el cursor para continuar.
- V-06a a V-06c y V-07 conservan cotización, asignación, reservas, alquiler directo, prórroga, reubicación, devolución, inspección, incidencias y liquidación. V-08 depende de reportes y bitácora. V-09a y V-09b conservan gestión de cuentas, desbloqueo, activación y versiones tarifarias.
- Las altas de cliente, modelo y personal se abren en línea desde la cabecera de cada listado. Se mantiene la edición de varios pasos y la confirmación de operaciones sensibles. Los estados de éxito, error y desconexión se activan por eventos. No se crean rutas para controles decorativos del prototipo.

## Matriz efectiva

| Recurso | P / cliente | E | A |
|---|---|---|---|
| Acceso, recuperación y diagnóstico | Sí | Sí | Sí |
| Colección, carrito y comprobante de demostración | Local | Fuera de sesión | Fuera de sesión |
| Modelos, unidades, agenda y clientes internos | Denegado | Consulta y altas permitidas por RF-03 | Sí |
| Retiro definitivo, piezas con costo, versiones tarifarias, gestión de personal | Denegado | Denegado | Según operación y reautenticación |
| Ticket, reserva, entrega, retorno e incidencia | Denegado | Sí | Sí |
| Liquidación con baja o compensación financiera | Denegado | Denegado | Con reautenticación |
| Indicadores y auditoría | Denegado | Denegado | Lectura |
| Cobros externos, venta efectiva y cuentas de comprador | Sin contrato | Sin contrato | Sin contrato |

El cliente es una experiencia pública. No hay identidad de comprador autenticado, endpoint de pedido ni privilegio de lectura por identificador. Una venta real requiere decidir invitado frente a cuenta, separación de existencias de venta y alquiler, precios, impuestos, cancelación y devolución, prueba de titularidad y retención. Configuración crítica fuera de personal y tarifas, distribución de notificaciones e imágenes de inventario subidas por usuarios permanecen pendientes. Ningún dato original de clientes o personal alimenta la colección estática.
