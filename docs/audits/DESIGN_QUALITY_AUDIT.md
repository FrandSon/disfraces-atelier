# Atelier · Auditoría de calidad del diseño

> **Corte histórico anterior a la corrección de alcance.** RD07/RD08 se descartaron; las capturas y resultados públicos se conservan sólo como historia. Para el estado vigente consultar [SRS 3.3](../requirements/Atelier_SRS_3.3-redesign.md) y el [informe de cierre de rediseño](cierre-redisenio.md).

**Candidato para revisión de Sheldon.** El mostrador puede consultar inventario, crear un alquiler, registrar la devolución y liquidar con la API local. El visitante puede explorar la colección y simular una compra. Mantener bloqueada cualquier decisión de venta persistente hasta acordar el contrato de negocio. La verificación de escritorio y navegador móvil no autoriza una publicación ni demuestra aceptación física en Android.

[Comparador de 53 capturas](comparador.html) · [Registro único de hallazgos](QUALITY_FINDINGS.csv) · [Accesibilidad](ACCESSIBILITY_AUDIT.md) · [Cambios y reproducción](UX_IMPROVEMENT_LOG.md) · [Trazabilidad](../traceability.md#extensión-de-revisión-33)

## Lectura del resultado

Se registraron 27 observaciones. Hay 22 correcciones verificadas en su alcance, dos correcciones parciales, dos verificaciones externas y una decisión bloqueada. Sin P0 confirmado. Los dos P1 tienen distinto desenlace. SP-02 queda listo para revisión visual independiente y SP-01 depende de las reglas de venta. Antes de integrar, consultar las cinco entradas abiertas del registro y exigir evidencia específica para cerrarlas.

## Método y punto de partida

Se partió de 015feaa en work/atelier-redesign. La rama de integración permaneció como referencia. Se revisaron SRS 3.2, RC3, la propuesta RD01–09, ADR, guías de estilo, roles y el informe independiente sobre 015feaa. Se conservaron sus identificadores para poder contrastar sus hipótesis. El CSV es la única fuente de severidad, estado y criterio de cierre. Los ID QA son observaciones adicionales. La auditoría fue asistida por IA.

Se verificó el inventario de 98 archivos por SHA-256, incluidos 34 documentos HTML con sus capturas, 28 PNG de producto y dos guías. Se examinaron controles, tipografía, recursos y composición, se reprodujeron 23 vistas de partida y se revisaron las hojas de contacto posteriores. Las capturas anteriores se conservan en [evidencia histórica](../evidence/redesign/README.md). Para estados adicionales el comparador muestra solo la nueva captura. El orden aleatorio de UUID, los relojes y la rotación de muestras impiden atribuir una diferencia de píxeles exclusivamente al diseño.

Se aplicó professional-ui-ux para comparar jerarquía, heurísticas, formularios, autenticación, patrones, adaptación, redacción, sistema visual, entrega, protocolo y recursos. accessibility-engineering guio la inspección de interacción y semántica. quality-management estructuró evidencia y acciones correctivas. secure-software-development orientó privacidad, aislamiento y autorización. tdd exigió reproducir los fallos antes de modificar cada flujo. code-review separó revisión de estándares y alcance.

## Contraste con Stitch

El [inventario de las 34 vistas](../redesign/inventario.md) identifica cada HTML, PNG y sus acciones. Cada fila de la tabla corresponde al par móvil y web, excepto los dos paneles laterales únicos de 480 px. Se mantienen marca Fraunces, interfaz Inter, marfil, burdeos, superficies blancas y estados legibles sobre fondos suaves. [Tokens de implementación](../design/tokens.md). Los paneles usan radios de 14 px, los controles de 10 px y el énfasis descansa en título y acción. Se mantienen los controles nativos de selección y fecha por teclado y plataforma.

| Referencia y vista del comparador | Evaluación y decisión |
|---|---|
| Acceso · acceso | Se conserva composición dividida y marca centrada en teléfono. Diagnóstico y recuperación siguen al envío. Los mensajes de bloqueo y éxito solo aparecen cuando corresponden. |
| Activación · activar | El formulario conserva una sola ruta por código y ayuda junto a la credencial. Se omiten los ejemplos ficticios de error y éxito simultáneos. |
| AppShell · menu, Inventario | El diálogo lateral recupera espacio y concentra el perfil en móvil. En escritorio permanece la barra lateral. Cierre y clave están disponibles sin abrir el menú. |
| Cambio de contraseña · clave | Columna central de ancho limitado y advertencia previa. Se oculta la navegación durante cambio obligatorio. |
| Personal · Administración, cuenta | Estados, rol y acciones se alinean en filas. Alta junto al título, código temporal separado del formulario y gestión dentro del registro. |
| Tarifas · tarifas | Consulta e historial junto al alta en escritorio. Vigencia condicionada por la paginación completa y aviso antes de perder cambios. |
| Inventario · Inventario | Separación de agenda y condición física. Filtros plegables con consulta aplicada visible. Primer resultado en pantalla móvil. |
| Detalle y alta · unidad, alta | Dos diálogos laterales, ancho completo en móvil y Escape salvo escritura activa. Al suspender, solo el alta conserva el borrador para restaurarlo. |
| Galería · visual | Retícula flexible y fotos con proporción estable. Un modelo sin foto propia mantiene información textual y acción disponible. |
| Ficha · modelo | Galería y datos en columnas, cuatro vistas del Conde. La disponibilidad procede de las unidades consultadas y queda sujeta al ticket. |
| Clientes · Clientes, alta-Clientes | Nombre y teléfono protegido alineados, contacto bajo demanda y alta al comienzo. Evita exponer datos completos en una tabla. |
| Modelos · Modelos, alta-Modelos | Búsqueda, recuento, estado y edición por permiso. Se conservan descripciones largas y las filas crecen cuando es necesario. |
| Tickets · Tickets | Estado, fechas, cliente y reservas afectadas, con criterios aplicados separados de la edición. Se prioriza la acción de abrir cada registro. |
| Nuevo ticket · nuevo | Resumen contextual junto a la selección antes de cotizar. El servidor determina importes. Cotizar no inmoviliza prendas. |
| Detalle de ticket · ticket | Resumen monetario al lado de fechas y estado, UUID desplegable, acciones según permiso y estado. |
| Devoluciones · Devoluciones, inspeccion | Primero la búsqueda por estado con cliente y retorno. El identificador completo sigue disponible para consulta directa. Datos pactados junto a la inspección en escritorio. |
| Tablero · tablero | Período y consulta alineados, seis indicadores en dos filas de escritorio y avisos condicionados al resultado. Sin gráficos inventados. |

Para los registros con acciones variables se usaron listas semánticas con columnas adaptables. La relación de cada dato se conserva dentro de su fila al apilarse. No se simuló ordenación de tabla ni se añadieron operaciones inexistentes. Las vistas públicas publico, epoca, ficha, carrito y comprobante extienden la dirección gráfica de la galería. Deben distinguirse de los alquileres internos.

## Datos y permisos

Dos pasadas de la semilla en un clúster local nuevo y lectura de control con 2 cuentas, 5 clientes ficticios, 12 modelos, 29 unidades, 5 tickets, 3 devoluciones, 1 incidencia, 2 liquidaciones, 12 movimientos de pago y 7 referencias de recibo. Los escenarios ejercitan reserva, alquiler, inspección, reposición y lavado. Tarifas y garantías de alquiler son distintas de los precios comerciales ilustrativos del escaparate. Las fechas son relativas al día de preparación de la base en Ecuador. Crear otra muestra para probar un nuevo día. El tablero obtiene sus datos de la API. Las cifras del escaparate no se contabilizan.

| Perfil | Recorrido y control |
|---|---|
| Administrador | Acceso, tablero y bitácora, alta con confirmación de contraseña errónea y válida, código de un solo uso, consulta de historial tarifario. Vitest comprueba descarte de cambios y permisos propios. |
| Empleado | Entrada al inventario, alta de unidad, consulta de cliente, reserva, conflicto y recotización, entrega, devolución con faltante y liquidación. El acceso a auditoría se rechaza con 403. |
| Visitante | Buscar sin tildes, filtrar, elegir talla, galería, carrito, modificar cantidad, simular sin cobro, regresar y comprobar vaciado. Sin llamadas de negocio en ese recorrido. No existen pedidos de otros compradores accesibles por URL. |

## Recursos

Los 12 productos utilizan 15 fotografías distintas contando tres ángulos extra del Conde. Hay 30 WebP locales en anchos 432 y 896, aproximadamente 0,72 MB en conjunto, con srcset, tamaño declarado, reserva de espacio y carga diferida salvo imagen principal. Se revisaron las miniaturas, recorte de las prendas, color, fondo, iluminación y correspondencia con los detalles. Los tonos y la iluminación varían entre prendas. La imagen de galería es ilustrativa y no identifica la unidad física. No se detectaron fichas de la muestra sin su foto ni se generaron sustitutos. No se inventan ángulos no disponibles. Para ampliar la galería se necesitan vistas frontal y posterior autorizadas de cada prenda exacta, luz difusa, fondo marfil, silueta completa y margen para el recorte 75:56. Revisar en ambos tamaños antes de asociarlas.

Las fuentes locales Inter y Fraunces tienen licencia OFL. Lucide y los iconos derivados se documentan en [licencias del frontend](../../frontend/public/licencias.txt). Las imágenes 1 a 13 proceden del material de referencia de Stitch. Las imágenes 14 y 15, Traje mosquetero y Túnica barroca, son ilustraciones sintéticas generadas para la colección en 79e5628. Se cotejaron con sus dos originales. Conservar su uso limitado a la revisión hasta resolver SP-06. Los HTML del prototipo y sus CDN no se sirven como aplicación.

## Rendimiento

Se alternaron tres contextos Chromium nuevos por versión y perfil a 390 × 844, sin service worker, con la misma secuencia de acceso, búsqueda, ficha y carrito. Red lenta con latencia de 150 ms, descarga de 200 kB/s, subida de 90 kB/s y CPU limitada por factor 4. Medianas sin otras suites activas. El LCP se observa hasta la primera interacción. La suma de desplazamientos excluye entradas recientes y aproxima CLS en este recorrido corto. El evento máximo mide duración observada por interacción y **no estima INP de campo**. El tiempo de tareas del hilo principal no representa consumo total de CPU. La memoria es una muestra final de heap JS, insuficiente para descartar fugas.

| Perfil | LCP ms | Desplazamientos | Evento máximo ms | Tareas ms | Heap MB | Tareas largas |
|---|---:|---:|---:|---:|---:|---:|
| 015feaa local | 524 | 0,00002 | 40 | 510 | 4,76 | 1 |
| Revisión local | 440 | 0,00002 | 40 | 363 | 4,72 | 0 |
| 015feaa lenta | 3460 | 0,00015 | 256 | 1703 | 4,66 | 4 |
| Revisión lenta | 3572 | 0,00015 | 192 | 1799 | 4,67 | 4 |

El JS gzip creció de 121,08 a 123,67 kB en la ronda medida y quedó en 123,63 kB tras la revisión final y el CSS de 7,28 a 8,07 kB. Recursos iniciales medidos sin comprimir en este servidor local de 525 082 a 536 997 bytes. En red lenta el LCP subió 112 ms y el tiempo de tareas 96 ms. Con tres repeticiones y [variabilidad bajo carga](evidence/concurrencia.jsonl) no puede establecerse una regresión estadística ni una mejora global. [Mediciones aisladas](evidence/mediciones.jsonl). La mejora determinista consiste en evitar cuatro lecturas privadas iniciales del administrador. No se introdujo caché de datos personales. Valorar división de código por módulo tras validar recuperación de chunks en PWA y Android.

## Calidad y decisión de entrega

Evaluación basada en ISO/IEC 25010:2023 y prácticas de ISO 9001. Sin certificación ni declaración general de conformidad.

| Característica | Evidencia y límite |
|---|---|
| Adecuación funcional | Los recorridos vinculados a RD01–09 se contrastan con la API y los tres perfiles. Falta decisión comercial de SP-01. |
| Eficiencia | Medición anterior, paginación y montaje por visita. Falta campo. |
| Compatibilidad | Contrato, cursores y lista permitida del puente revisados. APK sin validar. |
| Capacidad de interacción | Reflow, teclado, errores, revisión heurística y capturas. Falta prueba humana. |
| Fiabilidad | Verificación por SKU, conflictos, ventanas de sesión y recuperación T11. Cerrar el proceso pierde borradores locales. |
| Seguridad | Restricciones por rol y contexto, protección de códigos y guardas de destino. Persisten riesgos de dispositivo e infraestructura. |
| Mantenibilidad | Componentes compartidos para fechas, filtros y altas. Tickets y App aún concentran responsabilidades. Evitar una extracción masiva sin pruebas de transición. |
| Flexibilidad | Menú y paneles cambian según el ancho, calendario según plataforma. La búsqueda de catálogo es local a lo cargado. |
| Seguridad operacional | Verificación de disponibilidad, garantía y confirmación de acciones sensibles. No se identificó control directo de equipos físicos. |

El ciclo de calidad parte del riesgo y la evidencia inicial, continúa con una prueba de regresión, corrección y verificación, y deja criterio de cierre y evidencia en el CSV. Sheldon debe revisar los riesgos abiertos y repetir los controles de aceptación antes de recomendar una entrega. La autorización del propietario sigue siendo independiente.
