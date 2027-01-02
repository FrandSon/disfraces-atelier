# Atelier — Catálogo y registro de verificación

**Estado inicial:** NE (no ejecutado) para todos los ensayos de producto. Diseños de fase 2 y pruebas locales de SQL/OpenAPI, cuando se registren, aportan evidencia parcial; una prueba de PostgreSQL no demuestra por sí sola la UX ni los flujos completos. Cada prueba usa 100% datos ficticios y servicios locales autorizados salvo verificaciones de despliegue/instalación explícitamente autorizadas. No se escanean Render, Neon u otros terceros. No se introducen vulnerabilidades deliberadas en servicios reales.

## Interfaces de prueba y estrategia

1. PostgreSQL **real**, desechable, a través de transacciones/roles SQL; para T01 dos conexiones independientes simultáneas (no mocks ni SQLite). Comprueba invariantes al límite de datos, no comportamiento UI.
2. API HTTP de FastAPI apuntando a PostgreSQL local, caja negra con cuentas/fichas y credenciales ficticias. Valida contratos, autenticación, autorización, persistencia y consistencia. No sustituir resultados de consumidor por pruebas de funciones privadas.
3. Flujos completos UI: Playwright en navegador + axe; teclado, lector de pantalla, zoom, contraste y evaluación humana. Cross-device APK físico para plugin, transporte, TalkBack y recuperación; el navegador no simula fielmente Keystore.
4. Pipelines de construcción CI desde checkout limpio: gates reales, artefactos, SHA, logs sin secretos, revisión del entorno. Infra/restauración mediante ambiente de ensayo y medición; nunca operaciones remotas sin autorización.
5. Revisión de diseño estática: referencias cruzadas, schemas cerrados, documentos y diagramas consistentes, criterios explícitos. No sustituye ejecución de integración.

## T01–T12 de SRS 3.2

| ID | Preparación y procedimiento | Resultado esperado exacto | Evidencia a obtener | Fase mínima de cierre |
|---|---|---|---|---|
| T01 | 2 sesiones válidas, 1 unidad lista y rangos coincidentes; lanzar dos confirmaciones desde conexiones distintas con barrera y commit explícito; repetir invirtiendo orden. | Exactamente 1 confirmación completa, 1 conflicto 409, sin cobro/asignación parcial; formulario conserva datos y ofrece alternativas. | SQLSTATE 23P01 o resultado de bloqueo, conteo persistido, respuestas y captura UI; no logs sensibles. | 6 (SQL parcial 2; API 5) |
| T02 | 2 unidades del mismo modelo y talla listas; tercera en reparación. Reservar las dos listas concurrentemente y buscar rango. | Ambas válidas si no hay mismo unit_id; tercera excluida; filtros exactos. | SQL dos conexiones, respuesta y consulta UI. | 6 (SQL 2/API 5) |
| T03 | Una unidad: 2 días incluidos $15.00, tercer día $5.00, 30% anticipo, garantía $30.00. Cotizar, confirmar, retirar. | Total alquiler $20.00, anticipo $6.00, saldo $14.00 + garantía $30.00 = $44.00 al retirar. Sin doble cargo. | DTO/captura confirmación, filas persistidas y referencias conciliadas. | 6 |
| T04 | Anticipo 0%; confirmar sin referencia de anticipo. Crear nueva tarifa posterior; repetir confirmación/cobro con misma clave y cuerpo, luego clave igual/cuerpo distinto. | Confirma sin pago, precio pactado inalterado, replay idéntico sin doble movimiento; cuerpo distinto 409. | Historial tarifario, respuestas y conteo movimientos. | 5 |
| T05 | Devolver unidad con piezas faltantes por $35.00 y garantía recibida $30.00. Liquidar y repetir. | Retener $30.00 como máximo, excedente $5.00 visible separado, reembolso $0.00; una liquidación, agenda libre e inspección con estado consistente. | Registro SQL, API y UI con desglose y actor. | 6 |
| T06 | Empleado vigente accede endpoints auditoría/tarifas y administración desde UI y HTTP; probar escritura directa autorizada solo para admin. | Empleado recibe 403 sin datos ni efectos; UI no muestra acciones prohibidas; admin consulta proyección autorizada y crea tarifa. | Respuesta HTTP, bitácora saneada, captura UI. | 6 |
| T07 | Reserva y devolución en 320 CSS px, teclado, zoom/AT, errores y conflicto; dispositivos escritorio + TalkBack Android físico. | Operaciones completas, orden/foco visible, etiquetas, anuncios, confirmación y reflujo; sin gesto obligatorio ni trampa. | Matriz WCAG por criterio, entorno, AT, pasos y observaciones. | 7 |
| T08 | Iniciar web/APK, interrumpir red durante mutación; cerrar sesión conectado; reusar credencial desde cliente y navegación Atrás. | Sin conexión no confirma; logout conectado la revoca en DB, reuso 401; navegación no revela datos. Si cierra sin red, purga local y aviso claro de que no pudo revocar remotamente; no guardar credencial para reintentar ni garantizar revocación eventual. El servidor aplica TTL y revoca inmediatamente en logout conectado. | Respuestas, estado sesión DB, captura modo avión; aparato físico. | 6 |
| T09 | Runner Linux limpio con versiones fijadas, lockfile, SDK/JDK y wrapper; ejecutar sync + assembleDebug sin IDE, validar APK con apksigner. | Build reproducible, APK debug firmado, SHA-256 y commit como artefactos; no Android Studio local. | URL ejecución, toolchain, APK, suma y firma. | 4 |
| T10 | Sesión web instalada PWA y APK; logout, Atrás, modo avión y reinicio. Revisar almacenamiento/caché permitido. | No aparecen credenciales ni datos privados; solo estáticos; APK no persiste tokens en almacenamiento web. | Inventario cache/almacén sin secretos, captura, versión dispositivo. | 6 |
| T11 | Interrumpir respuesta de mutación financiera después de confirmar; restaurar red; consultar estado y reintentar con clave/cuerpo anteriores. | Operación original conciliable; un movimiento, mismo resultado, ninguna nueva referencia; cambio de cuerpo rechazado. | Registro de idempotencia sin PII, conteos, respuestas HTTP, flujo UI. | 6 |
| T12 | Crear reserva en navegador con usuario válido; consultar mismo ID desde APK y PWA con sesión permitida. | Mismo estado, fechas, unidades, saldo y moneda; no desincronización ni datos obsoletos después de refrescar. | Capturas identificando entornos, respuestas y referencia sintética. | 6 |

