# Atelier — Matriz bidireccional de requisitos y verificación

**Línea base:** Atelier SRS 3.2, 29-12-2026. Secciones 1–7 prevalecen; §7 tiene prioridad sobre el apéndice histórico. Inventario de 51 IDs históricos (11 RF + 16 RS + 7 RACC + 5 RCAL + 8 RDS + 4 RNF), más RF-12 y RF-13: **53 requisitos**. No se retira ningún identificador.

**Estado de esta matriz:** diseño y verificación parcial de candidato. Los estados EP vinculan evidencia real local/CI, sin equivaler a aceptación del requisito íntegro. Los ensayos de DDL o contrato en fase 2, si existen, son evidencia parcial de un control, no equivalen a ensayos de API, interfaz o teléfono. Ver el registro de [pruebas y evidencias](quality/verification.md). Actualizar las filas con el resultado real, enlaces, commit y fecha al ejecutar una prueba. En cada ticket, PR, revisión y CI se citarán estos mismos IDs; los tickets locales enlazados por número son borradores aún no publicados. El dueño es una función del equipo (el estudiante puede desempeñar varias).

## Convenciones

- Riesgo: **A** alto (integridad financiera/privacidad, indisponibilidad crítica, barrera de uso, requisito duro de evaluación); **M** medio (impacto relevante recuperable); **B** bajo. Riesgo inicial cualitativo, no riesgo residual comprobado. [STRIDE](security/stride.md) contiene los riesgos técnicos puntuados por flujo; [registro de calidad](quality/risk-register.md) complementa los operativos.
- Dueño: **ARQ** arquitectura; **BE** backend; **DB** datos; **FE** frontend/UX; **AND** Android; **SEC** seguridad; **CI** DevSecOps; **QA** verificación; **PO** estudiante/propietario.
- Evidencia: **D** diseño (revisar ERD, OpenAPI, ADR, STRIDE), **SQL** prueba PostgreSQL real; **API** integración HTTP real con datos sintéticos; **UI** E2E navegador; **AND** pruebas APK en dispositivo; **CI** ejecución y artefactos; **MAN** revisión manual; **OPS** restauración/medición operativa. Todo lo citado en la columna es **evidencia requerida**, no evidencia producida, salvo registro explícito de ejecución.
- Estado: **NE** no ejecutado; **EP** evidencia parcial con pendientes explícitos; **P** pasa con evidencia; **F** fallo; **BL** bloqueado (razón y dueño); **NA** no aplica, decisión justificada y revisable. El producto no se considera aprobado hasta cumplir todos los criterios; subpruebas pueden tener su estado individual.
- Pruebas `T01–T12` conservan el significado de §§4,7. Las adicionales `Vxx` se detallan en el catálogo de pruebas. Los IDs de tickets `Bxx` se resuelven en el [índice](backlog/README.md). Cada fila relaciona origen, riesgo, control/criterio, test, evidencia, dueño, ticket y estado.

