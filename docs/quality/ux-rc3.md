# CAPA de UX, accesibilidad y seguridad · RC3

Fecha: 30-12-2026. Alcance: candidato 0.8.0-rc.3, Android versionCode 5; no promoción, no release. Datos y pruebas sintéticos, laboratorio loopback.

## Control de cambio y verificación
Auditoría de RC2: 35 hallazgos (7 P1, 25 P2, 3 P3). En línea con gestión de calidad ISO 9001, ISO/IEC 25010:2023, WCAG 2.2 AA y OWASP ASVS/MASVS: priorizar daños operativos, identificar causa, corregir, comprobar regresión y conservar los riesgos residuales. No equivale a certificación o evaluación completa. Consultar [plan](quality-plan.md), [ADR 0006](../adr/0006-operaciones-ambiguas-y-observabilidad.md), [adenda SRS](../requirements/RC3-addendum.md), [tickets locales](../backlog/ux-revision/issues), [migración](../db/migrations.md).

### Hallazgos y estado del candidato
**Local:** implementación y prueba del seam indicado; aún requiere nueva CI/aceptación final. **Parcial:** mejora con criterios pendientes. **Abierto:** gate operativo, decisión/medición o validación física pendiente. No se contabiliza una actividad como cierre total sin evidencia.

| ID | Acción correctiva y evidencia | Estado |
|---|---|---|
| UX-01 P1 | Cantidad transitoria vacía; cero explícito, revisión faltante y nueva confirmación; ReturnsUX/ReturnsDashboard. | Local |
| UX-02 P1 | Incidencia o no cargo deliberado, disallow contradicción en misma unidad/componente/tipo, mantener incidencia independiente; estado final sin preselección; importe por servidor. | Local |
| UX-03 P1 | Preservar rutas de campo indexadas, texto, error exacto, foco tras formulario; pruebas de campo, clientes, entrega y recepción. | Local, retest AT |
| UX-04 P1 | Alternativa compatible, nueva cotización y mismo contexto; prueba de interfaz mock y dos sesiones HTTP reales. | Local |
| UX-05 P1 | Contexto rango+SKU, preservar/descartar borrador, no cambiar fecha vencida en silencio. | Local |
| UX-06 P1 | 403 proof_failed vs 401 sesión inválida; HTTP/PG, App, E2E admin. | Local |
| UX-07 P1 | Migración 0005, 248 posiciones, ACL y mínimo observado; PG real/recovery, DashboardUX. | Local; límites operativos |
| UX-08 | CustomerFields compartido, límites nombre/teléfono, errores al corregir. | Local |
| UX-09/10/11/12 | Mostrar/ocultar, ayudas, feedback neutro, busy, contexto de reautenticación, no mutación con sesión inválida. | Local |
| UX-13 | Códigos de un uso desaparecen al salir/ocultar/offline/TTL; respuesta tardía no revela; tests Admin. | Local |
| UX-14/15/16 | Tipos comprensibles, actor/objetivo no verificado, parámetros aplicados, cronología/cursor firmado, corte y correlación; Dashboard y PG. | Local; corte no MVCC |
| UX-17 | MFA/gestión individual de sesiones y política de nivel ASVS/MASVS requieren alcance y operación; no se relajan controles. | Abierto |
| UX-18 | Resumen acotado sin sustituir bitácora; enlace reserva afectada y diagnóstico de cobertura. Retención detalle y alerta de capacidad necesitan revisión operativa. | Parcial |
| UX-19 | Cuenta propia no ofrece gestionar rol/reset/unlock prohibidos. Test Admin. | Local |
| UX-20 | Borradores de catálogo/administración conservados en memoria, guardia de ticket; foco en encabezado de módulo. Prueba de Back/historial global pendiente. | Parcial |
| UX-21 | Estado offline bloquea mutaciones y aviso; pruebas devolución/sesión. | Local |
| UX-22 | Filtros aplicados y fechas de disponibilidad visibles, reset coherente. | Local |
| UX-23 | SKU de unidades autorizadas en devolución, detalle de ticket aprovecha contexto disponible; fallback técnico identificado. Identificación histórica sin dato disponible y AT pendientes. | Parcial |
| UX-24 | Confirmaciones se invalidan ante cambios materiales, cambio modelo con guardia; tests de liquidación/modelo/personal/tarifa. | Local |
| UX-25 | Cliente idempotente en servidor, clave opcional para clientes previos; aplicación reconsulta si respuesta incierta, ledger sólo UUID; política Android permite ruta. | Local; gate nativo |
| UX-26 | Duplicados/rango/condición; asociación exacta, servidor autoridad. | Local; ampliación de cobertura por formulario |
| UX-27 | GET health tolera 55 s web, deadline nativo acotado extendido; ninguna escritura se reintenta por ello. | Local, frío remoto pendiente |
| UX-28 | Tokens de color/estado, Field, avisos, patrón de cliente, fechas y dinero compartidos, sin dependencia nueva. No refactorización universal de botones/dialog. | Parcial |
| UX-29 | Reflow 320/1280, pruebas de teclado y axe en navegador, sin evidencia AT RC3. | Parcial |
| UX-30 | Medición humana del proceso de emisión ≤90 s, población por rol y tareas; no confundir p95 API. | Abierto |
| UX-31 | Aviso de expiración existente y revalidación, fallo cerrado; E2E de expiración. Ajustes de tiempo esencial/lector y expiración absoluta física pendientes. | Parcial |
| UX-32 | Marca PWA existente reutilizada en launcher/splash Android, sin arte externo, máscaras/densidades. | Estático, build y dispositivo pendientes |
| UX-33 | Dinero exacto USD, fecha de negocio común y localización de algunas vistas; tarifa vigente/histórica/futura cuando historial completo. | Parcial |
| UX-34 | Adenda documenta generador Vite propio en vez de dependencia literal; instalación PC/browser y aprobación de desvío específico pendientes. | Parcial |
| UX-35 | Cerrar sesión secundario, control visible, ajuste responsive de bordes. Falta comparación de eficiencia de tareas con usuarios. | Parcial |

