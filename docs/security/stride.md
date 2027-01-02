# Atelier — modelo de amenazas STRIDE
**Fase 2 · SRS 3.2, secciones 1–7, 29/12/2026 · Diseño para revisión**

## 1. Alcance, objetivos y evidencias

Aplicación académica para un local con personal interno (empleado y administrador). Web HTTPS/PWA en mismo origen y APK independiente Capacitor; FastAPI, PostgreSQL. Se usan datos ficticios durante desarrollo y evaluación. La API es la autoridad de identidades, permisos, precios, estados y disponibilidad; el cliente no recibe credenciales SQL ni secretos de servidor. El cliente, incluidos WebView y dispositivos autenticados, **no es de confianza** para decisiones de negocio.

Cinco flujos del §5.1 de la SRS: acceso, inventario, emisión, recepción/liquidación y administración/auditoría. Se evalúan seis categorías por flujo (30 amenazas). Los controles son requisitos de diseño, no funcionalidades ya implementadas. Los ensayos de integración futuros tienen IDs estables ST-…; su correlato de amenaza es STR-…. Los T01–T12 se conservan como escenarios de aceptación de la SRS, no se sustituyen por los ST.

**Estado de todas las pruebas ST: NE = no ejecutada; no existe todavía una implementación completa.** Pruebas específicas de SQL de fase 2 podrán aportar evidencia parcial en sus propios registros, no equivalen a las pruebas de API o de interfaz. Las puntuaciones residuales son estimaciones condicionadas a la implementación y verificación; no son riesgos aceptados.

### Actores

| Actor | Capacidad legítima y frontera |
|---|---|
| Empleado de mostrador (U) | Consultar/operar inventario, clientes, cotizaciones, reservas, alquileres, devoluciones ordinarias. Sin administración de roles, bajas definitivas, modificación tarifaria, compensaciones financieras ni consulta de bitácora. |
| Administrador del local (A) | Operaciones de U más personal, tarifario, bajas definitivas, excepciones e informes/auditoría. Sin autoescalada, eliminación de evidencia ni desactivación del último administrador. |
| Cliente del negocio | Entrega datos mínimos y pago manual al mostrador; no tiene cuenta ni acceso directo a la aplicación. |
| Usuario no autenticado/actor hostil | Puede enviar tráfico o usar cliente manipulado; también considerar abuso de un empleado legítimo, pérdida del dispositivo y credenciales robadas. |
| Desarrollador/operador de infraestructura | Revisión de ramas, CI, migración y recuperación bajo autorización separada. No es un administrador funcional por el mero hecho de tener acceso al repositorio. |
| Servicios de alojamiento, CI y respaldo | Render, Neon, GitHub Actions, almacén privado por definir. Tienen sus propias identidades y privilegios. No confiar en entradas de PR ni artefactos sin verificación. |

### Activos y clasificación

| ID | Activo | Clasificación | Propiedad a proteger |
|---|---|---|---|
| A1 | Contraseñas (hash Argon2id), sesiones, CSRF y recuperación | Secreto | Confidencialidad, integridad, revocación y disponibilidad. |
| A2 | Identidad/rol, estado y límites de login del personal | Restringido | Integridad, autenticidad, continuidad de acceso legítimo. |
| A3 | Datos de clientes: nombre y teléfono, correo opcional | PII restringida | Minimización, confidencialidad, retención; identificación deshabilitada. |
| A4 | Modelos, unidades, componentes, agenda, historial y condiciones | Interno | Integridad de estado, unicidad y disponibilidad. |
| A5 | Tarifas versionadas, tickets, anticipos, depósitos, pagos, incidencias y liquidaciones | Financiero restringido | Exactitud, trazabilidad, atomicidad y no duplicación. |
| A6 | Auditoría y evidencias de seguridad | Restringido | Integridad, correlación, confidencialidad y acceso autorizado. |
| A7 | Credenciales de DB y CI, claves de firma, backups | Secreto/restringido | Confidencialidad, integridad, recuperación, mínimo privilegio. |
| A8 | Código, artefactos y canal de distribución | Código público, artefactos públicos solo previa autorización | Integridad y procedencia; un repositorio público no convierte datos del negocio en públicos. |
| A9 | Servicio y capacidad de cómputo | Interno | Disponibilidad, latencia y recuperación. |

## 2. Diagrama de flujos y límites de confianza

```mermaid
flowchart LR
  emp[Empleado] --> web
  admin[Administrador] --> web
  emp --> apk
  admin --> apk
  customer[Cliente sin cuenta] -->|datos mínimos y pago manual| emp
  hostile[Actor no autenticado] -->|solicitudes HTTPS| edge
  subgraph C["B1 — Cliente NO confiable"]
    web["Navegador/PWA: estáticos permitidos; cookie protegida"]
    apk["APK: WebView y transporte nativo separados"]
    apk -->|B1a: interfaz nativa mínima| native["Memoria nativa; Keystore solo si se persiste"]
  end
  web <-->|"B2: F1 a F5, HTTPS, mismo origen"| edge
  apk <-->|"B2: HTTPS, sesión opaca móvil revocable"| edge
  subgraph S["Render — entorno servidor"]
    edge["Entrada HTTPS, límites y middleware"]
    api["FastAPI: auth/RBAC/DTOs/negocio"]
    edge --> api
    api --> business["Transacciones y auditoría de resultado"]
  end
  subgraph D["Neon — entorno de datos"]
    pg[("PostgreSQL: sesiones, inventario, finanzas, auditoría")]
    migrate["Identidad migraciones: DDL"]
    runtime["Identidad app_runtime: DML mínimo"]
    migrate --> pg
    runtime --> pg
  end
  business <-->|"B3: TLS con identidad validada, consultas parametrizadas"| runtime
  subgraph G["B4 — GitHub y CI"]
    dev[Desarrollador] --> pr["PR no confiable: sin secretos"]
    pr --> ci["Tests y análisis, token mínimo"]
    ci --> release["Entorno protegido: revisión/commit aprobado"]
  end
  release -->|"B5: autorización explícita, artefactos identificables"| S
  release -->|"B5: credencial de migración separada"| migrate
  release -->|"B5: firma APK protegida, huella"| apk
  subgraph O["B6 — Operación / recuperación"]
    backup["Identidad de respaldo limitada"]
    encrypted[("Respaldo cifrado en almacén privado")]
    restore["Restauración local autorizada"]
    backup --> encrypted --> restore
  end
  pg -->|"B6: lectura TLS autorizada"| backup
```

