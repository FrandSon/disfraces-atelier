# Refinamiento integral · auditoría y criterios de aceptación

Base: `9b5e76a` (rediseño interno). Alcance SRS 3.2: administrador y empleado; cliente es un registro de gestión interna. No se añade portal, comercio electrónico, nuevas dependencias de runtime, cambios API, migraciones, roles SQL ni reglas financieras.

## Referencias de diseño y decisiones

| Fuente | Patrón observado | Adaptación a Atelier |
|---|---|---|
| Linear, navegación lateral (referencia visual) | Jerarquía y selección discreta de los módulos. | Navegación de trabajo constante; encabezado único por vista. |
| Shopify Inventory (referencia visual) | Miniaturas, columnas numéricas, acciones próximas al registro. | Total de alquiler escaneable y acciones próximas. |
| Airbnb (referencia visual) | Fotos protagonistas e indicadores de paginación discretos. | Carrusel manual: imagen sin obstrucción, flechas SVG pequeñas y objetivos táctiles completos. |
| Dashboard estilo Stripe (referencia visual) | Jerarquía gradual, espacio negativo, métricas esenciales. | Reducir texto redundante, mantener información de operación y auditoría. |
| [Booqable Inventory](https://booqable.com/es/inventory-management), [Backend](https://booqable.com/backend/) | Agenda y disponibilidad operativa; información y acciones juntas. | Separar disponibilidad de estado físico y conservar controles de operación. |
| [Sortly Photos](https://www.sortly.com/features/photos/) | Reconocer el artículo y su condición por fotos y atributos. | Colección sintética con ángulos, detalles y texto alternativo. |
| [GOV.UK Button](https://design-system.service.gov.uk/components/button/) | Jerarquía de acciones y claridad del propósito. | Acción primaria, secundaria o icono según función, no según decoración. |

No se reproduce la identidad visual de terceros. Se conserva marfil, burdeos, tipografías locales Inter/Fraunces y lenguaje operativo.

## Hallazgos y trazabilidad

| ID | Prioridad | Problema y solución | Verificación |
|---|---|---|---|
| UI-F01 | P2 | Encabezados e introducciones repetidos; simplificar el título, conteo accesible, filtros intactos. | Comparación de posición de foto y encabezado a 320/390/768/1280. |
| UI-F02 | P2 | Controles cubren fotografías; separar navegación de la imagen, indicador visual y anuncio de estado, SVG 17 px/objetivo 44 px. | Teclado, touch, geometría E2E, apertura de ficha independiente. |
| UI-F03 | P2 | Contacto breve en drawer de pantalla completa; modal compacta con foco, cierre, Back, Escape y privacidad. | E2E geométrico y Tab/Shift+Tab, cierre y retorno foco. |
| UI-F04 | P3 | Back y X destacan más que contenido. Icono SVG transparente, nombre accesible y foco visible. | Teclado, captura y reflow. |
| UI-F05 | P2 | Ayuda del estado de modelo separada. Agrupar con `aria-describedby`, conservar confirmación y borradores. | E2E descarte/seguir editando y pruebas de conflicto. |
| UI-F06 | P3 | Tickets densos; separar monto, alinear cifras y corregir singular/plural. | Navegación y operaciones reales, captura móvil y escritorio. |
| UI-F07 | P3 | Frases genéricas en acceso, devoluciones, administración. Instrucción contextual concisa. | Auditoría de vistas, errores y estado sin conexión. |
| UI-F08 | P2 | Registro sin foto deja espacio no explicado. Placeholder «Sin fotografía» sin atribuir foto ajena. | Test de modelo sin imagen y navegación. |
| UI-F09 | P2 | Identidad del launcher inconsistente. Percha minimalista con el mismo trazado en marca, favicon, PWA y Android. | Inspección 16/32 px; zona segura adaptativa; build Android. |
| UI-F10 | P2 | Demostración con poca variedad. Nuevos modelos, clientes, unidades y trayectorias reales de alquiler, reservas, devolución y reparación/limpieza. | Seed local doble, integridad de reglas y tests con PostgreSQL real. |

## Criterios de aceptación y seguridad

- Todos los recorridos completos de administrador/empleado conservan autorización servidor, validez de sesión, reautenticación, CSRF, aislamiento de sesión móvil/web, controles de concurrencia, restricciones SQL y trazabilidad SRS.
- No introducir datos de personas reales, credenciales ni copias de información sensible. La muestra ampliada es sólo para laboratorio local vacío y rechaza otros destinos; no migrar ni modificar bases existentes. Los datos de ejemplo se generan mediante reglas y operaciones reales, no por simulación visual.
- Comparar vistas a 320, 390, 768 y 1280 px, bajo estados de acceso, error, recuperación, detalle, búsqueda, edición, operativa, administración y sin conexión. Verificar ausencia de desbordamiento, controles alcanzables y foco restaurado; axe no equivale a WCAG 2.2 AA completo. Manual AT y físico deben registrarse por separado.
- No confundir alineación con certificación ISO 9001/ISO/IEC 25010:2023 ni cumplimiento global OWASP ASVS/MASVS. Evaluar cambios funcionales, interacción, seguridad y fiabilidad mediante evidencia, no aprobación nominal.
- Mantener la versión funcional anterior y usar CI gratuito de PR. Artefactos temporales, mínimos y límite de retención.

## Defensa académica

1. ¿Por qué los controles ya no cubren la imagen? La percha o vestuario se identifica visualmente y deja de perder superficie; el objetivo interactivo permanece 44 px con nombre accesible y foco.
2. ¿Por qué modal en contacto y drawer en edición? La modal breve interrumpe sólo para una consulta; el drawer conserva contexto y capacidad de edición extensa. Ambos respetan navegación, borradores y ocultación de sesión.
3. ¿Qué conserva el dato ficticio? Restricciones, importes, recibos únicos, agenda y cambios de estado reales. No se escribe sobre datos del negocio. Las fotos son ilustrativas, no prueba de condición física.
4. ¿Cómo se prueba que el refinamiento mejora y no introduce regresión? Comparación controlada y rastreable por vista, indicadores de geometría, prueba E2E con backend y BD reales, pruebas negativas y verificación de CI. La aprobación física y AT siguen siendo evidencia necesaria.
