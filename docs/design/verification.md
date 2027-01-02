# Verificación de diseño Fase 3

**Resultado:** gate documental F3 satisfecho. Siete vistas en HTML responsivo y una galería de estados, 16 capturas reales (7 vistas + estados × 320 y 1280 px) conservadas como evidencia privada y reproducibles mediante verify_wireframes.py. Ruta/rol por acción en flows.md, sistema visual en tokens.md. Pruebas por Chromium headless (navegador local sin conexión a API) ejecutadas el 30-12-2026 UTC.

- Contrastes calculados con fórmula de luminancia relativa WCAG: texto/tinta sobre marfil 15,91:1; burdeos/blanco 10,66:1; borde sobre marfil 5,38:1. Las 13 parejas ensayadas superan umbral requerido; salida completa en ../evidence/phase3-wireframes.txt.
- 320 y 1280 px: ancho total no desborda, controles previstos de al menos 44 x 44 CSS px, etiquetas asociadas, orden inicial Tab a salto de contenido e índice. Capturas de ticket inspeccionadas visualmente a ambos tamaños.
- Los estados carga, vacío, error de campo, 409, desconexión, sesión expirada, éxito y denegado se representan explícitamente. Son ilustraciones, no pruebas de funcionalidad.
- Primera ejecución falló por binario Chromium ausente; descarga oficial de Playwright recibió HTTP 403 en entorno. Se instaló distribución temporal npm @sparticuz/chromium 158.0.1 sin cambios en PC del estudiante ni repo de aplicación. Se repitió prueba y pasó. Reproducir usando Chromium compatible instalado y PyPlaywright: ATELIER_CHROMIUM=/ruta/chromium python docs/design/verify_wireframes.py.
- Pendientes de producto: todos los criterios WCAG 2.2 A/AA aplicables, TalkBack/Orca/NVDA, zoom/text spacing, formularios/dialog reales, accesibilidad de estados dinámicos, navegación por roles, dispositivo físico, interacción con backend, pruebas representativas con usuarios y tiempo medio de ticket ≤90 s. No declarar AA con pruebas de maqueta.

Próximo: fundación de fase 4. La publicación GitHub/ejecución CI remota necesita autorización; no aplicar a main ni desplegar.
