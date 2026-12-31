# Atelier · boutique operativa

Referencia original de [Stitch](https://github.com/FrandSon/disfraces-atelier/blob/c7ab36066db6aa028450f1fce7d0018865b578ba/design-reference/atelier_design_system.md) archivada fuera del árbol activo tras la implementación; la copia histórica sirve para trazabilidad. El archivo [style.css](frontend/src/style.css) define los tokens compartidos. Las hojas de catálogo y tickets conservan reglas de formulario específicas. No se distribuyen el HTML, los CDN ni las capturas de referencia.

| Decisión | Aplicación |
|---|---|
| Marfil #FFF8EF, tinta #241B20, acción #702040 | Lienzo continuo, paneles blancos y una acción principal por grupo |
| Secundario #57464F y límite #77616B | Ayudas y controles. #D8C9CE solo para separadores decorativos |
| Inter y Fraunces variables locales | Inter para operación y números tabulares, Fraunces para Atelier. Pesos y subconjunto latino en WOFF2 |
| Radios de 10 y 14 px, separación base de 16 px, sombra tenue | Control, contenedor y separación visual de listas y resumen |
| Lucide y marca de percha en SVG propio | Nombre accesible aunque solo se vea el icono. Bordes y texto para estados, no depender del color |
| 44 px de objetivo base y foco de 3 px | Botones nativos, selección con aria-current o aria-pressed, Escape y retorno del foco en paneles. Transición de 150 ms anulada al reducir movimiento |
| 42, 48, 56, 64 y 72 rem | Cabecera compacta, ficha en dos columnas, acceso dividido, navegación lateral e inventario en filas, resumen de cotización lateral |

## Patrones de uso

Usar Field, Notice y PageStatus para validación, estado y paginación. PasswordField mantiene autocompletado y visibilidad reversible. Drawer usa dialog nativo para acotar el foco y bloquear cierre de usuario durante escritura. La ocultación de seguridad tiene prioridad. Brand, Gallery y Photo son compartidos. Mantener encabezados, rótulos visibles y errores junto a los campos. Separar filtros aplicados de ediciones aún sin consultar.

En móvil, el menú usa un diálogo lateral nativo con foco acotado, cierre por Escape y retorno del foco al control de apertura. Se conserva el formulario nativo de fecha del dispositivo, cuyo orden depende de la configuración regional. Tablas de datos densas se adaptan como filas y tarjetas. El diagnóstico es voluntario para no presentar disponibilidad sin comprobar. Los estados alternativos de las maquetas no se imprimen a la vez.

## Inventario de recursos

En frontend/public/coleccion se incluyen dos anchos WebP por imagen, 432 y 896 px, con reserva de espacio, srcset, sizes y carga diferida en listas. 1–10 proceden de la galería Stitch de escritorio. 11–13 son espalda, detalle y uso del conde, que comparte el frente 1. 14 y 15 son imágenes sintéticas generadas para el mosquetero y la túnica barroca con luz lateral, fondo marfil y maniquí. Los dos últimos cubren las fichas sin fotografía de Stitch. Las ilustraciones se asocian a modelos sintéticos por etiqueta parcial derivada del ID; una etiqueta no sirve para consultar ni autorizar. El catálogo visual sólo está disponible tras autenticación de personal. Los demás modelos conservan texto propio. No hay subida ni almacenamiento remoto de imágenes. Licencias de tipografías e iconos en frontend/public/licencias.txt.