## RF — funcionales (13)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RF-01 · Ap. §3,7 | A: acceso indebido | Login con cuenta interna activa; logout conectado revoca sesión en servidor, incluso credencial ya emitida; offline purga local y advierte imposibilidad de revocar remotamente (TTL servidor, sin persistir credencial); web y APK separados. | T08, V01 | D, API, AND | BE/AND B04/B13 | [EP · sesión web/API; APK físico pendiente](quality/phase7-audit.md) |
| RF-02 · Ap. §2 | A: escalada o lockout | Solo admin crea/cambia/desactiva personal, tokens activación/reset de un uso; no modifica rol propio ni retira último admin; revocar sesiones por rol/desactivación. | T06, V02 | D, API, SQL | BE B05 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-03 · Ap. §§1,2,5.2 | A: inventario inexacto | Modelo y unidad separados, SKU único, historial, talla y piezas; baja lógica admin; versión de escritura y estado físico independiente de agenda. | T02, V03 | D, SQL, API, UI | DB/BE B06 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-04 · Ap. §§1,2,5.2 | A: disponibilidad falsa | Filtros talla, categoría, SKU, estado y rango; excluir mantenimiento y solapamiento pertinente; distinguir calendario de entrega inmediata. | T01, T02, V03 | D, SQL, API, UI | DB/BE B06 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-05 · Ap. §§1,2,5.2,7 | A: doble reserva/cobro | Reserva e inmediato; fechas inclusivas; cotización sin bloqueo; confirmación atómica de todas las unidades; entrega con componentes explícitos, anticipo y garantía sin duplicados y 409 ante cambio. | T01,T03,T04,T11,V04,V05 | D, SQL, API, UI | DB/BE B08/B09 | [EP · emisión/cobro; UX conflicto parcial](build/backend-phase5.md) |
| RF-06 · Ap. §§2,5.2,7 | A: devolución o retención errónea | Registrar devolución completa, cantidades y condición; liberar agenda, impedir nueva entrega durante inspección; incidencia a tarifa pactada y liquidación atómica con límites y auditoría. | T05,V06 | D, SQL, API, UI | BE/DB B10 | [EP · liquidación PG/E2E 35/30/5](quality/phase7-audit.md) |
| RF-07 · Ap. §2 | M: KPIs engañosos | Dashboard admin calcula activos, vencidos, mantenimiento, ingresos sin depósito reembolsable, retenciones y tasa de incidencias por unidad, con fechas y denominadores definidos. | V07 | API, UI | BE B11 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-08 · Ap. §5.3 | A: exposición/repudio | Solo admin consulta bitácoras filtradas/paginadas y proyección sin secretos; evento correlacionable por operación crítica, actor, instante y resultado. | T06,V08,V17 | D, SQL, API, UI | SEC/BE B11 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-09 · Ap. §§1,2,5.2 | A: precio alterado | Admin crea nueva versión efectiva de tarifa (período, alquiler, día extra, mora, limpieza, reparación, anticipo, depósito); costo de reposición de pieza en snapshot pactado. | T03,T04,T05,V04 | D, SQL, API, UI | BE/DB B07 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-10 · Ap. §§3,5.4,6 | A: acceso irreversible | Admin desbloquea otra cuenta mediante motivo auditado; reset de un uso con expiración; CLI en entorno administrativo autorizado, sin necesitar shell de Render. | V02,V09 | API, SQL, MAN | BE/SEC B05 | [EP · CLI/reset real; proveedor pendiente](db/migrations.md) |
| RF-11 · Ap. §§3,6,7 | A: cargo incoherente/dispositivo excluido | HTTPS web, PWA donde compatible y APK Capacitor independiente obligatorio. Solo estáticos cacheados, mutaciones bloqueadas offline; escáner QR opcional, sin permisos cámara mientras no se implemente. | T08,T09,T10,T11,T12,V10 | UI, AND, CI | FE/AND B12/B13 | [EP · PWA y build anterior; APK físico pendiente](build/frontend-phase6.md) |
| RF-12 · §§1,2,7 | A: anticipo duplicado | Anticipo 0–100%; redondeo total una sola vez mitad arriba; crédito a saldo una vez y cero aceptado sin pago. Sin alterar porcentaje pactado. | T03,T04,T11,V04 | D, SQL, API, UI | DB/BE B08/B09 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |
| RF-13 · §§1,2,7 | A: dinero no reconciliado | Una garantía por unidad alquilada, depósito no equivale a ingreso; retención justificada ≤ depósito y excedente separado; devolución, ajustes compensatorios y referencias conciliables. | T03,T05,V06,V07 | D, SQL, API, UI | BE/DB B09/B10/B11 | [EP · API/PG/UI según escenario; proceso integral por validar](build/backend-phase5.md) |

