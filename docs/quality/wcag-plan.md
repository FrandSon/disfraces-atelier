# Matriz de evaluación WCAG 2.2 A y AA · F7

[Fuente normativa W3C](https://www.w3.org/TR/WCAG22/) y [WCAG2ICT](https://www.w3.org/WAI/standards-guidelines/wcag/non-web-ict/) para software no web. **F7: evidencia local parcial, no conformidad completa.** No sustituye los textos y excepciones oficiales. Aplicar criterios a páginas completas y procesos completos: login, recuperación, dashboard, inventario, cotización/reserva/emisión/entrega, devolución/liquidación, tarifa/personal y auditoría; estados normal, hover/foco, carga, vacío, error, conflicto, sesión expirada, offline, confirmación, éxito. Incluye diálogos, navegación, notificaciones y error 401/403.

Pruebas: escritorio Chrome/Firefox/Edge/Safari según disponibilidad; teclado, lector NVDA u Orca (anotar versión), zoom 200% texto y 400% reflow/equivalente 320 CSS px; ancho 320 y 1280, teclado móvil, orientación, TalkBack en APK Android físico. Revisar árboles de accesibilidad manualmente. Automatizar axe/Playwright y lint JSX al existir implementación; hallazgos automatizados no evidencian totalidad. Estados: **EP** = evidencia parcial positiva en alcance indicado, no cierre normativo; **NE** = criterio o aspecto no verificado; **NA-S** = sin feature en alcance actual por inspección de frontend/contrato, justificar y reabrir al cambiar; **B** = brecha de cobertura/de producto pendiente. No se utiliza PASS completo mientras falten procesos, estados, navegador o AT. Revisión F7 de estándar sobre `1a4229a` y correcciones locales (véase [CAPA F7](phase7-audit.md)); 42 pytest PG real más guard de configuración productiva ensayado por separado, 26 Vitest, 15 E2E ejecutadas Chromium real (320/1280; skip intencional reflow desktop), 7 pruebas JVM. No equivale a una auditoría por lector de pantalla.

**Evidencia abreviada utilizada aquí:**
- **F3**: [verificación de wireframes y contraste](../design/verification.md), muestra de diseño, no producto final.
- **E-H**: `frontend/e2e/health.spec.ts`, teclado, foco, health, reflow, axe login.
- **E-S**: `frontend/e2e/session.spec.ts`, login, rol, logout/reload, offline, caché sin API, protección de página restaurada mediante eventos y reloj virtual idle.
- **E-R**: `frontend/e2e/reflow.spec.ts`: cinco vistas admin a 320 CSS px; documento y botones nav sin overflow en texto raíz 200%, espaciado y combinación; axe conjuntos wcag2a/2aa/21a/21aa/22a/22aa sin serias/críticas en vistas ensayadas. Bypass CSP **solo** para esta simulación de hoja de usuario; no se modificó CSP de producto.
- **E-A**: `frontend/e2e/admin.spec.ts`: alta personal, reauth, Escape y reapertura sin contraseña retenida, código de activación y ocultación, auditoría.
- **E-T**: `frontend/e2e/rental.spec.ts`, emisión, recepción y liquidación real; retención USD 30 de cargo USD 35.
- **U**: Vitest funcional, etiquetas, error 422 y preservación de borrador; lint jsx-a11y y TypeScript/build. Consultar [informe F7](phase7-audit.md). Todas son muestras.
- **I**: inspección estática de index/App y componentes, contrato OpenAPI y CSS — indicio, no prueba AT.
- **K**: comprobación independiente Chromium 320: primer Tab enfoca vínculo de salto, Enter→Tab enfoca usuario, login completo por teclado; transferencia inventario→ticket enfoca H1. Hallazgos iniciales de diálogo/nombre/tamaño se corrigieron con regresiones E-A/E-R (CAPA 07-05/06/07).

| Criterio | Nivel | Escenario/validación específica (T07/V24/V25/V26) | Estado y evidencia observada / pendiente |
|---|---|---|---|
| 1.1.1 | A | Iconos y gráficos con nombre/alternativa; decoración ignorada por AT, controles comprensibles. | EP · I/E-R/E-H: controles con texto/alternativas de marca; revisar toda iconografía/recibos y lector real. |
| 1.2.1 | A | Candidato NA si no hay audio/vídeo pregrabado; si se añade, alternativa. | NA-S · I: no audio ni vídeo pregrabado en servicios/pantallas. |
| 1.2.2 | A | Candidato NA sin medios sincronizados pregrabados; verificar subtítulos si se añade. | NA-S · I: no medios pregrabados sincronizados. |
| 1.2.3 | A | Candidato NA sin medios pregrabados; alternativa/descripción pertinente. | NA-S · I: no vídeo/audio pregrabado que requiera alternativa. |
| 1.2.4 | AA | Candidato NA sin emisión en directo; comprobar subtítulos si se incorpora. | NA-S · I: no emisión multimedia en directo (tablero son datos, no streaming audiovisual). |
| 1.2.5 | AA | Candidato NA sin vídeo pregrabado; descripción auditiva si se incorpora. | NA-S · I: no vídeo pregrabado. |
| 1.3.1 | A | Encabezados, tablas de inventario/estado, roles, labels y relaciones semánticas correctas. | EP · E-R/E-H/U: campos etiquetados, semántica HTML y listas; verificar relaciones en todos errores, tarjetas y AT. |
| 1.3.2 | A | Orden DOM/lectura comprensible en layouts 320/1280 y modal liquidación. | EP · K/E-R: flujo de documentos y reflow en muestras; lectura lineal con lector pendiente. |
| 1.3.3 | A | Instrucciones no dependen de forma, posición, color, sonido o tamaño. | EP · I/E-T: acciones e instrucciones textuales; revisión completa con usuario/AT pendiente. |
| 1.3.4 | AA | Rotación portrait/landscape sin bloqueo salvo excepción legítima. | NE · diseño adaptable; rotación real y teclado Android pendientes. |
| 1.3.5 | AA | Propósitos autocomplete aplicables (p.ej. username/current-password), no inferir dato ajeno. | EP · I/E-H/E-A: autocomplete username/current-password/new-password/one-time-code; probar gestor/autofill real y demás campos. |
| 1.4.1 | A | Estado y errores con texto/ícono etiquetado, no solo rojo/verde. | EP · I/E-T/E-R: estados con texto e icono, no solo color; revisar todos errores/conflictos. |
| 1.4.2 | A | Candidato NA sin audio autoplay; si existe audio >3 s verificar control. | NA-S · I: no audio autorreproducido. |
| 1.4.3 | AA | Ratio 4.5:1 normal, 3:1 grande en estados reales y fondos. | EP · F3 ratios de diseño y axe E-H/E-R sin serias/críticas; verificar contraste final de cada estado y diálogo. |
| 1.4.4 | AA | Aumento texto al 200% sin pérdida de controles o funcionalidad. | EP · E-R: raíz 200% simulada, 320 px, 5 vistas y ancho de documento/nav sin desborde tras CAPA 07-07; zoom navegador real y formularios expandidos pendientes. |
| 1.4.5 | AA | Texto real salvo excepción oficial; etiqueta logos/recibo si corresponde. | EP · I: textos HTML, marca y iconos decorativos; revisar cualquier imagen/recibo nuevo. |
| 1.4.10 | AA | Reflujo a 320 CSS px sin scroll horizontal indebido, formularios y menú. | EP · E-H y E-R: 320/1280 y sobreescritura, cinco vistas normal/200%/espaciado sin scroll horizontal de documento probado; zoom real al 400%, tablas y estados profundos pendientes. |
| 1.4.11 | AA | Ratio ≥3:1 para controles y gráficos relevantes, borde y foco. | EP · F3 bordes/foco y E-R; revisar contraste final de iconos, controles y foco en todos estados. |
| 1.4.12 | AA | Sobrescritura espaciado de texto sin recortes ni pérdida de contenido. | EP · E-R: interlineado 1.5, separación letra .12em, palabra .16em, párrafo 2em separadas/combinadas, sin desborde de documento/nav; pérdida interna y formularios/diálogos pendientes. |
| 1.4.13 | AA | Tooltip/menú por hover/foco descartable, persistente y navegable según condiciones. | NA-S · I: sin tooltip/popover activado por hover o foco; diálogos por acción explícita; reabrir si se agrega. |
| 2.1.1 | A | Completar tareas con Tab, Shift+Tab, Enter/Espacio, flechas donde aplicable. | EP · K/E-H: teclado en login y health, E-A Escape; completar emisión/liquidación y admin solo teclado/AT. |
| 2.1.2 | A | Sin trampa teclado en modales, salir y devolver foco al disparador. | EP · K/E-A: diálogo nativo recorre controles y Escape/reapertura correctos tras CAPA 07-05; revisar todos diálogos y tecnología real. |
| 2.1.4 | A | Si atajos de una tecla, desactivar/reasignar o limitar a foco; comprobar ausencia. | NA-S · I: no atajos globales de un carácter en interfaz actual. |
| 2.2.1 | A | Aviso accesible de expiración, posibilidad de ajustar/extender si corresponde sin romper máximo de seguridad; documentar excepción si tiempo esencial. | EP · E-S: reloj virtual anuncia aviso local y salida a 30 min; vía continuar sesión explícita; revalidación, máximo y reglas esenciales de seguridad requieren justificación/AT. |
| 2.2.2 | A | Sin autoactualización disruptiva/animación prolongada; pausar o controlar contenido aplicable. | EP · I: sin animaciones prolongadas obligatorias; tablero por acción y CSS reduced-motion; revisar actualizaciones durante uso real. |
| 2.3.1 | A | Ausencia de destellos peligrosos; prueba componentes y transiciones. | NA-S · I: sin animación/medio con destellos, CSS sin estrobos; reabrir con gráficos/medios. |
| 2.4.1 | A | Salto a contenido principal y landmarks para omitir navegación repetida. | EP · E-H/K: enlace salto primero, Enter→Tab alcanza usuario; landmarks y navegación; recalificar todos perfiles y lector. |
| 2.4.2 | A | Título de página significativo por ruta. | EP · I: título Atelier y encabezados de vista; valorar títulos dinámicos si las rutas se independizan. |
| 2.4.3 | A | Orden foco lógico tras transición, error y modal. | EP · K/E-A/E-R: transferencia inventario→ticket enfoca H1; CAPA foco tras cambio y retorno de modal; revisar foco de error y navegación completa. |
| 2.4.4 | A | Enlace con propósito por nombre+contexto, no "clic aquí". | EP · I/E-H: salto con nombre significativo; no links genéricos en muestra; revisión exhaustiva pendiente. |
| 2.4.5 | AA | Múltiples formas de hallar páginas (menú y trayecto/búsqueda cuando corresponda, excepción proceso). | NE · SPA con menú estable; evaluar criterio de varias formas de localizar páginas y excepción de procesos, documentar conclusión. |
| 2.4.6 | AA | Encabezados y etiquetas precisos ("saldo", "garantía"). | EP · I/E-T/E-R: encabezados y etiquetas de depósito, cobro y estado; validar comprensión con usuarios. |
| 2.4.7 | AA | Foco visible en todos controles. | EP · F3/I/K: outline visible por CSS y foco en teclado; comprobar todos controles, modal y colores en navegador real. |
| 2.4.11 | AA | Foco no queda totalmente oculto por barra, banner offline, teclado o modal. | EP · E-R/K: reflow y ausencia de nav fija; teclado virtual/overlay/zoom y cada foco pendiente. |
| 2.5.1 | A | Alternativa de toque simple a gesto complejo/multipunto. | NA-S · I: no gesto multipunto o trayectoria exigido; botones, selectores y campos nativos. |
| 2.5.2 | A | Activación/cancelación de puntero sin disparo accidental; confirmación financiera. | EP · E-T/I: acciones monetarias con confirmación explícita; verificar cancelación puntero/acciones restantes. |
| 2.5.3 | A | Nombre accesible contiene etiqueta visible ("Registrar devolución"). | EP · inicial F6 axe 2 nodos serios (Agregar ticket) y revisión Ver detalle; CAPA 07-06 alineó nombres, E-R/E-H/E-A/E-S con tags wcag21a y sin serious/critical. Revisar voz/control restante. |
| 2.5.4 | A | No exigir movimiento de teléfono; alternativa y desactivar si se añade. | NA-S · I: funciones no requieren movimiento ni sensores de dispositivo. |
| 2.5.7 | AA | No exigir arrastrar; alternativa botones/selector. | NA-S · I: sin arrastre obligatorio, controles de selección nativos. |
| 2.5.8 | AA | Tamaños ≥24×24 CSS px o excepción válida; política Atelier 44×44 objetivo. | EP · F3/I/E-R: objetivo 44×44 botones y formulario; medir 24×24/excepciones y áreas efectivas de checkbox/links en vistas finales y móvil. |
| 3.1.1 | A | Idioma documento español. | EP · I/E-H: index lang=es, interfaz en español; comprobar idioma detectado por AT. |
| 3.1.2 | AA | Etiquetar fragmentos de otro idioma cuando aplique. | NE · revisar términos técnicos/códigos en otro idioma y marcarlos cuando sea necesario. |
| 3.2.1 | A | Foco no cambia pantalla/estado por sorpresa. | EP · I/E-A: foco de campo no ejecuta acción; cambios de vista por botón; revisar todos controles. |
| 3.2.2 | A | Entrada/select no altera contexto sin aviso; no autoenviar cobro. | EP · E-T/E-A: confirmación antes de cobro/cambio sensible, selectores no confirman transacción; revisar otros estados. |
| 3.2.3 | AA | Navegación consistente según rol en vistas. | EP · E-S/E-A/E-R: nav coherente por rol, administración oculta/403 empleado; completar procesos y lector. |
| 3.2.4 | AA | Misma función con mismo nombre/ícono y semántica en cada ruta. | EP · I/E-R: nombres de controles comunes y CAPA 07-06; revisar pantallas y variantes restantes. |
| 3.2.6 | A | Mecanismos ayuda/recontacto si existen en ubicación/orden consistente. | NA-S · I: no mecanismo de contacto/ayuda repetido en múltiples páginas; diagnóstico/recuperación en acceso contextual. Reevaluar si se agrega ayuda. |
| 3.3.1 | A | Error de fecha, SKU/campo/credencial identificado en texto seguro. | EP · U/E-T/E-A: 422 field error, identificación textual y conflicto/confirmación; revisar todos formularios y anuncio AT. |
| 3.3.2 | A | Etiqueta y reglas/ejemplos claros de entrada y formatos. | EP · I/E-T/E-A: labels y formatos de dinero/fechas, confirmaciones; revisar instrucciones y ejemplares. |
| 3.3.3 | AA | Sugerencia de corrección segura; no exponer datos ni enumerar cuenta. | EP · U/E-T, mensajes 422 y conflicto/versionado; credencial genérica por seguridad; revisar sugerencias no sensibles y comprensión con usuarios. |
| 3.3.4 | AA | Revisar/corregir antes de confirmar operación monetaria o modificación datos importante; compensación auditada. | EP · E-T/E-A: diálogo/casilla confirma operación, compensación auditada (backend PG); validar reversión/recuperación restantes. |
| 3.3.7 | A | Datos ya aportados disponibles dentro del proceso (respetar sesión/seguridad) salvo excepción. | EP · U/E-T, preservación de borradores en memoria y selección de cliente/unidad; CAPA 07-05 recuperación de contraseña. Revisar datos repetidos en cada proceso y excepciones de seguridad. |
| 3.3.8 | AA | Autenticación compatible con pegado/gestor, sin prueba cognitiva obligatoria no exceptuada. | EP · I/E-H/E-A: input password y autocomplete, sin CAPTCHA o desafío cognitivo, pegado no deshabilitado por código; comprobar gestores y AT real. |
| 4.1.2 | A | Nombre/rol/valor y estado programático de controles nativos y custom. | EP · E-R/E-H/E-A/U: nombres y estados, diálogo y controles nativos, axe sin serias/críticas; árbol AT y estados dinámicos profundos pendientes. |
| 4.1.3 | AA | Mensaje carga, conflicto, offline, éxito y error anunciado sin mover foco indebidamente. | EP · E-H/E-S/E-A y U: role status/alert para health, idle, offline, error; revisar anuncio efectivo sin foco con lector real. |

4.1.1 fue retirado de WCAG 2.2; mantener lint HTML/semántica por calidad, no contarlo como criterio vigente. 2.4.13 (AAA) apariencia de foco, exigencia interna SRS: evaluar tamaño/contraste del indicador conforme guía W3C. Objetivo interno 44×44 se mantiene además de AA.

Registro a completar: criterio, vista/proceso/estado, dispositivo/OS/browser/AT y versión, commit, técnica y pasos, esperado, observado, evidencia saneada, P/F/NE/BL/NA justificado, defecto y retest. No afirmar conformidad AA si falta criterio, página, proceso completo, soporte AT o revisión no interferencia.

**Cobertura:** 55 criterios inventariados. EP significa evidencia parcial, no criterio cerrado. NA-S se reconsiderará si cambia alcance; conservar pruebas de ausencia. Pendientes: dispositivo Android/TalkBack real, NVDA/Orca y navegadores, evaluación completa teclado y zoom/contraste, estados/diálogos profundos, pruebas con usuarios y revisión de 2.4.5, 3.1.2 y 1.3.4.

**Evidencia adicional**: escenario Chromium desktop `e2e/keyboard.spec.ts` ejecutado contra API y PostgreSQL real, 1/1 PASS (reserva→entrega→recepción→liquidación). Solo desplazamiento Tab, Enter/Space, flechas y texto. Aporta EP especialmente 2.1.1, 2.1.2, 2.4.3 y 3.3.4; lector real y TalkBack siguen pendientes.
