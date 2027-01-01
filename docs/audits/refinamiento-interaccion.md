# Refinamiento de interacción y movimiento — verificación de versión web

**Base:** 1bb7535ec712c6e8974638699d031ca954cc48ca. Alcance interno SRS 3.2: dos roles (administrador, empleado), cliente como registro protegido, no un tercer actor con sesión. Preservar identidad borgoña/marfil, arquitectura API, seguridad, datos, reglas de alquiler, RC3 y piloto aislado. Sólo web; el APK y su gate final quedan pospuestos explícitamente.

## Referencias y decisiones

- [Material Design, duraciones y curvas](https://m3.material.io/styles/motion/easing-and-duration) y [Carbon, motion](https://www.carbondesignsystem.com/building-blocks/foundations/motion/overview): acciones frecuentes rápidas y sobrias, salida más breve; un pequeño conjunto de tokens.
- [Adobe Spectrum, fundamentos](https://spectrum.adobe.com/foundations/motion/motion-fundamentals) y [comportamientos](https://spectrum.adobe.com/foundations/motion/motion-behaviors): sólo propiedades necesarias, cambios interrumpibles, distancia limitada, retroalimentación clara. No copiar marca ni instalar otra librería de diseño.
- [Shopify, formularios](https://shopify.dev/docs/apps/design/user-experience/forms) y [botones](https://shopify.dev/docs/api/app-home-ui-extension/latest/web-components/actions/button), [GOV.UK, jerarquía de acciones](https://design-system.service.gov.uk/components/button/): primarios para avanzar/confirmar, secundarios para alternativas, texto para consultas de apoyo.
- [WAI APG, diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [WCAG 2.2 H102](https://www.w3.org/WAI/WCAG22/Techniques/html/H102), [C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39): HTML nativo, foco y preferencia del sistema; no afirmar conformidad total por estas técnicas.

## Requisitos derivados y aceptación

| ID | Riesgo | Cambio medible | Evidencia prevista |
|---|---|---|---|
| INT-01 | P2 | Edición modelo, detalle/alta unidad, contacto y menú móvil centrados; ancho adaptable, no invade bordes; tallas 26/36/46 rem, altura contenido o máximo viewport | Playwright, cintura de 320/1280, 390×500, capturas |
| INT-02 | P1 | Dialog conserva borrador, escrituras pendientes, reauth, Escape, Back, retorno/trampa de foco; pérdida de soporte animación no impide cerrar | Vitest roja/verde, E2E guardas y foco, privacy |
| INT-03 | P2 | Tasa de incidencias compacta: cuatro filas iniciales, Ver más/menos y SVG, aria-expanded/controls, carga adicional separada; no nueva consulta al contraer | Vitest red/green, recorrido tablero |
| INT-04 | P2 | Roles semánticos y jerarquía: navegación, paginación, reset, consultas y cancelaciones discretas; seguridad y cobros no cambian | auditoría visual por rol y pantalla, pruebas funcionales |
| INT-05 | P2 | Movimiento con propósito de 90/140/180/110ms, indicador, imagen, filtro, tab, diálogo, éxito/error; preferencia reducida y sin loop ni snapshots de DOM | estilos computados, CPU 4x laboratorio, axe, inspección de código |
| INT-06 | P1 | Sólo web durante revisión; Android PR y push omitidos sin pin exacto del propietario; no falsear gate Android | CI exacto commit, job Android debe quedar skipped |

### Inventario de interacciones y justificación

| Pantalla | Patrón |
|---|---|
| Acceso / recuperación / contraseña | envío primario, recuperación/cancelación secundaria, foco y validación sin animar datos privados |
| Catálogo visual / ficha | carrusel manual y puntos con transformación del indicador sin reflow; SVG en acciones, imagen entra con leve cambio de opacidad |
| Inventario / modelos | lista y edición/alta en diálogo nativo centrado, formularios agrupados; continuar ticket y guardar mantienen prioridad |
| Clientes | registro interno; contacto compacto de cierre inmediato por privacidad; filtro/localización y acción textual |
| Tickets / detalle / emisión | nuevo ticket y confirmación de operación primarios; detalle/paginación/volver de bajo peso; se conservan resúmenes monetarios, flujo y revisión explícita |
| Devoluciones | registrar recepción/liquidación/compensación conservan guardas; añadir incidente secundaria, retirar borrador/paginar/cancelar textuales |
| Tablero / bitácora | consultar primario, disclosure de tasas y paginar/actores de bajo peso, sin ocultar mensajes de vigencia ni trazabilidad |
| Administración / personal / tarifas | permisos, códigos y tarifas conservan confirmación; gestionar cuenta discreto, mantener formularios inline donde ya estaban (no paneles laterales) |
| Navegación / overlays | vista/pestaña se revela sin desmontar estado, menú móvil centrado; barra lateral de escritorio persistente sólo navegación; reauth y confirmación ya modales |

**Criterios WCAG aplicables:** 1.3.1, 1.4.3, 1.4.10, 1.4.11, 2.1.1, 2.1.2, 2.4.3, 2.4.7, 2.4.11, 2.5.8, 3.2.1, 3.3.1, 3.3.4 y 4.1.2/4.1.3. Se conserva 44 px como objetivo interno superior a mínimo AA, `prefers-reduced-motion` y 2.3.3 (AAA como objetivo adicional). Sin certificación ISO 9001, ISO/IEC 25010:2023, WCAG ni OWASP. Trazabilidad, revisión independiente de especificación y estándares, prevención de regresiones y riesgos residuales documentados.

## Defectos y correcciones

- RED: el test de tasas esperaba ocultar la sexta unidad, pero se renderizaban las ocho; nueva divulgación y cache local resolvieron las aserciones, y se añade verificación de paginación y foco estable.
- CAPA de autoauditoría: el primer toggle de tasas bajaba fuera del viewport al abrir; RED de orden público, se mantiene el toggle antes de las filas adicionales, cuatro iniciales (una fila al ancho de escritorio). Sin salto del control ni solicitud duplicada.
- RED navegador real en BASE: el modal de edición anterior estaba desplazado 400 px respecto al centro; se validó la nueva geometría en los dos tamaños.
- CAPA entorno: el wrapper Chromium del cloud carecía del ejecutable real; una corrida no inició navegador. Se descartó como evidencia funcional y se usó Chromium 158 headless de laboratorio; PostgreSQL 16.16 real con paquetes oficiales y SHA256 contrastado. No se modificaron pruebas ni límites de preauth para ocultar el fallo.
- Typecheck detectó atributo className duplicado en Administración durante desarrollo; corregido; compilación y lint posteriores aprobaron.
- RED compatibilidad: simulación de excepción de Web Animations dejó el cierre sin completar; se añade fallback inmediato y se prueba de nuevo. No afecta seguridad; interfaz vuelve a ser operable si se carece de animate/inert.

## Defensa académica

1. ¿Por qué diálogo nativo en lugar de un drawer personalizado? El top layer bloquea correctamente el fondo y conserva semántica, control de foco e historial. Sólo cambia la presentación; se reutilizan las guardas.
2. ¿Por qué no usar biblioteca de animaciones? CSS y Web Animations cubren el caso sin más dependencias, tamaño, vulnerabilidades ni asincronía de operaciones. Tokens permiten coherencia y mantenimiento.
3. ¿Por qué no animar todos los cambios? Movimiento comunica causa/efecto y no compite con operaciones. En sesiones privadas, ocultación inmediata; no retardar seguridad por estética.
4. ¿Por qué se conserva un botón sin fondo y no un enlace? El control actúa sobre el estado o una consulta, no navega. La semántica native permite teclado y estado accesible.
5. ¿Cómo se verifica calidad? Baseline y candidato, RED/GREEN, pruebas con PostgreSQL real, teclado/reflujo/axe, contraste y capturas. Medición de frames con CPU emulada no es experiencia física ni certificación.
6. ¿Por qué no generar APK aún? Evitar compilaciones que quedarían obsoletas y preservar presupuesto; Android permanece NE hasta autorización explícita y pruebas de entrega.

## Revisión de código en dos ejes

**Estándares** (base fija 1bb7535, DESIGN, HANDOFF, GLOSSARY y SRS): los componentes conservan sus seams existentes, props semánticas, CSS tokens y el historial de overlays. Se identificó la excepción de `animate()` como bloqueo potencial de cierre y se corrigió con fallback (RED/GREEN). La presentación de tasas adicionales se centraliza en RateRows para evitar duplicación; no se modifican contratos, dependencias, backend, SQL, autenticación o controles de autorización. La guarda de Android restringe, no amplía, el disparo por PR de rediseño; el job omitido no equivale a un gate aprobado. Revisión separada del alcance; no se atribuye a un modelo o agente externo sin evidencia.

**Especificación**: todas las ventanas laterales de edición/consulta se centran (incluido menú móvil); la navegación persistente de escritorio no es una edición ni una consulta. El control Ver más queda antes del contenido revelado para conservar posición y foco. Transiciones con propósito (sin animación de ocultación de contacto o sesión, sin crear una cuenta cliente); no se añaden librerías, movimientos de saldo ni módulos fuera del SRS. La aceptación física, Android del nuevo candidato y lectores de pantalla humanos siguen pendientes de aprobación web.

Riesgos residuales: no se mide RCAL01 como tarea humana; emulación de CPU/sistema de gráficos de laboratorio no equivale a Android real; los formularios de detalle largo precisan scroll interno, verificado con viewport de baja altura.

## Evidencia local final, 1 enero 2027

- PostgreSQL 16.16 real (migraciones 0001–0005) y Chromium 158.0.8127.0 headless en loopback. Semilla sintética ampliada únicamente en laboratorio: 9 clientes, 14 modelos, 35 unidades, 9 tickets y escenarios de devolución/incidencia. Dos roles.
- Typecheck, lint, build y 86 Vitest/12 archivos PASS; dos RED/GREEN de divulgación y fallback, y verificación de paginación. 47 E2E PASS / 3 omisiones justificadas en candidato previo a microajuste final; 10 E2E focalizadas PASS sobre modales, privacidad, escritura, teclado, viewport 390×500 y preferencia reducida. Cero preauth 429 en ambas corridas; CI completa del SHA definitivo pendiente.
- Auditoría comparativa real: 78 capturas base + 82 finales a 320 y 1280 px, ambos roles, todos los recorridos enumerados. 82 escaneos axe sin hallazgos, cero desbordamientos de página y modal, imágenes rotas o excepciones. 1.342 estados de botones inspeccionados, ninguno con ancho/alto menor a 44 px; se excluyen controles que no estaban visibles/operables en esos estados. Se verificó que el toggle de tasas no cambia más de 5 px de posición al desplegar.
- Geometría a 320×900: edición de modelo 320×900 → 288×648, alta unidad 320×900 → 288×624, menú 288×900 → 288×402, contacto 288×261 → 288×263 (borde), detalle largo 288×868 con scroll interno y márgenes. Escritorio 1280×900: edición 480×900 lateral → 576×526 centrado; alta 480×900 → 736×482; detalle 480×900 → 736×856, centrado; contacto 416×212.
- Medición instrumental de 500 ms durante apertura en candidato equivalente anterior al fallback y a la divulgación final: en escritorio 30 intervalos, p95 16,7 ms, máximo 16,8 ms; móvil 320 con CPU emulada 4×, 18 intervalos, p95/máximo 83,4 ms (corrida previa 23, p95 66,7 ms, máximo 100 ms). Es simulación de carga/render headless con eventos y layout, no FPS del teléfono; existe margen de mejora en equipos lentos, por eso se evita animar fondo completo en móvil, no hay bucles y se ofrece reducción de movimiento. No se declara fluidez de 60 FPS en Android.
- Comparativas visuales y evidencias completas privadas; no se publican screenshots ni datos de usuario en el repositorio. No se ejecutó ningún build Android durante este refinamiento. Aprobación web humana pendiente.