| Flujo | Entradas y salida esencial | Fronteras |
|---|---|---|
| F1 Acceso | `/auth/csrf`, `/auth/login`, `/auth/me`, `/auth/logout`, `/auth/password`, `/auth/reset`, `/auth/android/login`, `/auth/android/reset`, `/auth/reauthenticate`; credenciales, desafío web, sesión protegida, rol, eventos; no exponer contraseñas, tokens en URLs ni hashes. | B1/B1a, B2, B3 |
| F2 Inventario | `/models`, `/units`, `/units/{id}/components` y `/units/{id}/components/{component_id}`; filtros de fecha/estado, alta/cambio con versión, catálogo y disponibilidad derivada. | B1/B2/B3 |
| F3 Emisión | `/customers`, `/quotes`, `/tickets`, acciones de cancelar, entregar, prorrogar y reasignar; consulta `/operations/{key}`; datos mínimos, fechas, componentes, referencia de pago, cotización y confirmación. | B1/B2/B3 |
| F4 Recepción/liquidación | `/tickets/{id}/return`, `/returns/{id}`, `/returns/{id}/settle` y registros de pagos; cantidades, condición, incidentes, liquidación, salidas de estado. | B1/B2/B3 |
| F5 Administración/auditoría | `/users`, `/tariffs`, `/payments/{id}/reverse`, `/dashboard`, `/audit`, CLI de recuperación autorizada; registros no contienen secretos. | B1/B2/B3, B4–B6 para operación |

B1 incluye almacenamiento, navegación, historial, Service Worker y redirigir orígenes; B1a incluye bridge nativo, permisos Android y almacenamiento local. B2 es la frontera Internet: TLS, CORS, origen, esquema y autorización. B3 cruza proveedores en producción (no VPC gratuita asumida); exigir TLS con validación del certificado y del host, por ejemplo `sslmode=verify-full` y CA confiable, que es más fuerte que meramente `require`; confirmar soporte/configuración antes de desplegar. B4 aísla código no revisado de credenciales y tokens privilegiados. B5 requiere autorización de despliegue y firma independiente de aprobar código. B6 trata backups como restringidos y la restauración como una operación con acceso a datos. El cifrado de transporte no sustituye autorización ni minimización.

## 3. Escala y tratamiento de riesgo

STRIDE: S (suplantación), T (alteración), R (repudio), I (divulgación), D (denegación de servicio), E (elevación). **P × I**, probabilidad e impacto ordinales de 1 a 3: 1 baja (requiere circunstancias específicas; impacto acotado y recuperable), 2 media (escenario plausible; daño operativo o fuga limitada), 3 alta (fácil/recurrente o impacto sobre roles, dinero, PII sensible o servicio indisponible). Índice 1–2 bajo, 3–4 medio, 6–9 alto. Un impacto 3 merece revisión aunque la puntuación sea media. En cada celda la notación `3×3=9 → 1×3=3` representa riesgo inicial sin controles y residual estimado con controles verificados. No rebajar impacto solo porque exista prevención; la mitigación reduce probabilidad o limita concretamente consecuencias.

Responsables por rol funcional de desarrollo (no un equipo existente): BE backend, DB base de datos, FE web/UI, MOB Android, OPS DevSecOps, QA verificación independiente. El responsable principal aparece primero e incorpora los colaboradores. Todos registran evidencias. El propietario del producto/estudiante toma la decisión de aceptación del riesgo y revisión antes de publicar. No aceptar automáticamente riesgos altos, vulnerabilidades críticas/altas ni defectos que afecten dinero o acceso. Los riesgos medios necesitan justificación y aprobación explícita antes de release, los bajos se revisan y documentan. Si falta evidencia, mantener riesgo inicial como referencia operativa; cualquier excepción de alcance se trata en cambio aprobado. No hay aceptación concedida a fecha de este documento.

## 4. Matriz de 30 amenazas

### F1. Acceso — A1, A2, A6, A9