## RS — seguridad (16)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RS-01 · Ap. | A: claves expuestas/DoS | Argon2id con sal propia y calibración real memoria/tiempo; concurrencia acotada; nunca plaintext ni hash rápido para contraseña. | V01,V11 | API, MAN | SEC/BE B04 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-02 · Ap. | A: credencial débil/exclusión | Mínimo operativo 12 caracteres; no username/email ni claves comunes/filtradas con lista local; pegado y gestores habilitados. | V11,T07 | API, UI | BE/FE B04 | [EP · longitud y diccionario; filtradas contemporáneas parcial](../backend/app/data/README.md) |
| RS-03 · Ap. | A: fuerza bruta | Implementar umbral y ventana por cuenta+origen, bloqueo progresivo persistente; reiniciar proceso sin perder contador, respuestas no enumerables. | V12 | D, SQL, API | BE/SEC B04 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-04 · Ap. §§3,6,7 | A: secuestro de sesión | Web cookie HttpOnly Secure SameSite=Strict; APK credencial opaca con transporte separado, sin web storage; expiración idle 30–60m y absoluta ≤8h, rotación y revocación inmediata. | T08,T10,V01,V10 | D, SQL, API, AND | BE/AND B04/B13 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-05 · Ap. §5.4 | A: privilegios | Fail-closed RBAC en cada ruta y acción sensible; empleado no accede admin ni obtiene privilegios modificando cuerpo. Permisos por acción, no por ocultar pantalla. | T06,V02,V13 | D, API | SEC/BE B04/B05/B11 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-06 · Ap. §5.4 | A: BOLA/IDOR | UUIDv4 no sustituye control de objeto; validar pertenencia y estado de ticket, unidad y componentes en local único, rechazar referencias incompatibles y acceso no autenticado. | V13,V14 | D, API, SQL | BE B06/B08/B10 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-07 · Ap. §§2,5 | A: entradas hostiles | Validar campos, tipos/longitudes, enumeraciones, SKU, UUID, fechas y dinero Decimal; identificaciones no se reciben en 3.2. Campos extra incluso anidados prohibidos. | V14,V04 | D, API, UI | BE B04–B11 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-08 · Ap. §§5.3,7 | A: inyección/rol excesivo | Consultas SQLAlchemy parametrizadas; migraciones propietario aislado y app_runtime sin DDL, GRANT, mantenimiento ni manipulación bitácora; verificar PUBLIC y miembros. | V15,V16 | D, SQL, API, MAN | DB/SEC B03/B04 | [EP · roles SQL DB01–08](db/verification.md) |
| RS-09 · Ap. §§3,6,7 | A: XSS/caché PII | Escape contextual React, evitar inyección DOM HTML, CSP sin unsafe-inline; SW web nunca API; purgar estado privado al salir. | T08,T10,V18 | UI, API, MAN | FE/SEC B12 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-10 · Ap. §§3,6,7 | A: CSRF/asignación masiva | Cookie + origen estricto + CSRF en mutaciones web incl. login y reset; APK sin reutilizar cookies web; DTOs cerrados y campos sensibles calculados servidor. | V14,V19 | D, API, AND | SEC/BE B04/B13 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-11 · Ap. | A: interceptación/MITM | Cliente HTTPS TLS 1.2/1.3; conexión PostgreSQL TLS con verificación de identidad (no confundir require con hostname verificado: preferir verify-full con CA), sin degradación. | V20 | MAN, CI (config), AND | SEC/CI B03/B13/B16 | [EP · verify-full, TLS remoto pendiente](build/promotion-runbook.md) |
| RS-12 · Ap. §§3,6,7 | A: exfiltración/framing | HSTS, nosniff, frame deny, referrer-policy y permissions-policy; CORS mínimo, web mismo origen, transporte móvil separado sin comodín credencial. | V19,V20 | API, MAN | SEC/BE B03/B04/B13 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-13 · Ap. §5.4 | A: fuga por errores | Errores JSON uniforme code/message/request_id/fields; sin trazas, SQL ni valores privados; códigos 401/403/404/409/413/422/429/500/503, errores de campo útiles. | V14,V21 | D, API, UI | BE B03/B04 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-14 · Ap. §§5.3,7 | A: manipulación/secretos en log | Runtime INSERT bitácora sin lectura base; SELECT de proyección; sin UPDATE/DELETE/TRUNCATE, registrar críticos y fallos con detalles mínimos. Propietario privilegiado es riesgo residual, no inmutabilidad absoluta. | V08,V16,V17 | D, SQL, API | DB/SEC B03/B11 | [EP · controles locales; alcance productivo pendiente](quality/phase7-audit.md) |
| RS-15 · Ap. condicional | M: carga maliciosa/datos | MVP textual: sin endpoint upload, Base64 ni fotos. Si se habilita requerirá revisión: privado objetos, firma URL, límites, MIME+magic bytes, quitar EXIF. | V22 | D, API | ARQ/SEC B14 | [NA · MVP sin carga; reabrir si cambia](api/openapi.yaml) |
| RS-16 · Ap. §§3,6,7 | A: robo de información móvil | APK Capacitor (no TWA); deshabilitar cleartext y backups; sin tokens/PII en storage web; credenciales persistentes solo si Keystore y prueba física; firma protegida. | T09,T10,V10,V23 | MAN, AND, CI | AND/SEC B13 | [EP · bridge/JVM y manifest; físico pendiente](build/frontend-phase6.md) |

