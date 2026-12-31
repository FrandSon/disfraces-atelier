---
name: "Atelier — Boutique Operativa"
description: "Sistema de diseño en modo claro boutique operativa para Atelier (gestión híbrida de tienda de disfraces en Web y Android)."
---

Sistema de Diseño y Tokens Accesibles de Atelier

Producto: Atelier · Gestión híbrida de tienda de disfraces (Web + PWA + APK Android vía Capacitor).

Stack técnico de referencia: React + TypeScript + Vite + Tailwind CSS + Capacitor + FastAPI + PostgreSQL.

Fuente de verdad previa: docs/redesign/paso-1-linea-base.md y Atelier_SRS_3.2.md.

Roles contemplados: Público (P: acceso/recuperación), Empleado (U) y Administrador (A).

Modo de color: Modo claro boutique (único tema en v1.0, basado en los 4 colores hex confirmados del SRS).

Alcance de verificación: Las relaciones de contraste de este documento han sido verificadas matemáticamente sobre los pares HEX definidos según la fórmula de luminancia relativa WCAG 2.2. Esto no declara conformidad total WCAG 2.2 AA ni conformidad ISO; la verificación en tiempo de ejecución (teclado, foco real, axe-core, zoom $200\%$, reflujo a $320\text{ px}$, NVDA/Orca y TalkBack en APK físico) sigue siendo obligatoria en pruebas.

1. Principios de diseño y dirección visual

1.1 Identidad y tono visual ("Boutique Operativa")