## Pruebas suplementarias (V01–V40)

| ID | Procedimiento y criterio esperado | Evidencia a guardar |
|---|---|---|
| V01 | Login correcto/inválido/inactivo, rotación de sesión, idle (30–60 min según decisión) y absoluto ≤8h con reloj de prueba; logout/revocación inmediato; guardar hash de token, no valor. | API HTTP y SQL redactados, fechas controladas, tabla casos. |
| V02 | Empleado intenta crear/cambiar/desactivar/resetear; admin crea otro usuario y revoca al cambiar rol. Intento de auto-escalada y retirar último admin falla sin perder acceso. | API 403/409, estado DB y eventos. |
| V03 | Alta catálogo, unidad, componentes; SKU duplicado, componente ajeno, filtros y estado físico; escritura con versión obsoleta rechazada. | API/SQL positivas y negativas, 409 estable; UI. |
| V04 | Fechas iguales válidas, inversas no; anticipos 0 y 100, empate .005 mitad arriba sobre total según regla, montos extra/referencias repetidas no; cotización cambia → 409 sin cargos. Dos movimientos distintos en un acto conciliables. | Tabla independiente esperado/observado Decimal y SQL NUMERIC. |
| V05 | Reserva impaga no confirmada/cotización sin bloquear; cancelar o expirar al fin del día local, liberar agenda y anticipo en resolución auditada; prorrogar consulta solapamiento y consentimiento; reasignar unidad compatible bajo autorización. | Casos de borde en America/Guayaquil, respuestas, estados, pagos y eventos. |
| V06 | Entrega inmediata exige componentes propios; quantities coherentes, no doble entrega; devolución con estado pendiente de inspección no entregable, mora solo después de fecha pactada, liquidación y compensación atómicas. | Conteos y estados SQL/API, retención/excedente/ingresos conciliados. |
| V07 | Dataset de control con alquiler activo/vencido, reparación/lavandería, pagos, depósitos y retenciones; comparar KPIs a resultados calculados manualmente y denominador de incidencias. | Tabla dataset sintético y resultados esperados. |
| V08 | Admin filtra auditoría con actor/fecha/acción/resultado, límite de páginas; empleado no accede; revisar cobertura de emisión, cambios de rol, fallos login, inventario y liquidación. | Respuestas, proyección y correlación request_id. |
| V09 | Reset token expirado/usado no funciona; admin desbloquea con motivo; operador administrativo autorizado ensaya CLI en DB local, deja evento y revoca sesiones. | Captura CLI sin token/password, evento y respuesta. |
| V10 | Revisar manifiesto APK, WebView, permisos y almacenamiento, requests TLS y revocación; rechazo si se usa credencial en transporte equivocado; evitar que cuenta previa reaparezca. | Android dispositivo/versiones, configuración y diagnóstico seguro. |
| V11 | Contraseñas límite, comunes, iguales a usuario/correo y largas permitidas; hash/sal diferentes; validar gestores, pegado y calibrar Argon2id con memoria/latencia/concurrencia reales del contenedor comparable. | Matriz de casos sin contraseñas, medición memoria y latencia. |
| V12 | Repetir login inválido controlado según política, verificar contador cuenta/origen, bloqueo, expiración y reinicio. Intentar enumeración: respuesta genérica. | SQL/HTTP, tiempo, contador y auditoría redactados. |
| V13 | Recorrer matriz método/ruta/acción/rol sin credencial, empleado, admin, cuenta revocada; sumar comprobaciones objeto/estado y UUIDv4; no asumir separación entre empleados del mismo local. | Matriz RBAC y pruebas negativas/positivas. |
| V14 | DTO rechaza campos extra, tipos/coerciones incorrectas, componentes ajenos, UUIDv4 inválido, enumeraciones, exceso y fechas invertidas; errores de campo útiles y sin valores privados. | Validación OpenAPI, respuestas 422 y UI. |
| V15 | Revisión de consultas SQLAlchemy binds/ORM y ensayo local de entradas de texto inocuas adversariales; no alterar esquema ni consultar otro objeto. | Diff revisión parametrización, pruebas y DB intacta. |
| V16 | Base PostgreSQL desechable: crear roles, verificar no propietario/no miembros/CREATE/GRANT OPTION ni mantenimiento; runtime no altera, borra, trunca, lee tabla base audit; sí inserta y lee vista; migraciones sí DDL; verificar limpieza restringida. | Transcript psql con códigos SQLSTATE, comprobaciones catálogo y comandos reproducibles. |
| V17 | Generar eventos éxito/fallo y verificar esquema safe details, ausencia de passwords/token/cookies/PII innecesaria; distinguir detalle técnico interno y proyección admin; evento atómico con operación exitosa. | Resumen de eventos sintéticos y test. |
| V18 | Renderizar caracteres especiales como texto; revisar CSP, no usos HTML inseguros ni cache API/tickets; observar Service Worker y navegación. | DOM, cabeceras locales, reporte de cachés. |
| V19 | Cookie web válida + CSRF correcto y origen permitido; sin token/origen erróneo se rechaza. APK usa transporte separado sin cookie cross-origin; no se habilita comodín con credentials. | HTTP, CORS, test login/reset y mutaciones, dispositivo. |
| V20 | Inspeccionar HSTS, nosniff, X-Frame-Options, Referrer/Permissions-Policy, HTTPS TLS y verificación cert/hostname en conexión DB; verificar cleartext deshabilitado. | Config y cabeceras local; verificación producción solo con permiso. |
| V21 | Provocar errores controlados 401/403/404/409/413/422/429/500/503; cuerpo 1 MiB y >1 MiB también sin Content-Length; no stack/SQL ni PII en JSON. | Matriz status/body, request_id y límite medido. |
| V22 | Confirmar contrato sin endpoint foto/upload ni Base64 (y rechazo de multipart/campo inesperado). Reabrir control si se añade almacenamiento objetos. | OpenAPI y tests negativos. |
| V23 | Verificar manifiesto native sin cleartext/backups, versión y firma del APK, secreto no almacenado en repositorio ni logs, Keystore si persiste credencial. | apksigner, análisis de manifiesto y prueba APK. |
| V24 | Ejecutar [plan WCAG](wcag-plan.md) por ocho estados/vistas y procesos completos con teclado, AT real, zoom, orientación, foco, gestos y errores. | Matriz por criterio con evidencia y fallos. |
| V25 | Calcular contraste de tokens y variantes reales, texto normal/grande, controles, focus, iconos, disabled cuando aplique; verificar estados sin color único. | Tabla ratios sRGB + capturas reales. |
| V26 | Ejecutar eslint jsx-a11y y Playwright+axe, incluye diálogos y estados de sesión/offline; revisar cada hallazgo real y registrar limitaciones; sin serias/críticas al cierre. | Reportes CI por SHA y defectos. |
| V27 | Al fin de iteración medir objetivos de [calidad](quality-plan.md), incluidos tiempo ticket, checks, defectos, incidencias y vulnerabilidades abiertas. | Tabla objetivo/medición/periodo, cantidad observada. |
| V28 | Checklist STRIDE 5×6 con L/I y mitigación, riesgo operativo adicional, dueño/evidencia/decisión y revisión de cambios. | Documentos y revisión firmada por rol/fecha. |
| V29 | Validar 51 históricos+2 y todos enlaces de pruebas/tickets, cambios y PR→commit→evidencia→release sin secretos. | Validación de IDs, matriz y changelog. |
| V30 | Abrir no conformidad de fixture simulado, registrar causa raíz, corrección, nueva prueba y reverificación formal, conservar historial. | Registro CAPA y referencia CI. |
| V31 | Medir consultas por flujo, tiempos, tamaño bundle build y transferencia; identificar N+1; registrar línea base y regresiones. | Perfil, conteos y reportes de build. |
| V32 | Inspeccionar .gitignore y scripts permitidos, secrets fuera del repo; ejecutar Gitleaks sobre repo y fixture sintético aislado sin credenciales reales. Gate detecta fixture y pasa repo limpio o documenta fallo. | CI scan redactado y regla de ignore. |
| V33 | Ejecutar Semgrep/SCA npm/pip-audit, Trivy de Dockerfile e imagen, comprobar severidades y bloqueo ante alta/crítica; emitir SBOM CycloneDX y mecanismo Dependabot. | Reportes CI, SBOM y reglas. |
| V34 | Desde cero ejecutar migrations Alembic en PostgreSQL real y Compose sin puerto DB público; build multietapa no-root, suite Pytest/Playwright y health 200/503 controlado. | Runner SHA, logs y configuración red. |
| V35 | Con autorización verificar settings de main y PR/checks requeridos; validar pin SHA de acciones y permisos mínimos de workflows; intento de merge con check rojo prohibido mediante revisión/config no destructiva. | Settings saneados, reportes y revisión. |
| V36 | Preparar y verificar workflow promoción restringida/historial rollback; ejecutar despliegue solo con autorización explícita y datos ficticios; comprobar /health y TLS por uso normal. | Aprobación, workflow/entorno, evidencia rollback sin secretos. |
| V37 | En DB local sintética, copiar pg_dump por TLS cuando disponible, cifrar con clave pública, restaurar con clave privada separada en entorno desechable; medir punto y tiempo de recuperación, corregir permisos. | Manifiesto/checksum cifrado, RPO/RTO medidos y versión; plan remoto autorizado separado. |
| V38 | Revisión de alcance de laboratorio, servicios aislados y datos ficticios; solo fixtures defensivos, sin escaneo activo externo. | Config y acta de alcance, informes redactados. |
| V39 | En caliente, 5 usuarios concurrentes, 10 minutos, 1000 unidades ficticias; medir p95 consultas/emisión por separado, fallos, entorno y carga; medir frío aparte. | Métricas p95 <500 ms por operación, errores y curva, no datos reales. |
| V40 | Verificar navegador actual Chrome/Edge/Firefox/Safari, 320px–desktop, instalación PWA donde compatible y web normal en los demás; indicar plataforma y limitaciones. APK instalado/actualizado en Android físico con versión. | Matriz navegador/OS/versiones, capturas y descarga/checksum. |

