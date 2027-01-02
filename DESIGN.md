# Atelier · boutique operativa

Referencia original de [Stitch](https://github.com/FrandSon/disfraces-atelier/blob/c7ab36066db6aa028450f1fce7d0018865b578ba/design-reference/atelier_design_system.md) archivada fuera del árbol activo tras la implementación; la copia histórica sirve para trazabilidad. El archivo [style.css](frontend/src/style.css) define los tokens compartidos. Las hojas de catálogo y tickets conservan reglas de formulario específicas. No se distribuyen el HTML, los CDN ni las capturas de referencia.

| Decisión | Aplicación |
|---|---|
| Marfil #FFF8EF, tinta #241B20, acción #702040 | Lienzo continuo, paneles blancos y una acción principal por grupo |
| Secundario #57464F y límite #77616B | Ayudas y controles. #D8C9CE solo para separadores decorativos |
| Inter y Fraunces variables locales | Inter para operación y números tabulares, Fraunces para Atelier. Pesos y subconjunto latino en WOFF2 |
| Radios de 10 y 14 px, separación base de 16 px, sombra tenue | Control, contenedor y separación visual de listas y resumen |
| Lucide y marca de percha en SVG propio | Nombre accesible aunque solo se vea el icono. Bordes y texto para estados, no depender del color |
| 44 px de objetivo base y foco de 3 px | Botones nativos, selección con aria-current o aria-pressed, Escape y retorno del foco en modales. Motion adaptado a la preferencia de movimiento |
| 42, 48, 56, 64 y 72 rem | Cabecera compacta, ficha en dos columnas, acceso dividido, navegación lateral e inventario en filas, resumen de cotización lateral |

## Patrones de uso

Usar Field, Notice y PageStatus para validación, estado y paginación. PasswordField mantiene autocompletado y visibilidad reversible. Drawer usa dialog nativo para acotar el foco y bloquear cierre de usuario durante escritura. La ocultación de seguridad tiene prioridad. Brand, Gallery y Photo son compartidos. Mantener encabezados, rótulos visibles y errores junto a los campos. Separar filtros aplicados de ediciones aún sin consultar.

La navegación móvil M5 ofrece Inventario, Tickets, Devoluciones y Contraseña directa al empleado. El administrador dispone de Más, hoja inferior con Tablero/Administración y cambio de contraseña, foco acotado y cierre por Escape. La barra se oculta al bajar después de una distancia suficiente, reaparece al subir o al volver arriba mediante una flecha SVG sin fondo y con contorno contrastante. Se preserva la opción de mantener la barra visible y el acceso por teclado. En escritorio M1 el panel se desliza y la hamburguesa se transforma en flecha; acciones de cuenta dentro del panel. Inventario T1 usa una fila desplazable cuando no cabe. Se conserva el formulario nativo de fecha del dispositivo, cuyo orden depende de la configuración regional. Tablas de datos densas se adaptan como filas y tarjetas. El diagnóstico es voluntario para no presentar disponibilidad sin comprobar. Los estados alternativos de las maquetas no se imprimen a la vez.

## Inventario de recursos

En frontend/public/coleccion se incluyen dos anchos WebP por imagen, 432 y 896 px, con reserva de espacio, srcset, sizes y carga diferida en listas. 1–10 proceden de la galería Stitch de escritorio. 11–13 son espalda, detalle y uso del conde, que comparte el frente 1. 14 y 15 son imágenes sintéticas generadas para el mosquetero y la túnica barroca con luz lateral, fondo marfil y maniquí. Los dos últimos cubren las fichas sin fotografía de Stitch. Las ilustraciones se asocian a modelos sintéticos por etiqueta parcial derivada del ID; una etiqueta no sirve para consultar ni autorizar. El catálogo visual sólo está disponible tras autenticación de personal. Los demás modelos conservan texto propio. No hay subida ni almacenamiento remoto de imágenes. Licencias de tipografías e iconos en frontend/public/licencias.txt.

## Refinamiento de catálogo y marca

La revisión final vuelve más compacto el encabezado y las listas operativas, conservando navegación, información de negocio, controles críticos y objetivos mínimos de 44 px. La posición del contador numérico visual se sustituye por puntos; el estado completo de fotografía se anuncia sin cubrir la imagen. El detalle de contacto usa un diálogo nativo centrado, con retorno de foco, tabulación contenida y ocultación de datos al cerrar. Las ediciones y consultas usan modales centrados que se dimensionan según el contenido; se conserva el identificador interno Drawer para no romper las guardas y el historial. Para modelos sin foto se presenta un marcador descriptivo neutral, sin asociar imágenes ajenas.

La lista explícita `demoPhotoViews.json` identifica ángulos y detalles asociados al catálogo de demostración. Los recursos +100 son **recortes de detalle del frente**, derivados de los originales propios del proyecto, no nuevas fotografías tomadas ni ángulos generados. Todos los recursos se sirven en WebP 432/896 px con carga diferida, reserva de espacio y texto alternativo. La asignación sólo es ilustrativa y no autoriza acceso ni clasifica estado real.

Se unifica la percha de Atelier en favicon vectorial, marca interna, iconos PWA 192/512 y recursos adaptativos Android. El fondo burdeos y el trazado marfil mantienen legibilidad; el primer plano transparente adaptativo queda dentro de la zona central segura. Se mantienen recursos de launcher por densidad y propósito maskable PWA.

Se incorporaron 16 fotografías **sintéticas nuevas** (generación incluida en la suscripción, cuatro hojas de cuatro imágenes): doce vistas laterales de tres cuartos para los doce modelos anteriores, y frente/lateral para Astrónomo de medianoche y Capa de viajera. Se ajustaron a WebP 432/896 sin incorporar las hojas de alta resolución. Se añadieron también catorce detalles del frente derivados de las fotos; no se presentan como ángulos independientes ni fotos de inventario real. La colección contiene 45 vistas (90 WebP) para 14 modelos de demostración, todos con frente, detalle y lateral; el Conde conserva sus tres vistas históricas adicionales. La procedencia se distingue en la documentación y la interfaz sigue señalando que son ilustrativas. No se incluye foto de un registro real sin imagen.

## Interacción y movimiento

| Token | Valor | Uso |
|---|---:|---|
| press | 120 ms | Retroalimentación táctil/visual al presionar |
| fast | 220 ms | Color, borde, indicadores, iconos, filtros y expansión |
| enter | 320 ms | Entrada de modal, navegación de vista, contenido e indicador de pestaña |
| exit | 210 ms | Salida voluntaria del modal de edición/consulta o menú |
| slide | 360 ms | Desplazamiento horizontal direccional de dos fotografías |
| easing | cubic-bezier(.2,.7,.25,1) | Respuesta rápida con asentamiento suave |
| exit easing | cubic-bezier(.4,0,1,1) | Salida breve |

Movimiento productivo y perceptible: contenido entra desde 20 px con opacidad 1 para conservar contraste del texto durante toda la transición; el indicador decorativo de selección se desplaza por la geometría real de los botones; Inventario mantiene una sola fila con desplazamiento interno. Las fotos manuales entran desde la dirección correspondiente, conservando temporalmente la saliente como decoración fuera del árbol accesible. El gesto táctil horizontal mueve el carrusel mientras se arrastra, completa o revierte al soltar; el scroll vertical, zoom y controles de un solo toque siguen disponibles. SVG traza exclusivamente la geometría original una vez en 1900 ms y queda completo y estático; no hay capa superpuesta ni bucle. Un nuevo hover real o toque completado vuelve a activar el trazo; la hamburguesa conserva su morph al pulsar y el ojo, su cambio de estado propio. El logo no tiene superficie de botón durante hover; conserva foco y acción. Volver arriba puede desplazarse suavemente, instantáneo bajo movimiento reducido. Sin parallax ni retraso de guardado. Se utiliza CSS/SVG local y Web Animations para trazos SVG visibles y una salida voluntaria e inerte, incluyendo únicamente el desvanecimiento del fondo si se admite animar el pseudo-elemento; si falta soporte se cierra inmediatamente. Las unidades CSS de tiempo (ms/s) se convierten explícitamente antes de llamar a WAAPI y temporizadores, para evitar que la minificación reduzca las animaciones de forma accidental. No se captura una vista previa del DOM, ni se anima la ocultación de contacto privado o de una sesión protegida. Con `prefers-reduced-motion: reduce` no hay animaciones ni transiciones adicionales. Foco y feedback de estado permanecen perceptibles.

Modales nativos: 26 rem compactos, 36 rem edición estándar, 46 rem detalle/alta compleja, siempre con límite de viewport y desplazamiento interno. La altura depende del contenido y conserva márgenes; la agrupación Más del administrador usa una hoja inferior independiente; las acciones de edición/consulta conservan modales centrados. El panel de escritorio se expande/colapsa sin ocultar el contenido por superposición. Escape, Back, clic fuera, borradores, reautenticación, bloqueos y retorno de foco se conservan. Las acciones de consulta, alternancia y paginación pasan a texto sin fondo (`text-action`) donde no necesitan competir con registrar/guardar/confirmar; la semántica sigue siendo botón, 44 px, nombre accesible y foco visible. La tasa de incidencias previsualiza cuatro unidades y expande/contrae las ya cargadas; la paginación se conserva sin volver a consultar para contraer.

## Paginación del catálogo visual

Máximo cinco modelos por página en móvil y seis desde el breakpoint desktop de 64 rem, en una cuadrícula de tres columnas y dos filas completas. Al variar el ancho se mantiene el contexto por modelo, incluso al volver desde la ficha. Control de pie centrado, número activo subrayado, anterior/siguiente SVG y objetivos transparentes de 44 px. Colección cargada de forma acotada mediante cursor existente (25 modelos por consulta); números corresponden exclusivamente al conjunto cargado y filtrado, con consulta de continuación. Al cambiar página se enfoca el encabezado y se vuelve suavemente al comienzo, sin animación bajo movimiento reducido. Detalle e historial recuperan página, búsqueda, foco y scroll de origen. Se suprime la flecha flotante únicamente en catálogo visual (incluida su ficha); M5 y flecha de otras vistas se conservan. Véase [auditoría UX5](docs/audits/paginacion-catalogo-20270101.md).
