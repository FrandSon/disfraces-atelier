# Plan de evaluación WCAG 2.2 A y AA

[Fuente normativa W3C](https://www.w3.org/TR/WCAG22/) y [WCAG2ICT](https://www.w3.org/WAI/standards-guidelines/wcag/non-web-ict/) para software no web. **Planeación previa a F3; no se ha diseñado ni probado UI.** No sustituye los textos y excepciones oficiales. Aplicar criterios a páginas completas y procesos completos: login, recuperación, dashboard, inventario, cotización/reserva/emisión/entrega, devolución/liquidación, tarifa/personal y auditoría; estados normal, hover/foco, carga, vacío, error, conflicto, sesión expirada, offline, confirmación, éxito. Incluye diálogos, navegación, notificaciones y error 401/403.

Pruebas: escritorio Chrome/Firefox/Edge/Safari según disponibilidad; teclado, lector NVDA u Orca (anotar versión), zoom 200% texto y 400% reflow/equivalente 320 CSS px; ancho 320 y 1280, teclado móvil, orientación, TalkBack en APK Android físico. Revisar árboles de accesibilidad manualmente. Automatizar axe/Playwright y lint JSX al existir implementación; hallazgos automatizados no evidencian totalidad. Todas las filas NE (no ejecutadas). Cualquier candidato a NA requiere verificar ausencia, dejar razón y volver a evaluar cada cambio.

| Criterio | Nivel | Escenario/validación específica (T07/V24/V25/V26) | Estado |
|---|---|---|---|
| 1.1.1 | A | Iconos y gráficos con nombre/alternativa; decoración ignorada por AT, controles comprensibles. | NE |
| 1.2.1 | A | Candidato NA si no hay audio/vídeo pregrabado; si se añade, alternativa. | NE |
| 1.2.2 | A | Candidato NA sin medios sincronizados pregrabados; verificar subtítulos si se añade. | NE |
| 1.2.3 | A | Candidato NA sin medios pregrabados; alternativa/descripción pertinente. | NE |
| 1.2.4 | AA | Candidato NA sin emisión en directo; comprobar subtítulos si se incorpora. | NE |
| 1.2.5 | AA | Candidato NA sin vídeo pregrabado; descripción auditiva si se incorpora. | NE |
| 1.3.1 | A | Encabezados, tablas de inventario/estado, roles, labels y relaciones semánticas correctas. | NE |
| 1.3.2 | A | Orden DOM/lectura comprensible en layouts 320/1280 y modal liquidación. | NE |
| 1.3.3 | A | Instrucciones no dependen de forma, posición, color, sonido o tamaño. | NE |
| 1.3.4 | AA | Rotación portrait/landscape sin bloqueo salvo excepción legítima. | NE |
| 1.3.5 | AA | Propósitos autocomplete aplicables (p.ej. username/current-password), no inferir dato ajeno. | NE |
| 1.4.1 | A | Estado y errores con texto/ícono etiquetado, no solo rojo/verde. | NE |
| 1.4.2 | A | Candidato NA sin audio autoplay; si existe audio >3 s verificar control. | NE |
| 1.4.3 | AA | Ratio 4.5:1 normal, 3:1 grande en estados reales y fondos. | NE |
| 1.4.4 | AA | Aumento texto al 200% sin pérdida de controles o funcionalidad. | NE |
| 1.4.5 | AA | Texto real salvo excepción oficial; etiqueta logos/recibo si corresponde. | NE |
| 1.4.10 | AA | Reflujo a 320 CSS px sin scroll horizontal indebido, formularios y menú. | NE |
| 1.4.11 | AA | Ratio ≥3:1 para controles y gráficos relevantes, borde y foco. | NE |
| 1.4.12 | AA | Sobrescritura espaciado de texto sin recortes ni pérdida de contenido. | NE |
| 1.4.13 | AA | Tooltip/menú por hover/foco descartable, persistente y navegable según condiciones. | NE |
| 2.1.1 | A | Completar tareas con Tab, Shift+Tab, Enter/Espacio, flechas donde aplicable. | NE |
| 2.1.2 | A | Sin trampa teclado en modales, salir y devolver foco al disparador. | NE |
| 2.1.4 | A | Si atajos de una tecla, desactivar/reasignar o limitar a foco; comprobar ausencia. | NE |
| 2.2.1 | A | Aviso accesible de expiración, posibilidad de ajustar/extender si corresponde sin romper máximo de seguridad; documentar excepción si tiempo esencial. | NE |
| 2.2.2 | A | Sin autoactualización disruptiva/animación prolongada; pausar o controlar contenido aplicable. | NE |
| 2.3.1 | A | Ausencia de destellos peligrosos; prueba componentes y transiciones. | NE |
| 2.4.1 | A | Salto a contenido principal y landmarks para omitir navegación repetida. | NE |
| 2.4.2 | A | Título de página significativo por ruta. | NE |
| 2.4.3 | A | Orden foco lógico tras transición, error y modal. | NE |
| 2.4.4 | A | Enlace con propósito por nombre+contexto, no "clic aquí". | NE |
| 2.4.5 | AA | Múltiples formas de hallar páginas (menú y trayecto/búsqueda cuando corresponda, excepción proceso). | NE |
| 2.4.6 | AA | Encabezados y etiquetas precisos ("saldo", "garantía"). | NE |
| 2.4.7 | AA | Foco visible en todos controles. | NE |
| 2.4.11 | AA | Foco no queda totalmente oculto por barra, banner offline, teclado o modal. | NE |
| 2.5.1 | A | Alternativa de toque simple a gesto complejo/multipunto. | NE |
| 2.5.2 | A | Activación/cancelación de puntero sin disparo accidental; confirmación financiera. | NE |
| 2.5.3 | A | Nombre accesible contiene etiqueta visible ("Registrar devolución"). | NE |
| 2.5.4 | A | No exigir movimiento de teléfono; alternativa y desactivar si se añade. | NE |
| 2.5.7 | AA | No exigir arrastrar; alternativa botones/selector. | NE |
| 2.5.8 | AA | Tamaños ≥24×24 CSS px o excepción válida; política Atelier 44×44 objetivo. | NE |
| 3.1.1 | A | Idioma documento español. | NE |
| 3.1.2 | AA | Etiquetar fragmentos de otro idioma cuando aplique. | NE |
| 3.2.1 | A | Foco no cambia pantalla/estado por sorpresa. | NE |
| 3.2.2 | A | Entrada/select no altera contexto sin aviso; no autoenviar cobro. | NE |
| 3.2.3 | AA | Navegación consistente según rol en vistas. | NE |
| 3.2.4 | AA | Misma función con mismo nombre/ícono y semántica en cada ruta. | NE |
| 3.2.6 | A | Mecanismos ayuda/recontacto si existen en ubicación/orden consistente. | NE |
| 3.3.1 | A | Error de fecha, SKU/campo/credencial identificado en texto seguro. | NE |
| 3.3.2 | A | Etiqueta y reglas/ejemplos claros de entrada y formatos. | NE |
| 3.3.3 | AA | Sugerencia de corrección segura; no exponer datos ni enumerar cuenta. | NE |
| 3.3.4 | AA | Revisar/corregir antes de confirmar operación monetaria o modificación datos importante; compensación auditada. | NE |
| 3.3.7 | A | Datos ya aportados disponibles dentro del proceso (respetar sesión/seguridad) salvo excepción. | NE |
| 3.3.8 | AA | Autenticación compatible con pegado/gestor, sin prueba cognitiva obligatoria no exceptuada. | NE |
| 4.1.2 | A | Nombre/rol/valor y estado programático de controles nativos y custom. | NE |
| 4.1.3 | AA | Mensaje carga, conflicto, offline, éxito y error anunciado sin mover foco indebidamente. | NE |

4.1.1 fue retirado de WCAG 2.2; mantener lint HTML/semántica por calidad, no contarlo como criterio vigente. 2.4.13 (AAA) apariencia de foco, exigencia interna SRS: evaluar tamaño/contraste del indicador conforme guía W3C. Objetivo interno 44×44 se mantiene además de AA.

Registro a completar: criterio, vista/proceso/estado, dispositivo/OS/browser/AT y versión, commit, técnica y pasos, esperado, observado, evidencia saneada, P/F/NE/BL/NA justificado, defecto y retest. No afirmar conformidad AA si falta criterio, página, proceso completo, soporte AT o revisión no interferencia.