Atelier no es un panel técnico genérico ni una tienda infantil recargada: combina la calidez elegante de una boutique de vestuario (marfil suave #FFF8EF y acento burdeos #702040) con la precisión minimalista de una herramienta de mostrador rápida y libre de ruido.

Consulta primero, creación bajo demanda: En la operación diaria, empleados y administradores consultan inventario, tickets y devoluciones mucho más a menudo de lo que crean registros. Los listados y búsquedas siempre van arriba; los formularios de alta/edición se abren bajo demanda en Drawers laterales (escritorio) o Vistas/Sheets dedicados (móvil/APK).

Una sola jerarquía por superficie: Eliminar el "muro de cajas idénticas" detectado en el Paso 1. El lienzo usa marfil #FFF8EF, los bloques principales usan blanco puro #FFFFFF con borde sutil #D8C9CE y elevación mínima, y los bloques de contexto/resumen usan marfil suave #F6EDE2. El burdeos #702040 se reserva para la acción primaria única de cada vista y el indicador activo.

Claridad causal en estados (cero contradicciones): Nunca mostrar No disponible junto a Disponible sin explicar el motivo. Cada unidad muestra su disponibilidad para el período consultado + condición física + motivo explícito si está bloqueada (p. ej., "Devuelta hoy · Disponible desde mañana" o "Pendiente de inspección").

Cero jerga técnica expuesta: Prohibido mostrar UUIDs completos (763eeec0-...) o números de versión de concurrencia (Versión 3) al usuario operativo. Identificar prendas por SKU + Nombre del modelo + Talla, y tickets por Código corto + Cliente + Rango de fechas + Cantidad de prendas.

Ergonomía híbrida (móvil rápido vs. escritorio productivo):

Celular / APK: Cabecera compacta de 56px con menú de hamburguesa (Menu), filtros secundarios colapsados en hoja modal y tarjetas escaneables con objetivos táctiles $\ge 44\times 44\text{ px}$.

Escritorio ($\ge 1024\text{ px}$): Barra lateral colapsable controlada por el mismo botón de hamburguesa, tablas limpias con columnas alineadas y layouts de 2 paneles (formulario + resumen pegajoso en Nuevo ticket).

Íconos con criterio (claridad sin saturación): Usar la librería lucide-react (trazo 1.75px o 2px, puntas redondeadas). Reemplazar etiquetas obvias y repetitivas por íconos (como el ojo Eye/EyeOff dentro del campo de contraseña), pero mantener siempre texto corto + ícono en acciones de negocio o acciones destructivas para evitar ambigüedad.

1.2 Convenciones obligatorias de localización (es-EC) y glosario único

Para corregir las inconsistencias detectadas en el Paso 1 (A11Y-04, A11Y-06, hallazgo UX #6):

Idioma único: Español en toda la interfaz, incluidos mensajes de validación (usar noValidate en formularios HTML y renderizar validaciones controladas accesibles en español).

Zona horaria y fechas: Zona America/Guayaquil. Formato visual estándar en interfaz: dd/mm/aaaa en inputs/tablas (o 30 dic 2026 en encabezados y resúmenes). Nunca mezclar mm/dd/yyyy ni fechas ISO crudas (2026-12-30) en vistas operativas.

Moneda y decimales: Dólar estadounidense con punto decimal y dos decimales fijos (tabular-nums): USD 15.00, porcentaje 30.00 %. Los textos de ayuda deben usar el mismo formato (Ej. 15.00, nunca 15,00).

Glosario controlado:

Módulos: Inventario, Tickets, Devoluciones, Tablero y auditoría, Administración. (Nunca referirse a Tickets como "Alquileres").

Acciones: usar siempre Añadir (no alternar con Agregar).

Estado de reserva no retirada: Expirado (con subtítulo o ayuda contextual "Sin retiro" cuando sea útil; nunca alternar entre Vencido sin retiro y Expirado como si fueran estados distintos).

2. Tokens de color con contraste verificado (WCAG 2.2 AA)

```yaml
colors:
  canvas: "#FFF8EF"
  on-canvas: "#241B20"
  surface: "#FFFFFF"
  on-surface: "#241B20"
  surface-subtle: "#F6EDE2"
  on-surface-subtle: "#241B20"
  surface-accent: "#F7E6EC"
  on-surface-accent: "#702040"
  text-primary: "#241B20"
  text-secondary: "#57464F"
  text-inverse: "#FFFFFF"
  border-control: "#77616B"
  border-subtle: "#D8C9CE"
  primary: "#702040"
  on-primary: "#FFFFFF"
  primary-hover: "#561630"
  primary-active: "#3F0F23"
  focus-ring: "#0A4DA3"
  danger: "#B01E28"
  on-danger: "#FFFFFF"
  danger-hover: "#8F1720"
  disabled-bg: "#EAE2DD"
  disabled-text: "#675A60"
  success-bg: "#E6F4EC"
  success-text: "#124D2E"
  success-border: "#1E7848"
  info-bg: "#E8F1FA"
  info-text: "#10437A"
  info-border: "#1D63B0"
  teal-bg: "#E4F3F4"
  teal-text: "#0F4C54"
  teal-border: "#19727D"
  rental-bg: "#F7E6EC"
  rental-text: "#611735"
  rental-border: "#8A284F"
  warning-bg: "#FDF2DC"
  warning-text: "#6B3F00"
  warning-border: "#9A5B00"
  danger-bg: "#FDEAEA"
  danger-text: "#8B1A1A"
  danger-border: "#B01E28"
  neutral-bg: "#EFEAE6"
  neutral-text: "#473C41"
  neutral-border: "#6F6168"
```

2.1 Paleta base y semántica (núcleo SRS + escala extendida)

Token CSS

Rol visual

HEX

Notas de uso

--color-canvas

Fondo global de la app (SRS Core)

#FFF8EF

Fondo principal de todas las vistas

--color-surface

Superficie de tarjetas, tablas, modales

#FFFFFF

Contenedores principales elevados sobre canvas

--color-surface-subtle

Paneles secundarios, resúmenes, filas zebra

#F6EDE2

KPIs secundarios, bloque de resumen, encabezados de tabla

--color-surface-accent

Fondo de elemento seleccionado / hover suave

#F7E6EC

Item activo en menú, fila resaltada, hover secundario

--color-text-primary

Texto principal y encabezados (SRS Core)

#241B20

Títulos, valores KPI, contenido principal

--color-text-secondary

Texto de apoyo, etiquetas de metadatos, ayudas

#57464F

Subtítulos, textos de ayuda, fechas secundarias

--color-text-inverse

Texto sobre fondos oscuros/primarios

#FFFFFF

Etiquetas de botones primarios y destructivos

--color-border-control

Borde de inputs, selects y botones (SRS Core)

#77616B

Obligatorio en controles interactivos ($\ge 3:1$)

--color-border-subtle

Divisores y contornos decorativos de cards

#D8C9CE

Solo decorativo (nunca como único indicador de input)

--color-primary

Acción primaria y acento de marca (SRS Core)

#702040

Botón primario, enlaces activos, marca

--color-primary-hover

Hover de acción primaria

#561630

Estado hover de botón primario

--color-primary-active

Estado presionado de acción primaria

#3F0F23

Estado :active de botón primario

--color-focus-ring

Anillo de foco visible (:focus-visible)

#0A4DA3

Zafiro profundo; nunca se confunde con burdeos ni rojo error

--color-danger-solid

Acción destructiva / texto de error inline

#B01E28

Botón destructivo, borde de error y mensajes de error

--color-danger-hover

Hover de acción destructiva

#8F1720

Hover en confirmaciones destructivas

--color-disabled-bg

Fondo de botón/campo deshabilitado

#EAE2DD

Diferenciado del blanco y del burdeos

--color-disabled-text

Texto e ícono en estado deshabilitado

#675A60

Legible ($5.12:1$) aunque visualmente inactivo

2.2 Estados del negocio de disfraces, tickets y cuentas (fieles al SRS 3.2)

Regla obligatoria (RACC-06 / WCAG 1.4.1): Ningún estado puede comunicarse únicamente con color. Todo badge renderiza obligatoriamente: fondo semántico + borde semántico ($\ge 3:1$) + ícono lucide-react específico + etiqueta corta.

A. Estados físicos de la unidad (units.physical_state)

Estado SRS

Etiqueta UI

Ícono (lucide-react)

Fondo HEX

Texto HEX

Borde HEX

disponible

Disponible

CheckCircle2

#E6F4EC

#124D2E

#1E7848

en_lavanderia

En lavandería

Sparkles

#E4F3F4

#0F4C54

#19727D

en_reparacion

En reparación

Wrench

#FDF2DC

#6B3F00

#9A5B00

danado

Dañado

AlertTriangle

#FDEAEA

#8B1A1A

#B01E28

dado_de_baja

Dado de baja

Archive

#EFEAE6

#473C41

#6F6168

B. Estados de agenda / ocupación de la unidad y estados del ticket

Estado SRS

Ámbito

Etiqueta UI

Ícono (lucide-react)

Fondo HEX

Texto HEX

Borde HEX

reservado

Agenda / Ticket

Reservado

CalendarClock

#E8F1FA

#10437A

#1D63B0

alquilado

Agenda / Ticket

Alquilado

ShoppingBag

#F7E6EC

#611735

#8A284F

en_inspeccion

Ticket

En inspección

ClipboardCheck

#FDF2DC

#6B3F00

#9A5B00

devuelto

Agenda

Devuelto

RotateCcw

#EFEAE6

#473C41

#6F6168

liquidado

Ticket

Liquidado

BadgeCheck

#E6F4EC

#124D2E

#1E7848

cancelado

Agenda / Ticket

Cancelado

XCircle

#EFEAE6

#473C41

#6F6168

expirado

Agenda / Ticket

Expirado

ClockAlert

#EFEAE6

#473C41

#6F6168

vencido (derivado)

Alerta operativa

Vencido

AlertOctagon

#FDEAEA

#8B1A1A

#B01E28

C. Estados de cuenta de personal y disponibilidad contextual

Estado SRS

Etiqueta UI

Ícono (lucide-react)

Fondo HEX

Texto HEX

Borde HEX

Cuenta activa

Activa

UserCheck

#E6F4EC

#124D2E

#1E7848

Cuenta inactiva

Inactiva

UserMinus

#EFEAE6

#473C41

#6F6168

Cuenta bloqueada

Bloqueada

Lock

#FDEAEA

#8B1A1A

#B01E28

No libre en fechas consultadas (UI derivada)

No disponible · [Motivo]

Ban

#FDF2DC

#6B3F00

#9A5B00

2.3 Tabla de verificación matemática de contraste (WCAG 2.2 AA)

Todos los ratios se calcularon mediante la fórmula oficial de luminancia relativa sRGB $CR = (L_1 + 0.05) / (L_2 + 0.05)$.

Par (Primer plano sobre Fondo)

Uso en la interfaz

Ratio calculado

Umbral WCAG 2.2 AA

Estado

#241B20 sobre #FFF8EF

Texto primario sobre canvas

15.91:1

$\ge 4.5:1$

Verificado (AAA)

#241B20 sobre #FFFFFF

Texto primario sobre tarjeta/modal

16.76:1

$\ge 4.5:1$

Verificado (AAA)

#241B20 sobre #F6EDE2

Texto primario sobre panel sutil

14.47:1

$\ge 4.5:1$

Verificado (AAA)

#57464F sobre #FFF8EF

Texto secundario sobre canvas

8.32:1

$\ge 4.5:1$

Verificado (AAA)

#57464F sobre #FFFFFF

Texto secundario sobre tarjeta

8.77:1

$\ge 4.5:1$

Verificado (AAA)

#57464F sobre #F6EDE2

Texto secundario sobre panel sutil

7.57:1

$\ge 4.5:1$

Verificado (AAA)

#FFFFFF sobre #702040

Texto/ícono de botón primario

10.66:1

$\ge 4.5:1$

Verificado (AAA)

#FFFFFF sobre #561630

Botón primario en estado hover

13.52:1

$\ge 4.5:1$

Verificado (AAA)

#FFFFFF sobre #3F0F23

Botón primario en estado active

16.10:1

$\ge 4.5:1$

Verificado (AAA)

#702040 sobre #FFF8EF

Enlaces y botones terciarios sobre canvas

10.12:1

$\ge 4.5:1$

Verificado (AAA)

#702040 sobre #F7E6EC

Item activo en menú de navegación

8.88:1

$\ge 4.5:1$

Verificado (AAA)

#77616B sobre #FFFFFF

Borde de inputs y botones secundarios

5.67:1

$\ge 3.0:1$

Verificado (AA+)

#77616B sobre #FFF8EF

Borde de controles sobre canvas

5.38:1

$\ge 3.0:1$

Verificado (AA+)

#0A4DA3 sobre #FFF8EF

Anillo :focus-visible sobre canvas

7.65:1

$\ge 3.0:1$

Verificado (AA+)

#0A4DA3 sobre #FFFFFF

Anillo :focus-visible sobre tarjeta

8.07:1

$\ge 3.0:1$

Verificado (AA+)

#FFFFFF sobre #B01E28

Botón destructivo

6.86:1

$\ge 4.5:1$

Verificado (AA+)

#B01E28 sobre #FFF8EF

Texto de error inline sobre canvas

6.51:1

$\ge 4.5:1$

Verificado (AA+)

#B01E28 sobre #FFFFFF

Borde y texto de error en formulario

6.86:1

$\ge 4.5:1$

Verificado (AA+)

#124D2E sobre #E6F4EC

Badge Disponible / Liquidado / Activa (texto)

8.71:1

$\ge 4.5:1$

Verificado (AAA)

#1E7848 sobre #E6F4EC

Badge Disponible (borde/ícono)

4.83:1

$\ge 3.0:1$

Verificado (AA+)

#10437A sobre #E8F1FA

Badge Reservado (texto)

8.74:1

$\ge 4.5:1$

Verificado (AAA)

#1D63B0 sobre #E8F1FA

Badge Reservado (borde/ícono)

5.31:1

$\ge 3.0:1$

Verificado (AA+)

#0F4C54 sobre #E4F3F4

Badge En lavandería (texto)

8.44:1

$\ge 4.5:1$

Verificado (AAA)

#19727D sobre #E4F3F4

Badge En lavandería (borde/ícono)

4.92:1

$\ge 3.0:1$

Verificado (AA+)

#611735 sobre #F7E6EC

Badge Alquilado (texto)

10.40:1

$\ge 4.5:1$

Verificado (AAA)

#8A284F sobre #F7E6EC

Badge Alquilado (borde/ícono)

7.00:1

$\ge 3.0:1$

Verificado (AA+)

#6B3F00 sobre #FDF2DC

Badge En reparación / En inspección (texto)

8.09:1

$\ge 4.5:1$

Verificado (AAA)

#9A5B00 sobre #FDF2DC

Badge En reparación (borde/ícono)

4.89:1

$\ge 3.0:1$

Verificado (AA+)

#8B1A1A sobre #FDEAEA

Badge Dañado / Vencido / Bloqueada (texto)

8.02:1

$\ge 4.5:1$

Verificado (AAA)

#B01E28 sobre #FDEAEA

Badge Dañado / Vencido (borde/ícono)

5.92:1

$\ge 3.0:1$

Verificado (AA+)

#473C41 sobre #EFEAE6

Badge Dado de baja / Cancelado / Expirado (texto)

8.84:1

$\ge 4.5:1$

Verificado (AAA)

#6F6168 sobre #EFEAE6

Badge neutro (borde/ícono)

4.90:1

$\ge 3.0:1$

Verificado (AA+)

#675A60 sobre #EAE2DD

Estado deshabilitado legible

5.12:1

Exento WCAG / Meta UX

Verificado (AA)

3. Tokens de foco, objetivos táctiles y ergonomía híbrida (Web + Android APK)

3.1 Foco visible y no oscurecido (WCAG 2.4.7, 2.4.11, RACC-02)

Estilo universal :focus-visible:

outline: 3px solid #0A4DA3;

outline-offset: 2px;

En botones primarios/destructivos o fondos oscuros: añadir halo de separación box-shadow: 0 0 0 2px #FFF8EF, 0 0 0 5px #0A4DA3; para mantener contraste $\ge 7.65:1$ contra cualquier superficie.

Protección contra oscurecimiento de foco (Focus Not Obscured):

Todo elemento interactivo y ancla debe declarar scroll-margin-top: calc(var(--topbar-height) + var(--safe-top) + 16px); y scroll-margin-bottom: calc(var(--sticky-bar-height) + var(--safe-bottom) + 16px); para que ni la barra superior fija ni barras de resumen pegajosas tapen el elemento enfocado al tabular.

Foco programático conservado y refinado: Al cambiar de vista, abrir el menú de hamburguesa, abrir un Drawer/Modal o enviar un formulario con errores, mover foco al encabezado de la vista, al primer control del modal o al resumen/primer campo con error usando tabIndex={-1} sin contornos negros nativos inconsistentes.

3.2 Objetivos táctiles y espaciado seguro (WCAG 2.5.8, RACC-03)

Tipo de control

Mínimo estricto (WCAG 2.2 AA)

Objetivo estándar Atelier (Móvil / APK)

Objetivo Escritorio (>= 1024px)

Separación mínima entre controles adyacentes

Botón primario / secundario / destructivo

$24\times 24\text{ px}$

Altura 48px (mín. 44px), ancho fluido o $\ge 48\text{ px}$

Altura 40px–44px

12px (0.75rem)

Botón solo ícono (Menu, Eye, X, RefreshCw)

$24\times 24\text{ px}$

44×44px exactos (ícono 20px centrado)

40×40px (mín. 36×36px)

8px (0.5rem)

Inputs de texto, select y fecha

$24\text{ px}$ alto

Altura 48px (mín. 44px)

Altura 42px–44px

16px vertical (1rem)

Checkboxes, radios y filas <summary>

$24\times 24\text{ px}$

Área interactiva completa $\ge 44\text{ px}$ de alto (visual 20×20px con <label> clickable envolvente)

Altura de fila $\ge 36\text{ px}$

8px vertical

Enlaces del menú de hamburguesa / sidebar

$24\text{ px}$ alto

Altura 48px ancho completo

Altura 44px

4px–8px

3.3 Áreas seguras Android APK (Capacitor), teclado virtual y movimiento reducido

Safe Areas (Edge-to-Edge Android / muescas / barra de gestos):

Configurar viewport-fit=cover en index.html.

Barra superior fija: padding-top: env(safe-area-inset-top, 0px);

Drawer del menú de hamburguesa y hojas inferiores: respetar env(safe-area-inset-top) y env(safe-area-inset-bottom).

Contenido principal y botones fijos inferiores (p. ej., resumen de cotización en móvil): padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));.

