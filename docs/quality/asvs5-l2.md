# OWASP ASVS 5.0.0 — inventario acumulativo L2, revisión F7

**Alcance y límites.** Aplicación académica web/PWA y API interna de un local, datos sintéticos, rama F6 y correcciones F7. El objetivo de esta matriz es rendir cuentas de aplicabilidad, brechas y evidencia parcial según el [XML oficial versionado](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.xml). Consultado 30-12-2026 UTC; SHA-256 `7bcb5fcd432265852e94622ff813d15fddf6b5ab9d2ac59474fef7f8be016f64`. No reproducimos el texto del estándar: cada ID enlaza conceptualmente con su criterio original. Se incluyen todos los requisitos L1 y L2 (70 + 183 = **253**, ningún ID duplicado; L3 opcional fuera del inventario). Se conserva la relación histórica 4.0.3 en [standards.md](standards.md). Los capítulos no aplicables se reconsideran cuando se modifica el alcance.

**Estados de esta evaluación:** EP = evidencia parcial (diseño/código o prueba local), no aprobado todo el criterio; GAP = brecha explícita, de implementación, política o cobertura; NE = no verificado en el alcance necesario; NA-S = sin feature/tecnología en alcance actual, motivo y revisión al cambiar. NA-S no suprime controles equivalentes de otra tecnología. No se declara ningún control como plenamente verificado de producción ni se afirma conformidad L1/L2. Los números son un inventario de trabajo, no porcentaje de cumplimiento.

Evidencia: [CAPA F7](phase7-audit.md), [trazabilidad](../traceability.md), [pruebas](verification.md), [modelo/ACL](../db/verification.md), [backend](../build/backend-phase5.md), [frontend](../build/frontend-phase6.md), [CI](../build/ci.md), [STRIDE](../security/stride.md). Suite F7 42 pytest reales con PostgreSQL 16.2 más guard de configuración productiva ensayado por separado, DB01–08, 26 Vitest, 15 E2E ejecutadas (1 skip intencional desktop reflow) y 7 JVM. Estas pruebas no abarcan un requisito ASVS completo por el mero hecho de compartir categoría. Producción, TLS y APK físico sin verificar.

**Conteo exhaustivo del XML:** EP: 147, GAP: 16, NE: 17, NA-S: 73. Cada ID figura exactamente en una fila; filas agrupan criterios con la misma razón/evidencia. El número de nivel original se indica entre paréntesis.

