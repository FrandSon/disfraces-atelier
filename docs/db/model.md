# Atelier · Modelo PostgreSQL (Fase 2)

**Alcance:** PostgreSQL real, esquema de referencia ejecutable, datos 100% ficticios. No se ejecutó en Neon. Compatibilidad local verificada con PG 16.2 y `btree_gist`; seleccionar versión menor soportada y actualizada antes de F4. El contrato de negocio se verifica además en FastAPI y pruebas de integración posteriores. Las palabras canónicas aparecen en [GLOSSARY](../../GLOSSARY.md).

## ERD: cardinalidades

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : establece
    USERS ||--o{ RESET_TOKENS : posee
    SESSIONS ||--o{ REAUTH_TOKENS : permite
    USERS ||--o{ IDEMPOTENCY_KEYS : solicita
    USERS ||--o{ TICKETS : opera
    USERS ||--o{ AUDIT_LOGS : actor_opcional
    USERS ||--o{ TARIFF_VERSIONS : autor
    USERS ||--o{ UNIT_EVENTS : actor
    USERS ||--o{ PAYMENTS : actor
    USERS ||--o{ PAYMENT_RECEIPTS : actor
    USERS ||--o{ RETURNS : recibe
    USERS ||--o{ SETTLEMENTS : aprueba
    USERS ||--o{ EXTENSIONS : acuerda
    CUSTOMERS ||--o{ TICKETS : alquila
    MODELS ||--o{ UNITS : agrupa
    MODELS ||--o{ TARIFF_VERSIONS : versiona
    UNITS ||--o{ COMPONENTS : contiene
    UNITS ||--o{ UNIT_EVENTS : historial
    TICKETS ||--o{ ALLOCATIONS : asigna
    UNITS ||--o{ ALLOCATIONS : ocupa
    TARIFF_VERSIONS ||--o{ ALLOCATIONS : pacta
    ALLOCATIONS o|--o| ALLOCATIONS : sustituye
    ALLOCATIONS ||--o{ ALLOCATION_COMPONENT_TERMS : congela
    COMPONENTS ||--o{ ALLOCATION_COMPONENT_TERMS : origen
    ALLOCATION_COMPONENT_TERMS ||--o| TICKET_COMPONENTS : entrega
    TICKETS ||--o{ EXTENSIONS : prolonga
    TICKETS ||--o| RETURNS : recibe
    RETURNS ||--o{ INSPECTIONS : inspecciona
    TICKET_COMPONENTS ||--o| INSPECTIONS : verifica
    ALLOCATIONS ||--o{ INCIDENTS : afecta
    RETURNS ||--o{ INCIDENTS : detalla
    TICKET_COMPONENTS o|--o{ INCIDENTS : pieza_opcional
    RETURNS ||--o| SETTLEMENTS : liquida
    SETTLEMENTS ||--o{ SETTLEMENT_UNITS : dispone
    ALLOCATIONS ||--o| SETTLEMENT_UNITS : finaliza
    TICKETS ||--o{ PAYMENT_RECEIPTS : recibos
    PAYMENT_RECEIPTS ||--o{ PAYMENTS : lineas
    TICKETS ||--o{ PAYMENTS : contabiliza
    PAYMENTS o|--o| PAYMENTS : compensa
```

`login_limits` es independiente (cuenta/IP normalizada y digest, no une usuarios por texto). `audit_summary` es una vista y proyección de `audit_logs`. Todas las tablas tienen PK `id` del dominio UUID v4 (valor por defecto `gen_random_uuid()`), `created_at timestamptz` UTC semántico; cada FK de identidad tiene igual dominio. Las FK compuestas obligan a que modelo/unidad/pieza/ticket coincidan. `audit_logs.actor_id` es nullable para sistema/intentos. El ERD muestra 0..n asignaciones en SQL, pero la regla empresarial exige una o más al confirmar, en una única transacción API.

## Diccionario relacional

Leyenda: `?` nullable; demás campos NOT NULL; `U` UNIQUE; `→` referencia con NO ACTION/RESTRICT (no borrado en cascada); los campos de identidad son UUID v4. `usd` = `NUMERIC(12,2)` finito y no negativo; `pct` = `NUMERIC(5,2)` 0–100; digest = hexadecimal 64; `version` entero positivo BIGINT, inicia 1. El DDL de [01_schema.sql](../../sql/01_schema.sql) define todos los límites exactos. Para importes individuales superiores a NUMERIC(12,2) o total que excede el límite, API rechaza 422 sin truncar ni aproximar. PostgreSQL ajusta escala al escribir numeric; API exige cadena decimal dos posiciones antes de convertir `Decimal`.

| Tabla | Campos adicionales a id/created_at, restricciones y significado |
|---|---|
| `users` | `username:text U` normalizado, `password_hash:text` Argon2id, `role:enum`, `active:bool`, `must_reset:bool`, `version`. No passwords crudos. Alta crea hash Argon2id de secreto aleatorio descartado y `must_reset=true`; token único habilita establecimiento real. |
| `sessions` | `user_id→users`, `token_hash:digest U`, `client:web/android`, `csrf_hash:digest?` solo web, `last_seen:instant`, `expires_at:instant` ≤8h absoluta, `revoked_at:instant?` irreversible. Idle 30 minutos recomendado (API comprueba). |
| `login_limits` | `scope:account/ip`, `key_hash:digest`, U(scope,key_hash), `attempts:int≥0`, `window_start:instant`, `locked_until:instant?`, actualizaciones atómicas. Usar digest con clave servidor para cuenta/IP y política escalonada. |
| `reset_tokens` | `user_id→users`, `digest:digest U`, `expires_at:instant`, `used_at:instant?` irreversible; expiración en API y trigger. |
| `reauth_tokens` | `session_id→sessions`, `digest U`, `expires_at` ≤5 min, `used_at?`, `purpose:text` enum de operationId sensible según OpenAPI, consumo exacto una vez. |
| `customers` | `name:text`, `phone:text`, `email:text?`, `active:bool`. Sin cédula ni fotos; listas minimizadas por API. |
| `models` | `name`, `category`, `description`:text; `active:bool`, `version`. Edición optimista; baja lógica admin, sin afectar contratos vigentes. |
| `units` | `model_id→models`, `sku:text U`, `size:text`, `physical_state:enum`, `last_return_date:date?`, `version`. `sku` no cambia; se bloquea antes de cualquier edición/entrega/confirmación que la afecte. |
| `components` | `unit_id→units`, `name:text`, `expected_qty:int 1..1000`, `condition:enum`, `replacement_cost:usd`, `active:bool`; U(unit_id,name); baja lógica admin conserva históricos, cambio bloquea unidad e incrementa versión de `units`. |
| `unit_events` | `unit_id→units`, `actor_id→users`, `old_state/new_state:enum` distintos, `reason:text`. Solo insertar. |
| `tariff_versions` | `model_id→models`, `valid_from:date`, U(model_id,valid_from), `base_days:int 1..366`, `base_price,extra_day,late_day,cleaning,repair,deposit:usd`, `advance_pct:pct`, `author_id→users`. Solo inserción; fecha vigente = última no futura al confirmar (fecha del negocio). |
| `tickets` | `customer_id→customers`, `operator_id→users`, `status:enum`, `pickup_date,due_date:DATE` inclusivas máximo 366 días, `delivered_at,closed_at:instant?`, `version`. Tiempos coherentes y transición válida. |
| `allocations` | `ticket_id→tickets`, `(unit_id,model_id)→units`, `(tariff_version_id,model_id)→tariff_versions`, `period:daterange` no vacío/finito, `status:enum`, `agreed_price,deposit:usd`, `advance_pct:pct`, `replaces_allocation_id→allocations? U` del mismo ticket; excluye solapamientos activos, una sola custodia física por unidad. |
| `allocation_component_terms` | `(allocation_id,unit_id)→allocations`, `(component_id,unit_id)→components`, `name_snapshot:text`, `expected_qty:int`, `replacement_cost:usd`; U(allocation_id,component_id). Trigger único autorizado congela términos activos al confirmar o copiar en reasignación compatible. |
| `ticket_components` | `(allocation_id,component_id,unit_id)→allocation_component_terms`, `name_snapshot`, `delivered_qty:int 0..expected_qty`, `condition_out:enum`, `replacement_cost:usd`; U(allocation_id,component_id). Inmutable, identifica pieza entregada en retorno. |
| `extensions` | `ticket_id→tickets`, `old_due/new_due:DATE` creciente, `amount:usd`, `actor_id→users`, `consent_note:text`; U(ticket_id,old_due). |
| `returns` | `ticket_id→tickets U`, `received_at:instant`, `actor_id→users`; solo ticket alquilado y fecha no anterior a entrega. |
| `inspections` | `(return_id,ticket_id)→returns`, `(allocation_id,ticket_id)→allocations`, `(ticket_component_id,allocation_id)→ticket_components`, `ticket_component_id U`, `returned_qty:int≤delivered_qty`, `condition_in:enum`. |
| `incidents` | `(return_id,ticket_id)→returns`, `(allocation_id,ticket_id)→allocations`, `(ticket_component_id?,allocation_id)→ticket_components`, `kind:enum late/cleaning/repair/missing`, `detail:text`, `amount:usd`, U(return_id,allocation_id,kind,ticket_component_id) incluso NULL. Faltante exige pieza. |
| `settlements` | `return_id→returns U`, `deposit_received,charges,retained,refunded,outstanding:usd`, `approved_by→users`. Reconciliar ingreso neto depósito e incidencias; sumas y retención limitadas. Actor real, no necesariamente administrador salvo excepción. |
| `settlement_units` | `(settlement_id,return_id)→settlements`, `(return_id,ticket_id)→returns`, `(allocation_id,ticket_id)→allocations`; U(allocation_id), `final_state:enum` distinto pendiente. |
| `payment_receipts` | `ticket_id→tickets`, `receipt_reference:text U`, `actor_id→users`. Referencia manual de operación, nunca tarjeta ni credencial. |
| `payments` | `ticket_id→tickets`, `kind:enum`, `amount:usd>0`, `actor_id→users`, `reference:text U` identificador interno de línea, `(receipt_reference,ticket_id)→payment_receipts`; U(receipt_reference,kind), `(reversal_of?,ticket_id)→payments U` mismo monto; append-only. |
| `idempotency_keys` | `user_id→users`, `operation,key:text`, U(user_id,operation,key), `request_hash:digest`, `result_id:uuid?`, `result_status:int?`, `result_snapshot:jsonb?` hasta 2MiB, `expires_at:instant`. Resultado inicial de éxito inmutable; no se guarda petición ni secreto/PII directa. |
| `audit_logs` | `actor_id→users?`, `action,entity_type:text`, `entity_id:uuid?`, `result:success/denied/failure`, `request_id:uuid`, `occurred_at:instant`, `safe_details:jsonb` objeto ≤4KiB. Insert-only; acceso mínimo por `audit_summary`. |

## Estados y transacciones

- Estado físico `disponible`, `pendiente_inspeccion`, `en_lavanderia`, `en_reparacion`, `danado`, `dado_de_baja`. `reservado`, `alquilado` son estados de agenda, no condición. Se derivan al consultar intervalo. Pendiente inspección es un estado de servidor, no editable directamente por inventario.
- Ticket: `reservado → alquilado → en_inspeccion → liquidado`; `reservado → cancelado | expirado`. Directo nace `alquilado`. Asignación: `reservado → alquilado → devuelto`; `reservado → cancelado | expirado`, directo nace alquilado. Las transiciones inválidas se rechazan en trigger. Baja física lógica solo admin: nunca borrar histórico ni reactivar baja definitiva sin revisión administrativa futura.
- Agenda `[salida, devolución+1)`; operador `&&` + `EXCLUDE USING GiST` por `unit_id` solamente mientras reservado/alquilado. 23P01 y carrera no confirmada → 409 `availability_conflict`, sin SQL crudo. Dos unidades físicas del mismo modelo no compiten. Devuelto libera agenda y no permite nueva entrega el mismo día; `last_return_date` registra la fecha local del retorno.
- Condición actual no se confunde con agenda futura: unidad alquilada aún puede reservar fechas posteriores a su período; un índice adicional impide dos custodias simultáneas aunque fechas no solapen (alquiler anterior vencido). Por prudencia de T02, reparación/lavandería/daño/baja o pendiente inspección **no aceptan nuevas reservas** ni entregas hasta estar listas; no cancelar automáticamente reservas futuras existentes. Alertarlas y permitir reasignación. Si negocio requiere reservar una unidad en reparación prometiendo fecha, se revisará esta política conservadora.
- API bloquea ticket y unidades afectadas en orden ascendente UUID, luego modelos/tarifas y componentes; `SELECT FOR UPDATE` sobre unidad coordina edición, término de pieza y asignación. Recalcula cotización con tarifa vigente al confirmar (fecha Guayaquil). Componente cambiado después de cotizar dispara revisión de quote/version. Todas las asignaciones y cobros se confirman juntos, o rollback. El `EXCLUDE` sigue siendo árbitro final ante lectura previa desactualizada. Ante conflictos, no reintentar cobros a ciegas.
- Reasignar reserva solo por unidad compatible (mismo modelo y talla, mismos términos de piezas por nombre/cantidad); bloquear vieja/nueva en orden, cancelar anterior, insertar nueva con `replaces_allocation_id`, copiar tarifa/precio/garantía/términos y registrar motivo/actor; el trigger verifica compatibilidad de términos y misma tarifa/modelo/período/precio. Validación de talla y autorización en API. Históricos `cancelado`/`expirado` no cuentan en monto ni disponibilidad.
- Entrega de reserva o directa: confirmar fecha, estado, ausencia de custodia anterior e inventario; `component_id` corresponde a catálogo de unidad y sus términos, una fila immutable por pieza prevista con cantidad/condición real. Entrega física y cobros + bitácora atómicos. No registrar depósito anticipadamente. Devolución completa: insertar `returns`, inspecciones `ticket_component_id`, incidentes calculados, asignación `devuelto`, unidad `pendiente_inspeccion` y ticket `en_inspeccion`; `last_return_date` mismo día. Liquidación: bloquear ticket, comprobar completitud, conciliación, referencias y disposición por cada unidad; guardar settlement/disposición, movimientos de retención/devolución, eventos de inventario, estado final del ticket y unidades en la misma transacción. API limita dado_de_baja solo al admin y excepciones monetarias.
- Caducidad de reserva sin retiro: `expire_reservations()` cambia reservado vencido al día siguiente local y agrega evento de sistema. Anticipo queda pendiente administrativo; no compensar automáticamente. Ejecutar en transacción corta. Operación de prórroga exige solicitud antes de o durante última fecha pactada y consentimiento; actualiza intervalo y precio según diferencia de días adicionales, nunca convierte mora retrospectivamente en prórroga. SQL valida transición y extensión creciente; API comprueba tarifa, nueva disponibilidad y pago, agrega `extensions` y audit.

## Dinero e idempotencia

- `days=(due-pickup)+1`, `rent_i=base_price + max(0,days-base_days)*extra_day`. Tarifa y garantía de cada unidad se congelan al confirmar (`tariff_versions` inmutable y `allocations` con valores pactados); costo de piezas queda congelado en `allocation_component_terms`, no depende del catálogo posteriormente editado. `advance = round(sum(rent_i * advance_pct_i /100),2)` una única vez sobre total ponderado; mitad hacia arriba para importes positivos. Directo no registra anticipo aparte; saldo al retirar = alquiler total menos anticipo neto más garantía total. No duplicar anticipo en entrega.
- T03: 3 días, base 2 días por 15.00, extra 5.00, avance 30%, garantía 30.00 → alquiler 20.00, anticipo 6.00, retiro 44.00 (14.00 alquiler + 30.00 garantía). Si anticipo 0, no crear movimiento cero, y confirmación puede ocurrir sin referencia de anticipo.
- Mora `max(0,received_date-due_date)` × `late_day` por unidad, nunca solapa día pactado. Faltante `(delivered_qty-returned_qty)*replacement_cost_snapshot`, otros cargos vigentes según versión pactada. Servidor calcula importes de incidentes, no existen campos para cliente fijar importe. Liquidación obliga `retained=min(charges,deposit_received_net)`, `refunded=deposit_received_net-retained`, `outstanding=charges-retained`. T05 35.00 de cargo y 30.00 recibida → 30.00 retenida, 0.00 devolución, excedente 5.00 revisión. Recepción de garantía es pasivo, no ingreso; solo alquiler neto y retención neta integran KPI ingresos.
- Ledger append-only: `advance`, `rent` (saldo y prórroga), `deposit_received`, `deposit_refunded`, `deposit_retained`, `reversal`. Cabecera `payment_receipts` única por referencia manual permite varias líneas por recibo (una de cada clase); `reference` interna única. Reversión liga movimiento original único, mismo importe/ticket y no puede revertir otra reversión. Corrección administrativa de referencia: reversión + reemplazo (mismo importe/clase, otra cabecera) atómicos; anticipo en cancelación/expiración admite reversión/refund explícito administrativo, no implícito. No alterar ni borrar asientos. `guard_payment` bloquea ticket y permite una recepción/retención/devolución/anticipo no revertida de cada clase. Una diferencia contractual distinta requiere resolución administrativa documentada, fuera de automatismo.
- Antes de efectos financieros y mutaciones idempotentes, insertar `(user_id,operation,key,request_hash)` con digest HMAC/hash del cuerpo canónico sin guardar el cuerpo; operación incluye recurso destino. Procesar una sola vez en transacción y registrar `result_id,status,snapshot` (DTO seguro exacto, solo campos autorizados, no PII directa ni credenciales). Reintento igual retorna DTO original incluso si ticket cambió; distinto hash → 409. La clave no se reutiliza, ni se elimina al vencer: `expires_at` identifica retención revisable; definir plazo antes de una purga autorizada. Evita duplicar incluso reservas con 0% de anticipo. Validar propietario/operación, permisos y estado de sesión antes de acceder al resultado. Búsqueda tras respuesta perdida por usuario/operación/clave, no lista global.

## Límite de controles SQL y API

| Control SQL verificable | Responsabilidad de FastAPI / futura prueba |
|---|---|
| UUID v4, FKs compuestas, restricciones numéricas/fecha/estado, exclusión GiST y custodia única | Validación estricta DTO y UUID, RBAC/BOLA, autorización de objeto y ámbito, `extra=forbid`; conflicto accesible; locks de todas las unidades ordenadas y rollback del ticket completo. |
| Versiones y guardias de actualización, tarifa/snapshot inmutable, inspecciones y liquidaciones únicas, coherencia depósito-cargos | Comparar versión recibida, validar todos los componentes previstos y cada unidad/disposición, calcular montos, comprobar pago neto del total y recibos, iniciar y confirmar transacción con auditoría. |
| Permisos mínimos columnas, funciones restringidas, audit INSERT + vista SELECT | Roles funcionales empleado/admin se verifican en API (un SQL runtime compartido); vista no prueba acceso admin exclusivo. Generar auditoría con lista blanca de metadatos sin secretos; registrar fallos fuera de transacción revertida. |
| Sesiones persistentes, digest, expiración absoluta, revocación irreversible, token de un uso, `revoke_user_sessions()` | Argon2id calibrado, credenciales, idle 30 min, rotación nueva sesión tras autenticar, chequear usuario activo/rol en cada solicitud; cambio de rol/contraseña/desactivación revoca sesiones atómicamente. Login/CSRF previa web: cookie challenge firmada efímera de corta duración asociada a cabecera, separada de sesión autenticada, sin secretos/PII en almacenamiento web. Rotar digest CSRF web autenticado; Android bearer opaco en memoria nativa sin cookie ni persistencia. Reauth propósito operationId exacto y sesión vigente. |
| `purge_expired_auth()` solo propietario, sin privilegios de mantenimiento al runtime; ventana 7 días | Programar limpieza en canal administrativo autorizado; `login_limits` reset atómico por cuenta/IP y auditoría; no ejecutar automáticamente sobre Neon. CLI recuperación administrativa del único administrador y control último admin protegido. |

Un usuario SQL comprometido puede insertar eventos ficticios y operar dentro de sus permisos; dueño/superusuario puede modificar o borrar; por ello no declarar inmutabilidad absoluta. Exigir TLS con verificación de certificado/hostname en fase de integración, secretos fuera del repo, y controles de red/copia. Las pruebas de integración de API no se reemplazan con pruebas SQL. Este diseño conserva presupuesto cero y exige validar permisos reales de Neon/`btree_gist` antes de desplegar; no se declara ISO certificado, conformidad WCAG, ni seguridad total.

## Evidencia y reproducción

En [verification.md](verification.md): comandos y resultados observados; `sql/00_roles.sql` prepara roles/extension, `01_schema.sql` crea objetos como migraciones, `02_grants.sql` aplica mínimas ACL, `03_checks.sql` ejecuta verificaciones como login `app_runtime`, `04_concurrency.sh` exige BD local `atelier_lab*` y dos conexiones independientes. No ejecutar scripts contra producción, Neon ni una base existente. El esquema será fuente de migraciones Alembic en F4/F5 y debe revisarse por trazabilidad antes de su aplicación.
