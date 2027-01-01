# Refinamiento de interacción tras evaluación manual
Base de trabajo: `10425b15`, PR #2. Alcance SRS 3.2 interno (administrador y empleado); clientes son registros, no actores autenticados. Sin alteración de permisos, API, SQL, precios, sesiones ni infraestructura.

## Matriz de controles
| ID | Problema observado / criterio | Decisión y entrada de verificación |
|---|---|---|
| UX-R01 | Inicio identificable para ambos perfiles | Catálogo visual interno como entrada común; conserva tablero y administración exclusivos. Regresión App/Vitest y e2e. |
| UX-R02 | Edición de modelo y contacto al pie de una lista | Panel lateral inmediato con encabezado contextual y carga/error; contacto sólo visible mientras el panel está activo. |
| UX-R03 | Marca sin navegación | Botón semántico de inicio con icono y nombre accesible; oculto como acción cuando la sesión está protegida. |
| UX-R04 | Cierre inconsistente | Área exterior, X con nombre, Escape y Back del historial; comprobar retorno de foco y protección de cambio pendiente/resultados inciertos. |
| UX-R05 | Botón redundante de ficha | Objetivo de tarjeta semántico, no anida controles. Foco visible, nombres y controles de fotografía independientes. |
| UX-R06 | Fotos sólo en ficha | Carrusel manual de fotos auténticamente disponibles, flechas, teclado, gesto opcional, contador, sin autoplay. Sólo el modelo con cuatro fotos tiene controles; no se inventan otras vistas de las prendas. |
| UX-R07 | Botón volver desproporcionado | Flecha SVG con objetivo táctil ≥44 CSS px, título y nombre accesible; búsqueda, registros ya cargados, desplazamiento y foco retenidos. |
| UX-R08 | Restauración incorrecta | Ruta explícita de catálogo, ficha y otros módulos. Historial opaco por sesión (no objetos de negocio en History ni almacenamiento local). Diferencia entre volver, tab y marca. |
| UX-R09 | Cierre de confirmaciones y autenticación | Cancelar por backdrop no ejecuta operación; se mantienen confirmación y reautenticación. |
| UX-R10 | Draft accidental | Registro de cambios por formulario; mantener/descartar explícitamente, impedir salida durante escritura o conciliación incierta. |

| UX-R11 | Recuperación de devolución al pie del resultado | Enfocar ficha consultada; conservar borrador ante fallo de lectura y exigir descarte explícito antes de sustituirlo. |
| UX-R12 | Atrás nativo | Dispatcher Android a evento de cancelación del diálogo activo y, si no hay diálogo, historial WebView. Prueba física pendiente. |

## Diagnóstico
La pantalla de administración inicial era el tablero; empleado iniciaba en la lista de unidades. El catálogo retenía la ficha en estado local sin integración con historial; formularios de modelo/contacto estaban tras listas; el panel no tenía cierre de backdrop; el botón de marca era un span; las tarjetas tenían botón textual de ancho completo. Red inicial UX-R01 en Vitest: búsqueda de catálogo no presente. Evidencia de otros hallazgos procede de inspección y observación manual del propietario, no se atribuye una reproducción local de navegador que no llegó a ejecutarse.

## Verificación y limitaciones
- 80 pruebas frontend aprobadas en primera corrida de los nuevos controles (incluye contacto, fotos y retorno al listado), lint, typecheck y compilación; repetir sobre commit final.
- Revisión independiente de estándares y especificación: se detectaron sentinelas de historial huérfanos, borrado de borrador por navegación, foco de contacto deshabilitado, pérdida de contexto por navegación múltiple, fotos con pinch bloqueado, estado de modelo obsoleto y conflictos entre editores. Se ajustaron estos puntos y se ampliaron pruebas; revisión dinámica pendiente.
- Se añadieron e2e de historial real, paneles, contacto, fotos, teclado, toque y axe, además de adaptar recorridos antiguos al inicio nuevo. No alterar oráculos de seguridad ni permisión.
- Chromium local: binario del sistema ausente tras reinicio; instalación Playwright devolvió 403. PostgreSQL local tampoco disponible en este entorno. Usar runners públicos gratuitos ya autorizados; no probar contra piloto con credenciales del propietario.
- Manual físico, TalkBack, AT desktop, tiempos de tareas humanas, tablet y evidencia visual final pendientes (capturas sintéticas CI acotadas a 4 PNG / 5 MiB, retención 1 día). No se declara conformidad WCAG, ISO ni OWASP.
- Revisar WCAG 2.2 2.1.1/2.1.2, 2.4.3/2.4.7/2.4.11, 2.5.1/2.5.2/2.5.7/2.5.8, 1.4.10/1.4.11, 4.1.2/4.1.3. Calidad: capacidad de interacción, seguridad, fiabilidad, mantenibilidad; gestión de defectos y retesteo tipo CAPA, no certificación ISO.
- No promover RC3 ni modificar main. Piloto de rediseño actual conserva la última versión desplegada anterior hasta nueva verificación y autorización de publicación.