## RACC — accesibilidad (7)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RACC-01 · Ap. | A: interfaz sin relación/estado | Semántica, landmarks, jerarquía encabezados, label, nombre/rol/valor, aria-live para eventos. | T07,V24 | UI, MAN, AND | FE/QA B02/B12/B14 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-02 · Ap. §6 | A: foco invisible/trampa | Todo por teclado, orden lógico y foco visible sin cubrir; 2.4.13 apariencia de foco es AAA pero se conserva como requisito interno reforzado. | T07,V24 | UI, MAN | FE/QA B02/B14 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-03 · Ap. §6 | A: móvil/zoom excluido | 320 px o 400% equivalente, texto 200%, sin scroll bidireccional indebido; 24x24 mínimo WCAG con excepciones, objetivo interno 44×44, sin arrastre obligatorio. | T07,V24 | UI, MAN, AND | FE/QA B02/B14 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-04 · Ap. | A: barrera cognitiva | Autocomplete username/current-password, pegar y gestores; no CAPTCHA cognitivamente obligatorio. | T07,V11,V24 | UI, MAN, AND | FE B04/B12 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-05 · Ap. | A: error/reingreso | Campo identificado y sugerencia segura, aria-describedby, datos ya ingresados recuperables en sesión cuando seguro; revisión y confirmación antes de cobro. | T07,V24,V04 | UI, MAN | FE B08/B10 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-06 · Ap. §6 | A: color indistinguible | Texto normal ≥4.5:1, grande ≥3:1, controles/estados relevantes ≥3:1; texto/icono etiquetado además de color; cubrir variantes y estados. | V25,T07 | D, UI, MAN | FE B02/B14 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |
| RACC-07 · Ap. §§6,7 | A: falso cumplimiento | eslint jsx-a11y y axe/Playwright CI sin seria/crítica; auditoría de todos criterios A/AA aplicables, teclado, zoom y AT (Orca/NVDA y TalkBack); no inferir conformidad de axe. | T07,V24,V25,V26 | CI, MAN, AND | QA B14 | [EP · matriz WCAG y pruebas parciales; AT pendiente](quality/wcag-plan.md) |

## RCAL — calidad (5)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RCAL-01 · Ap. | A: calidad no medible | 0 alta/crítica abierta; ≥95% checks por iteración (todos obligatorios verdes al merge); tiempo medio ticket ≤90 s; medir defectos escapados e incidencia/prenda. | V27 | CI, MAN, API | QA B14/B17 | [EP · gates/CAPA; usabilidad cronometrada pendiente](quality/phase7-audit.md) |
| RCAL-02 · Ap. | A: riesgo ignorado | Registro vivo STRIDE + riesgos costo cero/latencia/cuota/lockout/offline/PII, dueño, L×I, mitigación, residual, decisión y evidencia. | V28 | D, MAN | ARQ/SEC B01/B14 | [EP · CAPA/registro; aceptación docente pendiente](quality/phase7-audit.md) |
| RCAL-03 · Ap. | M: pérdida trazabilidad | SemVer, changelog, requisito↔ticket↔PR↔test↔evidencia↔release. IDs preservados, historial de cambios y aprobaciones. | V29 | D, CI, MAN | PO/QA B01/B17 | [EP · CAPA/registro; aceptación docente pendiente](quality/phase7-audit.md) |
| RCAL-04 · Ap. | A: defecto reiterado | No conformidad con severidad/impacto, causa, acción, responsable, regresión y verificación formal; no ocultar fallos. | V30 | MAN, CI | QA/SEC B14 | [EP · CAPA/registro; aceptación docente pendiente](quality/phase7-audit.md) |
| RCAL-05 · Ap. | M: degradación/ineficiencia | PDCA y feedback real al hito; medir N+1, bundle, red y cómputo, registrar línea base y variaciones, priorizar problemas. | V27,V31 | MAN, CI, API | QA/BE/FE B14/B17 | [EP · rendimiento local, feedback real pendiente](quality/performance.md) |

