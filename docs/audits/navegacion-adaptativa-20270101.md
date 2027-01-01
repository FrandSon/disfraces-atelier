# Navegación adaptativa elegida · 2027-01-01

**Base:** `3aae91369184664e23db1ea809b51c48fc4faf34`, piloto sintético web vigente. Alcance SRS 3.2 interno, dos roles. La elección de diseño posterior a los prototipos M1–M6 y T1–T6 es M5+T1 en móvil y M1+T1 en escritorio. Se conserva identidad marfil/burdeos, datos, API, PostgreSQL, guardas de sesión y formularios. No se compila APK ni se fusionan ramas.

## Investigación y decisión

- [Material Design 3: navigation bar](https://m3.material.io/components/navigation-bar/guidelines): los destinos primarios van abajo; al bajar por el contenido puede ocultarse la barra y al invertir el scroll reaparece. Se mantiene el estado del destino, el texto junto a los iconos y se evita convertir los gestos en el único modo de navegar. La recomendación para lector de pantalla es no ocultar: en web no se detecta de forma fiable qué tecnología de asistencia está activa, por ello se ofrece una recuperación explícita operable con teclado/tacto y la opción de persistencia, sin inferir discapacidad.
- [Apple HIG: tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars) y [UI toolkit: minimize on scroll](https://developer.apple.com/videos/play/wwdc2025/284/): minimizar al desplazarse y expandir al hacer el movimiento inverso; la orientación debe seguir siendo predecible. Adaptación al diseño propio, no reproducción de una identidad visual.
- [W3C WCAG 2.4.11](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum), [F110](https://www.w3.org/WAI/WCAG22/Techniques/failures/F110), [C34](https://www.w3.org/WAI/WCAG22/Techniques/css/C34): un footer fijo no debe ocultar el componente enfocado ni impedir acceso con zoom, orientación limitada, teclado o lector. Reservar espacio, revelar por foco y alternativa visible. Mantener preferencia de movimiento reducido.
- [W3C APG Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/) y [teclado](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/): selector horizontal, nombres completos, estado perceptible, alternativas de teclado al gesto, sólo el contenido del apartado activo en el recorrido. Indicador se desplaza al apartado visible; no se sustituye por navegación sólo con gesto.
- [Carbon motion](https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview) y [MDN SVG pathLength](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/pathLength), [stroke-dasharray](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/stroke-dasharray), [stroke-dashoffset](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/stroke-dashoffset): microinteracciones breves y significativas, trazos normalizados, estados visibles y ningún bucle decorativo. La identidad de los pictogramas y su texto alternativo no dependen de una animación.

## Contrato de experiencia

1. Móvil: accesos Inventario, Tickets, Devoluciones y Más. Más organiza Tablero/Administración sólo si administrador, y cambiar contraseña para ambos roles. No hay hamburguesa o acceso de contraseña en encabezado normal, pero permanece terminar sesión arriba a la derecha. Scroll descendente oculta barra, ascendente revela; alternativa de toque y teclado visible, orientación y foco conservados, option de persistencia. No se oculta por una pulsación o movimiento horizontal del carrusel.
2. Escritorio: botón del menú con tres líneas persistentes en el mismo SVG que se transforma en flecha al abrir, y panel que se desliza al abrir/cerrar; cambiar contraseña y salida en panel. En contexto de sesión protegida/cambio obligatorio no debe perderse la posibilidad legítima de salida ni exponerse el espacio privado. Logo regresa al catálogo desde contraseña voluntaria.
3. Inventario T1: pestañas en una fila, subrayado móvil y desplazamiento horizontal interno cuando no quepan; selección, foco, nombres y lectura completos. Escritorio aprovecha el ancho sin separación innecesaria.
4. Animación SVG: la transición tiene propósito (entrada breve, trazo de línea, cambio de estado, giro/transformación). Evitar destellos o bucles, preservar pictogramas útiles y contraste del contenido; respetar reduce y colores forzados. No utilizar porcentajes como longitud del camino en una animación de trazo.
5. No sacrificar los flujos validados: cambios de contraseña pendientes/obligatorios, cerrar sesión, RBAC, navegación histórica, contacto privado y borradores. No crear funciones cliente ni alterar datos.

## Oráculos de aceptación

| ID | Caso | Resultado |
|---|---|---|
| NAV3-01 | 320/390 px, dos perfiles, acceso de pie | cuatro destinos, sólo admin tiene dos entradas adicionales, contraseña en Más, salida en cabecera |
| NAV3-02 | scroll vertical real de contenido largo | ocultación perceptible al bajar, reaparición al invertir, explicit reveal/keyboard accesible y sin elementos interactivos invisibles |
| NAV3-03 | navegación 1280 px | botón morfa líneas/flecha, panel se desliza y conserva foco, opciones cuentas dentro del panel |
| NAV3-04 | T1 con ancho limitado, zoom, teclado | subrayado sigue selección, scroll interno sin overflow documento, panel útil y en foco, reflow |
| NAV3-05 | SVG normales/reduce/forced colors | trayectoria o transformación observables en estado normal, sin movimiento extra cuando reduce; nombres y señal de estado sin animación |
| NAV3-06 | flujos críticos reales | RBAC, historial, cambio voluntario/obligatorio-pendiente, borradores, reauth, teclado, retorno al inicio y logout |
| NAV3-07 | gate web | pruebas integradas, axe durante movimiento, CI, vídeo navegador real, piloto específico; ningún APK ni merge |

## Defensa académica

- **Por qué dos variantes:** tareas de operación frecuentes al alcance del pulgar, mientras escritorio aprovecha espacio de panel y teclado; la lógica del dominio no cambia.
- **Por qué no ocultación por gesto único:** una acción exclusivamente gestual puede excluir teclado/lector/movilidad reducida. La alternativa explícita y el control de persistencia normalizan recuperación.
- **Por qué animar la geometría y no toda la transparencia:** el CI previo detectó contraste temporal insuficiente. Transformaciones, trazo y fondos decorativos transmiten continuidad sin reducir contraste de texto.
- **Por qué conservar la guarda de sesión durante navegación:** el menú es presentación; no concede permisos. Las restricciones API, reautenticación, protección de borradores y sesión siguen siendo las únicas fuentes de autorización.

## Implementación y revisión independiente

- El menú fijo móvil conserva destinos frecuentes y Más se presenta como hoja inferior. El desplazamiento vertical intencional acumula umbrales de 40 px descendentes y 14 px ascendentes; no cambia la reserva de espacio al ocultar. La preferencia de mantener visible se conserva durante la sesión. El lector de pantalla dispone de un botón explícito; teclado, edición, diálogo abierto, viewport corto o movimiento reducido evitan la ocultación automática.
- El panel M1 forma parte del grid de escritorio y queda inerte al cerrar; el mismo SVG transforma dos trazos para construir la flecha hacia la izquierda, conserva su eje central. La hoja inferior comparte cierre/historial/foco con Drawer, sin alterar las obligaciones de sesión.
- T1 mantiene un grupo de botones nativos con `aria-pressed`, no roles ARIA tabs parciales; Tab/Enter y deslizamiento interno con aviso visible. Al volver mediante historial, restaura la selección/foco dentro de la tira. [Material 3 Tabs](https://m3.material.io/components/tabs) y [WCAG Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow) respaldan la variante scrollable y el reflujo del contenido general.
- Las formas SVG en controles y marca trazan el segmento final de su longitud real durante 300 ms al entrar a vista o responder a una acción; se mantiene al menos 72% del contorno de controles sin rótulo visible, y al menos 52% de los etiquetados. No se modifica la opacidad de los textos, se excluyen los trazos con animación propia, la animación se cancela al ocultar y no se activa con reduced motion o forced colors. [MDN getTotalLength](https://developer.mozilla.org/en-US/docs/Web/API/SVGGeometryElement/getTotalLength) y [IntersectionObserver](https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver) sustentan la geometría y la detección de visibilidad sin bucles.
- CAPA de las revisiones cruzadas: eliminar selector anterior de grid (podía conservar un gutter de 15 rem cerrado por especificidad); seleccionar Más incluso con colores forzados; reconocer texto realmente visible para controlar amplitud del trazo; foco explícito al cerrar o sustituir la navegación. Pruebas iniciales rojas del diseño anterior y evidencia de pruebas verdes en navegador; gates CI se verifican sobre SHA exacta antes del despliegue.
- Limitaciones: animación de elementos decorativos no equivale a certificación WCAG; no se detecta automáticamente un lector móvil, la persistencia es una preferencia accesible de la sesión, y el método de recuperación no depende de un gesto. La aprobación física en Galaxy A16 y la revisión de un lector de pantalla real quedan abiertas. No se generan APK, no hay merge, SQL/API ni cambio de credenciales.
