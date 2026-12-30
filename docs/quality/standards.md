# Correspondencia normativa y brechas de Atelier

Consulta de fuentes oficiales: 30-12-2026 UTC. Estado: **F7, evidencia parcial de laboratorio y brechas pendientes**. Este documento aporta orientación de proceso y un subconjunto priorizado de criterios técnicos trazados a la SRS; no acredita certificación, cumplimiento completo, ni una auditoría independiente.

## ISO 9001 e ISO/IEC 25010

- [ISO 9001:2026](https://www.iso.org/standard/9001?browse=ics) es la edición actual; [ISO/TC 176](https://committee.iso.org/sites/tc176/home/news/content-left-area/news-and-updates/news.html) anuncia publicación el 16-09-2026. La SRS no precisa año de ISO 9001, por eso se usa esta edición como referencia en el proyecto, preservando rúbrica académica 2015 si el docente la exige. No se adquirió ni consultó texto completo licenciado, así que no se inventan equivalencias de cláusulas.
- [ISO/IEC 25010:2023](https://www.iso.org/standard/25010) define modelo de calidad de producto con nueve características. Se emplea para objetivos medibles del producto, no para certificarlo.

| Principio/proceso ISO 9001 | Aplicación y evidencia exigida |
|---|---|
| Atención a requisitos y contexto | SRS versionada, interesados, uso académico/sintético, coste cero, definición de criterios por requisito, revisión del estudiante/docente (RCAL-03). |
| Procesos y responsabilidades | Fases con gates, dueños, revisiones PR, cambios documentados, HANDOFF, entradas y salidas verificables. |
| Riesgos y oportunidades | STRIDE + registro operativo, controles, decisiones residuales y revisión al cambiar flujos (RCAL-02). |
| Evaluación de desempeño | Métricas y método de medición, prueba real/limitaciones, no conformidad sin falsa aprobación (RCAL-01). |
| Acción correctiva y mejora | CAPA, causa raíz, regresión, verificación de cierre y PDCA con feedback (RCAL-04/05). |
| Información documentada | Trazabilidad requisito↔evidencia, versionado y changelog, evidencia saneada y control de cambios. |

| Característica de producto 25010:2023 | Objetivo/criterio Atelier | Identificadores |
|---|---|---|
| Adecuación funcional | alquiler, reserva, devolución y montos correctos sin solapamientos | RF-01–13; T01–06, T11 |
| Eficiencia de desempeño | p95 <500 ms caliente según perfil, 1 MiB, sin N+1 innecesarias | RNF-03, RCAL-05; V31/V39 |
| Compatibilidad | web, PWA y APK consultan mismos datos; confirmar dispositivos y navegadores | RNF-04, RF-11; T09/T12/V40 |
| Capacidad de interacción | tarea emisión ≤90 s promedio, accesibilidad completa y recuperación de errores | RCAL-01, RACC-01–07; T07/V24–27 |
| Fiabilidad | operación atómica/retry, restauración y tolerancia a desconexión sin cobro duplicado | RNF-02, RF-05/06/11; T08/T11/V37 |
| Seguridad | controles RBAC, sesión, inyección, privacidad, dependencias, 0 altas/críticas | RS-01–16, RDS-01–08; V01–23/V32–38 |
| Mantenibilidad | arquitectura y módulos probados, ADR, trazabilidad y regresión | RCAL-03/04, RDS-04; V29/V30/V34 |
| Flexibilidad | componentes comunes y contrato para navegadores y APK; portabilidad/config y extensión sin reescribir reglas | RNF-01/04; T09/T12/V34/V40 |
| Seguridad frente a daño (safety) | no controla maquinaria o decisiones físicas; alcance reducido. Mantener validación monetaria y mensajes de riesgo de operación. Reabrir si incorpora procesos de riesgo físico/uso real. | RF-05/06/13, RACC-05; T03–05 |

Los umbrales, responsables y métodos están en [quality-plan](quality-plan.md). Evidencia F7: [CAPA y reverificación](phase7-audit.md), [rendimiento local](performance.md), [trazabilidad](../traceability.md), [CI](../build/ci.md), [interfaz](../build/frontend-phase6.md) y [WCAG](wcag-plan.md).
- **ISO 9001 proceso:** revisión independiente con diez CAPA, causa/acción/evidencia y retest, riesgos, gates, historial y responsabilidades. Publicación/merge/despliegue y aceptación final son decisiones separadas; no certificación ni auditoría de cláusulas (texto licenciado no consultado).
- **ISO/IEC 25010 producto:** adecuación, seguridad y fiabilidad con PG real, DB01–08, suites transaccionales/API, idempotencia, recuperación y E2E; interacción con muestras locales 320/1280 y matriz A/AA; mantenibilidad y flexibilidad con contrato, ADR, migraciones y regresiones; eficiencia medida según RNF-03 en laboratorio. Compatibilidad Android física, AT, recuperación y rendimiento productivos pendientes.
- Snapshot F7: 42 pytest PG real más guard de configuración productiva ensayado por separado; 26 Vitest, 15 E2E ejecutadas (1 skip intencional desktop reflow), 7 JVM. No equivale a ejecución de producción.

## OWASP ASVS: rúbrica v4.0 y edición estable vigente

La SRS conserva ASVS 4.0 y [OWASP documenta 4.0.3](https://github.com/OWASP/ASVS/releases/tag/v4.0.3) como última revisión 4.x. [ASVS 5.0.0](https://asvs.owasp.org/) es la versión estable (30-05-2025), con capítulos reorganizados. Referenciamos IDs completos versionados. La siguiente tabla verifica las correspondencias seleccionadas contra el [mapeo oficial 5.0.0→4.0.3](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/mappings/mapping_v5.0.0_to_v4.0.3.yml) y [lista oficial 5.0.0 XML](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.xml); los IDs históricos son los principales antecesores, no todas las fusiones ni equivalencias exactas. F7 inventaría requisitos acumulativos L2 y separa evidencia/brecha/NA en [anexo ASVS 5.0.0](asvs5-l2.md); las 30 pruebas STRIDE no sustituyen ASVS.

**Perfil recomendado:** L1 como mínimo verificable del producto académico, controles L2 seleccionados por manejo de datos y dinero, objetivo futuro L2 si se define el alcance con MFA y demás controles. Es brecha explícita que el MVP contraseña sola no satisface 5.0.0-6.3.3 (L2). La adopción de MFA requiere decisión, diseño accesible, recuperación y pruebas, no se incorpora silenciosamente antes de revisar rúbrica y riesgos. Si el docente exige L2, elevar como bloqueo de seguridad antes de uso/entrega conforme; no declarar nivel hasta comprobar íntegro.

| Control de Atelier y prueba | ASVS 4.0.3 (origen principal) | ASVS 5.0.0 (selección verificada) | Brecha/alcance |
|---|---|---|---|
| RS-01, V11 hash contraseña | v4.0.3-2.4.1/2.4.3/2.4.4 | v5.0.0-11.4.2 | calibración real pendiente |
| RS-02, V11 política y gestores | v4.0.3-2.1.1/2.1.7/2.1.9/2.1.11 | v5.0.0-6.2.1/6.2.4/6.2.5/6.2.7 | ASVS recomienda 15 caracteres; SRS mínimo operativo 12, evaluar aumento sin impedir gestores; aceptar al menos 64 según L2 6.2.9 |
| RS-02, V11 claves filtradas/contexto | v4.0.3-2.1.7 (dividido) | v5.0.0-6.2.11/6.2.12 | corpus histórico verificado y ampliado a 3.798 digests elegibles; cobertura top 3000 elegibles y corpus contemporáneo pendientes |
| RS-03, V12 anti abuso | v4.0.3-2.2.1 | v5.0.0-6.1.1/6.3.1 | contadores persistentes + CAPA 07-01 ensayados; límites distribuidos/abuso autenticado pendientes |
| RF-10, V09 recuperación | v4.0.3-2.5.6 | v5.0.0-6.4.3 | reset y CLI ensayados PG real; MFA y entrega real al titular pendientes |
| RS-04, V01 cookie/sesión | v4.0.3-3.4.1/3.4.2/3.4.3/3.3.1 | v5.0.0-3.3.1/3.3.2/3.3.4/7.4.1; 7.1.1 añadido | web/idle/CSRF/revocación ensayados; APK físico pendiente |
| RS-05/06, V13 autorización | v4.0.3-4.1.1/4.1.3 | v5.0.0-8.2.1/8.3.1 | RBAC y lock_principal CAPA 07-09 ensayados; ampliar cobertura exhaustiva por objeto/campo |
| RS-07, V14 entrada | v4.0.3-5.1.3/5.1.4 | v5.0.0-2.2.1 | DTO cerrado y 1 MiB ensayados, faltan bordes/exhaustividad |
| RF-05/06, T01/T05 secuencia atómica | v4.0.3-11.1.1; 11.1.6 dividido | v5.0.0-2.3.1/15.4.2 | 15.4.2 L3 seleccionado por criticidad de concurrencia; SQL parcial ≠ API |
| RS-08, V15 parametrizar | v4.0.3-5.3.4/5.3.5 | v5.0.0-1.2.4 | SQLAlchemy parametrizado y PG real; revisión exhaustiva sinks pendiente |
| RS-09, V18 salida/CSP | v4.0.3-5.3.1/14.4.3 | v5.0.0-1.2.1/3.4.3 | React, CSP, cabeceras comprobadas localmente; producción y todos contextos pendientes |
| RS-09/16, T10 datos cliente | v4.0.3-8.2.1/8.2.2/8.2.3 | v5.0.0-14.3.1/14.3.2/14.3.3 | E2E caché sin API y salida offline/mascara restauración; APK físico pendiente |
| RS-10, V19 origen/assignment | v4.0.3-4.2.2/5.1.2 | v5.0.0-3.5.1/15.3.3 | DTO extra forbid, token/origen y reintento inequívoco CAPA 07-04 parcialmente verificados |
| RS-11, V20 TLS | v4.0.3-9.1.1/9.1.3; cert nuevo | v5.0.0-12.1.1/12.2.1/12.3.2 | verificación identidad DB, no solo cifrado |
| RS-12, V20 headers | v4.0.3-14.4.4/14.4.5 | v5.0.0-3.4.4/3.4.1; revisar V3.4 completo | CSP, origen, HSTS includeSubDomains localmente verificados; HTTPS/proxy real pendiente |
| RS-13/14, V17/V21 logs y errores | v4.0.3-7.1.1/7.1.2/7.3.1/7.3.3/7.4.1 | v5.0.0-16.2.5/16.4.1/16.4.2/16.5.1 | dueño SQL puede alterar; alcance protección runtime; segregación análisis/alerta 16.4.3 pendiente |
| RDS-01, V32 secretos | v4.0.3-6.4.1/1.6.2 | v5.0.0-13.3.1 | Gitleaks/SCA/Trivy/CI en rama técnica; secretos producción y snapshot final pendientes |
| RS-15, V22 archivos | familias v4.0.3 V12 | v5.0.0 V5 | NA-S sin uploads; WebBuild/rutas estáticas sigue aplicable, reevaluar si se activa |

Se consultó el XML oficial y el YAML de mapeo por versión para comprobar IDs seleccionados. [Anexo acumulativo ASVS L2](asvs5-l2.md) coteja 253 IDs con XML y asigna evidencia parcial, brechas, no verificado o NA-S. No hay JWT, OAuth/OIDC, GraphQL, WebSocket ni WebRTC; tokens autocontenidos HMAC preauth/cursor/cotización se evalúan en V9, no NA automático. Lista Dropbox/zxcvbn (47.023 filas, 298 digests elegibles): fuente verificada, 8 elegibles del top 3000 original cubiertos y menores a 12 rechazados. CAPA añade 3.500 candidatos de corpus histórico SecLists/XATO verificable; total 3.798, sin texto original y comparación local. [Datos y licencia](../../backend/app/data/README.md). No acredita los 3.000 más comunes actuales de toda la política (6.2.4), ni corpus contemporáneo suficiente (6.2.12). Referencia complementaria para análisis defensivo: [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/). No usar la existencia de un reporte automatizado para inferir conformidad.

## MASVS 2.1.0 para APK

Fuentes: [MASVS](https://mas.owasp.org/MASVS/) y [versión estable 2.1.0](https://github.com/OWASP/masvs/releases/tag/v2.1.0). Grupos de controles y tests asociados (usar [MASTG](https://mas.owasp.org/MASTG/) para diseño de ensayos, no confundir perfiles de pruebas con los antiguos niveles MASVS). Perfil/base a definir por riesgo real del APK; no se reclama conformidad de todos los grupos.

**Perfil:** APK sin credenciales persistentes, cliente no confiable, validación remota. EP = evidencia parcial de código/prueba JVM o HTTP local, no física; NE = no verificado; GAP = brecha; NA-S = feature ausente, reevaluar si cambia.

| Control MASVS 2.1.0 | Aplicabilidad y evidencia | Estado |
|---|---|---|
| STORAGE-1 | Bearer/reauth en memoria nativa, sin storage web, manifest allowBackup=false. Comprobar archivos/sandbox/backup real. | EP |
| STORAGE-2 | Bridge proyección mínima, errores saneados, caché PWA sin API; falta revisar clipboard, memoria, consola, teclado y actividad. | EP |
| CRYPTO-1 | TLS/OkHttp, SecureRandom, backend HMAC/Argon2id; evaluar configuración y librerías APK final. | EP |
| CRYPTO-2 | Sin persistencia de credenciales; firma debug no es release. Custodia clave y Keystore si se añade persistencia, pendientes. | NE |
| AUTH-1 | Bearer opaco revocable, servidor RBAC/expiración, HTTP/PG y JVM; dispositivo real pendiente. | EP |
| AUTH-2 | Sin autenticación local biométrica/PIN; autenticación remota. Reevaluar si se añade. | NA-S |
| AUTH-3 | Reauth por propósito puntual y marcador opaco de puente; MFA brecha ASVS y prueba física pendiente. | EP |
| NETWORK-1 | HTTPS fijo, allowlist, sin cleartext/redirects genéricos; JVM política. Certificados y tráfico físico reales pendientes. | EP |
| NETWORK-2 | Sin pinning; evaluar dominio, rotación y pins backup antes de release, TLS normal no equivale a pin. | GAP |
| PLATFORM-1 | Plugin restringido, manifiesto mínimo, generación; 7 JVM. Evaluar intents/IPC en APK. | EP |
| PLATFORM-2 | Bridge dedicado, CSP, sin HTTP genérico; verificar WebView instalado, contenidos y enlaces. | EP |
| PLATFORM-3 | Máscara restauración/logout en navegador; comprobar background, capturas, teclado y accesibilidad física. | NE |
| CODE-1 | SDK/target36 mínimo26, dependencias fijadas y OkHttp corregido. Verificar Android físico soportado. | EP |
| CODE-2 | Sin mecanismo de actualización de release publicado; versión/rollback APK instalado pendientes. | NE |
| CODE-3 | SCA/Trivy/CI y remediaciones; verificar snapshot APK/dependencias final, vulnerabilidades pueden cambiar. | EP |
| CODE-4 | Límites ruta/método/headers/cuerpo, DTO servidor, JVM/HTTP. Revisar parsing nativo y cobertura física. | EP |
| RESILIENCE-1 | Sin comprobación integridad plataforma/root; cliente no fuente de confianza. Decidir perfil de riesgo. | GAP |
| RESILIENCE-2 | Firma debug no acredita anti-tampering; firma release y estrategia pendientes. | NE |
| RESILIENCE-3 | Sin anti-análisis estático dedicado, repositorio académico público; evaluar perfil. | GAP |
| RESILIENCE-4 | Sin anti-análisis dinámico dedicado; autorización servidor; evaluar perfil. | GAP |
| PRIVACY-1 | Datos mínimos, sin permisos sensibles imprevistos, sin storage sensible por diseño. Inventario y APK físico pendientes. | EP |
| PRIVACY-2 | Sin rastreadores/SDK publicitarios previstos; verificar dependencias y tráfico real. | EP |
| PRIVACY-3 | SRS limita datos; falta información efectiva sobre finalidad/retención para uso real. | GAP |
| PRIVACY-4 | Logout/limpieza y control acceso; definir derechos/retención/exportación/borrado del titular, incluido historial financiero. | GAP |

**Pruebas:** 7 JUnit aisladas (4 política y 3 generación), CAPA 07-03 corrige cola obsoleta y cancelación de mejor esfuerzo; efecto remoto ya confirmado no se revierte por cerrar sesión. CI debug F4 aprobado, snapshot final verificar según F7. Sin prueba física de instalación/actualización Android, HTTPS de origen autorizado, almacenamiento observado ni TalkBack. Diseñar casos MASTG y decidir perfil antes de declarar conformidad; pruebas de navegador/axe no prueban plugin nativo.

## WCAG 2.2 AA

[W3C WCAG 2.2](https://www.w3.org/TR/WCAG22/) es la norma de referencia. RACC-01–07 cubren áreas importantes, **no todos** los criterios; usar [plan por criterio A/AA](wcag-plan.md) con procesos completos, páginas completas y tecnologías compatibles. 2.4.13 es AAA; SRS exige preservar un foco reforzado como requisito de proyecto además de AA (2.4.11). 2.5.8 objetivo mínimo 24px con excepciones normativas, 44px objetivo propio de Atelier. Para la interfaz web empaquetada se mantienen los mismos criterios; para componentes nativos aplicar [WCAG2ICT](https://www.w3.org/WAI/standards-guidelines/wcag/non-web-ict/) como interpretación y pruebas Android, no confundir alcance web con una declaración normativa de app nativa.