## Plantilla de evidencia (una ejecución = un registro)

- Identificador prueba y requisitos:
- Fase, versión/SHA de Git, fecha y hora UTC, ejecutor y herramientas/versiones:
- Entorno (local, CI, dispositivo, navegador/AT, PostgreSQL), configuración no secreta:
- Dataset sintético / precondiciones:
- Pasos/comando reproducible (variables ficticias, nunca credenciales):
- Esperado:
- Observado real:
- Estado (Pasa / Falla / No ejecutado / Bloqueado con motivo / No aplica justificado):
- Evidencia relativa al repo o URL inmutable de CI; SHA-256 si artefacto:
- Riesgo residual, incidencia CAPA, decisión y responsable:
- Fecha/resultado de reverificación:

No guardar capturas con claves, cookies, tokens, PII ni dumps privados. Al publicar evidencia en repo público, guardar solo datos sintéticos y reportes saneados.

## Registro de fase 2

| Control | Estado inicial del registro | Nota |
|---|---|---|
| Inventario de requisitos y referencias T/V/B | Pasa (validación estática, 30-12-2026 UTC) | Python 3, comparación regex de apéndice: 51 históricos + RF-12/13 = 53 IDs exactos; 12 T y 40 V definidos; 17 borradores B y sus dependencias apuntan a IDs anteriores, todos enlaces relativos existentes. 55 filas A/AA WCAG únicas. No son pruebas de producto. |
| Matriz STRIDE / referencias | Pasa (validación estática, 30-12-2026 UTC) | Comparación de los 30 IDs STR- de la tabla de cruce contra docs/security/stride.md: coincidencia exacta y sin repetidos. Controles ST no se declaran probados. |
| SQL restricciones y permisos (DB01–DB08) | Pasa (subpruebas de base de datos, fase 2) | PostgreSQL desechable: DB01–DB08 informadas PASS por responsable DB; DB07 dos sesiones: A confirma, B recibe SQLSTATE 23P01, conteo 1 y unidad alternativa aceptada. Ver [modelo](../db/model.md), scripts [03_checks.sql](../../sql/03_checks.sql) y [04_concurrency.sh](../../sql/04_concurrency.sh). T01/T02/V16 siguen NE a nivel de producto completo; evidencia solo de datos. |
| OpenAPI sintaxis, referencias y fixtures | Pasa (validación estática del contrato, fase 2) | 883 referencias resolubles, 109 esquemas cerrados, 36 operaciones originales cubiertas (44 total), 466 ejemplos y 23 negativos; ver [informe](../api/README.md) y [salida](../evidence/phase2-openapi.txt). Un validador de esquema no demuestra comportamiento HTTP; pruebas V13/V14 de producto siguen NE. |
| Producto completo, accesibilidad, seguridad, Android | NE | No existe implementación completa en fase 2. |