| Amenaza / escenario | Control técnico y requisitos SRS | Riesgo inicial → residual condicionado | Responsable | Prueba defensiva / esperado y evidencia prevista | Estado |
|---|---|---|---|---|---|
| STR-ACC-S · S. Un tercero suplanta al personal mediante contraseña comprometida, reutilización de sesión o recuperación. | Argon2id con salt único/calibración; contraseña ≥12, lista de comprometidas local, respuesta uniforme, limitación persistente; rotar sesión al login; tokens de recuperación aleatorios, digest, uso único/expiración; reautorización en operaciones sensibles; TLS. RF-01, RF-10, RS-01/02/03/04, RS-11, RACC-04. | 3×3=9 → 1×3=3 | BE, MOB, QA | ST-ACC-S: inicio válido controlado, contraseña inválida y token de recuperación usado/expirado no autentican; comparar huellas de sesión antigua/nueva sin exponer valores. Evidencia: reporte de integración y extracto de hash redaccionado, T08. | NE |
| STR-ACC-T · T. Petición cambia estado mediante cookie ambiental, CSRF o identificador de sesión alterado. | Sesión opaca con entropía criptográfica, digest servidor, revocación y vencimientos; web cookie HttpOnly, Secure, SameSite=Strict + origen exacto/Referer y CSRF ligado a sesión; APK credencial por transporte separado sin cookies; rechazar modo ambiguo y cabeceras múltiples. RF-01, RS-04/10/12/16. | 3×3=9 → 1×3=3 | BE, MOB, FE | ST-ACC-T: valores modificados, origen no permitido/token CSRF inválido y combinación cookie/credencial móvil rechazan sin cambios; cliente válido funciona. Evidencia: estados 401/403, política de cabeceras y comparación de DB sintética. | NE |
| STR-ACC-R · R. Se niegan intentos de login, cierre, bloqueo y recuperación. | Audit JSON de éxito, fallo, bloqueo, cambio y revocación con ID opaco, actor si conocido, hora UTC y motivo normalizado; persistir eventos de fallo sin depender del rollback de la operación fallida; no registrar contraseña/token/cuerpo. RS-13/14, RF-10. | 2×2=4 → 1×2=2 | BE, DB | ST-ACC-R: tras login, rechazo y logout se hallan eventos correlacionados, aun tras fallo; inspección de campos permitidos sin secretos. Evidencia: IDs ficticios y consulta de vista. | NE |
| STR-ACC-I · I. Enumerar usuarios, obtener hashes/token por error, cache, log o historial. | Error de login uniforme para desconocido/incorrecto/bloqueado con estado y comportamiento temporal comparables dentro de tolerancia calibrada; DTO de salida cerrado; no-store en respuestas privadas, no caché API/cierre limpia memoria y vuelve a verificar; no secretos en storage web/URLs/logs; TLS certificado válido. RS-04/09/11/13/14/16. | 3×3=9 → 1×3=3 | BE, FE, MOB | ST-ACC-I: comparar respuesta y tiempos de fixtures, examinar headers y artefactos de sesión sin guardar credenciales, verificar inventario de storage después del logout/atrás/avión. Evidencia: reporte integrado y evidencia pasiva; T08/T10. | NE |
| STR-ACC-D · D. Saturación por autenticaciones costosas o bloqueo abusivo de la única cuenta admin. | Límite persistente por cuenta/origen (propuesta: 5 fallos consecutivos y 15 min iniciales, incremento acotado); no confiar en IP reenviada arbitraria; tope de concurrencia Argon2id y calibración; expiración/limpieza limitada; recuperación CLI con autorización y auditoría. RS-01/03, RNF-03, RF-10. | 3×3=9 → 2×2=4 | BE, DB, OPS | ST-ACC-D: fixture acotado cruza umbral, comprueba 429/timeout sin revelar cuenta, reiniciar backend aún bloquea, avanzar reloj de prueba libera; CLI autoriza recuperación sintética; medir p95 y memoria local. Evidencia: pruebas y métricas acotadas. | NE |
| STR-ACC-E · E. Una sesión de empleado se atribuye un rol administrador o sobrevive a cambio de rol. | Resolver usuario activo y rol en servidor cada petición, revocar sesiones al cambiar rol/desactivar/recuperar; prohibir role/active extra en entradas de autenticación, DTO cerrado; sesión must_reset solo acciones de recuperación y cierre. RS-04/05/07/10, RF-02. | 3×3=9 → 1×3=3 | BE, QA | ST-ACC-E: una cuenta U válida no entra en rutas A ni mediante campos extra; tras degradación/desactivación la sesión previa falla; token de activación no permite rutas de negocio. Evidencia: matriz HTTP por rol, actor sintético. | NE |

### F2. Inventario — A4, A3, A6

| Amenaza / escenario | Control técnico y requisitos SRS | Riesgo inicial → residual condicionado | Responsable | Prueba defensiva / esperado y evidencia prevista | Estado |
|---|---|---|---|---|---|
| STR-INV-S · S. Se opera catálogo mediante sesión revocada o un identificador de operador declarado por el cliente. | Actor desde sesión válida, rol del servidor, revocación consultada cada vez; no admitir actor_id en DTO, vincular eventos con identidad autenticada. RS-04/05/10, RF-03. | 3×2=6 → 1×2=2 | BE | ST-INV-S: cuenta válida actualiza; logout y reuso no crean evento de éxito ni cambian unidad. Evidencia: 401 y estado antes/después. | NE |
| STR-INV-T · T. Actualización obsoleta sobrescribe cambios; se cambia talla/condición con versión antigua o datos fuera de catálogo. | Control optimista (`version`), cambio atómico condicional y 409; UUID v4, SKU único y FKs; transición permitida, bloqueo si hay entrega/inspección incompatible; Pydantic extra forbid y SQL parametrizado. RF-03/04, RS-07/08/10. | 3×3=9 → 1×3=3 | BE, DB | ST-INV-T: dos ediciones con versión idéntica, una sola confirma; campo/estado inválido no modifica DB; misma SKU no se duplica. Evidencia: respuestas, versión final, reporte de restricciones. | NE |
| STR-INV-R · R. Un operador niega haber modificado condición o dado de baja una unidad. | Registrar historial unit_events y audit_logs en misma transacción que cambio, estado anterior/nuevo, actor, hora, motivo, request_id; corrección por nuevo evento. RS-14, RF-03/08. | 2×2=4 → 1×2=2 | BE, DB | ST-INV-R: alta, cambio y baja autorizada dejan eventos consistentes; intento fallido tiene registro de fallo separado, sin evento de éxito. Evidencia: proyección correlacionada con historial. | NE |
| STR-INV-I · I. Catálogo o búsqueda divulga clientes y datos de reservas. | DTO catálogo sin PII; sumar/derivar modo y disponibilidad sin datos de tickets ni clientes; comprobación de objeto/rol; sin cache privado, errores genéricos. RS-06/09/13/16, RF-04. | 2×3=6 → 1×3=3 | BE, FE | ST-INV-I: inspección de DTO de listado/detalle, búsqueda con filtros inválidos no devuelve PII ni internals, respuesta no-store. Evidencia: diff de claves JSON ficticias. | NE |
| STR-INV-D · D. Consulta de fechas extensa o sin paginación agota recursos y ralentiza caja. | `limit 1–100`, cursor estable y acotado, filtros y rangos limitados, índices para SKU/modelo/estado/periodo, evitar N+1, timeout de DB y límite de cuerpo 1 MiB. RF-04, RNF-03, RCAL-05. | 3×2=6 → 2×1=2 | BE, DB | ST-INV-D: paginación continua sin filas duplicadas, filtro/rango inválido se rechaza; prueba local de 1000 unidades/5 usuarios/10 min, p95 caliente <500 ms, registrar aparte cold start. Evidencia: reportes de carga y plan de consulta saneados. | NE |
| STR-INV-E · E. Empleado activa baja definitiva o modificación reservada a administración mediante API directa. | Autorización fail-closed por operación y transición; campo physical_state no permite baja a U; modelos actualización/inactivación A; impedir acciones incompatibles con reservas/entrega; auditoría. RF-02/03, RS-05/06/10/14. | 3×3=9 → 1×3=3 | BE, QA | ST-INV-E: U solicita baja o cambio administrativo y obtiene 403 con estado intacto; A sí en caso válido. Evidencia: matriz de rol y transición. | NE |