## RDS — DevSecOps (8)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RDS-01 · Ap. §§5,7 | A: secretos públicos | Config por secretos runtime; ignorar .env, dumps SQL y firma, sin excluir los scripts DDL autorizados en sql/; .env.example ficticio, ningún dato real. | V32 | MAN, CI | CI B03 | [EP · CI local/remoto previo; SHA candidato pendiente](build/verification.md) |
| RDS-02 · Ap. §6 | A: fuga histórica | Gitleaks bloquea push/PR en CI al encontrar secreto (incluye historial; prueba fixture sintético aislado). No publicar secretos ni valores detectados en log. | V32 | CI | CI B03 | [EP · CI local/remoto previo; SHA candidato pendiente](build/verification.md) |
| RDS-03 · Ap. §6 | A: dependencia vulnerable | Semgrep, pip-audit, npm audit, Trivy, gates alta/crítica, SBOM CycloneDX release y Dependabot; registro de alcance y falsos positivos. | V33 | CI | CI B03/B17 | [EP · CI local/remoto previo; SHA candidato pendiente](build/verification.md) |
| RDS-04 · Ap. §6 | A: pruebas irreales | Pytest + PostgreSQL real (no SQLite), Alembic desde cero, Playwright/axe automatizados en PR, test de concurrencia entre conexiones y E2E. | T01,V16,V26,V34 | CI, SQL | CI/QA B03/B14 | [EP · CI local/remoto previo; SHA candidato pendiente](build/verification.md) |
| RDS-05 · Ap. §6 | A: cambios sin revisión | Main protegida y sin push directo; PR + checks requeridos + revisión manual. Workflows permisos mínimos y SHA completo de acciones externas. Config remota exige autorización. | V35 | CI, MAN | CI/PO B03 | [EP · rama/PR; protección remota no verificada](build/promotion-runbook.md) |
| RDS-06 · Ap. §§6,7 | A: despliegue no autorizado | Docker multietapa, Python no root; promoción desde main con gates/verificación y entorno protegido, nunca activar despliegue automático sin autorización de propietario. | V34,V36 | CI, MAN | CI B03/B16 | [EP · Compose y runbook; no despliegue](build/promotion-runbook.md) |
| RDS-07 · Ap. §§3,6 | A: pérdida de datos | pg_dump diario cifrado con age/gpg a almacén externo privado, TLS; clave privada separada; restauración mensual de prueba y objetivo medido, proveedor/cuota por confirmar. | V37 | OPS, CI, MAN | CI/DB B15 | [EP · restore local; cron/destino pendiente](db/recovery.md) |
| RDS-08 · Ap. §6 | A: daño externo | Solo laboratorio local aislado, sintético; pruebas defensivas de integración/configuración y evidencia pasiva; sin escaneo activo contra terceros ni servicios reales. | V38 | MAN, CI | SEC B14 | [EP · CI local/remoto previo; SHA candidato pendiente](build/verification.md) |

## RNF — no funcionales (4)

| ID y fuente | Riesgo y amenaza | Criterio y control requerido | Prueba | Evidencia requerida | Responsable / ticket | Estado |
|---|---|---|---|---|---|---|
| RNF-01 · Ap. §§3,5 | A: DB alcanzable | Capas independientes web/APK→API→DB, Compose red interna y sin 5432 publicada; production free-tier sin red privada entre proveedores, TLS verificado/secreto alta entropía/RBAC SQL. | V16,V20,V34 | D, SQL, MAN, CI | ARQ/CI B03/B16 | [EP · laboratorio; entorno externo pendiente](build/promotion-runbook.md) |
| RNF-02 · Ap. §3,6 | A: fallo recuperación | RPO ≤24 h y RTO ≤2 h medidos con copia externa privada restaurada; comprobar plan/equipo, no prometer PITR/retención sin evidencia. | V37 | OPS | DB/CI B15 | [EP · restore local; RPO/RTO externo pendiente](db/recovery.md) |
| RNF-03 · Ap. §§3,6 | A: demora/DoS | p95 caliente <500 ms consultas/emisión con 5 concurrentes 10 min y 1000 unidades ficticias; arranque frío separado; payload JSON ≤1 MiB también chunked. | V21,V39 | MAN, API | BE/QA B03/B14 | [EP · rendimiento local PASS; frío remoto pendiente](quality/performance.md) |
| RNF-04 · Ap. §§3,7 | A: plataforma excluida | Chrome/Edge/Firefox/Safari actuales (versiones anotadas), 320px–desktop; PWA solo donde instalación compatible, web funcional en resto, APK independiente e instalación verificada. | T07,T09,T12,V40 | UI, AND, MAN, CI | FE/AND B12/B13 | [EP · Chromium; Android y otros navegadores pendientes](quality/phase7-audit.md) |

## Cruce de amenazas STRIDE y pruebas

Esta tabla permite ir de riesgo a requisito y volver desde un requisito a su riesgo; la fuente de amenaza, estimación y evidencia ST es [STRIDE](security/stride.md). Resultado NE hasta ejecución real.