### Revisiones independientes de estándares/especificación
Primera revisión detectó regresión del allowlist nativo de cabecera de cliente, foco no transferido en varios formularios, errores de piezas indexadas colapsados, contradicción de no cargo, estado de consulta atascado, cronología por UUID, rango vencido y borradores de administración. Correcciones y pruebas se incorporaron; no se excluyó ningún gate. Observaciones sobre cobertura total de AT, tiempos humanos, retención y refactor amplio quedan registradas arriba.

## Evidencia local real
- PostgreSQL 16.2, btree_gist oficial compilada, DB aislada y roles con ACL; 50 pruebas HTTP/DB/CLI PASS, 1 warning por deprecación TestClient. Contrato de rutas 44/44, 53 requisitos y 30 STRIDE conservados.
- OpenAPI 3.1 metavalidación, 891 refs, 111 esquemas cerrados, 466 ejemplos sintéticos y 23 negativos PASS.
- Ensayo age 1.4.0 de recuperación con revisión 0005: 28 tablas comparadas, agregado 3/2 y permisos restaurados, credenciales invalidadas, manipulación rechazada. 141.828 bytes cifrados, laboratorio únicamente.
- Red→green: errores por índice/foco, contraseña errónea, respuesta comprometida T11, cantidades y contradicción, conservación de borradores admin (reproducido vacío tras cambio de módulo y luego 8 pruebas Admin PASS), fechas vencidas, resumen/filtros. Los ensayos iniciales fallidos no se cuentan como éxito.
- Frontend: lint, TypeScript y build PASS; 70/70 Vitest (11 archivos). Playwright Chromium headless 156.0.8078.159 + API HTTP + PostgreSQL real: 23 PASS, 3 skip por diseño (teclado y carrera sólo desktop, reflow sólo móvil), 0 FAIL. 320/1280; pruebas T11 y conflicto 201/409/reemplazo/201 ambas anchuras; admin con 403 proof_failed y formulario conservado. Primer E2E 19 PASS, 2 FAIL por selector no exacto después de toggle de contraseña; corregido selector y agregado caso negativo real; retest verde. No usar fault injection contra piloto.
- No hay migración ni despliegue externo de RC3. Aceptación física reportada del candidato previo es evidencia histórica, no control de RC3.

## Gate pendiente
CI estándar gratuito, revisión de secretos/historial, Semgrep/SCA/Trivy y build/instalación emulada del nuevo APK. La verificación local no reemplaza estos resultados. Mantener branch de revisión, main intacta; sin artefactos persistentes si cuota no habilitada, sin merge, sin despliegue ni uso real. Promoción coordinada requiere autorización del responsable, base/copia de seguridad autorizada y capacidad verificada. Después, pruebas de aceptación RC3 en web/APK, TalkBack/AT y PWA PC, tiempos humanos, seguridad operacional y revisión académica.