### F3. Emisión de ticket — A3, A4, A5, A6

| Amenaza / escenario | Control técnico y requisitos SRS | Riesgo inicial → residual condicionado | Responsable | Prueba defensiva / esperado y evidencia prevista | Estado |
|---|---|---|---|---|---|
| STR-TIC-S · S. Se crea alquiler/entrega afirmando ser otro operador o usando sesión caducada. | Derivar operador desde sesión vigente; role activo, verificar cliente/unidades de ámbito único, revalidar dentro de transacción; estado y modo explícitos, no actor del cliente. RF-05, RS-04/05/06. | 3×3=9 → 1×3=3 | BE | ST-TIC-S: solicitud de reserva inmediata con sesión caducada o actor adicional se rechaza; evento válido tiene actor correcto. Evidencia: DB y respuesta saneadas. | NE |
| STR-TIC-T · T. Se altera precio, plazo/cotización o se reserva simultáneamente la misma unidad. | Recalcular cotización y tarifa vigente servidor, snapshots, Decimal/NUMERIC(12,2), importe anticipado redondeado una sola vez; 409 si cambió; transacción y bloqueo unidades ordenadas UUID, exclusión GiST unidad/intervalo incluyente de fechas de negocio; impedir nueva entrega si vencida/sin inspección anterior; componentes pertenecen a unidad; estados FSM, SQL parametrizado. RF-03/05/09/12/13, RS-07/08/10. | 3×3=9 → 1×3=3 | BE, DB | ST-TIC-T: dos conexiones reales reservan solapadas, solo una confirma (23P01→409); unidades distintas sí, unidad reparación no; caso T03 USD 6 + USD 44 y nueva tarifa no modifica contrato pactado. Evidencia: transcript SQL/HTTP, T01–T04, reconciliación. | NE |
| STR-TIC-R · R. Operador o cliente disputa anticipo, saldo, depósito o momento de emisión. | Pagos con referencias únicas y correlación con ticket, actor y fecha; snapshots; asiento append-only y compensación autorizada, no sobrescribir; recibo interno transparente; auditoría en transacción de éxito. RF-05/12/13, RS-14. | 2×3=6 → 1×3=3 | BE, DB | ST-TIC-R: comprobar ticket reservado y entregado con total, anticipo, saldo y depósito separados; pago y auditoría existen completos o ninguno si falla. Evidencia: recibo y asientos sintéticos con IDs correlacionados T03. | NE |
| STR-TIC-I · I. Se usa ID de un ticket/cliente sin permiso o se divulga PII en cache, errores y URL. | UUID no autoriza; verificar usuario/objeto/estado y ámbito en servidor, listado de clientes devuelve teléfono enmascarado; detalles mínimos, no-store/PWA estáticos, limpiar sesión y sin PII en URL, logs o storage. La SRS permite que U activos consulten tickets del mismo local; no inventar aislamiento entre empleados. RS-06/09/13/16, RF-11. | 3×3=9 → 1×3=3 | BE, FE, MOB | ST-TIC-I: petición no autenticada y objeto inexistente/fuera de ámbito rechazados; cuenta U legítima misma tienda puede acceder a ficha permitida; inspeccionar DTO y cachés. Evidencia: matriz de casos y T08/T10. | NE |
| STR-TIC-D · D. Reintentos por desconexión duplican operación o saturan DB con bloqueos. | Clave idempotente por usuario+operación+clave con hash del request; mismo cuerpo resultado previo, cambio 409 y no registrar PII; llave de referencia financiera única persistente independiente del vencimiento de idempotencia; consultar estado antes de reintentar, sin cambios offline; timeouts/backoff y límites; bloquear ordenadamente. RS-07, RF-05/11/12/13, RNF-03. | 3×3=9 → 1×3=3 | BE, DB, FE/MOB | ST-TIC-D: respuesta simulada perdida tras commit local; repetir mismo cuerpo no genera pago ni ticket extra; otro cuerpo con misma clave 409; sin red no confirma; bloqueo no cuelga indefinidamente. Evidencia: conteos y estados T04/T11. | NE |
| STR-TIC-E · E. Empleado intenta introducir descuento, estado_pago, total o tarifas administrativas por mass assignment. | DTOs cerrados incluidos objetos anidados; oneOf reservado/inmediato, componentes verificados, servidor calcula tarifas y anticipos, permisos A para excepciones y tarifa; nunca confiar en ocultación de campos UI. RF-05/09/12/13, RS-05/07/10. | 3×3=9 → 1×3=3 | BE, FE, QA | ST-TIC-E: campo extra en petición/objeto anidado o modo incoherente provoca 422/403, precio y estado no cambian; caso válido acepta piezas. Evidencia: contrato OpenAPI, respuestas y transacción. | NE |