| Amenaza | Prueba específica | Requisitos relacionados | Pruebas de producto relacionadas |
|---|---|---|---|
| STR-ACC-S | ST-ACC-S | RF-01,RF-10,RS-01,RS-02,RS-03,RS-04 | V01,V09,V11,V12 |
| STR-ACC-T | ST-ACC-T | RF-01,RS-04,RS-10 | V01,V19,T08 |
| STR-ACC-R | ST-ACC-R | RF-01,RF-10,RS-14 | V08,V09,V17 |
| STR-ACC-I | ST-ACC-I | RS-03,RS-04,RS-13,RS-14,RS-16 | V01,V12,V17,T10 |
| STR-ACC-D | ST-ACC-D | RF-10,RS-01,RS-03,RNF-03 | V09,V11,V12,V39 |
| STR-ACC-E | ST-ACC-E | RF-02,RS-04,RS-05 | V01,V02,V13 |
| STR-INV-S | ST-INV-S | RF-03,RS-04,RS-06 | V01,V03,V13 |
| STR-INV-T | ST-INV-T | RF-03,RF-04,RS-07 | V03,V14 |
| STR-INV-R | ST-INV-R | RF-03,RF-08,RS-14 | V03,V08,V17 |
| STR-INV-I | ST-INV-I | RF-04,RS-06,RS-09,RS-13 | V13,V18,V21 |
| STR-INV-D | ST-INV-D | RF-04,RNF-03,RCAL-05 | T02,V31,V39 |
| STR-INV-E | ST-INV-E | RF-03,RF-02,RS-05 | V03,V13,T06 |
| STR-TIC-S | ST-TIC-S | RF-05,RS-04,RS-06 | V01,V13,V14 |
| STR-TIC-T | ST-TIC-T | RF-05,RF-09,RF-12,RF-13,RS-07 | T01,T03,T04,V04 |
| STR-TIC-R | ST-TIC-R | RF-05,RF-12,RF-13,RF-08,RS-14 | T03,V04,V08,V17 |
| STR-TIC-I | ST-TIC-I | RF-05,RS-06,RS-09,RS-13 | V13,V18,V21,T10 |
| STR-TIC-D | ST-TIC-D | RF-05,RF-11,RF-12,RNF-03 | T01,T11,V39 |
| STR-TIC-E | ST-TIC-E | RF-05,RF-09,RS-05,RS-07,RS-10 | T03,V04,V13,V14 |
| STR-DEV-S | ST-DEV-S | RF-06,RS-04,RS-06 | V01,V06,V13 |
| STR-DEV-T | ST-DEV-T | RF-06,RF-13,RS-07 | T05,V06,V14 |
| STR-DEV-R | ST-DEV-R | RF-06,RF-09,RF-13,RS-14 | T05,V06,V17 |
| STR-DEV-I | ST-DEV-I | RF-06,RS-09,RS-13,RS-14 | V17,V18,V21 |
| STR-DEV-D | ST-DEV-D | RF-06,RNF-03,RS-07 | V06,V14,V21 |
| STR-DEV-E | ST-DEV-E | RF-06,RF-13,RS-05,RS-10 | T05,V06,V13,V14 |
| STR-ADM-S | ST-ADM-S | RF-02,RF-10,RS-04,RS-05 | V01,V02,V09 |
| STR-ADM-T | ST-ADM-T | RF-08,RF-09,RS-08,RS-14 | T04,V16,V17 |
| STR-ADM-R | ST-ADM-R | RF-02,RF-08,RF-09,RF-10,RS-14 | V02,V08,V09,V17 |
| STR-ADM-I | ST-ADM-I | RF-08,RS-13,RS-14,RDS-01,RDS-07 | T06,V08,V17,V32,V37 |
| STR-ADM-D | ST-ADM-D | RF-08,RNF-03,RDS-07 | V08,V37,V39 |
| STR-ADM-E | ST-ADM-E | RF-02,RF-08,RF-09,RS-05,RS-08,RDS-05 | T06,V02,V13,V16,V35 |

## Cambios y diferencias resueltas (no se borra línea base)