Teclado virtual en Android: Evitar múltiples barras pegajosas simultáneas (solo la Topbar de 56px es fija; los botones de envío de formularios largos van dentro del flujo del formulario o en un único footer compacto que cede espacio al teclado).

Botón físico/gesto Atrás de Android (Capacitor App.addListener('backButton')):

Si hay un Modal, Drawer o Menú de hamburguesa abierto -> cerrarlo y devolver foco al disparador.

Si hay navegación interna -> volver a la vista anterior.

Tras cerrar sesión (T08/T10) -> limpiar historial en memoria y nunca mostrar vistas cacheadas con datos previos.

Estado offline y arranque en frío (RF-11, RNF-03, T08):

Banner global persistente debajo de la Topbar con role="status" / aria-live="assertive" al perder red: fondo #FDF2DC, borde #9A5B00, texto #6B3F00, ícono WifiOff + mensaje "Sin conexión. Solo lectura disponible; los cambios están bloqueados hasta recuperar red.".

Si una petición inicial supera 3s (posible cold start de Render de 30–50s), mostrar mensaje progresivo accesible (aria-live="polite"): "Iniciando el servidor de Atelier. Esto puede tardar unos segundos..." sin borrar los campos del formulario.

Movimiento reducido (prefers-reduced-motion):