### F4. Devolución/incidencias — A4, A5, A6

| Amenaza / escenario | Control técnico y requisitos SRS | Riesgo inicial → residual condicionado | Responsable | Prueba defensiva / esperado y evidencia prevista | Estado |
|---|---|---|---|---|---|
| STR-DEV-S · S. Un actor no autorizado registra recepción o liquidación con identidad ajena. | Identidad vigente en servidor y ámbito del ticket; recepción y liquidación separadas según estado, actor no aceptado de entrada; autorización y correlación de cada paso. RF-06, RS-04/05/06. | 3×3=9 → 1×3=3 | BE | ST-DEV-S: recepción con sesión revocada no libera agenda, U válida sí en ticket alquilado; log actor autenticado. Evidencia: estado y eventos sintéticos. | NE |
| STR-DEV-T · T. Liquidar dos veces, aplicar componente ajeno o devolver unidad aún pendiente. | Recepción única por ticket, liquidación única por recepción, bloquear filas, transacción y estados; comprobar piezas y cantidades contra snapshot; liberar agenda al recibir pero impedir entrega física hasta inspección; retención <= depósito recibido y compensaciones explícitas; no superponer día adicional/mora; DB y cálculo Decimal. RF-06/09/13, RS-07/08/10. | 3×3=9 → 1×3=3 | BE, DB | ST-DEV-T: dos solicitudes simultáneas de liquidación producen una sola liquidación/cobro; componente de otra unidad falla; tras recepción no permite nueva entrega sin inspección. T05 daño USD 35, depósito USD 30, retención 30 y excedente 5. Evidencia: asientos y estados. | NE |
| STR-DEV-R · R. Se niegan piezas faltantes, cobro por mora o devolución de dinero. | Snapshot entregado/devuelto, razón y condición; tarifas pactadas versionadas; desglose de cargos/reembolso/retención/excedente; referencias conciliables y actor auditado; solo movimientos compensatorios nuevos, no editar historial. RF-06/09/13, RS-14. | 2×3=6 → 1×3=3 | BE, DB | ST-DEV-R: inspección y liquidación producen desglose verificable y referencias; un error corregido genera compensación, conserva originales. Evidencia: extracto de liquidación y bitácora T05. | NE |
| STR-DEV-I · I. Detalle libre se interpreta como HTML o aparece en logs, listados y respuestas no permitidas. | Texto plano con longitud, salida contextual React (sin dangerouslySetInnerHTML), CSP restrictiva y DTO mínimo; no registrar notas completas ni PII, errores genéricos; RBAC y no-store. RS-07/09/13/14/15. | 3×3=9 → 1×3=3 | BE, FE | ST-DEV-I: dato sintético con caracteres especiales se renderiza literalmente, sin interpretar marcado; respuesta sin notas fuera de vista permitida ni cuerpos/PII en log; capturas de fixture y cabeceras. Evidencia: E2E y revisión pasiva. | NE |
| STR-DEV-D · D. Envío excesivo/repetido de piezas e incidencias agota memoria o bloquea caja. | Tope 1 MiB en streaming incluso sin Content-Length, límites de cantidad por unidad/snapshot y por ticket, idempotencia financiera; validar antes de transacción, timeout/orden de bloqueos. RF-06, RS-07, RNF-03. | 3×2=6 → 2×1=2 | BE, DB | ST-DEV-D: fixture que supera límites obtiene 413/422 sin incluir cuerpo ni datos internos; reintentos no duplican y capacidad local acotada. Evidencia: pruebas y conteo de registros. | NE |
| STR-DEV-E · E. Empleado registra manualmente importe de daño/descuento o aprueba excepción administrativa. | Calcular importe en servidor desde tarifa snapshot, DTO cerrado; solo A autoriza excepción/compensación y cuenta diferencias; se exige reautenticación para operaciones sensibles. RF-06/09/13, RS-05/07/10. | 3×3=9 → 1×3=3 | BE, QA | ST-DEV-E: U intenta fijar importe o compensar, obtiene 422/403; A autorizada puede iniciar corrección con razón y auditoría. Evidencia: casos negativos y asientos. | NE |

### F5. Administración/auditoría — A1, A2, A5, A6, A7