| IDs | Apéndice / diseño anterior | Decisión vigente 3.2 y justificación | Dueño |
|---|---|---|---|
| RF-03/04 | Disfraz único y un estado mezclado | Modelo comercial + unidad física histórica; condición independiente de calendario. | ARQ/DB |
| RF-05/09/12/13 | Emisión y cobro sin anticipo/versiones generales | Cotización no reserva, reserva+anticipo o directo con piezas, congelar tarifa y garantizar exactitud decimal; extender no es mora. | ARQ/DB |
| RF-06/13 | Retener depósito ante daño | Devolución libera agenda, inspección bloquea entrega inmediata; límite garantía y excedente separado, movimientos compensatorios. | ARQ/BE |
| RF-11/RS-04/12/16/RNF-04 | PWA y TWA opcional, solo cookie web | APK Capacitor obligatorio con transporte separado; PWA web compatible; no Digital Asset Links/TWA; no relajar cookies web. | ARQ/AND |
| RF-10 | CLI en servidor con shell disponible | CLI de recuperación desde entorno administrativo autorizado; accesibilidad y seguridad aun sin shell Render. | BE/CI |
| RS-07 | Validar DNI/cédula | Identificación desactivada hasta justificar necesidad/retención; no recibir ese campo en schemas ni logs, solo nombre/teléfono y correo opcional. | PO/SEC |
| RS-11/RNF-01 | sslmode=require descrito como verificación activa | require cifra pero por sí solo no garantiza validación de identidad; exigir verificación de certificado/hostname (verify-full) y probar compatibilidad del proveedor antes de producción. | SEC/CI |
| RS-14 | Runtime SELECT + INSERT tabla directa | §5.3: INSERT únicamente en audit_logs y SELECT vista resumida; sin RETURNING si requiere lectura base. | DB/SEC |
| RS-15 | Posible carga evidencia | Condicional no activada, MVP textual. | ARQ |
| RACC-02/03 | Foco y objetivo 24px/44px | WCAG 2.2 AA exige 2.4.11 y 2.5.8; la apariencia de foco 2.4.13 es AAA y 44×44 es exigencia interna adicional, mantener ambas. | FE/QA |
| RDS-01 | .gitignore global *.sql | Excluir copias/dumps, no los 4 scripts DDL versionados: permitir sql/ scripts revisados sin secretos, incluir dumps en ubicación aparte ignorada. | CI |
| RDS-06 | CD automático desde main | Preparar flujo seguro y manual; dueño autoriza despliegue externo explícitamente, no confundir permiso de merge con autorización de publicar/deploy. | PO/CI |
| RDS-08 | Herramientas de pentest enumeradas | Alcance defensivo autorizado local sintético, sin escaneos activos de Render/Neon ni terceros; pruebas propias y evidencia pasiva. | SEC |
| RDS-07/RNF-02 | Tier/PITR y objetivos asumidos | Validar acceso, almacenamiento privado cifrado y recuperación real antes de declarar objetivos. | CI/DB |
| RNF-03 | Tiempo warm inferior 500 ms no definido | p95, 5 usuarios, 10 min y 1000 unidades sintéticas; frío medido separado, 1 MiB. | QA |
| RCAL/RS/RACC | ASVS 4.0, ISO y WCAG sin versión verificada | Conservar ASVS 4.0 rúbrica; plan de puente 4.0.3→5.0.0, MASVS 2.1.0, ISO 9001:2026 referencia de proceso si no impone otra edición el docente; ISO/IEC 25010:2023; WCAG 2.2 A/AA por proceso completo. | QA/SEC |

## Brechas y condiciones para continuar

| ID | Brecha | Acción y responsable | Cierre esperado |
|---|---|---|---|
| GAP-01 | Backend/UI y APK debug anterior verificados; candidato Android y dispositivo pendientes | BE/FE/AND ejecutan fases 4–6 y vuelcan evidencia por cada test. | T01–12 + V01–26 ejecutados donde aplicables. |
| GAP-02 | Sesión Android debe verificarse en físico; documentación no prueba compatibilidad | AND/SEC prueban prototipo, revocación, almacenamiento, reset offline y logout. | F4/F6, T09–12 con dispositivo/versiones. |
| GAP-03 | Edición ISO exacta que exige docente y acceso al texto autorizado no confirmados | PO verifica rúbrica; QA ajusta correspondencia sin comprar ni afirmar cláusulas. | Antes defensa/release (sin bloquear diseño). |
| GAP-04 | Seguridad completa ASVS/MASVS no verificada; rúbrica histórica no reemplaza estándar vigente | SEC ampliar matriz control por control con IDs versionados, seleccionar perfil y justificar N/A; ejecutar en local. | F7, evidencias por control y riesgos. |
| GAP-05 | WCAG parcial con matriz 55 criterios, automatización y reflow; AT física no ejecutada | FE/QA completa inventario de criterios y prueba procesos completos mediante matriz. | F3 criterios diseño; F7 evaluación final. |
| GAP-06 | Cuotas y proveedor gratuito, copias/RPO/RTO y despliegue no autorizados | CI/DB preparar prueba local y pedir permiso antes de operación remota; PO acepta riesgo costo cero. | F8 V37/V36, autorización explícita. |
| GAP-07 | Issues/PR y gates remotos sin publicar/verificar en esta tarea | PO/CI revisan borradores y autorizan publicación/config necesaria; enlazar posteriormente. | F4 V29/V35. |
| GAP-08 | Política de anticipo tras expiración/cancelación y excepción monetaria por encima de depósito | Mantener anticipo en resolución administrativa, no inventar reembolso; PO define política antes de uso comercial. | Flujo admin auditado, V05/V06. |

## Mantenimiento

