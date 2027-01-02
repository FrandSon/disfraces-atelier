# Cierre de refinamiento e integración técnica del rediseño

Base de PR #2: `work/atelier-foundation` en `415a310`; candidato previamente desplegado y aceptado en web `1eb35f2`. Alcance: administrador y empleado según SRS 3.2, sin nuevo rol ni API, cambios de datos o dependencias. RC3 estable y main preservadas.

## Criterios de aceptación de la última revisión

- UX7-01: trazar las líneas reales de cada SVG decorativo exactamente una vez, durante 1,9 s, sin duplicado estático ni deformación; al terminar, geometría completa y estática. Hover real de escritorio y toque completado; excluir morph funcional de menú y ojo; no reiniciar al interactuar rápidamente; preferencia de movimiento reducido y colores forzados conservan iconos completos.
- UX7-02: máximo 6 modelos por página desde 64 rem, cuadrícula desktop de tres columnas; máximo 5 en móvil. Conservar filtros, regreso de detalle, foco, orden, cursor y el modelo de contexto al cambiar de ancho. No simular total de modelos descargados.
- Q7-01: revisión Standards/Spec del PR completo, CI real de SHA exacta y cinco controles web aprobados antes del merge a foundation; conservar historial y main. Ningún APK hasta nueva autorización.
- SEC7-01: titular confirmó funcionamiento de Aegis y custodia de códigos de recuperación, además de ojo y navegación; aceptación reportada por titular, no prueba independiente de consumo real del código ni aprobación de MFA obligatoria para todos.

## Causa y decisión

La corrección anterior de dos recorridos empleaba una línea base y una superposición decorativa. Esta combinación ocultaba perceptualmente el movimiento según la prueba manual. Se sustituye por un único trazado del contorno existente, con duración finita y liberación de la propiedad animada al terminar. No se altera el dibujo persistente. El tamaño de página sigue la misma media query del diseño adaptativo y preserva la identidad del modelo, no sólo el ordinal de página.

Los dos servicios Render Free se verificaron manualmente: auto-deploy y PR Previews Off; el servicio RC3 usa foundation y el piloto de rediseño usa redesign. Se detectó que actualizar la rama foundation podía disparar la compilación Android de PR #1; se exige aprobación de candidato exacto en las dos ramas, usando las variables existentes. Omitir Android significa pendiente, no prueba aprobada; la ejecución manual posterior sigue disponible. No se modifica la configuración remota de esos servicios.

## Defensa académica

- ¿Por qué no basta con cambiar la duración de una animación? Un trazo duplicado conserva la silueta completa y reduce el movimiento percibido; eliminar el duplicado y animar sólo la longitud del contorno resuelve la causa observada, no el síntoma.
- ¿Por qué el tamaño de página depende del viewport, no del agente de usuario? El objetivo es disponer de dos filas completas cuando el layout tiene tres columnas; una ventana estrecha sigue necesitando cinco elementos aunque el dispositivo sea de escritorio. El modelo de origen conserva el contexto al recalcular el ordinal.
- ¿Por qué limitar la integración a foundation? Es una etapa de integración verificable separada de la promoción y publicación. Permite preservar la versión funcional, revisar la CI y preparar respaldos, firma estable y aceptación Android antes de decidir sobre main. No implica certificación ISO/WCAG ni un APK final.

## Verificación

Resultados exactos y revisión final se registrarán con el candidato y su ejecución CI en HANDOFF y PR #2. Se conservan los informes históricos, que corresponden a candidatos anteriores y no constituyen aprobación de esta revisión.

### Revisión independiente y pruebas locales

**Standards:** revisión completa desde `415a310` hasta `1eb35f2` (49 commits, 381 archivos) y los ajustes finales. No se demostraron bloqueos P0/P1/P2. P3 de mantenibilidad: la lógica de foco, cursores y resize de VisualCatalog podría aislarse en una unidad cohesiva en una futura refactorización, no durante la aceptación. Se revisaron autenticación, MFA, Telegram, ACL/migraciones, workflow/Android, privacidad y navegación. Riesgo TG-T02 ya registrado: un envío Telegram en tránsito no puede recuperarse tras revocar, aunque se comprueba el destinatario antes del envío.

**Spec:** revisión independiente del mismo rango y delta final, SRS 3.2 y enmiendas RD/SEC/UX. No se demostró defecto bloqueante ni ampliación del alcance; el portal/rol del cliente permanece descartado. Verificación física Android, TalkBack/NVDA/Orca, recuperación con código por titular, obligatoriedad MFA y firma/respaldo operativo son pendientes de entrega, no bloqueos de integración web.

**Pruebas locales:** Gitleaks historial completo 72 commits, sin hallazgos. RED de catálogo reproducida en copia de HEAD previo (5 en vez de 6), GREEN de catálogo 8/8 Vitest incluye cursor 25+7. Chromium 158 sobre aplicación real con adaptador HTTP sintético: 320/640 cinco modelos y 1024 con panel abierto, 1280 y 1600 seis (tres columnas, dos filas), foco en resize, detalle con cambio de tamaño, búsqueda, cero desbordamiento y cero hallazgos axe en muestra. RED de SVG: 4 geometrías por 2 originales, trazo fuente fijo. Chromium real, pruebas anónimas focalizadas 4 PASS/2 omisiones por plataforma: control con 108 fotogramas, fase 0,897→0,000, geometría idéntica y sin duplicados, toque cancelado/válido, movimiento reducido y ojo preservado. Falta suite integrada PostgreSQL real y círculo cerrado autenticado en CI. Node 24.24.0, instalación lockfile exacta; Chromium temporal fuera del repositorio. No se publican datos reales, capturas privadas ni credenciales.

### CAPA de CI de historial
Run 53265555631, SHA b2d27c0: 90 pytest; 111 Vitest; 93 navegador PASS, 8 omitidas, 1 FAIL desktop (historial Clase A/B, scroll esperado 368 y restaurado 354). Los demás cuatro trabajos aprobaron. Los trazos abierto y cerrado reales registraron 113 fotogramas cada uno, fase 0,899→0,001 y geometría estable. Diferencia de 14 px consistente con movimiento de entrada del grid; test anterior obtenía scroll antes de terminar transición/scroll y antes del click efectivo. Sin reproducir el fallo intermitente en Chromium local, se sincroniza con final del movimiento y se añade observación separada del scroll en clic, exigiendo misma posición previa y posterior. En 12 casos locales sintéticos (3 repeticiones por 320/1280, antes y después) se recuperó exactamente el valor de clic. No se modifica código de aplicación ni se relaja la igualdad. CI exacta posterior requerida.
