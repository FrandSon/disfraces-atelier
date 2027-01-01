# CAPA: movimiento perceptible y auditoría de navegación · 2027-01-01

## Alcance y origen

Base exacta `1afb26a`. En la revisión manual del piloto web se aprobaron botones y modales, pero se notificó que las animaciones apenas se veían y el logotipo no regresaba al inicio desde la modificación voluntaria de contraseña. Esta iteración conserva SRS 3.2, los dos roles internos, API, SQL, datos, diseño general y componente de menú actualmente centrado. Las alternativas de menú y selector de Inventario se evalúan en un prototipo separado, **sin implementar una composición definitiva**. No se genera APK, no se modifican credenciales ni se fusionan ramas.

### Causas y decisión

- El primer refinamiento usaba opacidad .94→1 durante 180 ms para pantallas, .84→1 durante 140 ms para fotografías, y entrada del modal de 4 px / escala .99. El efecto era deliberadamente muy tenue. El carrusel sustituyó la imagen sin trasladarla; no existía un indicador único que interpolara posición. Se midieron estados finales y se hicieron capturas estáticas, insuficientes para demostrar movimiento visible. El caso de referencia RED registra ausencia de desplazamiento >5 px y opacidad <.85.
- **Causa adicional demostrada en el bundle de producción:** el minificador serializa `210ms` como `.21s` y `360ms` como `.36s`. `Number.parseFloat` interpretaba esos valores como 0,21 y 0,36 milisegundos al invocar WAAPI/temporizador; el cierre terminaba antes de que el fondo se moviese y el fallback del carrusel cortaba su animación prematuramente. Se convierte explícitamente la unidad CSS a milisegundos y se verifica ambas representaciones. Esta diferencia sólo se detectó al ejecutar el build optimizado.
- La importación de CSS estaba presente. El modo reducido realmente desactiva animaciones; no se verificó la configuración del equipo del propietario. En KDE Plasma, una velocidad de animación instantánea puede hacer que el navegador exponga `prefers-reduced-motion: reduce`. No se cambia ni se ignora la preferencia.
- Logotipo original: durante el cambio voluntario de contraseña se renderizaba una marca no interactiva y la función inicio no cerraba ese formulario. Back cambiaba el historial subyacente sin representar el formulario. Prueba RED real: Playwright esperaba un botón Atelier · Inicio que no existía. Se integra la página voluntaria al historial en memoria; el icono regresa al catálogo, Cancelar/Atrás retornan a la vista previa, Adelante vuelve al formulario vacío. El cambio obligatorio, sesión oculta y una mutación de contraseña pendiente no muestran entrada al contenido privado. El historial sólo contiene índice opaco y época de sesión, no contraseña, UUID de recursos ni PII.
- La navegación repetida Tickets → Devoluciones para el mismo ticket ignoraba una solicitud si se había modificado la búsqueda, porque el valor de la propiedad string no cambiaba. RED con PostgreSQL real: el identificador consultado seguía siendo el escrito manualmente, no el solicitado. La intención usa un nuevo objeto por navegación; no se repite ninguna escritura. Se mantiene la guarda de borrador y reconciliación.

### Criterios de aceptación y trazabilidad

| ID | Resultado esperado | Evidencia exigida |
|---|---|---|
| MOV-01 | Páginas y contenidos entran con desplazamiento perceptible, no sólo color | muestreo rAF de desplazamiento y opacidad completa del texto durante interacción real, no nombre CSS aislado |
| MOV-02 | Indicador de pestañas sigue posición/anchura del control; contenido se revela | posición en móvil/desktop y transición observable; sin sustituir composición |
| MOV-03 | Fotos entran desde derecha/izquierda según avance/retroceso; no autoplay | medición de signo y distancia, estado accesible actual y teclado/toque |
| MOV-04 | Modal de edición entra y sale con fondo gradual; controles inertes al cerrar, foco restaurado | medición en navegador, guardas de borrador, privacidad y movimiento reducido |
| MOV-05 | Iconos y controles dan respuesta de estado útil | cambio SVG de selección/disclosure, press y feedback de éxito |
| NAV-01 | Marca desde contraseña voluntaria retorna a inicio; Back y Cancelar preservan sesión | E2E ambos anchos; campos descartados, no mutación |
| NAV-02 | Contraseña obligatoria y pendiente no permiten entrar al espacio privado | unit y E2E de respuesta retenida/rechazada; no cambio real de contraseña |
| NAV-03 | Navegación de ambos roles, enlaces internos y retorno coherentes | E2E navegación integral, historial, catálogo, tickets y devoluciones |
| MOV-06 | Respeto de reduce, presupuesto, reflow, privacidad | pruebas en navegador y guardas existentes; sin nueva dependencia o APK |

### Referencias consultadas y adaptación

