# Rediseño · registro recuperable

> **Corte histórico anterior a la corrección de alcance.** RD07/RD08 se descartaron; las capturas y resultados públicos se conservan sólo como historia. Para el estado vigente consultar [SRS 3.3](requirements/Atelier_SRS_3.3-redesign.md) y el [informe de cierre de rediseño](audits/cierre-redisenio.md).

**Corte vigente.** La auditoría posterior a 015feaa trabaja en un checkout separado sobre la rama exacta work/atelier-redesign. [Ir a la entrega](#entrega-de-la-auditoría). La descripción siguiente corresponde al ciclo anterior.

Base 415a310, referencia 4ef8d41 (dos commits, sólo design-reference). El checkout local tiene una rama work que impide crear work/atelier-redesign sin renombrar trabajo ajeno. Se usa redesign-local desde el SHA remoto y refspec explícito HEAD:refs/heads/work/atelier-redesign. Integración exclusiva hacia work/atelier-foundation.

## Auditoría inicial
- 34 HTML con sus capturas, 28 PNG de producto y dos guías. Ver [inventario](redesign/inventario.md). Los estados ilustrativos simultáneos, CDN, ejemplos de identidad, duplicación por dispositivo y acciones sin contrato no pasan al producto.
- React, Vite y Capacitor comparten las pantallas. Mantener CSRF, transporte Android, sesiones y reautenticación, las 44 operaciones, paginación, ACL y exclusión de agenda PostgreSQL 0005. Conservar CI sin despliegue y APK bajo revisión independiente.
- SRS adjunto idéntico a 3.2. Datos, Acciones y Roles describe 14 vistas del ámbito interno. Faltan reglas de venta y cuenta de cliente. No crear un tercer rol SQL ni publicar existencias.
- Línea base en Node 24 y PostgreSQL local. Vitest 70/70, build JS 386,96 kB y CSS 20,26 kB. pytest directo no encontró app. python -m pytest dio 50/51 por reutilizar la base CLI y 51/51 al provisionar base CLI independiente vacía.
- Siguiente incremento desde 4ef8d41 · acceso y navegación, catálogo, laboratorio y verificación. Consultar git log y git diff --stat 4ef8d41 para checkpoints y archivos.

## Fase 14 · entrega para revisión

- e49fc56 inventario, caa9689 acceso y navegación, 15321bb catálogo y carrito, a6354a0 consulta integrada, 7c5f37e seed, b630e2c paneles e indicadores, 846b98c recuperación y correcciones, 79e5628 colección y avisos, e45d5ff evidencia y especificación. Último código probado 79e5628.
- Archivos principales en frontend/src, frontend/public/coleccion, frontend/e2e, frontend/scripts, ApiPolicy y su test, backend/app/{catalog,tickets,reporting}.py, backend/scripts/seed_demo.py, backend/tests, contrato, diseño y evidencias. Originales de Stitch intactos.
- [RD01–09 y decisiones pendientes](requirements/Atelier_SRS_3.3-redesign.md). [Handoff, defectos y resultados](redesign/SHELDON.md). 56 backend, 75 frontend y 31 E2E aprobadas con tres omisiones por dispositivo. Gitleaks sin hallazgos en los nueve commits hasta e45d5ff.
- Sheldon debe verificar CI del PR desde work/atelier-redesign hacia work/atelier-foundation y ejecutar el recorrido Android del handoff. Mantener en revisión hasta cerrar las comprobaciones físicas y las decisiones comerciales que correspondan.

## Auditoría posterior a 015feaa

Revisión asistida por IA en work/atelier-redesign. Se conservaron las referencias y se capturaron 23 estados de partida. Primer control ST-06 y parte de ST-04. La semilla solo escribe sobre un laboratorio vacío, verifica identidad, catálogos y recibos al repetirse y asocia fotos por ID sintético. Seis pruebas de guardas en PostgreSQL y dos pasadas sobre una base nueva. Una muestra antigua, alterada o parcial requiere otro laboratorio vacío. Nunca limpiar una base para forzar el proceso.

Segundo control ST-01, ST-05 y ST-09. Fallos reproducidos en Chromium y comprobados tras la corrección con tres regresiones de quality.spec.ts. El alta se conserva solo en memoria y tras la verificación de identidad y rol. Un resultado incierto se consulta por SKU sin repetir el POST. Una coincidencia no demuestra autoría.

Tercer control ST-02 a ST-04 y SP-02/04. Se verificó la consulta por período y cliente, la página siguiente, el alta bajo demanda y la densidad de los listados. La primera ronda reveló que los filtros aún ocupaban gran parte de una pantalla móvil y que el tablero descargaba cuatro listas ocultas al entrar. Se añaden pruebas para el siguiente ajuste. Sin cambios en el contrato de compra.

Cuarto control. Las cuatro solicitudes de módulos ocultos del tablero inicial se redujeron a cero. Los filtros de inventario y tickets se despliegan a petición en móvil. Vitest pasó 78 casos y Chromium mostró resultados antes de abrir filtros. Se amplió el guion visual con altura reducida y controles de desbordamiento interno.

Quinto control ST-08. Un cursor previo sin model_id devolvía 422. La consulta conserva los criterios anteriores y rechaza otro usuario o un filtro de modelo añadido. En una base acumulada de más de cien unidades falló una aserción de devolución que solo leía la primera página. Se recorren los cursores hasta la unidad con protección ante repetición, sin cambiar importes ni la consulta del producto. Resultado final local de 57 pruebas de backend y 39 de navegador aprobadas, con tres omisiones por proyecto.

## Entrega de la auditoría

Consultar [auditoría](audits/DESIGN_QUALITY_AUDIT.md), [accesibilidad](audits/ACCESSIBILITY_AUDIT.md), [registro](audits/UX_IMPROVEMENT_LOG.md), [hallazgos](audits/QUALITY_FINDINGS.csv) y [comparador](audits/comparador.html). Esta sección actualiza la evidencia histórica de Fase 14. Las referencias se preservaron. Próxima acción de Sheldon, repetir los casos de mayor riesgo y verificar dispositivo, tecnología asistiva y aceptación humana con el propietario. No se creó PR, no se desplegó ni se modificó el piloto.

## Correcciones tras la revisión en dos ejes

Dos revisores de IA analizaron 015feaa..58f7342 en lectura estática. Se reprodujeron fallos de foco, filtros editados, cliente extra y selector obsoleto. Se corrigieron con pruebas. Se retiraron los UUID completos de la colección web, se explicitaron los campos obligatorios del modelo y se separó el estado de conciliación de los textos de éxito. Se verificaron los doce vínculos de imágenes contra el paquete compilado y las dos pasadas de una muestra nueva. Ver QA-04 a QA-11 y [revisión por eje](audits/UX_IMPROVEMENT_LOG.md#revisión-en-dos-ejes).

El crecimiento de pruebas de interfaz alcanzó el límite de solicitudes de preautenticación al final de una corrida. Se reagruparon los pasos de quality.spec.ts en sesiones de trabajo coherentes con las mismas veinte aserciones y sin cambiar el límite del servidor. QA-12 registra la corrección.


## Cierre de laboratorio

Código revisado en 20d2745 y suite de navegador en 62104bc. Se aprobaron 58 pruebas backend, 78 frontend y 37 recorridos de navegador. Se omitieron tres casos por proyecto. El [extracto local](audits/evidence/verificacion.txt) incluye las salidas de verificación y el contrato. El comparador decodifica 46 capturas anteriores y 53 actuales. Para reanudar, verificar HEAD y la rama remota work/atelier-redesign, consultar los cinco elementos abiertos del CSV y repetir las pruebas de dispositivo y de aceptación humana. No considerar la evidencia histórica como autorización de entrega.

## Cierre de alcance de rediseño

RD07–08 descartados. Catálogo visual interno y recursos conservados; pruebas nuevas, semilla aislada y revisión independiente en [cierre-redisenio.md](audits/cierre-redisenio.md). Sin merge ni conexión al piloto.
