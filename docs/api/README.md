# Contrato de API v1 — Fase 2

**Estado:** diseño OpenAPI 3.1.0 validado estáticamente. No existe aún servidor ejecutable ni evidencia de cumplimiento de controles HTTP. La especificación canónica de requisitos es SRS 3.2 §§1–7; los cambios de diseño de este contrato complementan §5.4 sin sustituir sus reglas de negocio.

## Usar los archivos

- `openapi.yaml`: contrato completo, prefijo relativo `/api/v1`, 37 rutas, 44 operaciones, 109 esquemas. Se puede importar en una herramienta OpenAPI local sin acceder a producción. Las extensiones `x-roles`, `x-idempotency`, `x-reauthentication`, `x-requirements` y `x-reject-unknown-query` son obligaciones del backend, no controles ya ejecutados.
- `validate_contract.py`: valida la especificación, referencias, cierre de DTOs, cobertura de rutas, ejemplos sintéticos, declaraciones de seguridad y casos negativos de estructura.
- `validation-requirements.txt`: versiones de herramientas de validación. No son dependencias de producción.

Desde la raíz del repositorio y sin credenciales:

```sh
python -m venv .venv-api
. .venv-api/bin/activate
python -m pip install -r docs/api/validation-requirements.txt
python docs/api/validate_contract.py
```

## Resoluciones de diseño

| Asunto | Decisión / responsabilidad del servidor |
|---|---|
| Web | `GET /auth/csrf` produce pre-sesión firmada de 10 min con cookie segura y token ligado a ella; el inicio de sesión exige ambos, valida origen exacto y rota la sesión. Identificador opaco aleatorio, digest en BD y cookie `__Host-atelier_session` HttpOnly Secure SameSite=Strict Path=/ sin Domain. CSRF autenticado se rota al solicitar, de forma transaccional; si otra pestaña conserva token viejo, pide token nuevo y vuelve a enviar la misma intención. |
| APK | `POST /auth/android/login` y `/auth/android/reset` distinguen el canal; transporte HTTPS nativo con allowlist exacta del servidor. El módulo nativo conserva token opaco en memoria, añade bearer y entrega a interfaz solo datos de negocio; no cookie, token en JS, Web Storage ni CORS arbitrario. Rechazar credencial cruzada y solicitudes bearer provenientes de navegador. La ausencia de Origin no autentica al dispositivo. Si se incorpora persistencia deberá estar respaldada por Android Keystore y probada previamente; no es requisito de esta fase. |
| Sesiones | 30 min de inactividad / 8 h absolutas. Usuario activo, rol y objeto comprobados en cada acceso. Cambio de contraseña/rol, desactivación y revocación invalidan sesiones. Logout offline elimina datos locales e informa que revocación remota no está confirmada; no persiste token para reintento. |
| Recuperación | El administrador reautentica propósito/operationId, recibe una vez token de activación/recuperación válido 15 min, lo comunica en canal separado autorizado. Crear cuenta con hash Argon2id de contraseña aleatoria descartada; debe fijar contraseña por token antes de acceder. CLI restringida, sin ruta pública, para bloqueo del último administrador. |
| Reserva y cotización | Se mantienen los endpoints originales; `CreateTicket` usa `oneOf` cerrado para modo reserva (sin piezas entregadas) e inmediato (requiere componentes). Vigencia de tarifa a fecha local de confirmación, monto/anticipo calculados en servidor, términos de piezas activos congelados en reserva (se exponen como `component_terms`), máximo 50 unidades y 500 tipos de pieza en total. Cotización no bloquea. Cambio tarifa/disponibilidad/terminos retorna 409 y exige reconfirmación. |
| Inventario | `state` de agenda y `physical_state` separados. `GET /tickets?affected=true` permite detectar reservas afectadas con motivos derivados; `reassign` solo misma clase/talla compatible, sin cambiar monto pactado ni romper historial. Modelos poseen versión; cambios de piezas verifican versión de unidad y la incrementan. Piezas valoradas y baja lógica de modelos/unidades/piezas son A + reautenticación. |
| Dinero | JSON usa cadenas decimales con dos decimales, registro humano de referencia manual única, movimientos internos separados para advance/rent/deposit_received/deposit_refunded/deposit_retained/reversal. Se calcula anticipo sobre suma ponderada y redondea una sola vez. Balance es saldo de alquiler; garantía separada. Cobro en entrega = balance + garantía; prórroga solo antes/en vencimiento, tarifa pactada. Tras vencimiento no retrotraer prórroga para eludir mora. |
| Devolución | `return` usa IDs de registros de entrega (ticket_component_id), valida pertenencia/cantidades y calcula faltantes/mora una sola vez. Libera agenda y pone unidad en pendiente_inspeccion; liquidación exige disposición por unidad y es atómica con movimientos, estados y auditoría. `GET /returns/{id}` así como return_id/settlement_id del detalle de ticket habilitan recuperación desde otra sesión autorizada. |
| Corrección financiera | Admin con reautenticación: `reverse` devuelve compensación del anticipo en reserva cancelada/expirada (reembolso explícito, no penalización implícita). Para otro asiento requiere referencia de reemplazo y reversión + nueva línea del mismo tipo/importe en una transacción, preservando el contrato; si exige cambiar el importe pactado, abrir revisión CAPA y no alterar asientos. |
| Idempotencia | Clave UUIDv4 por intención, ámbito usuario + operationId + clave; digest canónico cubre método/ruta concreta/cuerpo. Resultado original confirmado y seguro persiste en misma transacción, sin cuerpo personal ni secretos. Distinto digest 409. `GET /operations/{key}?operation=…` consulta resultado propio y referencias autorizadas; 404 permite reenviar mismo cuerpo, 409 de operación en curso exige esperar. No ejecutar nueva intención por pérdida de respuesta. |
| Seguridad de datos | Roles A/U explícitos, rechazo de campos/query extra, UUIDv4, datos ficticios y DTOs cerrados (también anidados), errores uniformes con request_id y campos seguros, sin SQL ni secretos. `Cache-Control: no-store`. Máximo 1 MiB solicitud, incluso sin Content-Length, cursores opacos ligados a filtros y orden, sin PII en logs/caché. |