## Registro de fases 3–8 (evidencia de candidato, no aceptación)

| Ensayo | Resultado y alcance comprobado | Pendiente |
|---|---|---|
| T01/T02 | PASS parcial SQL DB07/08 y API concurrente de ticket; disponibilidad y alternativas implementadas. | Proceso UI de conflicto real íntegro. |
| T03/T04 | PASS parcial pruebas API/DB precio, anticipo, snapshot e idempotencia; evidencia [F5](../build/backend-phase5.md). | Confirmar escenario integral en todos clientes. |
| T05 | PASS API/PG y Chromium real flujo alquiler/devolución/liquidación 35/30/5 (320/1280); duplicados de cargos rechazados. | Repetir físico. |
| T06 | PASS API/RBAC y E2E empleado/admin. | Examinar cada acción admin y dispositivo. |
| T07 | EP: axe tags A/AA, 320/1280, reflow 200%/spacing, foco y prueba reserva→entrega→liquidación únicamente teclado PASS. [Matriz](wcag-plan.md). | Lector AT, TalkBack, zoom real y todos estados. |
| T08/T10 | EP web: offline logout, bloqueo por inactividad, cache sin API y eventos de restauración. [F7](phase7-audit.md). | BFCache real, APK físico, revocación y red entre clientes. |
| T09 | PASS build debug previo CI #2, firma v2/hash. F6 Android CI #4 falló por dependencia SDK; corregido, verificar RC. | APK descargable, instalación/actualización real. |
| T11 | EP API replay idempotente y recuperación de intención; sin duplicación observada. | Interrupción física y reintento entre clientes. |
| T12 | NE dispositivo y destino HTTPS autorizados pendientes. | Web y APK misma reserva real. |
| V16/V34/V32/V33 | PASS PG16 real, migraciones, Gitleaks, SCA y Trivy en CI previo; candidato necesita repetir. | Gates finales de SHA candidato y protección de main. |
| V24–V26 | EP WCAG 55 criterios individualizados y corrección CAPA. | AT real, formato/flujo completo. |
| V37 | PASS local 26 tablas, age, rechazo manipulación, recuperación de sesiones invalidadas. [Evidencia](../db/recovery.md). | Cifrado/almacenamiento privado diario real y restauración mensual. |
| V39 | PASS objetivo local tras CAPA: 600 s, 5 usuarios, 1.000 unidades, consulta p95 186.001ms y emisión 290.806ms; [medición local](performance.md). Arranque local no equivale a Render. | Frío remoto y carga en infraestructura autorizada. |
| V29/V30 | EP PR técnico, SemVer RC, changelog, matrices y [CAPA](phase7-audit.md), defensa académica. | Validación del estudiante/docente y aceptación formal. |

Se preservan los registros históricos de fase 2. Todos los identificadores no mencionados aquí permanecen parcialmente cubiertos o pendientes según matriz; nunca se infiere un PASS individual de la mera existencia de código.
