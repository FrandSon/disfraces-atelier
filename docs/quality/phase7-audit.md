# Fase 7 — auditoría, CAPA y verificación

**Alcance:** implementación F6, revisión en dos ejes (especificación/estándares) comparada con `origin/main` (911cb11); cambios correctivos sobre 1a4229a. Datos ficticios, PostgreSQL 16.2, HTTP loopback, Chromium headless. No se probó sistema productivo ni se efectuó escaneo de terceros. El informe no equivale a certificación ISO, ASVS, MASVS ni WCAG.

| CAPA | Hallazgo y evidencia inicial | Corrección | Verificación |
|---|---|---|---|
| 07-01, alta | Tras bloquear IP, tres nombres nuevos añadían tres filas; abuso de almacenamiento. | Bloqueo IP primero, presupuesto fijo de auditoría anónima antes de pedir conexión, conservación de eventos autenticados críticos; migración 0004 y purga owner-only de hasta 1000 registros vencidos por vez. | PG real: 30 nombres → 5 cuentas, 30 denegaciones → 20 logs, regresiones de política y permisos. |
| 07-02, alta | Pantalla abierta no aplicaba 30 min de inactividad; restauración podía mostrar datos hasta comprobar sesión. | Límite local mínimo de inactividad/absoluto, advertencia a 2 min, comprobación de sesión explícita, máscara al ocultar/restaurar, limpieza al salir; servidor autoritativo. | Playwright reloj virtual, expiración y purga en 320/1280; offline logout real, caché sin API. |
| 07-03, alta | Android capturaba credencial en cola y podía enviar mutación después de cerrar sesión. | Generación nativa antes de despacho y cancelación de llamadas en vuelo de mejor esfuerzo; respuesta obsoleta no revive sesión. Efecto remoto incierto exige idempotencia y consulta. | 7 JUnit (4 política y 3 generación) en JVM aislada; compilación CI y dispositivo se registran aparte. |
| 07-04, media | Segunda pestaña rota token CSRF; prueba real 403 con token antiguo, 201 con vigente. | Código explícito csrf_invalid solo después de validar origen y antes de mutación; un reintento con mismo cuerpo y clave. | PG real, rechazo de origen no cambia de código, validación OpenAPI. |
| 07-05, alta | Escape conservaba contraseña en reautenticación; revocación quedaba con diálogo abierto. | Reset de formulario, resolver promesa, cerrar diálogo, restaurar foco; recuperación solo borra contraseña nueva tras error. | Playwright Escape/reapertura y alta admin; revocación backend también verificada. |
| 07-06, alta | axe WCAG 2.5.3 detectó etiqueta visible y nombre accesible distintos. | Alinear nombres, agregar conjuntos axe wcag21a y wcag22a; foco en cambio de pantalla. | Playwright+axe en inventario, admin, login y resto de vistas, sin serious/critical en esas muestras. |
| 07-07, media | 200% texto: 352–365 px a viewport 320; spacing solo desbordaba botones. | Wrapping de textos y botones, flex adaptable y columnas minmax. | Chromium 320: cinco vistas, simulación de texto 200%, spacing WCAG y combinación, sin overflow horizontal de documento ni botones nav. No sustituye zoom real/AT. |
| 07-08, media | Devolución podía perder intención pendiente en 409 o fallo al recargar. | Mantener instantánea/clave hasta retorno confirmado y consulta de detalle; ocultar workspace al cambiar contraseña en vez de desmontar. | Regresión E2E de devolución y liquidación; pruebas de interrupción física pendientes. |
| 07-09, media | Lecturas admin/catálogo no revalidaban dentro de tx. | lock_principal dentro de cada lectura, no exponer datos tras una revocación linealizada. | Suite PG real y controles RBAC; revisar interleavings adicionales si cambia modelo de sesiones. |
| 07-10, media | Limpieza/reparación podían multiplicarse por unidad y pieza. | Un cobro por unidad/tipo, faltantes por pieza; duplicados 422 y rollback. | Test PG real rechaza duplicado y luego permite recepción limpia de faltante USD 35, retención 30, excedente 5. |

## Evidencia reproducible

- `backend`: Alembic 0001→0004, 44 pruebas pytest en PostgreSQL real, incluida guardia producción y contexto de sesión, no skips, un warning de compatibilidad del TestClient. DB01–08 también ejecutadas en la revisión 0004.
- `frontend`: build, lint, 26 Vitest aprobadas. Primera corrida 12/12; segunda 12 PASS, 1 FAIL, 1 skip intencional (reflow desktop). Reflow pasó; el reloj virtual se adelantó antes del fin de la carga inicial en la prueba de inactividad desktop. Se corrigió la espera a carga inicial; tercera corrida 15 PASS, 1 skip intencional, incluye prueba de eventos pagehide/pageshow y máscara offline/retorno online (no demuestra uso real del BFCache). Cuarta y final previa al pool: 17 PASS, 1 skip intencional, añade cambio de cuenta en otra pestaña en ambos tamaños.
- Android F6: CI 52667170035 rechazó dependencia OkHttp 5.5.1 con compile SDK 37 requerido. Se fijó 5.4.0, compatible con SDK 36 según AAR; prueba JVM 7/7. No se oculta el fallo remoto anterior. Recompilación pendiente.
- [Rendimiento](performance.md): primera carga real 600 s, 5 usuarios/1000 unidades; disponibilidad p95 313.539 ms PASS, emisión p95 589.187 ms FAIL. Corrección mediante pool asíncrono acotado 5 conexiones, sin overflow, timeout 2s, pre-ping y reciclaje; ensayo corto 15 s emisión p95 446.540 ms sin errores, no satisface el gate. Repetición completa 600.001s PASS sin relajar umbral: disponibilidad p95 186.001 ms y emisión 290.806 ms, 600/600 cada operación y 0 errores. Huella exacta coincide con RC 7f601dd.