**Notas de integración:** los ocho métodos adicionales conservan las 36 operaciones de la SRS: login/reset Android, reautenticación, crear/editar pieza, reasignar unidad, consultar devolución e idempotencia. Los detalles no expresables en JSON Schema (p. ej., fechas comparadas, sumas, permisos de objeto, estado activo, cantidad acumulada, unicidad por ID, replay, validación de origen y token) se prueban a través de HTTP en la fase 5. SQL es autoridad final para concurrencia, no la consulta de disponibilidad. No se añade pasarela, carga de archivos ni datos de tarjetas.

## Evidencia estática ejecutada

Entorno aislado: Python 3.12.16; openapi-spec-validator 0.7.2; jsonschema 4.26.0; PyYAML 6.0.5. Se instalaron en directorio temporal y se ejecutó `python docs/api/validate_contract.py` con la ruta temporal de dependencias. No se enviaron peticiones a servicios externos. Todos los ejemplos son ficticios.

| ID | Resultado observado |
|---|---|
| API-C01 | PASS: metavalidación OpenAPI 3.1. |
| API-C02 | PASS: 883 referencias internas resolubles y 109 esquemas, objetos anidados cerrados. |
| API-C03 | PASS: 36 métodos/rutas de SRS presentes, 44 operaciones en total, identificadores únicos. |
| API-C04 | PASS: 466 ejemplos de petición/respuesta válidos según JSON Schema 2020-12 (formatos verificados). |
| API-C05 | PASS: metadatos RBAC, cookie + CSRF, bearer alternativo, cabeceras idempotencia/reauth declaradas. |
| API-C06 | PASS: 23 especímenes negativos, incluidos mode/piezas inválidos, campo monetario/rol inyectado, unidad duplicada, UUID no v4, decimal float o fuera de rango, DNI no admitido, versión ausente y propósito reauth inválido. |