## Defensa
**¿Por qué un panel nativo?** Una tarea contextual de edición o lectura conserva el listado y permite modal con foco y cancelación; un formulario al pie es menos descubrible, una nueva pantalla agrega navegación. El panel requiere control explícito de foco, historial y borradores.
**¿Por qué el historial sólo conserva índices?** Evita persistir información interna y permite invalidar rutas al cerrar sesión. La ruta real vive en memoria; el servidor sigue autorizando cada solicitud.
**¿Por qué no agregar fotografías de otros modelos?** Mostrar una imagen no vinculada al modelo sería engañoso; se usan sólo los recursos del catálogo de laboratorio existentes y se ocultan controles para una sola foto.


## CAPA: primer gate remoto de ampliación
SHA db12280, CI 53081378428: 4/5 jobs CI y Android aprobado (compilación y emulador). Backend ejecutó 38 E2E PASS, 3 omisiones justificadas y 7 FAIL al final de desktop, todos antes de entrar al nuevo módulo, sin localizar la sesión autenticada. Los cuatro casos nuevos móvil pasaron, incluyendo CDP touch y axe. La hipótesis técnica fuerte es el límite de pre-sesión: máximo 39 nuevos nonces exitosos; el 40.º bloquea el origen por 600 s (auth.py), condición compatible con la posición tardía de los fallos. La primera corrida no publicó el log HTTP, por lo que no se atribuye como confirmado el código 429. Se mantiene el límite de producción y se separan dos instancias desechables por proyecto de navegador, con origen loopback y secretos efímeros distintos, fixtures de negocio independientes por dispositivo y misma base de laboratorio. Se añade prueba real del límite y reutilización del nonce (no se reduce la seguridad) y conteo 429 sin datos confidenciales para CI. Repetir todos los E2E, no sólo los fallidos; conservar la primera corrida.


### CAPA verificada
SHA e327035, CI 53082249621 y Android 53082249620: seis controles aprobados, 68 pytest (incluye prueba nueva de preauth), 80 Vitest, 22 E2E móvil y 23 desktop aprobados / 3 omisiones de alcance (45/48), cero 429 de preauth en ambos laboratorios. CDP swipe, historial con dos búsquedas y scroll real, paneles, backdrop tablet y axe pasaron. Sin vulnerabilidades conocidas en los escaneos ejecutados; no se declara certificación. Capturas sintéticas 4 PNG, 398041 bytes dentro de cuota. Revisión visual de la captura móvil anterior detectó título largo que expulsaba X a una segunda fila y selector 3+1; se ajusta exclusivamente CSS para alinear X con encabezado y cuatro apartados en cuadrícula 2×2 a ≤420px. Nueva corrida requerida para el árbol final.

### Validación exacta y revisión posterior
SHA `4ed52c9`, CI 53082866921 + Android 53082866821: seis controles SUCCESS, 68 pytest, 80 Vitest, 45 E2E (22 móvil, 23 escritorio), 3 omisiones justificadas, cero preauth 429; captura sintética 320/1280 confirma X alineada con título, dos filas de tabs equilibradas en móvil y panel contextual. Tablet simulada 768 y backdrop ejercitados; swipe CDP de un dedo, teclado y axe aprobados. Imagen física/táctil multitouch, Android Back físico y TalkBack/AT escritorio siguen NE. PR Android compilado e instalado API35, sin origen de piloto; job especial conectado omitido por pin SHA no actualizado, por lo que no se entrega un APK nuevo conectado ni se modifica el piloto.

Revisión independiente posterior (estándares/especificación): las ocho correcciones satisfacen el alcance, ningún bypass nuevo identificado. Detectado P2 adicional: consultar versión 409 podía forzar remount de todos los editores de una unidad y perder borradores no guardados. Se reproduce red en test de catálogo; se separa actualización tras guardado de lectura por conflicto, se bloquea edición mientras guarda otro borrador o cambia versión, y se conservan ambos en modo lectura hasta descarte explícito. Test de regresión green y 81/81 Vitest, lint/typecheck/build locales. Mejora gramatical del contador singular. Nueva revisión CI exacta pendiente.