| Amenaza / escenario | Control técnico y requisitos SRS | Riesgo inicial → residual condicionado | Responsable | Prueba defensiva / esperado y evidencia prevista | Estado |
|---|---|---|---|---|---|
| STR-ADM-S · S. Sesión robada o recuperación administrativa indebida suplanta administrador. | Reautenticación reciente para roles, recuperación, ajustes de dinero sensibles; sesión de A válida, control de último administrador, CLI de recuperación desde entorno autorizado con auditoría; credenciales CLI no expuestas en API; revocar sesiones tras desbloqueo/reset según política. RF-02/10, RS-01/03/04/05. | 3×3=9 → 1×3=3 | BE, OPS | ST-ADM-S: reautenticación vieja/sin prueba no autoriza cambio sensible; token de reset expira o es de un uso; CLI ejercicio local auditado, no necesita shell de Render. Evidencia: pruebas, eventos, runbook sin secretos. | NE |
| STR-ADM-T · T. Runtime o propietario altera/elimina auditoría o tarifa pactada. | Separar rol `migraciones` propietario de `app_runtime` sin DDL, GRANT ni membresía heredada; audit_logs INSERT-only, sin UPDATE/DELETE/TRUNCATE/propiedad, SELECT únicamente vista filtrada; tarifa versiones nuevas; respaldo cifrado y verificaciones independientes. RF-08/09, RS-08/14. | 3×3=9 → 1×3=3 | DB, BE, OPS | ST-ADM-T: con runtime en PostgreSQL desechable, inserción sin RETURNING y SELECT vista sí, DROP/ALTER/GRANT/UPDATE/DELETE/TRUNCATE/SELECT tabla base no; tarifa histórica intacta; revisar permisos efectivos PUBLIC y membresías. Evidencia: transcript privilegios y negativa SQL. | NE |
| STR-ADM-R · R. Se niega modificación de rol/tarifa, baja, corrección o bloqueo; intento fallido desaparece. | Bitácora estructurada, actor de sesión y momento UTC, antes/después minimizados, motivo y request_id; éxito coherente con transacción, fallo auditado de forma separada; correlacionar revisión PR/migración/backup sin secretos. RF-02/08/09/10, RS-14, RCAL-03. | 2×3=6 → 1×3=3 | BE, DB, OPS | ST-ADM-R: confirmar cambios e intentos denegados en evento correlacionado, ausencia de contraseña/cookie/token, revisar migración/recuperación con credencial separada. Evidencia: reporte eventos ficticios. | NE |
| STR-ADM-I · I. Usuario consulta bitácora o errores y obtiene datos sensibles; CI/backup expone secreto. | RBAC A en consulta, vista no entrega safe_details de tabla, proyección mínima; redacción de errores y logs, sin PII/cuerpos; CI en PR sin secretos, Gitleaks, backup cifrado y privado, claves fuera del repo. RF-08, RS-05/08/13/14, RDS-01/02/07. | 3×3=9 → 1×3=3 | BE, DB, OPS | ST-ADM-I: U obtiene 403 y A consulta proyección mínima; revisar artefacto de CI sintético y política de logs sin credenciales; restauración solo en entorno aislado. Evidencia: prueba T06, revisión pasiva. | NE |
| STR-ADM-D · D. Consultas masivas de auditoría o cuotas del proveedor agotan conexiones/almacenamiento. | Cursor limit 1–100, fechas y consultas acotadas con índices de auditoría; retención aprobada y monitoreo de uso, no truncar por runtime; límites/timeout, recuperación probada local y separación cold start. RF-07/08, RNF-02/03, RDS-07, RCAL-02. | 3×3=9 → 2×2=4 | DB, BE, OPS | ST-ADM-D: límites de consulta devuelven error seguro, carga local acotada y paginación con orden estable; medir restauración con instancia desechable y alertas antes de cuota, RPO/RTO solo afirmar tras verificar. Evidencia: métricas, plan de consulta, ensayo. | NE |
| STR-ADM-E · E. Empleado usa endpoint administrativo; A cambia su rol/el último admin; runtime adquiere propietario/CI privilegiado. | A obligatorio en personal/tarifas/logs/dashboard/compensación; no autoescalada, impedir concurrentemente retirar último A (bloqueo transaccional); la UI no decide; separación de migración/CI; branch main review, tokens mínimos y sin secretos para PR. RF-02/07/08/09/10, RS-05/08/10, RDS-05. | 3×3=9 → 1×3=3 | BE, DB, OPS | ST-ADM-E: U denegado en todas rutas A; cambios de rol concurrentes no dejan cero A; app_runtime no puede SET ROLE migraciones; revisión de workflow y RDS-05. Evidencia: matriz HTTP/roles y reporte SQL T06. | NE |

## 5. Controles transversales y riesgos aún abiertos

Estos son condicionantes de los 30 escenarios, sin crear combinaciones STRIDE adicionales ni alterar la matriz. Los IDs OP… identifican riesgos operativos que se integrarán al registro vivo RCAL-02.

| ID | Riesgo abierto | Tratamiento/criterio de cierre | Responsable y estado |
|---|---|---|---|
| OP-01 | Cuenta A robada aún puede realizar daño privilegiado; empleado legítimo accede a tickets del mismo local. | Reautenticación, minimización, eventos; evaluar segundo factor accesible y respuesta a incidente antes de uso comercial; no afirmar aislamiento entre empleados. | BE/QA · pendiente; revisión del propietario. |
| OP-02 | Propietario SQL o acceso de infraestructura puede alterar todo, incluso bitácora; append-only no es inmutabilidad criptográfica. | Segregar secretos, limitar acceso operador, backups privados y verificación de restauración; evaluar evidencia independiente externa en uso comercial. El rol runtime no accede a propietario. | DB/OPS · pendiente. |
| OP-03 | Captura de credencial en dispositivo perdido/comprometido y bridge WebView; transporte APK todavía no validado. | Mantener credencial opaca solo en memoria nativa como alternativa inicial, o almacenamiento respaldado por Keystore si se justifica; no exponerla a JS persistente; permitir solo API/operaciones necesarias, bloquear navegación arbitraria, sin secretos en APK, no confiar en identificador del dispositivo como autenticador. Deshabilitar cleartext/backup, mínimo permisos; pruebas físicas: sesión, revocación, pérdida de red, reanudación, datos tras logout, T08/T10/T12. | MOB/BE · pendiente prototipo, fases 4/6. |
| OP-04 | Caída/suspensión Render, cuota Neon, falta de red o restauración fallida. | Estado offline accesible, bloquear mutaciones y no cachear PII; separar arranque frío de latencia caliente; probar RPO ≤24h/RTO ≤2h, identificar proveedor de backup gratuito antes de prometer; demo local. | OPS/FE · pendiente de pruebas y verificación de plan. |
| OP-05 | Compromiso de dependencias, workflow de PR, runner o firma APK. | Fijar acciones por SHA completo verificado y dependencias por lockfile; PR sin secretos, token mínimo; Gitleaks histórico, Semgrep, SCA/Trivy, SBOM CycloneDX, Dependabot; entorno protegido, aprobación explícita de despliegue y firma, digest y verificación del APK. No ejecutar workflows de terceros con acceso privilegiado sin revisión. | OPS · pendiente fase 4/8. |
| OP-06 | Backups contienen A1–A7 y exposición accidental del repositorio público. | Separar credencial de acceso/backup, cifrar con clave pública, custodiar clave privada fuera del repo, almacenar solo de forma privada; prueba de restauración local; excluir dumps, claves, .env (permitir únicamente SQL de esquema authored y fixtures sintéticas, nunca dumps). | OPS · pendiente fase 8. |
| OP-07 | La retención de PII, acceso y obligaciones de privacidad del uso real aún no están definidas. | En evaluación, usar exclusivamente datos ficticios y sin DNI/fotografías; exigir decisión de finalidad/retención y revisión de privacidad antes de incorporar datos reales. Sin subida de archivos en alcance (RS-15 condicional). | Propietario/QA · pendiente, bloquea uso real. |

