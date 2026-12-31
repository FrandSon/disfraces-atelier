# Sistema visual — Niebla de marfil

Boutique elegante sin ornamento excesivo. Marca Atelier tipografía serif local; formularios sans-serif del sistema para buena lectura. Papel marfil #FFF8EF, tinta #241B20, acción burdeos #702040, borde #77616B, superficie #FFFFFF, acento #F2E5CD. Estados con texto e icono, no color solo: éxito #205A40, alerta #713D0D, error #9B1741. Fondo rojo suave/verde/ámbar bajo mensajes. No depender de fuentes remotas.

Espaciado 4/8/12/16/24/32 px; radio 8–12; controles mínimo 44 px en ambos ejes (objetivo interno mayor a WCAG AA), foco visible 3 px con separación 4 px. Móvil 320—680 px una columna, ancho fluido; escritorio hasta 1240 de contenido. Sin navegación fija que oculte foco. Lectura por tarjetas adaptadas, evitar tablas bidireccionales en móvil. Objetivo de texto 16 px y line-height 1.6, sin alto fijo. Reducir animación según preferencia.

Evidencia de contraste y reflow en docs/design/verification.md; no es demostración de WCAG 2.2 AA completo.

## Aplicación web del candidato

El bloque raíz de frontend/src/style.css es la fuente ejecutable. Inter variable para la operación y Fraunces para Atelier, ambas locales. Marfil #fff8ef, tinta #241b20, primario #702040 y texto secundario #57464f. Borde de control #77616b y divisor decorativo #d8c9ce. Radio de control 10 px, panel 14 px, foco de 3 px separado 3 px, separación base de 1 rem. Los estados combinan palabras y color. Los selectores nativos de fecha conservan su interfaz de plataforma e incluyen la fecha ecuatoriana como descripción.

Hasta 48 rem se pliegan filtros extensos. Por debajo de 64 rem el menú usa un diálogo nativo. Desde 64 rem hay barra lateral y filas alineadas, y desde 72 rem la cotización utiliza un resumen al lado. En ventanas bajas se evita fijar el resumen. Comprobar cambios de estos umbrales también en App.tsx y en reflow.spec.ts.

La descripción inicial corresponde al prototipo histórico. En el candidato prima la columna única para lectura y operaciones móviles. SKU y talla, categoría y estado, o categoría y talla en el escaparate pueden compartir una fila para reducir desplazamiento. Los campos de fecha de inventario ocupan la fila entera. La excepción exige comprobar etiquetas, contenido largo y ampliación sin recorte en 320 px.