## Riesgos y puertas todavía abiertas

- T07 completo con lector de pantalla real, TalkBack, rotación, accesibilidad en dispositivo; la automatización no prueba comprensión ni anuncios reales.
- T09/T12 APK nuevo firmado y verificado remotamente, acceso HTTPS autorizado, instalación y actualización física. Build debug anterior real en CI #2; descarga condicionada a cuota sin cargos.
- T08/T10/T11: la prueba de navegador verifica parte web; revocación/pérdida de conectividad Android físico y recuperación en fallos ambiguos reales pendientes.
- RPO/RTO de producción y cold start solo tras autorización en proveedor; ensayo sintético no acredita SLA. Dependencias pueden cambiar: gates CI sin exclusiones.
- Lista local ampliada a 3.798 digests elegibles de fuentes históricas verificadas (sin entradas en claro); cobertura contemporánea de filtradas parcial, limitación de presupuesto anónimo por instancia (escalado requiere límites distribuidos perimetral/servidor), mitigación de abuso autenticado y monitoreo de logs requieren evaluación de operación real.
- Candidato técnico, no versión publicada ni certificación. No se mergeó ni desplegó.

## Defensa académica — preguntas y respuestas

1. **¿Por qué revisar dos veces?** Una revisión de estándar detecta problemas como nombres accesibles; otra contrasta los requisitos y encuentra divergencias de sesiones o reglas de cobro. Ambas requieren pruebas de regresión.
2. **¿Por qué bloquear IP antes de buscar cuenta?** Limitar peticiones luego de insertar la fila permitiría agotar almacenamiento con identificadores aleatorios. El bloqueo IP reduce ese trabajo; los límites por cuenta protegen contra múltiples IP y las purgas retiran estado vencido.
3. **¿Por qué no repetir cualquier 403 o timeout?** Un 403 puede ser autorización legítima; un timeout puede ocultar una transacción ya confirmada. Solo el rechazo CSRF inequívoco permite repetir antes de mutación; una clave de idempotencia y consulta de estado evitan doble cobro.
4. **¿Qué garantiza la cancelación de HTTP Android?** Evita enviar trabajos aún en cola, intenta cortar llamadas iniciadas, pero no puede revertir una transacción confirmada. El cliente consulta resultado y no inventa confirmación.
5. **¿Qué demuestra axe?** Detecta reglas automatizables sobre el DOM. No demuestra lector de pantalla, comprensión, todos los estados o conformidad WCAG completa.
6. **¿Por qué una tarifa por unidad/tipo?** La tarifa es del modelo; repetir por cada componente sin tarifa específica produciría cargos sobreestimados. Faltantes sí se calculan con costo y cantidad de cada pieza.
7. **¿Por qué distinguir laboratorio de despliegue?** Postgres real comprueba transacciones, constraints y ACL; la infraestructura pública agrega TLS, latencia, límites, frío, secretos y recuperación que necesitan verificaciones autorizadas propias.

CAPA de configuración adicional: runtime de producción exige identidad URI app_runtime y lista cerrada de opciones TLS (verify-full), rechaza propietario y parámetros para redirigir host o identidad. Prueba aislada sin conexiones remotas.

CAPA adicional de pestañas: cabecera contextual UUID de sesión web no secreta y solo en memoria, vinculada al login/restauración; una pestaña antigua con cookie de una cuenta distinta recibe 401 session_changed antes de leer, renovar CSRF o mutar. La cabecera no autentica. Regresión PostgreSQL añadida.

CI #5 del candidato 7f601dd: los seis jobs aprobaron, incluido Android (Gradle JUnit+assemble, firma v2), luego de CAPA OkHttp/cola de sesiones. Consultar [registro](../build/verification.md). Los controles físicos, ZAP nuevo y piloto no se consideran ejecutados por este resultado. SQLMap 1.10.12 ejecutado localmente después: no detectó inyección en un único parámetro textual de API real con fixture; [alcance limitado](../security/lab-scanning.md).

Prueba adicional T07 web: Playwright Chromium desktop en PostgreSQL real, reserva (anticipo 0), entrega con recibo, devolución y liquidación de garantía 35/30/5, únicamente Tab, Enter, Space, flechas y entrada de texto por teclado; 1/1 PASS, sin click ni enfoque programático de controles. No prueba lector de pantalla ni tiempo humano.

Android SCA adicional: grafo debugRuntimeClasspath resuelto offline tras build cloud del SHA 7f601dd, SBOM CycloneDX 1.6 validado estrictamente (56 componentes, 57 relaciones de dependencia; hash b8f6d9638c4d9e4a04d162353dd73de32c5ecde3708a239c742ebb4d7fa191c5); consulta OSV batch sólo de 54 coordenadas Maven públicas devolvió 0 avisos. No acredita ausencia futura de CVE; JS y servidor tienen SBOM separados.

**CAPA carrera de ocultación (regresión adicional):** retrasar respuesta de GET /auth/me mientras ocurre un nuevo pagehide. En Chromium real y API/PG16.2, la UI previa 7f601dd volvió a mostrar navegación en la prueba (FAIL reproducido). Se vincula comprobación a generación de ocultación, se impide confirmar en documento no visible y se evita revalidación automática escondida. Mismo ensayo contra UI corregida PASS; BFCache real de dispositivo sigue pendiente.