Transiciones por defecto rápidas y discretas (150ms–200ms ease-out para drawer, hover y apertura de modales).

Bajo @media (prefers-reduced-motion: reduce), reducir todas las transiciones/animaciones a 0.01ms y desactivar desplazamientos animados del drawer/spinner (sustituir spinner por texto/indicador estático accesible).

4. Tipografía, escala de espaciado y layout responsivo

4.1 Tipografía

Icons: Lucide

```yaml
typography:
  brand-wordmark:
    fontFamily: "Fraunces"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  kpi:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.5px
  kpi-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  h1:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 35px
    letterSpacing: -0.25px
  h1-mobile:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  h2:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
  h2-mobile:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
  h3:
    fontFamily: "Inter"
    fontSize: 17px
    fontWeight: 600
    lineHeight: 23px
  h3-mobile:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
  body:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
  label:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
  label-mobile:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 500
    lineHeight: 21px
  caption:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
```

Fuente principal de interfaz: Inter (Google Fonts gratuita, licencia SIL OFL; fallback: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif). Excelente legibilidad en tamaños pequeños, soporte completo de acentos en español y soporte nativo de font-variant-numeric: tabular-nums para precios USD, fechas y KPIs.

Fuente de marca (uso exclusivo para el logotipo textual Atelier): Fraunces o Playfair Display (600 SemiBold, fallback Georgia, serif). Nunca usar serif en tablas, inputs ni botones operativos para mantener la estética minimalista y limpia.

4.2 Escala tipográfica en rem (preparada para zoom $200\%$ y $320\text{ px}$)

Token

Uso

Tamaño móvil (< 768px)

Tamaño escritorio (>= 768px)

Peso

Interlineado

Notas

--text-kpi

Cifra principal de KPI en Tablero

1.75rem (28px)

2rem (32px)

700

1.15

tabular-nums obligatorio

--text-h1

Título principal de vista (<h1>)

1.5rem (24px)

1.75rem (28px)

700

1.25

1 único <h1> por vista

--text-h2

Títulos de sección / Modal / Drawer (<h2>)

1.125rem (18px)

1.25rem (20px)

600

1.3

Sin saltos de nivel (h1 -> h2 -> h3)

--text-h3

Subtítulos de tarjeta / grupo (<h3>)

1rem (16px)

1.0625rem (17px)

600

1.35

—

--text-body

Texto base, celdas de tabla, inputs

1rem (16px)

0.9375rem (15px)–1rem

400

1.5

Mínimo 16px en inputs móviles (evita auto-zoom en WebView/Safari)

--text-label

Etiquetas <label>, botones, menú