Al superar una fase, revisar esta matriz y `quality/verification.md` contra artefactos y resultados. Una fila P requiere prueba satisfactoria con entorno, SHA, método, fecha y evidencia; un fallo abre CAPA, conserva evidencia anterior y exige regresión. Un bloqueo real se documenta, no se convierte en aprobación. Los cambios de alcance tienen propuesta, riesgo, alternativas, decisión y pruebas afectadas. La publicación de issues y cualquier despliegue siguen el límite de autorización del propietario.

## Incremento RC3
Se conserva la matriz original de 53 requisitos. Ver [adenda RC3](requirements/RC3-addendum.md), [CAPA UX RC3](quality/ux-rc3.md), [ADR 0006](adr/0006-operaciones-ambiguas-y-observabilidad.md) y tickets 01–07 de `backlog/ux-revision`. Estas referencias complementan (no reemplazan) evidencia de F2–F8; RC3 requiere nuevos gates y retest físico.

## Extensión de revisión 3.3

Esta extensión conserva el inventario histórico. La [propuesta de producto](requirements/Atelier_SRS_3.3-redesign.md) define los recorridos y el [anexo STRIDE](security/stride.md#anexo-de-rediseño--rd01-a-rd09) describe las superficies. Cada ID de control apunta al [registro único](audits/QUALITY_FINDINGS.csv). Las capturas son de laboratorio y complementan las pruebas, sin acreditar por sí mismas la autorización.

| Cambio y origen | Riesgo y control verificable | Prueba específica | Evidencia |
|---|---|---|---|
| RD01 · RF-01/10/11 | A · Exposición de credenciales. Borrar prueba fallida, evitar doble envío y respetar espera | App.test.tsx y test_auth.py | [Acceso](audits/evidence/acceso-390.jpg) y ST-09 |
| RD02 · RS-04/05 | A · Revelación al volver. Enmascarar sin esperar a React, validar identidad y rol | quality.spec.ts, session.spec.ts y admin.spec.ts | [Menú](audits/evidence/menu-390.jpg) y ST-01/09 |
| RD03 · RF-03/04/05 | A · Unidad equivocada. Modelo estable, período y cursor ligados al usuario | Catalog.test.tsx página 26, test_catalog.py compatibilidad y conflict-recovery.spec.ts | [Ficha](audits/evidence/modelo-1440.jpg) y ST-04/08 |
| RD04 · RF-03 | A · Alta ambigua. Verificar SKU antes de repetir y retener el borrador en memoria | quality.spec.ts y redesign.spec.ts | [Alta](audits/evidence/alta-390.jpg) y ST-05 |
| RD05 · RF-05/06 | A · Selección errónea y duplicación. Conservar filtros aplicados y reconciliar intención | Tickets.test.tsx intervalo, rental.spec.ts y t11-lost-response.spec.ts | [Detalle](audits/evidence/ticket-1440.jpg) y SP-04 |
| RD06 · RF-07/08 | A · Divulgación y reportes inconsistentes. Restringir por rol y separar garantía de ingresos | DashboardUX.test.tsx, test_returns.py y admin.spec.ts | [Tablero](audits/evidence/tablero-1440.jpg) y SP-02 |
| RD07 · descartado | M · Confundir ilustración con disponibilidad. Retirar acceso público; mantener RD03 autenticado | App.test.tsx y redesign.spec.ts | Evidencia histórica [Colección](audits/evidence/publico-390.jpg); SP-01 |
| RD08 · descartado | A · Aparentar cobro/reserva. Retirar flujo, carrito y comprobante comercial | App.test.tsx, redesign.spec.ts, inspección de dist | Evidencia histórica [Comprobante](audits/evidence/comprobante-390.jpg); SP-01 |
| RD09 · laboratorio | A · Mezclar datos. Abortar con registros ajenos, repetir sin escribir | test_demo.py y dos ejecuciones de seed_demo | [Recuentos](audits/DESIGN_QUALITY_AUDIT.md#datos-y-permisos) y ST-06 |

## Ampliación controlada 2027-01-01 — seguridad de cuenta y catálogo
Los identificadores SEC-A01–A08, UX-P01–P02 y Q-A01 complementan RF-01/02/10/11, RS-01/03/04/05/08/09/10/11/13/14/16 y RACC-01–03, sin cambiar la línea base de 53. Criterios, riesgo, seams y referencia a verificación en [contrato de cambio](requirements/20270101-seguridad-catalogo.md); evidencia por candidato en informe de revisión y CI. En este momento los estados son NE hasta obtener evidencia; no interpretar como aceptación.