### Decisiones transversales de seguridad y accesibilidad

- Sesión web: cookie de sesión opaca protegida y CSRF ligado a sesión, petición de mismo origen. Token web no legible ni persistido en JavaScript. Cookies y tokens no se reutilizan entre web y APK.
- Sesión móvil: transporte autenticado separado, credencial opaca revocable, preferir memoria nativa; el ADR/contrato define el mecanismo provisional exacto. Validación en Android antes de consolidar. No relajar SameSite, Origin, encabezados ni CORS web para adaptarse al APK. Rechazar autenticación ambigua; una cabecera que diga “Android” no da permiso.
- HTTPS TLS 1.2+ y redirigir HTTP cuando corresponda; HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy restrictiva; CSP sin unsafe-inline. La API no devuelve errores con trazas, SQL ni valores sensibles. Respuestas privadas no-store; Service Worker solo estáticos versionados, nunca `/api/*`. Credenciales de autorización no aparecen en URLs.
- Contrato cerrado de entradas, parámetros de consulta permitidos, máximo 1 MiB incluso si no hay Content-Length; valores de dinero de la API como strings decimales con validación exacta; cadena de precios y estados calculada en servidor. UUID no equivale a autorización.
- La interfaz nunca bloquea pegado ni gestores de contraseñas. Cambios de sesión, conflictos 409 y desconexión se presentan con texto y región de estado accesible. Para los errores de autenticación se mantiene un mensaje deliberadamente uniforme sin sacrificar accesibilidad; los demás campos permitidos pueden ofrecer corrección específica, sin revelar datos.
- Definir umbrales de fechas, cantidades y timeouts explícitos en OpenAPI y revisar índices con mediciones reproducibles. No reutilizar credenciales de producción en pruebas.
- Los casos ST de acceso administrativo y financiero son prioritarios; crear caso de prueba antes de implementar cada comportamiento, validar además caminos positivos, negativos y de fallo. Al descubrir un incumplimiento registrar CAPA: ID, severidad, caso, causa, corrección, responsable, regresión, aprobación de cierre.

## 6. Referencias y relación de ediciones