## Pruebas pendientes contra servidor local sintético (Fase 5–7)

| ID | Escenario | Resultado esperado |
|---|---|---|
| API-R01 | Navegador y cliente nativo; sesión vencida/revocada, cuenta inactiva o must_reset; cookie + bearer mezclados; token en canal incorrecto | 401 o 403, no operación. Con rol vigente y canal correcto funcionan las rutas autorizadas. |
| API-R02 | Origin falso, CSRF ausente/pre-sesión incorrecta, reauth con propósito distinto/reutilizado; límites por cuenta/IP y revocación tras reset/rol | Rechazo uniforme; controles persisten al reiniciar y sin filtración; nunca registrar tokens. |
| API-R03 | Empleado intenta admin/logs/tarifas, baja lógica o alterar reemplazo; ID de objeto no autorizado; versión obsoleta y DTO extra anidado | 403/404/409/422 según caso, sin mutación ni datos privados. |
| API-R04 | T01/T02, ticket con tarifa modificada, reserva afectada, reasignación incompatible, prórroga después de vencer | Un éxito ante contienda por unidad; 409 ante conflicto sin SQL expuesto; no cobros/asignaciones parciales. |
| API-R05 | T03/T04/T05; mismo UUID y cuerpo tras timeout, distinto cuerpo con misma clave, otra cuenta consulta clave, segundo cierre, anticipo/corrección | Importes correctos, resultado original, 409/404 pertinentes, movimientos únicos reconciliables y cierre atómico. |
| API-R06 | Lista paginada, filtros desconocidos, JSON >1 MiB y streaming, errores de BD, campos PII y respuesta no-store | Límites correctos, errores saneados, no secretos/caché. |
| API-R07 | Web/PWA y APK real: T08/T10/T11/T12, cierre sin red/online, volver atrás | Datos privados no recuperables y estado de revocación explícito; con sesión válida ambos leen mismos contratos. |

API-R01–06: los ensayos parciales y completos de API HTTP/PG real se documentan en [F5](../build/backend-phase5.md) y [F7](../quality/phase7-audit.md); API-R07 tiene evidencia web parcial, APK físico pendiente. Un ensayo no acredita conformidad integral con OWASP, WCAG o ISO.

### Recuperación CSRF entre pestañas

Una mutación autenticada con origen web válido y token CSRF obsoleto devuelve 403 con `code=csrf_invalid` **antes** de ejecutar la operación. El cliente puede obtener un token vigente y repetir una sola vez, preservando cuerpo y clave de idempotencia; el rechazo de origen, autenticación o permisos no se reintenta. No se reintentan fallos de red ambiguos automáticamente.

### Indicadores netos firmados

Solo `Dashboard.rental_income` y `Dashboard.retained` admiten `SignedMoney` de dos decimales (USD), para informar con exactitud el flujo neto en el período de contabilización. Un anticipo cancelado y compensado en otro intervalo puede producir ingreso neto negativo; no debe ocultarse ni convertirse en cero. Las garantías recibidas/reembolsadas no se contabilizan como alquiler. Los importes de movimientos individuales y liquidaciones mantienen `Money` no negativo.

La cookie HttpOnly se comparte entre pestañas. Se devuelve también `X-Atelier-Session-Context` (UUID de contexto, **no credencial**) al login web y GET /auth/me; el cliente lo conserva sólo en memoria y lo presenta en lecturas y mutaciones autenticadas, incluida rotación CSRF. Sesión/cookie de otra pestaña distinta devuelve 401 session_changed antes de acceder a datos o mutar, sin aceptar la nueva cuenta automáticamente. Clientes nativos no usan la cabecera.