0.9375rem (15px)

0.875rem (14px)

500–600

1.4

—

--text-caption

Textos de ayuda, badges, metadatos

0.8125rem (13px)

0.8125rem (13px)

400–500

1.4

Nunca bajar de 0.75rem (12px)

4.3 Escala de espaciado, radios y elevación

```yaml
spacing:
  space-1: 4px
  space-2: 8px
  space-3: 12px
  space-4: 16px
  space-5: 20px
  space-6: 24px
  space-8: 32px
  space-10: 40px
  topbar: 56px
  sidebar: 248px
  touch-min: 44px
  touch-primary: 48px
```

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 10px
  lg: 14px
  xl: 18px
  full: 9999px
```

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

Escala de espaciado (base 4px / 0.25rem):

--space-1: 0.25rem (4px) · --space-2: 0.5rem (8px) · --space-3: 0.75rem (12px) · --space-4: 1rem (16px) · --space-5: 1.25rem (20px) · --space-6: 1.5rem (24px) · --space-8: 2rem (32px) · --space-10: 2.5rem (40px).

Radios de borde (moderno y sobrio):

--radius-sm: 6px (checkboxes, chips técnicos)

--radius-md: 10px (inputs, botones, items del menú)

--radius-lg: 14px (tarjetas, alertas, paneles KPI)

--radius-xl: 18px (modales, drawers móviles)

--radius-full: 9999px (badges de estado, avatar/rol)

Elevaciones / Sombras (ligeras y cálidas basadas en tinta #241B20):

--shadow-none: none (paneles sutiles #F6EDE2)

--shadow-sm: 0 1px 2px rgba(36, 27, 32, 0.06) (tarjetas sobre canvas #FFF8EF)

--shadow-md: 0 6px 20px rgba(36, 27, 32, 0.10) (dropdowns, toasts, topbar al scrollear)

--shadow-lg: 0 16px 40px rgba(36, 27, 32, 0.18) (menú de hamburguesa slide-over, drawers, modales)

4.4 Breakpoints y adaptación Mobile-First → Escritorio (320px a 1440px+)

Breakpoint

Rango

Layout y navegación

Patrón de listados y formularios

Base (xs)

320px – 639px (Celular / APK / Zoom 400%)

Topbar fija 56px con botón de menú de hamburguesa (Menu) + título de vista + acceso rápido de cuenta. Menú completo en Drawer lateral (85vw, máx. 300px). Padding lateral 16px. Cero scroll horizontal.

Listados de inventario, tickets, clientes, personal y auditoría en tarjetas apiladas (1 columna). Filtros secundarios ocultos bajo botón Filtros (N) que abre hoja modal; búsqueda rápida SKU/texto siempre visible arriba. Formularios en 1 columna.

sm / md

640px – 1023px (Tablet / Celular horizontal)

Misma Topbar compacta con menú de hamburguesa y Drawer lateral. Padding lateral 24px.

Grillas de 2 columnas para tarjetas de inventario, KPIs y campos relacionados (p. ej., Desde + Hasta).

lg

1024px – 1279px (Escritorio estándar)

Sidebar lateral izquierdo (248px) colapsable mediante el botón de hamburguesa (Menu) + barra superior ligera (56px) con indicador de rol y acciones de sesión. Contenedor útil hasta 1200px (elimina el desperdicio de márgenes del Paso 1).

Listados pasan a Tablas limpias y escaneables con acciones alineadas a la derecha. Filtros en barra horizontal compacta arriba de la tabla. Nuevo ticket en layout de 2 columnas (configuración 65% + resumen pegajoso 35%).

xl

>= 1280px (Monitor amplio)

Sidebar expandido (248px) + área de trabajo hasta 1360px centrada.

Tablero KPI en 3 o 4 columnas; Drawers de detalle lateral (480px) que permiten inspeccionar una unidad o ticket sin perder la tabla detrás.

5. Especificación de componentes clave y sus estados

5.1 Matriz de uso de íconos en botones (regla explícita del proyecto)

Categoría

Regla

Ejemplos exactos en Atelier (lucide-react)

Requisito de accesibilidad

Botón solo ícono (sin texto visible)

Usar solo cuando el significado es universal y el espacio es valioso.

- Mostrar/ocultar contraseña: Eye / EyeOff (dentro del input)



- Abrir/colapsar menú: Menu



- Cerrar modal/drawer/toast: X



- Volver: ArrowLeft



- Limpiar búsqueda: X



- Recargar listado: RefreshCw



- Cuenta móvil (topbar): UserCircle

aria-label descriptivo obligatorio, title/tooltip en escritorio, área táctil 44×44px en móvil.

Botón ícono + etiqueta corta (estándar operativo)

Obligatorio en acciones principales, de negocio, filtros o destructivas para eliminar toda duda.

- Plus + Nuevo ticket / Nueva unidad / Nuevo cliente



- SlidersHorizontal + Filtros



- Search + Buscar



- Check + Confirmar entrega / Liquidar



- RotateCcw + Registrar devolución



- CalendarPlus + Prorrogar



- LogOut + Cerrar sesión



- Ban + Cancelar ticket



- Archive + Dar de baja

Ícono decorativo con aria-hidden="true", tamaño 18px, gap: 8px con el texto.

5.2 Especificación de componentes base y sus 9 estados

1. Botones (Button)

Variantes:

primary: Fondo #702040, texto #FFFFFF, borde transparente. Máximo 1 botón primario visible por bloque/vista.

secondary: Fondo #FFFFFF, texto #241B20, borde 1px solid #77616B.

ghost / icon: Fondo transparente, texto #241B20 o #702040, borde transparente (hover #F7E6EC).

danger: Fondo #B01E28, texto #FFFFFF (para confirmaciones destructivas en modales) o danger-outline (borde #B01E28, texto #B01E28, fondo #FFFFFF).

Estados:

Normal: Colores base definidos arriba.

Hover: primary -> #561630; secondary -> #F7E6EC con borde #702040; danger -> #8F1720.

Foco: Anillo :focus-visible (3px solid #0A4DA3, offset: 2px, halo #FFF8EF en botones sólidos).

Activo (:active): primary -> #3F0F23; ligera compresión táctil (scale(0.99) solo sin reduced-motion).

Deshabilitado: Fondo #EAE2DD, texto #675A60, borde 1px solid #C8BCC2, cursor: not-allowed. Regla UX: Si un botón de envío está deshabilitado por requisitos faltantes, mostrar texto de ayuda visible inmediatamente debajo (o preferir mantenerlo clicable y ejecutar validación inline que enfoque el primer error).

Carga (loading): Reemplaza el ícono izquierdo por Loader2 (animate-spin), desactiva doble envío (aria-busy="true"), mantiene ancho estable y texto en gerundio ("Guardando...", "Cotizando..."). Nunca borrar los campos del formulario durante la carga.

2. Campos de formulario y validación (Input, Select, DateInput, PasswordInput, Checkbox)

Anatomía obligatoria: <label> visible arriba (font-weight: 500, #241B20) + indicador (opcional) solo en campos opcionales + control (height: 48px móvil / 42px PC, fondo #FFFFFF, borde 1px solid #77616B, radio 10px) + texto de ayuda (#57464F, 13px) o error inline vinculado mediante aria-describedby.

PasswordInput: Integra el botón solo ícono Eye / EyeOff (44×44px) en el borde interior derecho del input (padding-right: 48px), con aria-label="Mostrar contraseña" / "Ocultar contraseña" y aria-pressed. Permite siempre pegar texto (paste) y autocomplete estándar (username, current-password, new-password).

Checkbox: Envuelto en un <label> con área clicable mínima de 44px de alto, caja visual 20×20px con borde #77616B y relleno #702040 al marcar.

Estados:

Normal: Borde 1px solid #77616B, fondo #FFFFFF.

Hover: Borde #241B20.

Foco: Borde #0A4DA3 + anillo :focus-visible.

Deshabilitado / Solo lectura: Fondo #EAE2DD, texto #675A60.

Error: Borde 2px solid #B01E28, fondo #FFFFFF (o tinte #FFFDFD), mensaje debajo con ícono AlertCircle en #B01E28 explicando exactamente cómo corregir (ej. "El anticipo debe estar entre 0 y 100 %."), aria-invalid="true".

Recuperación: Al corregir el valor y superar la validación en onBlur/onChange, limpiar el estado de error inmediatamente. Al abandonar y volver a una vista/modal, limpiar errores de borradores cerrados.

3. Badges de estado y píldora de disponibilidad (StatusBadge, AvailabilityBlockBanner)

Estructura: Contenedor inline-flex items-center gap-1.5, padding: 4px 10px, border-radius: 9999px, border: 1px solid [border-hex], font-size: 0.8125rem, font-weight: 600, ícono 14px (aria-hidden="true") + etiqueta del glosario (Sec. 2.2).

Patrón anti-contradicción para unidades (V-05a y V-06b):

Si la unidad está libre en el rango consultado y physical_state === 'disponible' -> Badge verde Disponible + acción Añadir a ticket habilitada.

Si no está libre -> Badge único de causa prioritaria (ej. Alquilado hasta 02/01, En lavandería, Devuelta hoy · Libre mañana, Sin tarifa vigente) + línea secundaria de condición física solo si aporta información distinta. Nunca mostrar simultáneamente No disponible y Disponible sin explicación.

4. Navegación híbrida: Menú de hamburguesa + Topbar + Sidebar (AppShell)

Cabecera móvil (< 1024px, altura 56px + safe-top):

Izquierda: Botón hamburguesa (Menu, 44×44px, aria-label="Abrir menú de navegación", aria-expanded, aria-controls="atelier-drawer").

Centro-Izquierda: Título conciso de la vista actual (o wordmark Atelier en inicio).

Derecha: Botón de cuenta (UserCircle, 44×44px, aria-label="Cuenta y opciones de sesión") que abre popover con rol (Empleado/Administrador), Cambiar contraseña y Cerrar sesión.

Menú de hamburguesa (Drawer deslizable en móvil / Sidebar colapsable en escritorio):

Encabezado con wordmark Atelier (Fraunces), nombre de usuario y badge de rol (Empleado o Administrador), más botón X (44×44px) en móvil.

Bloque Operación (visible para Empleado y Administrador):

Shirt + Inventario (con sub-pestañas internas: Unidades, Modelos, Clientes)

ReceiptText + Tickets

Undo2 + Devoluciones

Bloque Gestión (visible SOLO para Administrador):
4. BarChart3 + Tablero y auditoría
5. Settings + Administración (con sub-pestañas internas: Personal, Tarifas)

Pie del menú (separado con divisor #D8C9CE):

KeyRound + Cambiar contraseña

LogOut + Cerrar sesión (estilo secundario/peligro sutil, nunca mezclado entre enlaces operativos frecuentes).

Estados de ítem de navegación:

Normal: Texto #241B20, ícono #57464F, fondo transparente.

Hover: Fondo #F6EDE2.

Activo (aria-current="page"): Fondo #F7E6EC, texto e ícono #702040, barra indicadora izquierda 3px solid #702040.

Foco: Anillo #0A4DA3 sin recorte por overflow.

5. Tarjetas y tablas de inventario / tickets (DataTable, EntityCard)

Móvil (< 1024px) -> EntityCard: Tarjeta blanca (#FFFFFF), padding 16px, radio 14px, borde 1px solid #D8C9CE.

Fila superior: Identificador humano (DEMO-CAPA-001 en negrita) + StatusBadge alineado a la derecha.

Cuerpo: Nombre del modelo + talla (Capa estelar · Talla M) y 1–2 metadatos clave (USD 15.00 / día · Garantía USD 10.00).

Pie de acciones: Botón secundario Ver detalle + botón primario/contextual Añadir a ticket (altura 44px, separación 8px).

Escritorio (>= 1024px) -> DataTable: Encabezado #F6EDE2, filas #FFFFFF con hover #FBF6F0, columnas alineadas (SKU, Modelo y talla, Condición, Disponibilidad, Acciones), números en tabular-nums alineados a la derecha.

Estados transversales de listados:

Carga (loading): Esqueletos (Skeleton) con forma real de filas/tarjetas (aria-busy="true", anuncio "Cargando inventario..." en región aria-live="polite"), evitando saltos de layout.

Vacío (empty): Ilustración/ícono lineal 40px en #77616B + título claro + explicación breve + CTA directo (ej. "No hay tickets con estos filtros" -> botón Limpiar filtros o Nuevo ticket).

Error: Banner inline #FDEAEA / #B01E28 con descripción clara en español (sin stack traces ni SQL) + acción de recuperación (RefreshCw + Reintentar).

6. Modales de confirmación, Drawers y Alertas / Toasts (Modal, Drawer, Alert, Toast)

Drawer lateral (escritorio 480px) / Hoja completa (móvil): Usado para ver detalle de unidad, crear unidad/modelo/cliente, editar usuario o abrir filtros avanzados. Siempre incluye cabecera fija con título <h2> + botón solo ícono X (44×44px) y trampa de foco (focus-trap) + cierre con tecla Esc.

Modal de confirmación (acciones críticas/financieras): Cancelar ticket, dar de baja una unidad, revertir pago, cerrar liquidación o resolver conflicto 409. Exige resumen claro del impacto + botón Cancelar (secundario) + botón de acción explícito (Dar de baja, Confirmar liquidación).

Alertas inline (Alert) y Toasts (Toast):

Variantes: info, success, warning (offline/conflicto), danger (error).

Siempre con ícono semántico a la izquierda + mensaje conciso + acción opcional (Reintentar, Ver alternativas) + botón cerrar X (44×44px).

Toasts posicionados en esquina superior derecha (escritorio) o parte superior bajo la Topbar (móvil, evitando tapar botones primarios), con aria-live="polite" (éxito/info) o aria-live="assertive" (errores/offline) y duración suficiente ($\ge 5\text{ s}$ o persistentes si incluyen acción).

5.3 Definición de tokens lista para GitHub (CSS Custom Properties + Tailwind CSS)

/* src/styles/tokens.css — Fuente única de tokens de Atelier */
:root {
  /* Colores núcleo (SRS 3.2) y superficies */
  --color-canvas: #FFF8EF;
  --color-surface: #FFFFFF;
  --color-surface-subtle: #F6EDE2;
  --color-surface-accent: #F7E6EC;

  /* Texto */
  --color-text-primary: #241B20;
  --color-text-secondary: #57464F;
  --color-text-inverse: #FFFFFF;

  /* Bordes */
  --color-border-control: #77616B;
  --color-border-subtle: #D8C9CE;

  /* Acción primaria (Burdeos) */
  --color-primary: #702040;
  --color-primary-hover: #561630;
  --color-primary-active: #3F0F23;

  /* Foco visible y deshabilitado */
  --color-focus-ring: #0A4DA3;
  --color-disabled-bg: #EAE2DD;
  --color-disabled-text: #675A60;

  /* Semánticos */
  --color-success-bg: #E6F4EC;
  --color-success-text: #124D2E;
  --color-success-border: #1E7848;

  --color-info-bg: #E8F1FA;
  --color-info-text: #10437A;
  --color-info-border: #1D63B0;

  --color-teal-bg: #E4F3F4;
  --color-teal-text: #0F4C54;
  --color-teal-border: #19727D;

  --color-rental-bg: #F7E6EC;
  --color-rental-text: #611735;
  --color-rental-border: #8A284F;

  --color-warning-bg: #FDF2DC;
  --color-warning-text: #6B3F00;
  --color-warning-border: #9A5B00;

  --color-danger-bg: #FDEAEA;
  --color-danger-text: #8B1A1A;
  --color-danger-border: #B01E28;
  --color-danger-solid: #B01E28;
  --color-danger-hover: #8F1720;

  --color-neutral-bg: #EFEAE6;
  --color-neutral-text: #473C41;
  --color-neutral-border: #6F6168;

  /* Tipografía */
  --font-sans: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --font-brand: 'Fraunces', Georgia, serif;

  /* Layout y ergonomía híbrida */
  --topbar-height: 3.5rem;      /* 56px */
  --sidebar-width: 15.5rem;     /* 248px */
  --touch-min: 2.75rem;         /* 44px */
  --touch-primary: 3rem;        /* 48px */
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);

  /* Radios y sombras */
  --radius-sm: 0.375rem;
  --radius-md: 0.625rem;
  --radius-lg: 0.875rem;
  --radius-xl: 1.125rem;
  --radius-full: 9999px;
  --shadow-sm: 0 1px 2px rgba(36, 27, 32, 0.06);
  --shadow-md: 0 6px 20px rgba(36, 27, 32, 0.10);
  --shadow-lg: 0 16px 40px rgba(36, 27, 32, 0.18);
}

/* Foco universal WCAG 2.2 */
:focus-visible {
  outline: 3px solid var(--color-focus-ring);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}


Mapeo Tailwind CSS (tailwind.config.ts / @theme en Tailwind v4)

Colores: bg-canvas (var(--color-canvas)), bg-surface (var(--color-surface)), bg-surface-subtle (var(--color-surface-subtle)), bg-surface-accent (var(--color-surface-accent)), text-ink (var(--color-text-primary)), text-muted (var(--color-text-secondary)), border-control (var(--color-border-control)), border-subtle (var(--color-border-subtle)), bg-primary (var(--color-primary)), bg-primary-hover (var(--color-primary-hover)), ring-focus (var(--color-focus-ring)), bg-danger (var(--color-danger-solid)).

Utilidades obligatorias: tabular-nums en toda cifra financiera/KPI/fecha; min-h-11 min-w-11 (44px) en todo botón táctil móvil.

6. Trazabilidad y reglas para el Paso 3 (Google Stitch)

6.1 Matriz de trazabilidad: Problemas del Paso 1 y Requisitos SRS resueltos por DESIGN.md

Hallazgo Paso 1 / Requisito SRS

Decisión concreta en DESIGN.md

Verificación requerida en Pasos 3–4 y Código

UX #1 / A11Y-08 / RF-04 (Contradicción No disponible: disponible)

Patrón causal obligatorio en StatusBadge + separación clara de estado físico vs. ocupación con motivo explícito (Sec. 1.1, 2.2, 5.2).

Revisar tarjetas de Inventario y selector de Nuevo ticket en Stitch.

UX #2 / A11Y-07 / RNF-04 (Cabecera móvil del 50 % de pantalla)

Topbar compacta 56px + menú de hamburguesa en Drawer deslizable + Cerrar sesión aislado al pie (Sec. 4.4, 5.2).

Validar altura de cabecera en viewport 320px y 390px en Stitch.

UX #3 / RCAL-01 / RF-05 (Fricción en Nuevo ticket, KPI $\le 90\text{ s}$)

Flujo guiado en 2 columnas (PC) / pasos claros (móvil), carga reactiva de disponibilidad y resumen de cotización visible (Sec. 1.1, 4.4).

Probar recorrido completo en prototipo Stitch y prueba de tiempo real en código.

UX #4 / A11Y-05 / RF-09 / RACC-05 (Validación ausente en Tarifas y botones mudos)

Validación inline controlada en español (noValidate + aria-describedby), rango 0–100 visible y prohibición de botones mudos sin explicación (Sec. 1.2, 5.2).

Revisar estados de error y recuperación en pantallas de Tarifas y Nuevo ticket.

UX #5 / RF-07 (UUIDs y Versión 3 expuestos)

Prohibición de UUIDs crudos; uso de SKU + Modelo + Talla y Código corto + Cliente (Sec. 1.1).

Verificar Tablero, Tickets, Inventario y Personal en Stitch.

UX #6 / A11Y-04 / A11Y-06 (Inglés en errores/fechas, decimales y glosario)

Convención es-EC (dd/mm/aaaa, USD 15.00, glosario único Tickets/Expirado/Añadir, Sec. 1.2).

Auditoría de copy en todas las pantallas generadas en Stitch.

UX #7 / UX #8 / UX #11 / UX #15 (Formularios arriba, muro de cajas, ancho estrecho)

"Consulta primero", Drawers/Modales para alta/edición, escala tipográfica KPI con tabular-nums y Sidebar + Tablas hasta 1360px en PC (Sec. 1.1, 4.2, 4.4).

Comparar versiones móvil y escritorio de Inventario, Clientes, Personal y Tablero.

A11Y-01 / A11Y-02 / A11Y-03 / RACC-02 / RACC-03 / RACC-06

Contraste verificado matemáticamente (Sec. 2.3), color + ícono + texto en estados, objetivos 44–48px, anillo :focus-visible #0A4DA3 y safe-area Android (Sec. 2 y 3).

Gate de revisión en Paso 4 + axe-core, teclado y TalkBack en implementación (T07).

UX #10 / UX #14 / RNF-03 / RF-11 (Diagnóstico invasivo en Login, botón Mostrar desalineado, offline)

Indicador de conexión discreto en Login, ícono Eye/EyeOff dentro del input de contraseña, banner offline accesible y aviso de cold start (Sec. 3.3, 5.1, 5.2).

Revisar pantalla de Login (móvil/PC) y barra de estado offline en Stitch.

6.2 Instrucciones rápidas para Google Stitch (Paso 3)

Copia o importa este resumen junto con DESIGN.md al crear cada pantalla en Google Stitch:

Estética y tono: Diseño moderno, minimalista y limpio estilo boutique operativa en modo claro únicamente. Fondo lienzo #FFF8EF, tarjetas blancas #FFFFFF con borde #D8C9CE y sombra muy suave, paneles secundarios #F6EDE2, texto principal #241B20, texto secundario #57464F, bordes de inputs #77616B y acción primaria exclusiva en burdeos #702040 (texto #FFFFFF).

Tipografía: Inter para toda la interfaz (con números tabulares en precios USD 15.00, fechas dd/mm/aaaa y KPIs); Fraunces únicamente en el wordmark Atelier. Todo en español (es-EC).

Navegación obligatoria:

Móvil (390px y verificable a 320px): Topbar compacta de 56px con botón de menú de hamburguesa a la izquierda, título de pantalla al centro-izquierda e ícono de cuenta a la derecha. Al abrir el menú de hamburguesa se despliega un Drawer lateral con los módulos según rol (Inventario, Tickets, Devoluciones; y solo para Administrador: Tablero y auditoría, Administración) y Cambiar contraseña + Cerrar sesión separados abajo.

Escritorio (1280px): Sidebar lateral izquierdo colapsable (248px) controlado por el mismo botón de hamburguesa + contenido amplio con tablas limpias y drawers laterales de detalle.

Botones e íconos (lucide-react): Usar solo ícono en acciones universales (Eye/EyeOff dentro del input de contraseña, Menu, X, ArrowLeft, RefreshCw, UserCircle) y ícono + etiqueta corta en acciones de negocio y destructivas (+ Nuevo ticket, Filtros, Confirmar entrega, Registrar devolución, Liquidar, Cerrar sesión). Altura táctil móvil 44–48px.

Reglas de negocio y datos (no inventar):

Roles: Empleado y Administrador.

Estados físicos de disfraz (siempre badge con color + ícono + texto): Disponible (#E6F4EC/#124D2E), En lavandería (#E4F3F4/#0F4C54), En reparación (#FDF2DC/#6B3F00), Dañado (#FDEAEA/#8B1A1A), Dado de baja (#EFEAE6/#473C41).

Estados de ticket: Reservado (#E8F1FA/#10437A), Alquilado (#F7E6EC/#611735), En inspección (#FDF2DC/#6B3F00), Liquidado (#E6F4EC/#124D2E), Cancelado / Expirado (#EFEAE6/#473C41), más alerta Vencido (#FDEAEA/#8B1A1A).

Sin ruido: Consulta/listado siempre arriba y formularios de creación en Modal o Drawer. Prohibido mostrar UUIDs crudos o Versión N; identificar prendas por SKU + Modelo + Talla y clientes con teléfono enmascarado (***000), sin cédula ni fotos.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Banner** → `@components/banner.html` — `banner-info`, `banner-with-action`, `banner-dismissible`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Drawer** → `@components/drawer.html` — `drawer-left`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