- [Material Design 3: easing y duración](https://m3.material.io/styles/motion/easing-and-duration/applying-easing-duration): escalas temporales por distancia y propósito; 120/220/320/210/360 ms propios.
- [Carbon Design System: motion](https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview): diferenciar respuesta productiva breve de navegación expresiva; no copiar estilo gráfico.
- [MDN: diálogo nativo](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog) y [@starting-style](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@starting-style): comprender montaje/top layer; WAAPI para mantener modal hasta salida voluntaria e inerte sin retrasar ocultación de seguridad.
- [W3C WAI: animación de carrusel](https://www.w3.org/WAI/tutorials/carousels/animations/) y [APG](https://www.w3.org/WAI/ARIA/apg/patterns/carousel/): control manual, foto saliente decorativa y nombres del contenido activo.
- [WCAG C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39), [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/%40media/prefers-reduced-motion): respetar ajuste de sistema; no animar por fuerza. WCAG 2.3.3 (AAA) sigue siendo criterio interno adicional, no una declaración de conformidad AA.

### Implementación y tradeoffs

CSS transform y opacity (evitar animar layout); indicador medido con ResizeObserver y selección estática de fallback. Las fotografías reservan dimensiones, conservan únicamente una saliente decorativa y esperan carga para desplazar la nueva; no hay autoplay. Los cambios de ruta mantienen montados los formularios visitados y los ocultan semánticamente. Ventanas de edición y el cierre voluntario del menú conservan el diálogo abierto e inerte durante salida y liberan foco al terminar. Fondo y diálogo comparten la duración real; cuando no hay soporte de pseudo-elemento WAAPI, el fondo usa CSS. Cierre por protección de sesión, privacidad de contacto, Back/suspensión urgente y fallback sin soporte no espera por estética. No se usa captura de DOM ni se retrasa una operación de negocio.

## Verificación

Las propuestas independientes (seis menús y seis selectores) se probaron en Chromium: 24 escenarios funcionales y 21 escaneos axe sin hallazgos, incluido movimiento reducido. Son prototipos de evaluación, no funcionalidad del repositorio; aceptación y composición posterior pendientes.

Verificación local del build final: 89/89 Vitest (13 archivos), lint, typecheck y Vite build PASS. PostgreSQL 16.16 real y Chromium 158.0.8127.0; 8/8 focales (4 por 320×900 y 1280×900) PASS: muestras rAF de entrada y cierre de modal/fondo, dirección de ambas fotos, recuperación lenta/rápida sin repetición, indicador intermedio/colores forzados y navegación durante contraseña pendiente. En corridas anteriores de la progresión, 29 móvil y 31 escritorio pasaron (3 omisiones previstas totales), con fallos de selectores, cierre por unidad temporal minificada y Cancelar después de prueba errónea. Se corrigieron causas y se verificaron los focos; esas corridas no cuentan como suite final íntegra. CI web exacta pendiente al registrar el commit. Gitleaks 8.30.1 staged PASS y revisión de 21 archivos exclusivamente técnicos. JS gzip 128,87 kB, CSS gzip 10,15 kB. Sin nueva dependencia ni APK. Los resultados CI y piloto se registran por revisión. Las mediciones de vista de escritorio y emulación móvil no equivalen a Android físico, TalkBack o certificación integral WCAG/ISO. No presentar aproximaciones como certificación.

## Defensa académica

1. **¿Por qué el primer motion falló en percepción aunque existía en CSS?** Amplitud y tiempo insuficientes y oráculo incorrecto: una captura final nunca muestra el intervalo transitorio. Se cambia el criterio a muestras de movimiento y video de la interacción.
2. **¿Por qué no conservar una captura del DOM para crossfade?** El DOM autenticado puede contener datos privados. Transformar elementos vivos evita retener imágenes de sesiones o contactos y preserva semántica y guardas.
3. **¿Cómo se asegura la dirección del carrusel?** El avance conserva dirección explícita incluso al pasar de último a primero. La imagen anterior sólo es decoración, la nueva conserva nombre accesible; únicamente se anima el cambio iniciado por el operador.
4. **¿Por qué no usar una biblioteca de animación?** Los requerimientos se cubren con CSS/SVG y WAAPI nativas. Menos dependencias y bundle, sin coste ni complejidad adicionales.
5. **¿Cómo se corrigió la vuelta al inicio sin reducir seguridad?** El formulario voluntario participa del historial de la sesión; el obligatorio y la operación pendiente bloquean navegación. La sesión y contenido protegido continúan sujetos a los mismos controles de API.
6. **¿Por qué no decidir ya menú y pestañas?** Son decisiones de interacción reversibles de diseño que el propietario expresamente quiere elegir. Los prototipos comparan alternativas y conservan la aplicación estable hasta su autorización.

### CAPA del contraste durante animación

Primera CI del candidato cd82953: backend 69 pytest PASS, navegador móvil 30 PASS/2 omisiones/1 FAIL en reflow con axe (Tablero y auditoría, dos fechas pequeñas a 4,26:1 durante la entrada). Escritorio 32 PASS/1 omisión, 0 preauth 429 en ambas; frontend/seguridad/SQL/contenedor PASS. No se desplegó ese candidato. Causa: desvanecer todo un contenedor reduce transitoriamente el contraste aunque el estado final cumpla. Se conserva movimiento visible mediante desplazamiento de 20 px y escala del modal con opacidad completa del contenido; se anima únicamente la opacidad del backdrop. Los oráculos de movimiento exigen transform real y opacidad 1 del texto, sin deshabilitar axe ni esperar para ocultar un defecto.
