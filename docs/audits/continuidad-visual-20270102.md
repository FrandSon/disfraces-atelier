# Continuidad visual y control de visibilidad de credenciales

Base `9be4a62c4669e13e33ad01ab1df668e8c744ffb8`.

## Alcance y criterios de aceptación

| ID | Comportamiento requerido | Riesgo y criterio de prueba |
|---|---|---|
| UX6-01 | Al revelar/ocultar credenciales, el ojo permanece centrado, se abre al mostrar y se cierra al ocultar. | Sin desplazamiento; acción/estado semánticos, entrada, selección y foco conservados. |
| UX6-02 | Regresar de otra pestaña restaura la posición tras revalidar sesión. | Ocultar contenido hasta validar; no restaurar secretos; posición dentro de los límites del documento. |
| UX6-03 | Regresar a una pantalla visitada conserva contexto; primera visita y paginación/detalle conservan significado. | Compartir el mecanismo entre rutas; distinguir navegación explícita y vuelta de pestaña. |
| UX6-04 | Teclado, puntero, tacto, foco visible y movimiento reducido. | WCAG 2.2: 2.1.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8, 3.2.1, 4.1.2. |
| SEC6-01 | Sesión vencida, cerrada o distinta no debe recuperar contenido ni posición de otra identidad. | Conservar frontera de sesión; no persistir secretos ni datos personales. |

## Diagnóstico y decisiones

- El efecto global de pulsación ganaba especificidad sobre la traslación de centrado del ojo absoluto. La reproducción en Chromium de la base midió un desplazamiento de 23 px hacia abajo. Se separa el posicionamiento mediante inset/margen automático del movimiento de estado: SVG persistente y área 44 px, transición del párpado/pupila (220 ms; reducida y colores forzados sin transición). El botón sigue siendo nativo y su nombre indica la acción; el dibujo indica el estado actual.
- Al ocultar por privacidad se colapsa el documento, y la revalidación reenfocaba encabezados. El mecanismo común conserva sólo posiciones en memoria de la sesión, las captura antes de ocultar y restaura tras validación; la vista de seguridad conserva sus reglas de reseteo y relee el estado autorizado. No se usa almacenamiento persistente ni se conservan credenciales. Los estados de primer acceso, navegación a detalle, vuelta al catálogo y paginación siguen diferenciados.
- Alternativas descartadas: ocultar datos sólo visualmente conservando secretos, persistir desplazamiento por identidad en almacenamiento local, o volver siempre al inicio. Preferimos una solución acotada al ciclo de vida de la sesión, de baja complejidad y sin dependencias.
- La revisión alcance comprende las pantallas protegidas compartidas y los controles de foco y scroll específicos. No implica certificación WCAG, ISO u OWASP ni eliminar todos los posibles problemas de usabilidad.

## Defensa académica

**¿Por qué el ojo no debe usar el efecto genérico de pulsación?** El estado tiene significado propio y debe ser legible. La traslación sobreescribía la geometría de centrado; ahora sólo se anima el trazo que representa abrir/cerrar, sin afectar el hitbox.

**¿Por qué no se mantiene visible la página al cambiar de pestaña?** Para evitar mostrar información privada si la sesión caducó o cambió. Se oculta, se verifica la identidad en el servidor y se restaura sólo un desplazamiento efímero de la misma sesión.

**¿Qué distingue la verificación de la accesibilidad total?** Las comprobaciones de geometría, foco, teclado, toque y preferencias son evidencia para los escenarios ejecutados; no cubren todos los criterios ni todos los lectores de pantalla.

## Evidencia previa a publicación

- Chromium real 320x900 y 1280x900: ojo inmóvil durante presionar/soltar, apertura/cierre intermedio muestreado por cuadro, selección de texto, teclado, ocultación y borrado al abandonar, contacto táctil CDP, movimiento reducido y colores forzados. 4/4 casos anónimos aprobados; casos de cuenta autenticada reservados para CI PostgreSQL. Contraste y roles conservados.
- Laboratorio navegador con API sintética determinista: 8/8 casos de continuidad, incluye catálogos visual/inventario/modelos/clientes, tickets, devoluciones, tablero, administración y Seguridad de la cuenta, con revalidación exitosa, invalidada, respuesta Telegram deliberadamente retrasada y Back/Forward. Tolerancia ±3 px. Desktop 1280x600 para módulos de poco contenido. Los eventos del ciclo de vida se simulan de manera explícita; no equivalen a afirmar que Chromium headless empleó BFCache natural o a una prueba física de Android. La transición de alta obligatoria a recuperación de MFA conserva el contexto sin retener un nodo DOM después de ocultarlo.
- Primera reproducción integrada falló por servidor de laboratorio separado de su red de ejecución, luego por selector de prueba ambiguo con el botón de mostrar código y por apertura de hamburguesa fuera de pantalla (browser desplazó intencionalmente a la cabecera). Se ejecutó servidor y navegador en una misma sesión, selector exacto y panel ya abierto antes de medir. 14 pruebas focales integradas aprobaron (6 omisiones previstas sin credenciales de laboratorio); se amplió posteriormente a todos los módulos y la prueba de seguridad según lo indicado arriba.
- 109 Vitest, lint y build aprobados en integración inicial; la revisión final y CI exacta se registran fuera del commit tras su ejecución. No se ejecutan pruebas contra datos reales del piloto ni se altera Telegram.

### CAPA de integración CI

Run 53258485383, candidato `261ad9b`: 90 backend unit/integration, 109 Vitest, 44 E2E móvil, 44 E2E desktop, 4 E2E de seguridad aprobadas; una regresión desktop falló al cambiar de tamaño con foco en el botón Tickets (7 omisiones previstas). Los cuatro demás jobs aprobaron. No se desplegó este candidato. El callback de foco responsive dependía de la oportunidad del frame previo al commit y del foco todavía activo en el control que el breakpoint ocultaba. Se registra la intención de conservar foco y se aplica en efecto de layout más frame posterior a la sustitución de navegación; conserva foco en el destino visible, sin desplazar el documento ni enfocar otro control cuando el usuario estaba trabajando en contenido. Se agregó réplica del recorrido en navegador sintético (3/3, dos cruces por ejecución, desktop→móvil→desktop, incluido cierre de Más). Se mantiene el test original con PostgreSQL real; se exige CI exacta nuevamente.