| IDs ASVS v5.0.0 (nivel) | Evaluación | Evidencia disponible, alcance o acción de cierre |
|---|---|---|
| 1.1.1 (L2), 1.1.2 (L2), 1.2.1 (L1), 1.2.2 (L1), 1.2.3 (L1) | EP | React escapa texto; DTO y JSON/Pydantic, consultas URLSearchParams, bridge restringe rutas. Revisión contextual de todos sinks aún pendiente; RS-07/09, V14/V18. |
| 1.2.4 (L1) | EP | SQLAlchemy bind params y PostgreSQL real, suite catálogo/operaciones. Revisar todas consultas y pruebas adversarias V15/RS-08. |
| 1.2.5 (L1) | EP | Backend HTTP no expone comandos; CLI/mantenimiento aislados. Semgrep local y revisión de invocaciones. V15/V33; revisar shell/paths del despliegue. |
| 1.2.6 (L2), 1.2.7 (L2), 1.2.8 (L2) | NA-S | No LDAP, XPath ni motor LaTeX en arquitectura/contrato/dependencias. |
| 1.2.9 (L2) | EP | Patrones de allowlist definidos por código y DTO, no regex arbitraria del usuario. Probar límites/ReDoS y revisar sinks, V14. |
| 1.3.1 (L1), 1.3.4 (L2), 1.3.5 (L2), 1.3.7 (L2) | NA-S | No editor HTML enriquecido, carga SVG, plantillas de usuario ni Markdown/CSS/XSL ejecutables; datos textuales React. No implica ausencia de XSS. |
| 1.3.2 (L1), 1.3.3 (L2), 1.3.10 (L2) | EP | Sin eval deliberado, reglas Semgrep y validaciones de longitud/forma, salida textual. Probar todos contextos y cadenas de formato, RS-07/09. |
| 1.3.6 (L2) | EP | API sin parámetro URL remota de negocio; origen HTTPS fijado en bridge, WebBuild estático. Mantener revisión SSRF/egress y redirects, V20. |
| 1.3.8 (L2), 1.3.9 (L2), 1.3.11 (L2) | NA-S | No JNDI, memcache ni SMTP/IMAP expuestos a datos del usuario; recuperación se entrega manualmente por canal autorizado. |
| 1.4.1 (L2), 1.4.2 (L2), 1.4.3 (L2) | EP | Python/TypeScript/Java gestionan referencias; límites de cuerpo y respuesta, numeric/Decimal y restricciones PG. Verificar dependencias con código nativo y rangos, V14/V21. |
| 1.5.1 (L1) | NA-S | API JSON sin parser de XML subido o recibido del usuario. |
| 1.5.2 (L2) | EP | Entrada JSON DTO cerrados, no deserialización de objetos arbitrarios; BodyLimitMiddleware y tests. Revisar parsers/bridge, V14. |
| 2.1.1 (L1), 2.1.2 (L2), 2.1.3 (L2) | EP | SRS, OpenAPI 3.1, ADR y STRIDE documentan campos, coherencia y límites. Revisar actualización bidireccional y límites globales, V14/V29. |
| 2.2.1 (L1), 2.2.2 (L1), 2.2.3 (L2) | EP | DTO de servidor, checks PG, validación de piezas/fechas/estados, reversión. 42 pytest F7; completar combinación/edge cases V14. |
| 2.3.1 (L1), 2.3.2 (L2), 2.3.3 (L2), 2.3.4 (L2) | EP | Máquina de estados, transacciones y exclusión PG, DB01–08, idempotencia, cobro/retención y 42 pytest, E-T. T01–06/T11; pendientes interleavings adicionales. |
| 2.4.1 (L2) | GAP | CAPA 07-01 limita abuso auth anónima y purga; falta política distribuida y límites autenticados por función/consumo. Prueba cuota/abuso antes de producción. |
| 3.2.1 (L1), 3.2.2 (L1) | EP | JSON y cabeceras no-store/nosniff/CSP, React texto escapado; pruebas web e input. Verificar todos tipos de respuesta y errores, V18/V20. |
| 3.3.1 (L1), 3.3.3 (L2) | EP | Cookies sesión/preauth __Host- con Secure en producción; cookie marcador local no sensible debe revisar regla de prefijo global. HTTP loopback es laboratorio, V10/V19. |
| 3.3.2 (L2), 3.3.4 (L2) | EP | Origen, SameSite y HttpOnly de credenciales web; pruebas CSRF, logout/reload. Verificar cabeceras efectivas TLS y navegador productivo. |
| 3.4.1 (L1) | EP | HSTS max-age=31536000; includeSubDomains en HTTPS, encabezado local verificado. Evaluar política efectiva edge/TLS real antes de cierre, V20. |
| 3.4.2 (L1), 3.4.3 (L2), 3.4.4 (L2), 3.4.5 (L2), 3.4.6 (L2) | EP | Same-origin, CSP restrictiva, nosniff, Referrer-Policy, frame-ancestors y headers controlados. CSP bloqueó inyección inline sintética. Verificar todos endpoints y capa proxy TLS, V18/V20. |
| 3.5.1 (L1), 3.5.3 (L1) | EP | CSRF de sesión, Origin exacto, reintento exclusivo csrf_invalid antes de mutación, mutaciones POST/PATCH. Suite auth + CAPA 07-04, V19. |
| 3.5.2 (L1) | NA-S | No se depende exclusivamente del preflight CORS; mismo origen + token CSRF. |
| 3.5.4 (L2) | NA-S | Una aplicación web/API única por diseño, no múltiples aplicaciones distintas en el mismo hostname; reabrir con nuevos hosts. |
| 3.5.5 (L2) | EP | PWA mensajes de purga restringidos y bridge con allowlist; revisar origen/forma de mensaje en service worker/webview y dispositivos, V10. |
| 3.7.1 (L2), 3.7.2 (L2) | EP | React/TS/Vite/Capacitor actuales, sin tecnologías obsoletas ni redirects automáticos a origen libre. Dependencias/CI y política nativa; verificar release y actualización. |
| 4.1.1 (L1) | EP | HTTP JSON/HTML/tipos de assets, error uniforme, nosniff, test_web/input_limits. Revisar charset y totalidad, V20/V21. |
| 4.1.2 (L2), 4.1.3 (L2), 4.2.1 (L2) | NE | Verificar proxy real, HTTPS redirect solo donde corresponde, IP/header confiable y límites/framing HTTP entre edge/Uvicorn; laboratorio aislado no acredita infraestructura. |
| 4.3.1 (L2), 4.3.2 (L2) | NA-S | No endpoint GraphQL definido ni infraestructura GraphQL; REST JSON cerrado. |
| 4.4.1 (L1), 4.4.2 (L2), 4.4.3 (L2), 4.4.4 (L2) | NA-S | No WebSocket ni sesiones WebSocket en contrato/cliente; peticiones HTTPS. |
| 5.1.1 (L2), 5.2.1 (L1), 5.2.2 (L1), 5.2.3 (L2), 5.3.1 (L1), 5.4.1 (L2), 5.4.2 (L2), 5.4.3 (L2) | NA-S | Sin función de upload/descompresión/archivos del usuario ni descarga de archivos no confiables. Assets estáticos de build; reabrir al introducir adjuntos. |
| 5.3.2 (L1) | EP | WebBuild rutas estáticas y allowlist shell; tests web y política nativa. Revisar traversal/todas rutas servidas, V22. |
| 6.1.1 (L1), 6.1.3 (L2) | EP | ADR sesión web/APK y threat model, política auth, CAPA 07-01/04. Verificar política vigente contra cada entrada, V01/V12/V19. |
| 6.1.2 (L2), 6.2.11 (L2) | GAP | Lista local de palabras comunes y comparación username parcial; documentar lista contextual Atelier y variantes, verificar su uso. |
| 6.2.1 (L1), 6.2.2 (L1), 6.2.3 (L1), 6.2.5 (L1), 6.2.6 (L1), 6.2.7 (L1), 6.2.8 (L1), 6.2.9 (L2), 6.2.10 (L2) | EP | Política >=12 y <=128, Argon2id sin reglas arbitrarias; cambio requiere contraseña actual, reset autorizado; campos password/autocomplete, pegado no bloqueado. Suite auth/UI; confirmar longitudes Unicode y gestor real; ASVS recomienda 15. |
| 6.2.4 (L1) | EP | CAPA amplía a 3.798 digests elegibles únicos de corpus históricos verificables (298 zxcvbn + 3.500 candidatos SecLists/XATO), sin entradas originales. Prueba de política y checksums pasan. No demuestra que coincidan con las 3.000 más frecuentes actuales de toda la política, incluidas variantes Unicode. |
| 6.2.12 (L2) | GAP | Lista histórica verificada como mitigación parcial; no evidencia de corpus contemporáneo suficiente de contraseñas filtradas. Ampliar con fuente autorizada preservando privacidad. |
| 6.3.1 (L1), 6.3.2 (L1), 6.3.4 (L2) | EP | Rate limit cuenta/IP persistente, CAPA 07-01, CLI crea primer admin sin cuenta fija; caminos web/nativo/reset. Suite 42 pytest, verificar escala/proxy. |
| 6.3.3 (L2) | GAP | MVP contraseña sola: no MFA para acceso. Reauth con misma contraseña no constituye segundo factor. Diseñar MFA, recuperación y accesibilidad antes de reclamar L2. |
| 6.4.1 (L1), 6.4.2 (L1), 6.4.3 (L2) | EP | Códigos aleatorios/uso único TTL, hash, revocación y CLI; no preguntas secretas. MFA aún sin implementar, recuperación requiere reevaluación, suite auth. |
| 6.4.4 (L2) | GAP | Flujo de factor perdido/identity proofing depende de futura MFA; no tratar ausencia de MFA como cumplimiento de L2. |
| 6.5.1 (L2), 6.5.2 (L2), 6.5.3 (L2), 6.5.4 (L2) | EP | Códigos/token aleatorio 32 bytes y digest, expiran y se consumen en transacción; suite auth. Revisar circuito de entrega al titular y prueba real. |
| 6.5.5 (L2) | GAP | Preauth 10 min y reauth 5 min; activación/restablecimiento 15 min según contrato, revisar aplicabilidad y reducir a <=10 min si se trata como código out-of-band ASVS. No TOTP implementado. |
| 6.6.1 (L2) | NA-S | No OTP vía PSTN/SMS; teléfono de cliente no se usa para autenticar. |
| 6.6.2 (L2), 6.6.3 (L2) | EP | Preauth nonce de un uso, reauth ligado a sesión/propósito; reset digest ligado a usuario y límites. Verificar entrega/reset y repetir/resistencia en todos mecanismos OOB aplicables. |
| 6.8.1 (L2), 6.8.2 (L2), 6.8.3 (L2), 6.8.4 (L2) | NA-S | No IdP externo/federado, OIDC ni SAML; autenticación interna y tokens de sesión opacos. |
| 7.1.1 (L2), 7.2.1 (L1), 7.2.2 (L1), 7.2.3 (L1), 7.3.1 (L2), 7.3.2 (L2), 7.4.1 (L1), 7.4.2 (L1), 7.4.3 (L2), 7.4.4 (L2) | EP | ADR y sesión opaca backend, 30 min idle/8 h absoluto, logout/revocación/cambio rol/clave, CAPA 07-02/09. Suite PG y E-S; física Android/producción pendientes. |
| 7.1.2 (L2) | GAP | No política verificable de máximo de sesiones paralelas por cuenta y comportamiento al llegar al límite; documentar y probar explícitamente. |
| 7.1.3 (L2), 7.6.1 (L2) | NA-S | Sin ecosistema SSO/IdP que precise coordinar sesiones. |
| 7.2.4 (L1) | GAP | Login rota sesión; reautenticación sensible emite token distinto de propósito puntual pero conserva sesión principal. Revisar exigencia ASVS de rotación tras reauth y evitar carrera con transporte. |
| 7.4.5 (L2) | EP | Administrador puede revocar sesiones al desactivar/cambiar rol/reset; CLI autorizado. Evaluar control independiente por usuario y global, sin confundir con desactivar. |
| 7.5.1 (L2) | EP | Reautenticación para mutaciones sensibles, contraseña actual para cambio de clave; CAPA 07-05/09 y pruebas auth. |
| 7.5.2 (L2) | GAP | No pantalla/API de enumeración y cierre selectivo de sesiones por titular. Cambio de contraseña revoca globalmente pero no sustituye este criterio. |
| 7.6.2 (L2) | EP | Login explícito; comprobación de cookie existente no inicia sesión nueva y salida local impide restauración silenciosa tras logout. E-S; no SSO. |
| 8.1.1 (L1), 8.1.2 (L2), 8.2.1 (L1), 8.2.2 (L1), 8.2.3 (L2), 8.3.1 (L1) | EP | RBAC SRS/OpenAPI, proyecciones y DTO cerrado, pertenencia de entidad y local único, lock_principal CAPA 07-09, PG y E-S. Verificar cada ruta/atributo y negativa, V13. |
| 8.4.1 (L2) | NA-S | Un local/tenant sin arquitectura multiinquilino; control de objetos y funciones sigue aplicando. Reevaluar si se añade SaaS. |
| 9.1.1 (L1), 9.1.2 (L1), 9.1.3 (L1), 9.2.1 (L1), 9.2.2 (L2), 9.2.3 (L2), 9.2.4 (L2) | EP | No JWT; preauth/cursor/cotización firmados HMAC y namespaces/purpose. Expiración de preauth/cotización; cursor ligado a filtro/orden/usuario. Aplicar criterios de token autocontenido por tipo y revisar audiencia/key lifecycle, no declarar todo V9 NA. |
| 10.1.1 (L2), 10.1.2 (L2), 10.2.1 (L2), 10.2.2 (L2), 10.3.1 (L2), 10.3.2 (L2), 10.3.3 (L2), 10.3.4 (L2), 10.4.1 (L1), 10.4.2 (L1), 10.4.3 (L1), 10.4.4 (L1), 10.4.5 (L1), 10.4.6 (L2), 10.4.7 (L2), 10.4.8 (L2), 10.4.9 (L2), 10.4.10 (L2), 10.4.11 (L2), 10.5.1 (L2), 10.5.2 (L2), 10.5.3 (L2), 10.5.4 (L2), 10.5.5 (L2), 10.6.1 (L2), 10.6.2 (L2), 10.7.1 (L2), 10.7.2 (L2), 10.7.3 (L2) | NA-S | No OAuth2/OIDC, authorization server, grants, scopes ni refresh tokens. Sesión opaca propia cubierta en V6/V7/V8/V9; reabrir con federación. |
| 11.1.1 (L2), 11.1.2 (L2) | GAP | Inventario parcial en ADR y configuración; falta política completa de ciclo de vida/rotación, inventario de claves/certificados y custodia de producción. |
| 11.2.1 (L2), 11.2.2 (L2), 11.2.3 (L2), 11.4.1 (L1), 11.4.2 (L2), 11.4.3 (L2), 11.5.1 (L2) | EP | Argon2id, SHA256/HMAC, secrets/CSPRNG, librerías mantenidas; parámetros iniciales y pruebas auth. Calibración prod y agilidad/rotación pendientes. |
| 11.3.1 (L1), 11.3.2 (L1), 11.3.3 (L2) | NE | Aplicar a TLS y respaldo cifrado donde corresponda; ensayo de backup no acredita configuración y custodia de claves de producción. |
| 11.4.4 (L2) | NA-S | No clave criptográfica de negocio derivada de una contraseña por código de app; hashing de contraseñas se evalúa V11.4.2; revisar si backup usa password. |
| 11.6.1 (L2) | EP | Firma APK debug y dependencias/Gradle; no hay firma release ni custodia de claves verificadas. Aprobar algoritmos de firma/TLS en entorno real. |
| 12.1.1 (L1), 12.1.2 (L2), 12.2.1 (L1), 12.2.2 (L1), 12.3.1 (L2), 12.3.2 (L2), 12.3.3 (L2), 12.3.4 (L2) | NE | Código exige HTTPS origen nativo, verify-full DB en producción, sin cleartext/redirects. Verificación TLS/certificados/cifrados y edge/DB real no ejecutada. |
| 12.1.3 (L2) | NA-S | No mTLS cliente como mecanismo de identidad/autorización en alcance actual. |
| 13.1.1 (L2), 13.2.4 (L2), 13.2.5 (L2) | EP | Topología ADR/STRIDE, sin destino arbitrario de usuarios, WebBuild local, origen nativo fijado. Allowlist de egress/integraciones reales pendiente. |
| 13.2.1 (L2), 13.2.2 (L2), 13.2.3 (L2) | EP | Roles PG separados, ACL DB06, Alembic y runtime; credenciales de entorno/config; instancia desechable trust solo laboratorio. Verificar auth efectiva de servicios reales. |
| 13.3.1 (L2), 13.3.2 (L2) | NE | Secretos fuera de Git, Gitleaks, env sin reales; falta verificar almacén de secretos, operadores, rotación y mínimo privilegio del proveedor. |
| 13.4.1 (L1), 13.4.2 (L2), 13.4.3 (L2), 13.4.4 (L2), 13.4.5 (L2) | EP | Docker multistage no root y sin .git, docs/trace/debug deshabilitados, WebBuild sin listados, health mínimo y CI. Comprobar imagen/proxy/config producción y métodos. |
| 14.1.1 (L2), 14.1.2 (L2) | GAP | Datos identificados en SRS/STRIDE y minimización, falta clasificación/retención/cifrado/inventario de registros y política de privacidad de producción completos. |
| 14.2.1 (L1), 14.2.2 (L2), 14.2.3 (L2), 14.2.4 (L2) | EP | Tokens headers/cookie, datos sensibles cuerpo, no-store, no rastreadores, auditoría app saneada, PWA caché sin API. Cifrado/retención/logs/privacidad de proveedor pendientes. |
| 14.3.1 (L1), 14.3.2 (L2), 14.3.3 (L2) | EP | E-S salida y reload/offline/caché sin API, máscara restauración e idle CAPA 07-02; no storage sensible, marcador booleano. Verificar todos navegadores y WebView físico. |
| 15.1.1 (L1) | EP | Plan calidad, CI bloquea altas/críticas y CAPA de dependencias; precisar ventanas por severidad y seguimiento del release. |
| 15.1.2 (L2), 15.2.1 (L1), 15.2.3 (L2) | EP | Lockfiles, SBOM, Gitleaks/SCA/Trivy y CI, remediaciones Android/imagen; verificar gates del snapshot final y despliegue sin tests/sample data. |
| 15.1.3 (L2), 15.2.2 (L2) | EP | Límites JSON 1 MiB, Argon2 acotado, paginación, auth rate CAPA 07-01, perfil rendimiento local. Límites autenticados distribuidos/proveedor pendientes. |
| 15.3.1 (L1), 15.3.3 (L2), 15.3.5 (L2), 15.3.6 (L2), 15.3.7 (L2) | EP | OpenAPI DTO cerrado por operación, campos de lectura permitidos, error genérico, Decimal, validación de query/header y rechazo duplicados. Tests PG/frontend; revisión prototype pollution/param pollution exhaustiva pendiente. |
| 15.3.2 (L2) | EP | Backend sin URL remota controlada por usuario; bridge OkHttp sin redirects y fetch redirect error. Reevaluar integraciones futuras, V20. |
| 15.3.4 (L2) | NE | Proxy de producción y origen IP confiable sin validar. Laboratorio loopback no acredita identidad tras load balancer; necesario para rate limiting. |
| 16.1.1 (L2), 16.2.1 (L2), 16.2.2 (L2), 16.2.3 (L2), 16.2.4 (L2), 16.2.5 (L2) | EP | Bitácora estructurada actor/evento/request/fecha UTC y detalles permitidos, evidencia salida/ACL DB06. Inventario de logs de edge/server, sincronización/correlación y retención producción pendientes. |
| 16.3.1 (L2) | GAP | Se registran eventos auth exitosos/fallidos y CAPA 07-01 acota logs de denegaciones anónimas; no asegura evento individual de todos los rechazos. Definir agregación/alerta y reconciliar ASVS. |
| 16.3.2 (L2), 16.3.3 (L2), 16.3.4 (L2) | EP | RBAC denegaciones, auth/CSRF, operación crítica, request_failed saneado y CAPA; revisar cobertura de cada ruta, fallos TLS/backend y alertas. |
| 16.4.1 (L2), 16.4.2 (L2) | EP | Campos permitidos JSON, append-only runtime e informe DB06, admin vista limitada; propietario/migraciones y proveedor siguen riesgo residual. |
| 16.4.3 (L2) | GAP | No sink lógico separado/seguro de monitoreo y escalación en operación real; no atribuir protección frente a control de toda la infraestructura. |
| 16.5.1 (L2), 16.5.2 (L2), 16.5.3 (L2) | EP | Errores genéricos, rollback/fail-closed, health sin fuga, offline/reintento idempotente. Tests local; verificar fallas de servicios reales. |
| 17.1.1 (L2), 17.2.1 (L2), 17.2.2 (L2), 17.2.3 (L2), 17.2.4 (L2), 17.3.1 (L2), 17.3.2 (L2) | NA-S | No WebRTC, TURN, DTLS/SRTP, medios ni signaling en alcance/contrato. |

**Decisión de puerta:** no declarar ASVS L2 ni L1 completo. Corregir o aceptar explícitamente, con alcance académico y trazabilidad, las brechas; L2 requiere MFA, recuperación, política de contraseñas/listas, gestión/rotación de secretos, sesiones, logging/monitorización y evidencia operacional real. No modificar configuraciones públicas o desplegar sin autorización. Antes de incluir nuevos servicios (uploads, OAuth, SSO, GraphQL, WebSockets, WebRTC, multitenancy), reabrir NA-S.