**Nivel objetivo:** ASVS L2 como objetivo de evaluación progresiva por PII, dinero y administración, sujeto a revisar brechas de requisitos a detalle (no afirmar cumplimiento). El proyecto académico conserva las referencias v4.0 de rúbrica y usa 4.0.3 como edición histórica concreta, además de la 5.0.0 estable según [descargas oficiales ASVS](https://asvs.owasp.org/downloads/). El cuadro siguiente es una correspondencia temática de capítulos, no una declaración de equivalencia normativa requisito por requisito. Usar IDs completos versionados en pruebas de fase 7; anotar elementos eliminados, revisados o nuevos al completar esa matriz. En el recurso limitado de fase 2 algunos controles todavía no tienen verificación individual.

| Tema / controles Atelier | ASVS 4.0.3 (capítulos) | ASVS 5.0.0 (capítulos) | MASVS 2.1.0 (aplicación empaquetada) |
|---|---|---|---|
| Autenticación, Argon2id, recuperación, límites | V2, V3 | V6, V7 | MASVS-AUTH-1, MASVS-AUTH-3 |
| Autenticación y ciclo de sesión, CSRF, permisos | V3, V4 | V7, V8, V3 | MASVS-AUTH-1, MASVS-AUTH-3 |
| Validación, inyección, negocio concurrente, API, estados | V5, V11, V13 | V1, V2, V4 | MASVS-CODE-4 |
| Cifrado en tránsito/configuración de red | V9, V14 | V12, V13 | MASVS-NETWORK-1; MASVS-NETWORK-2 evaluar perfil de pinning con rotación operable |
| PII, PWA, almacenamiento, plataforma, secretos | V8, V14 | V14, V3, V13 | MASVS-STORAGE-1/2, MASVS-CRYPTO-2 si persistencia, MASVS-PLATFORM-1/2/3, MASVS-PRIVACY-1 |
| Arquitectura, errores, auditoría, permisos SQL y cadena de suministro | V1, V7, V10, V14 | V13, V15, V16, V8 | MASVS-CODE-1/3, MASVS-RESILIENCE (evaluar aplicabilidad, no declarar resistencia verificada) |
| Archivos/recursos | V12 | V5 | MASVS-STORAGE-2, MASVS-PLATFORM-1; carga no aplicable aún |

Ejemplos **específicos** de referencias de comprobación: ASVS v4.0.3-3.2.1 (rotación tras autenticar), v4.0.3-4.1.1 (autorización en capa confiable), v4.0.3-1.11.3 (carreras), v5.0.0-2.1.2 (consistencia contextual de datos), v5.0.0-2.3.4 (evitar doble reserva por bloqueo). Relación: ST-ACC-T, ST-ADM-E y ST-TIC-T respectivamente, con las variantes de prueba necesarias; referencias de las especificaciones [4.0.3](https://github.com/OWASP/ASVS/tree/v4.0.3/4.0) y [5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0), orientación de migración [para usuarios de 4.0](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x05-For-Users-Of-4.0.md). Para correspondencia exacta verificar controles individuales con los archivos oficiales versionados.

MASVS [v2.1.0](https://github.com/OWASP/masvs/releases/tag/v2.1.0), aplicable a la capa Android y sus dependencias, no reemplaza al ASVS de API/web. No usar “L1/L2” de versiones MASVS antiguas como si pertenecieran al estándar actual; seleccionar un perfil según riesgos y evaluar los grupos en el [estándar vigente](https://mas.owasp.org/MASVS/). Acceso local, biometría, pinning, anti-manipulación y privacidad requieren decidir aplicabilidad y alcance de prueba; no declarar N/A sin justificar. Evaluar ausencia de copia de seguridad, secretos en APK, tráfico claro, almacenamiento, bridge, permisos y actualizaciones en dispositivo real.

Proceso de gestión de calidad: [ISO 9001:2026](https://www.iso.org/standard/9001) es la edición vigente al preparar esta fase; si la rúbrica pide específicamente la edición 2015, mantener correspondencia histórica y confirmar con docente antes de alegar alineación formal. [ISO/IEC 25010:2023](https://www.iso.org/standard/25010) guía características de producto (seguridad, fiabilidad, eficiencia, adecuación funcional y capacidad de interacción). No se ha adquirido texto normativo íntegro ni se afirma certificación ISO. [WCAG 2.2](https://www.w3.org/TR/WCAG22/) nivel A/AA se verifica en procesos web completos y experiencia Android; pruebas automáticas no sustituyen interacción manual.

Referencias de diseño adicionales: [OWASP Threat Modeling](https://owasp.org/www-community/Threat_Modeling), [OWASP Cheat Sheets](https://cheatsheetseries.owasp.org/), [NIST SSDF](https://csrc.nist.gov/projects/ssdf), [PostgreSQL tipos rango](https://www.postgresql.org/docs/current/rangetypes.html), [privilegios PostgreSQL](https://www.postgresql.org/docs/current/ddl-priv.html).

## 7. Protocolo de verificación, criterios y mantenimiento

1. Cada ST se ejecuta **solo en laboratorio local autorizado/desconectado de servicios productivos**, con DB desechable, cuentas y referencias ficticias. Para pruebas de disponibilidad, usar cargas pequeñas/acotadas; no simular contra infraestructura Render/Neon. No escanear dominios externos. Revisión de configuración de alojamiento y fuentes oficiales es pasiva.
2. Registrar versión/commit, entorno, fecha, responsable, pasos y entrada sintética, resultado esperado y real, referencia de evidencia redaccionada; distinguir aprobado, fallido, NE, no aplicable (motivo) y bloqueado. Un enlace al plan o al código no constituye prueba ejecutada. Para DB usar PostgreSQL real con dos conexiones, no SQLite ni mocks de exclusión. Para interfaz incluir teclado y lectores de pantalla reales (T07), sin omitir el usuario táctil Android.
3. Antes de cerrar fase 2: comprobar cobertura de 5 × 6, unicidad de IDs, propietarios, referencias SRS, estimaciones y pruebas; contrastar DDL y contrato. Si se verifica diseño SQL, registrar únicamente ese alcance.
4. Antes de fase 7/8: comprobar evidencia ST y T01–T12, análisis SAST/SCA/secretos/imagen, prueba de Android, revisión CORS/CSP/cookie y restauración; no publicar sin autorización. Mantener incidencias y riesgo residual en revisión.
5. Actualizar modelo al cambiar trust boundary, roles/estados/tarifas, transporte móvil, proveedor/regiones, almacenamiento, identidad de servicio o permitir PII real/ficheros. Revisar riesgo al cierre de cada fase y cuando aparezca un defecto. En cada cambio mantener trazabilidad requisito→amenaza→control→prueba→evidencia→CAPA/issue→revisión.

**Evidencia de este documento:** la matriz es un artefacto de diseño. Validación estática de 30 combinaciones no certifica implementación. Los resultados de los ensayos SQL/API se registran por separado en sus propios archivos y se enlazan cuando existan.

## Anexo de rediseño · RD01 a RD09

| Superficie y riesgo | Control y prueba | Riesgo residual y responsable |
|---|---|---|
| Escaparate público (RD07/RD08, descartados) | Retirar entrada, componente, carrito y comprobante de la aplicación. Los datos de prueba del seed siguen en backend/scripts, no en el bundle. API conserva autorización de personal | La referencia histórica no representa funcionalidad actual. El shell PWA anterior puede persistir hasta que se actualice y se cierre la versión antigua; no hay API comercial |
| Disponibilidad interna, acceso indebido y manipulación | Sesión y rol por petición, filtro model_id UUIDv4 parametrizado con cursor vinculado a filtros. test_catalog cubre ambos roles, anónimo, otro modelo y formato inválido | Disponibilidad y tarifa cambian. Operaciones revalida al confirmar y conserva la exclusión SQL |
| Nombre del cliente y SKU en reportes, divulgación | Solo listado interno de tickets para el nombre, sin teléfono añadido, sin persistir nombre en el resultado de emisión. SKU en KPI exclusivo A. test_tickets, test_returns y test_auth | El personal autorizado ve información operativa de un único local. Revisar alcance si se introducen múltiples locales |
| Paneles y desconexión, pérdida de resultado y repudio | Guardar bloquea descarte voluntario, cambio de visibilidad conserva el cierre de seguridad y se mantiene la recuperación idempotente de tickets. Pruebas redesign, session y t11-lost-response | Tras pérdida de sesión durante un alta de unidad se debe consultar SKU antes de repetir |
| Seed, escritura accidental y elevación | Solo ejecución manual fuera de Docker, APP_ENV local, rol runtime, IP loopback, nombre exacto, sin opciones extra y comprobación de conexión. test_demo | Administrador de laboratorio debe evitar túneles y custodiar variables locales. APP_ENV y loopback por sí solos no autentican la infraestructura |
