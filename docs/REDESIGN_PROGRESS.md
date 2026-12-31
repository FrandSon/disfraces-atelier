# Rediseño · registro recuperable

Base 415a310, referencia 4ef8d41 (dos commits, sólo design-reference). El checkout local tiene una rama work que impide crear work/atelier-redesign sin renombrar trabajo ajeno. Se usa redesign-local desde el SHA remoto y refspec explícito HEAD:refs/heads/work/atelier-redesign. Integración exclusiva hacia work/atelier-foundation.

## Auditoría inicial
- 34 HTML con sus capturas, 28 PNG de producto y dos guías. Ver [inventario](redesign/inventario.md). Los estados ilustrativos simultáneos, CDN, ejemplos de identidad, duplicación por dispositivo y acciones sin contrato no pasan al producto.
- React, Vite y Capacitor comparten las pantallas. Mantener CSRF, transporte Android, sesiones y reautenticación, las 44 operaciones, paginación, ACL y exclusión de agenda PostgreSQL 0005. Conservar CI sin despliegue y APK bajo revisión independiente.
- SRS adjunto idéntico a 3.2. Datos, Acciones y Roles describe 14 vistas del ámbito interno. Faltan reglas de venta y cuenta de cliente. No crear un tercer rol SQL ni publicar existencias.
- Línea base en Node 24 y PostgreSQL local. Vitest 70/70, build JS 386,96 kB y CSS 20,26 kB. pytest directo no encontró app. python -m pytest dio 50/51 por reutilizar la base CLI y 51/51 al provisionar base CLI independiente vacía.
- Siguiente incremento desde 4ef8d41 · acceso y navegación, catálogo, laboratorio y verificación. Consultar git log y git diff --stat 4ef8d41 para checkpoints y archivos.
