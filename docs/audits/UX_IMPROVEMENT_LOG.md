# Registro de cambios y guía de reproducción

> **Corte histórico anterior a la corrección de alcance.** RD07/RD08 se descartaron; las capturas y resultados públicos se conservan sólo como historia. Para el estado vigente consultar [SRS 3.3](../requirements/Atelier_SRS_3.3-redesign.md) y el [informe de cierre de rediseño](cierre-redisenio.md).

Partida 015feaa. Consultar el [CSV](QUALITY_FINDINGS.csv) para severidad, estado y aceptación. Las capturas y mediciones iniciales de revisión corresponden a la web de cf37c8c. Tras la revisión en dos ejes se actualizaron las capturas de siete vistas y el menú con la web de 20d2745. La compatibilidad del cursor se verificó por HTTP. Datos sintéticos y entornos de pruebas separados.

| Punto de control | Prueba que motivó el cambio | Verificación |
|---|---|---|
| 1e14758 | Semilla no distinguía datos preexistentes sin cuentas | Guardas, doble pasada y catálogo por identidad estable |
| d3fa788 | Menú expandido, insignia visible en pagehide y alta ambigua sin consulta | quality.spec.ts y recuperación de foco. Sin almacenamiento local de credenciales ni borrador |
| d23800c | Controles de alta dispersos, falta de filtro y homónimos con ilustración equivocada | Pruebas de cliente, personal, catálogo y filtros, revisión visual intermedia |
| cf37c8c | Cuatro peticiones innecesarias y resultados móviles bajo el pliegue | App.test.tsx, quality.spec.ts, recorrido de 26 estados y medición de carga |
| d60c6b1 | Cursor anterior devuelve 422 y prueba asume una única página | HTTP con otro actor y modelo, informe en base acumulada y suite PostgreSQL completa |

## Heurísticas de Nielsen aplicadas al recorrido

| Principio | Evaluación en la interfaz |
|---|---|
| 1. Estado visible | Consulta aplicada, datos desactualizados, bloqueo al guardar y confirmación de simulación. |
| 2. Lenguaje familiar | Cliente, SKU, fecha local y estado de devolución antes del UUID técnico. |
| 3. Control y libertad | Escape, volver a la lista, ocultar formulario y confirmación de descarte. |
| 4. Consistencia | Misma pauta para altas, fechas, filtros y botones de acción. |
| 5. Prevención | Rango invertido rechazado, sin segundo envío pendiente y reautenticación sensible. |
| 6. Reconocimiento | Galería, teléfono enmascarado y resumen antes de cotizar. |
| 7. Eficiencia | Filtros plegables, paginación que mantiene criterios y módulos bajo demanda. |
| 8. Minimalismo | Solo se muestran confirmaciones y alertas activas. Cifras derivadas de registros. |
| 9. Recuperación | Verificación por SKU, alternativa compatible e intención idempotente en alquiler. |
| 10. Ayuda | Reglas de credencial, referencia de recibo y advertencia de que cotizar no reserva. |

## Repetición local

Usar [laboratorio](../redesign/laboratorio.md), configuración de pruebas del repositorio y bases separadas para migraciones, alta inicial, E2E y demostración. Las URLs de prueba son de loopback. El laboratorio de acceso inicial debe estar vacío en cada corrida. El guion de fotografías requiere la muestra de esta revisión y una sesión sintética, sin perfiles ni credenciales reales.

| Límite | Ejecución | Resultado observado |
|---|---|---|
| Backend | En backend ejecutar python -m pytest -q con PostgreSQL 16, APP_ENV=local, ATELIER_EMPTY_DEMO_TEST y ATELIER_TEST_SEEDED_DEMO | 58 aprobadas. Un aviso de deprecación del adaptador Starlette |
| Contrato | python docs/api/validate_contract.py, python scripts/check_runtime_routes.py y python scripts/check_phase2_design.py | Cobertura 44/44 y verificaciones de contrato, roles, casos negativos y diseño histórico aprobadas |
| Frontend | En frontend ejecutar npm ci, npm run build, npm run lint, npm test y npm audit | Compilación y lint correctos, 78 pruebas en 12 archivos y 0 vulnerabilidades informadas por npm |
| Recorridos | npm run test:e2e con la aplicación compilada y seed_browser_lab en un laboratorio distinto | 37 aprobados, tres omisiones previstas. Teclado completo y carrera de sesión solo en escritorio. Reflow ampliado solo a 320 |
| Capturas | AXECHECK=both node scripts/visual.cjs | [Revisión de accesibilidad](ACCESSIBILITY_AUDIT.md) y [comparador](comparador.html) |
| Rendimiento | Servir la base y la revisión en loopback y ejecutar node scripts/performance.cjs 8023 8031 desde frontend | [Mediciones y método](DESIGN_QUALITY_AUDIT.md#rendimiento) |

El [extracto de ejecución](evidence/verificacion.txt) conserva los nombres de los recorridos y sus resultados sin credenciales. Las comprobaciones locales no sustituyen CI. No mezclar las bases de pruebas con la muestra de fotografías. Las credenciales de acceso al laboratorio no forman parte de los entregables. Las capturas del panel de personal corresponden a campos vacíos o cuentas sintéticas, sin código de activación.

## Revisión en dos ejes

Corte revisado 015feaa..58f7342 por dos revisores de IA en contextos separados, en lectura estática. No sustituye la revisión externa. Se mantienen los ejes separados y los identificadores remiten al registro.

### Standards

- RD04 pide devolver el foco al cerrar. Drawer.tsx volvía a capturar el elemento activo durante la recuperación y perdía el invocador original. Ver QA-04.
- RD05 exige conservar filtros aplicados. Tickets.tsx tomaba el borrador en refresco y retorno al listado. Ver QA-05.
- RD09 y la evidencia de la semilla exigían distinguir registros ajenos. El conjunto de correos en seed_demo.py ocultaba clientes duplicados. Ver QA-09.
- La guía histórica de una columna móvil discrepaba con los pares de filtros en style.css. Ver QA-10.
- Dos observaciones de diseño, sin carácter normativo, fueron el estado inferido de un mensaje de éxito y la lectura duplicada de páginas de clientes. Ver QA-11.

### Spec

- RD04 requiere validar y guardar en el panel. El selector de Nueva unidad y Tarifas visitadas podía omitir un modelo recién creado. Ver QA-06.
- La petición exige corregir estados ambiguos. Actualizar o volver con fechas pendientes podía aplicar filtros plegados. Ver QA-05.
- La petición exige identificar campos obligatorios. En el alta de modelo no se distinguía la descripción opcional. Ver QA-07.
- RD07 excluye identificadores internos del visitante. El paquete contenía UUID sintéticos completos. Ver QA-08. El revisor no encontró ampliaciones sustanciales de alcance.

Standards registró cuatro discrepancias y dos observaciones, con riesgo máximo P2 en continuidad de operación. Spec registró cuatro observaciones, con riesgo máximo P2 en altas y filtros. El hallazgo de filtros es común a ambos.

## Estabilidad de las pruebas

Con los cinco escenarios de quality.spec.ts aislados por sesión, la ejecución de 44 casos terminó con 39 aprobaciones, tres omisiones y dos rechazos de preautenticación HTTP 429 al final de la suite. Se reorganizaron como tres recorridos por dispositivo conservando las veinte aserciones. La navegación compacta continúa hacia filtros, y el modelo recién creado se usa en el alta de unidad con respuesta perdida. La protección del servidor permanece intacta. Cada corrida usa su propia base desechable. El número de pruebas obedece al agrupamiento y no es una medida de cobertura.
