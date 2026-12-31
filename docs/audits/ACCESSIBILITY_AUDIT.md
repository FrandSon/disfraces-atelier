# Accesibilidad · verificación WCAG 2.2 AA

> **Corte histórico anterior a la corrección de alcance.** RD07/RD08 se descartaron; las capturas y resultados públicos se conservan sólo como historia. Para el estado vigente consultar [SRS 3.3](../requirements/Atelier_SRS_3.3-redesign.md) y el [informe de cierre de rediseño](cierre-redisenio.md).

**Resultado limitado a la muestra.** Se probaron 26 estados a 320, 360, 390, 412, 768, 1024, 1280 y 1440 px con 900 px de alto y a 844 × 390 en horizontal. En 234 combinaciones no se detectó desbordamiento del documento ni de los botones, diálogos, artículos, filas, campos agrupados, etiquetas y títulos visibles inspeccionados. El menú móvil se comprobó además a 390 px. Se incluyeron vistas públicas y de administrador, y escenarios E2E separados de empleado. Ver [comparador](comparador.html) y [registro único](QUALITY_FINDINGS.csv).

Se ejecutó axe en 390 y 1440 para los 26 estados, más el menú móvil, con etiquetas wcag2a, wcag2aa, wcag21a, wcag21aa y wcag22aa. **53 análisis sin infracciones detectadas** en ese conjunto. Después de las correcciones de revisión se repitieron los nueve tamaños para siete vistas y los análisis en ambos anchos más el menú, sin infracciones detectadas. Las pruebas específicas E2E también comprobaron teclado, flujo de rol, superposición de diálogos y reflow. No equivalen a una evaluación completa con lectores de pantalla, a una garantía de tamaño táctil en todos los estados ni a conformidad WCAG.

## Evaluación por criterio

| WCAG | Inspección y evidencia | Límite o seguimiento |
|---|---|---|
| 1.1.1 | Fotografías con descripción o nombre y ángulo, miniaturas decorativas dentro de botones nombrados, iconos con texto o nombre accesible. | Cotejar descripciones con quien conoce las prendas. |
| 1.2 y 1.4.2 | No hay vídeo, locuciones, reproducción automática ni pista de audio en el producto inspeccionado. | Revisar si cambia el catálogo multimedia. |
| 1.3.1–5 | Landmarks, títulos por vista, listas por registro, leyendas de formularios y descripciones enlazadas. El orden DOM mantiene resumen y formulario relacionados en ambas orientaciones. Usuario y claves admiten autocompletado. | Los datos de un tercero en mostrador no deben rellenarse con el perfil del empleado. Comprobar anuncios del calendario en WebView. |
| 1.4.1, 1.4.3, 1.4.11 | Estados con texto además de color. Contrastes calculados abajo. Foco y bordes de campos se distinguen del fondo. | Los divisores suaves son decorativos. Comprobar colores forzados. |
| 1.4.4–5, 1.4.10, 1.4.12–13 | Texto real, nuevas filas apiladas, sin ayuda exclusiva al pasar el puntero. En 320 px se aplicaron tamaño raíz 200 %, interletrado 0,12 em, palabras 0,16 em, línea 1,5 y párrafos 2 em por separado y combinados en cinco módulos. | La sustitución CSS de reflow.spec.ts no prueba el zoom real de cada navegador. Revisar 400 % y ampliador físico. |
| 2.1.1–2 y 2.1.4 | keyboard.spec.ts completa reserva, entrega y liquidación con teclado. Menú y paneles nativos admiten Escape y devuelven el foco. No se observaron atajos de una letra. | Escape queda bloqueado durante el guardado. Probar anuncio y liberación al vencer la petición en dispositivo. |
| 2.2 y 2.3 | Aviso de sesión dos minutos antes, acción para verificarla, límite absoluto y expiración local. Sin carruseles, parpadeos ni animación esencial. prefers-reduced-motion suprime transiciones. | Revisar con usuarios el límite de seguridad y el plazo de activación. No se declara satisfecha la excepción de tiempo. |
| 2.4.1–7 y 2.4.11 | Salto al contenido, título principal por vista, ruta actual indicada, foco visible, menú con retorno y posición estática del resumen en ventanas bajas. Identificador técnico secundario. | Inspección de teclado parcial. Confirmar que el teclado virtual no oculta campos y que los cambios de vista se anuncian correctamente. |
| 2.5.1–4, 2.5.7–8 | Acciones por botones y selectores nativos, sin arrastre obligatorio, movimiento ni gestos complejos. Controles principales de 44 px mínimos, casillas de 24 px o etiqueta ampliada. | Verificar área táctil efectiva y separación con pulgar y aumento. WCAG 2.5.8 fija 24 px o excepciones aplicables. |
| 3.1 y 3.2 | Documento en español. Navegación y ayuda coherentes. Los filtros de tickets requieren aplicar y diferencian edición de resultados. | El formato nativo del SO puede estar en inglés. La descripción contigua muestra la fecha local explícita. |
| 3.3.1–4, 3.3.7–8 | Error asociado al campo, foco tras rechazo, revisión de operaciones sensibles, credencial revelable, pegado y gestor disponibles. Se conservan datos válidos, contexto de ticket y borrador de alta tras validar. | La prueba de contraseña se borra tras el fallo. Comprobar lectores, dictado y gestor real. La retención no sobrevive a cierre de sesión. |
| 4.1.2–3 | Roles, controles nativos, aria-expanded, estado seleccionado, mensajes de estado y alerta, asociación de diálogo y gestión de foco. | Evaluar verbalizaciones y repetición de avisos en tecnología asistiva real. |

## Contraste calculado

Luminancia relativa sRGB, relación entre el mayor valor más 0,05 y el menor más 0,05. Pares de tokens medidos en estado normal. No se infiere contraste de todos los fondos, imágenes o estados dinámicos.

| Primer plano y fondo | Relación |
|---|---:|
| Tinta #241b20 sobre #fff8ef | 15,91 a 1 |
| Blanco sobre burdeos #702040 | 10,66 a 1 |
| Texto #57464f sobre #fff8ef | 8,32 a 1 |
| Control #77616b sobre blanco | 5,67 a 1 |
| Éxito #17492f sobre #e9f5ec | 9,23 a 1 |
| Advertencia #713d0d sobre #fff4e0 | 8,11 a 1 |
| Error #9b1741 sobre #fff0f3 | 7,33 a 1 |

## Protocolo pendiente para Sheldon

1. Con NVDA o un lector de escritorio, recorrer solo con teclado acceso, ayuda, error de campo, menú, filtros y el alta. Registrar nombre, rol, estado, orden y retorno del foco. Confirmar que se anuncia una sola operación.
2. En APK autorizada con TalkBack, orientación vertical y horizontal, teclado abierto, tamaño de fuente grande y navegación por gestos, verificar foco, desplazamiento, bordes seguros y confirmación de liquidación. Alternar aplicación durante el alta y con reautenticación. Comprobar captura de recientes, expiración y pérdida de red.
3. Con zoom real, contraste forzado y movimiento reducido revisar menú, panel superpuesto, errores, piezas, importes y carrito. Anotar dispositivo, versión, ayudas y evidencia sin credenciales. Vincular incidencias con ST-01/03/05/09 y SP-05.
