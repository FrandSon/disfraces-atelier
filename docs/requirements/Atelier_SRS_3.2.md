# Atelier · Requisitos y guía de ejecución para Dot
**Especificación 3.2 · 29 de diciembre de 2026 · Proyecto académico**

Este documento actualiza SRS-SSDLC-DISFRACES-v2.0. Las decisiones confirmadas prevalecen sobre los supuestos. El apéndice conserva los 51 requisitos originales para rastrear cambios. Ante contradicciones, aplicar las revisiones de este documento y registrar la diferencia en la matriz de trazabilidad.

## 1. Decisiones confirmadas

- Un sitio web HTTPS y un APK Android instalable comparten React, TypeScript y componentes de interfaz. Capacitor empaqueta la aplicación Android. FastAPI sirve la API y los recursos web en Render. PostgreSQL se aloja en Neon.
- El proyecto es académico con posibilidad de evolución comercial. Usar datos ficticios durante la evaluación. El uso comercial exige otra revisión de privacidad, operación y costos.
- El desarrollo combina entorno local y asistencia en la nube. GitHub Issues organiza el trabajo y GitHub Actions ejecuta verificaciones. El estudiante revisa e integra cada cambio.
- **RF-03 y RF-04.** Un modelo agrupa información común. Cada unidad física tiene identificador único, talla, condición e historial. Cada componente incluido tiene cantidad prevista, condición y costo de reposición. Registrar cantidades entregadas y devueltas por unidad.
- **RF-05.** Admitir reservas anticipadas y alquiler inmediato por personal interno. Una reserva se convierte en alquiler sin duplicar la asignación ni los cobros.
- **RF-09.** Configurar período base, precio base y precio por día adicional. Conservar la versión pactada. Distinguir prórroga acordada de mora.
- **RF-12.** Configurar el anticipo como porcentaje del alquiler, incluido 0 %. Aplicarlo al saldo del alquiler una sola vez.
- **RF-13.** Configurar la garantía reembolsable por modelo y sumar una por cada unidad alquilada. Registrar retenciones con motivo y auditoría.

## 2. Reglas adoptadas por defecto

Estos supuestos permiten avanzar. Registrar cualquier cambio junto con su justificación y las pruebas afectadas.

### Disponibilidad y entrega

- Un local, zona America/Guayaquil, fechas de negocio locales y eventos con instante UTC. El período incluye los días de salida y devolución. Una unidad devuelta hoy se puede volver a reservar desde mañana si está lista.
- Separar condición física de ocupación por fecha. Una reserva futura no bloquea todo el calendario. Rechazar solapamientos por unidad en PostgreSQL y confirmar todas las unidades de un ticket en una sola transacción.
- Una devolución vencida sigue bloqueando la entrega física hasta la inspección. Alertar sobre reservas afectadas y permitir reasignación auditada a otra unidad compatible y libre.
- Si el anticipo es obligatorio, confirmar la reserva al registrar el pago. Una cotización no bloquea unidades. Cancelar antes de entregar libera la disponibilidad. Al terminar el día de retiro, marcar las reservas sin retiro como vencidas. Mantener los anticipos pendientes de resolución administrativa hasta definir la política.
- Al entregar, comprobar disponibilidad y piezas, cobrar saldo y garantía y emitir comprobante interno. Una prórroga requiere disponibilidad y consentimiento registrado. Tras la devolución, inspeccionar y marcar cada unidad lista, en lavandería, en reparación, dañada o retirada.

### Cobros e incidencias

- USD en NUMERIC(12,2), con dos decimales. Redondear el anticipo una vez sobre el total del ticket al centavo más cercano, con mitades hacia arriba. Registrar pagos manualmente, sin pasarela ni datos de tarjetas.
- Alquiler por unidad = precio base + máximo(0, días pactados − días incluidos) × tarifa adicional. La mora comienza después de la última fecha pactada. No cobrar día adicional y mora por el mismo día.
- Conservar precios, tarifas de incidentes y garantías al confirmar. Registrar faltantes, daños y limpieza con cálculo visible. La retención no excede la garantía. Mostrar cualquier excedente por separado para revisión. Corregir errores mediante movimientos compensatorios auditados.
- El empleado opera alquileres y devoluciones. El administrador gestiona personal, tarifas, excepciones financieras y consulta de auditoría. Verificar en servidor toda operación. Registrar quién actuó, cuándo, sobre qué registro y con qué resultado.

## 3. Cambios técnicos que sustituyen la línea base

- **ADR-01, RF-11, RNF-04 y RS-04/12/16.** El APK es obligatorio. Incluir PWA para navegadores compatibles. Mantener el mismo origen para web y API. El APK empaqueta recursos locales y contacta la API HTTPS. Validar autenticación, cierre de sesión y revocación en un dispositivo antes de fijar el mecanismo móvil. Documentar los orígenes necesarios, permisos mínimos, protección de credenciales y pruebas de sesión. No asumir que las cookies web funcionan igual en Android.
- Sin conexión, mostrar un aviso accesible y bloquear cambios. Evitar persistir datos personales en cachés. Si se pierde una respuesta al cobrar, consultar el resultado antes de reintentar y deduplicar operaciones por identificador.
- **RF-10, RNF-02/03 y RDS-07.** Verificar en el plan elegido la recuperación administrativa, los respaldos y la restauración antes de prometerlos. Medir arranque en frío por separado. Propuesta de rendimiento en caliente: percentil 95 inferior a 500 ms por operación de consulta y emisión, con 5 usuarios concurrentes durante 10 minutos y 1.000 unidades ficticias.
- **Calidad.** Aplicar principios ISO 9001 a cambios, riesgos, defectos y mejora. Usar ISO/IEC 25010:2023 para objetivos de producto. Conservar ASVS 4.0 de la rúbrica base y documentar correspondencia con la edición vigente y MASVS aplicable al APK. Evaluar WCAG 2.2 A y AA en procesos completos y documentar pruebas de componentes nativos. No declarar conformidad sin evidencia.

## 4. Pruebas prioritarias

| ID | Escenario y resultado esperado |
|---|---|
| T01 | Dos usuarios reservan simultáneamente la misma unidad en fechas coincidentes. Solo una transacción confirma y la otra ofrece alternativas sin perder el formulario. |
| T02 | Dos unidades idénticas aceptan reservas simultáneas independientes. Una tercera unidad en reparación no aparece disponible. |
| T03 | Dos días incluidos por USD 15 y tercer día por USD 5. Con anticipo de 30 % y garantía de USD 30, registrar USD 6 al reservar y USD 44 al retirar. |
| T04 | Con anticipo de 0 % se confirma sin pago. Cambiar tarifas después no altera el contrato. Reintentar el cobro no lo duplica. |
| T05 | Faltan piezas por USD 35 con garantía de USD 30. Retener como máximo USD 30 y presentar USD 5 para revisión. |
| T06 | Un empleado no puede consultar auditoría ni cambiar tarifas desde la interfaz o la API. |
| T07 | Completar reserva y devolución con teclado y lector de pantalla, y con TalkBack en Android. Verificar foco, errores, anuncios y uso a 320 px. |
| T08 | Sin conexión no se confirman operaciones. Cerrar sesión revoca el acceso en servidor y evita recuperar datos con el botón Atrás. |

## 5. Fase 2 · Arquitectura verificable

**Estado.** Diseño de referencia para revisión. No acredita implementación, conformidad ni pruebas ejecutadas. Un local, dos perfiles internos. Supuestos 12B y 13A con minimización de datos: nombre y teléfono, correo opcional, identificación desactivada hasta justificar necesidad y retención. No pedir fotografías de documentos. Usar únicamente datos sintéticos. Interfaz de boutique marfil y burdeos.

**Límites de confianza.** Navegador o APK → HTTPS → FastAPI → PostgreSQL. El cliente nunca conoce las credenciales SQL. El servidor decide identidad, permisos, precios y estados. Separar la ejecución de CI sin secretos de las tareas autorizadas de migración, despliegue y respaldo. Los registros y copias también contienen información protegida.

### 5.1 STRIDE por flujo

Cada celda asocia una amenaza con el control que la reduce. S suplantación, T alteración, R repudio, I divulgación, D denegación, E elevación. Registrar riesgo inicial y residual por probabilidad e impacto en escala 1 a 3. Priorizar sesiones, cobros y acceso administrativo. El responsable de cada módulo mantiene la evidencia.

| Flujo | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| Acceso | Cuenta falsa → Argon2id y rotación de sesión | Sesión alterada → identificador opaco validado en servidor | Negación de intento → evento con hora e ID | Enumeración → respuesta uniforme | Saturación → límites por origen y cuenta, concurrencia acotada | Rol falsificado → consultar usuario activo |
| Inventario | Sesión revocada → verificar en cada petición | Sobrescritura → versión y restricciones | Baja negada → registrar actor y motivo | Datos del cliente → DTO de catálogo sin PII | Consulta costosa → paginar e indexar | Baja indebida → administrador |
| Ticket | Operador falso → identidad de sesión | Precio o fecha alterados → recalcular y excluir solapamientos | Cobro discutido → asiento y recibo correlacionados | Ticket ajeno al ámbito → comprobar permiso sobre objeto | Reintento → clave idempotente | Descuento indebido → rechazar campos extra |
| Devolución | Receptor falso → sesión vigente | Doble liquidación → bloqueo y unicidad | Retención disputada → detalle inmutable | Observación expuesta → texto plano y acceso restringido | Envío excesivo → limitar cuerpo y piezas | Excepción monetaria → solo administrador |
| Administración | Sesión robada → reautenticar cambios sensibles | Borrado de bitácora → solo anexar | Cambio de rol → registrar antes y después sin secretos | Fuga de logs → proyección mínima y RBAC | Consulta masiva → fechas acotadas y cursor | Autoescalada → prohibir modificar rol propio y retirar último administrador |

Pruebas de aceptación: comprobar sesión revocada, edición obsoleta, T01, liquidación repetida y rechazo de lectura administrativa por empleado. Para cada celda elaborar prueba o revisión identificable, resultado esperado y evidencia sin secretos. Riesgo residual: un propietario SQL privilegiado puede modificar registros. La bitácora no garantiza inmutabilidad absoluta.

### 5.2 Diccionario relacional

Toda tabla de dominio y seguridad lleva id UUID v4 PRIMARY KEY con gen_random_uuid(), created_at timestamptz y claves foráneas UUID. Montos NUMERIC(12,2) no negativos, porcentajes NUMERIC(5,2) entre 0 y 100, cantidades enteras, fechas de negocio DATE. Decimal en Python y cadena decimal en JSON. Usar RESTRICT para referencias históricas. Evitar borrados físicos y cascadas financieras. Nombres entre paréntesis indican campos esenciales.

| Área | Tablas y relaciones |
|---|---|
| Personal | users(username único normalizado, password_hash, role, active, must_reset, version), sessions(user_id, token_hash único, client, csrf_hash, last_seen, expires_at, revoked_at), login_limits(scope, key_hash, attempts, window_start, locked_until, único por scope y key_hash), reset_tokens(user_id, digest único, expires_at, used_at) |
| Cliente | customers(name, phone, email opcional, active). No habilitar identificación sin decisión documentada |
| Inventario | models(name, category, description, active), units(model_id, sku único, size, physical_state, version), components(unit_id, name, expected_qty, condition, replacement_cost), unit_events(unit_id, actor_id, old_state, new_state, reason) |
| Precios | tariff_versions(model_id, valid_from, base_days, base_price, extra_day, late_day, cleaning, repair, advance_pct, deposit, author_id), única por modelo e inicio, solo nuevas versiones |
| Operación | tickets(customer_id, operator_id, status, pickup_date, due_date, delivered_at, closed_at, version), allocations(ticket_id, unit_id, period, status, tariff_version_id, agreed_price, deposit), ticket_components(allocation_id, component_id, name_snapshot, delivered_qty, condition_out, replacement_cost), extensions(ticket_id, old_due, new_due, amount, actor_id) |
| Liquidación | returns(ticket_id único, received_at, actor_id), inspections(return_id, ticket_component_id único, returned_qty, condition_in), incidents(return_id, allocation_id, ticket_component_id opcional, kind, detail, amount), settlements(return_id único, retained, refunded, outstanding, approved_by), payments(ticket_id, kind, amount, actor_id, reversal_of opcional, reference única) |
| Evidencia | idempotency_keys(user_id, operation, key, request_hash, result_id, expires_at, único por usuario, operación y clave), audit_logs(actor_id opcional, action, entity_type, entity_id, result, request_id, occurred_at, safe_details) |

Estados físicos: disponible, en_lavanderia, en_reparacion, danado, dado_de_baja. Estados de agenda: reservado, alquilado, devuelto, cancelado, expirado. Mostrar reservado o alquilado según el intervalo consultado. Vencido se deriva de fecha límite superada y ausencia de devolución. Ticket: reservado → alquilado → en_inspeccion → liquidado, o reservado → cancelado/expirado. Devolución completa por ticket en la primera entrega académica. Bloquear nuevas entregas si queda una anterior sin devolver. Los informes derivan de estos datos.

Usar intervalos [salida, devolución + 1 día). Encerrar todas las asignaciones, pagos y eventos de éxito en la misma transacción. Bloquear unidades ordenadas por UUID, comprobar estado y versión, aplicar exclusión y transformar SQLSTATE 23P01 en HTTP 409 sin filtrar SQL. Probar dos conexiones reales. Una consulta previa de disponibilidad es orientativa.

```sql
-- Migración después de crear atelier.allocations. Validar disponibilidad de la extensión.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE atelier.allocations
  ALTER COLUMN unit_id SET NOT NULL,
  ALTER COLUMN period SET NOT NULL,
  ALTER COLUMN status SET NOT NULL,
  ADD CONSTRAINT period_valid CHECK (NOT isempty(period)
    AND NOT lower_inf(period) AND NOT upper_inf(period)),
  ADD CONSTRAINT no_overlap EXCLUDE USING gist
    (unit_id WITH =, period WITH &&)
    WHERE (status IN ('reservado','alquilado'));
```

### 5.3 Permisos SQL de referencia

Aplicar una sola vez en base dedicada y vacía con administrador autorizado. Adaptar al proveedor y verificar membresías heredadas antes de ejecutar. Crear credenciales fuera del script. Ejecutar migraciones como migraciones y repetir la política de permisos al incorporar tablas. No conceder este rol a app_runtime.

```sql
CREATE ROLE migraciones LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE ROLE app_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA atelier AUTHORIZATION migraciones;
REVOKE ALL ON SCHEMA atelier FROM PUBLIC;
GRANT USAGE ON SCHEMA atelier TO app_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE migraciones IN SCHEMA atelier
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- Después de las migraciones, como propietario
REVOKE ALL ON ALL TABLES IN SCHEMA atelier FROM PUBLIC, app_runtime;
GRANT SELECT, INSERT, UPDATE ON atelier.users, atelier.sessions,
 atelier.login_limits, atelier.reset_tokens, atelier.customers, atelier.models,
 atelier.units, atelier.components, atelier.tickets, atelier.allocations,
 atelier.idempotency_keys TO app_runtime;
GRANT SELECT, INSERT ON atelier.tariff_versions, atelier.unit_events,
 atelier.ticket_components, atelier.extensions, atelier.returns, atelier.inspections,
 atelier.incidents, atelier.settlements, atelier.payments TO app_runtime;
GRANT INSERT ON atelier.audit_logs TO app_runtime;
CREATE VIEW atelier.audit_summary AS SELECT id, actor_id, action, entity_type,
 entity_id, result, request_id, occurred_at FROM atelier.audit_logs;
GRANT SELECT ON atelier.audit_summary TO app_runtime;
```

El administrador funcional consulta la vista mediante API autorizada. El registro usa INSERT sin RETURNING con UUID generado por la aplicación. Verificar ausencia de propiedad, CREATE en esquemas de trabajo, GRANT OPTION, UPDATE, DELETE y TRUNCATE en bitácora. La vista reduce datos, pero el control de rol funcional depende de FastAPI. No registrar secretos, cuerpos completos ni identificaciones.

### 5.4 Contrato REST inicial

Prefijo /api/v1. P público, U empleado o administrador activo del local, A administrador. Cada fila identifica método, permiso, entrada y salida permitida. GET usa consulta. ? indica opcional, [] colección. ID es UUID. Campos monetarios enviados por cliente solo al configurar tarifas, registrar pago o compensación. Las respuestas de listado envuelven items y next_cursor, permiten cursor y limit de 1 a 100. T = {id,status,version,customer_id,pickup_date,due_date,units:[{unit_id,price,deposit}],total,advance,balance}. Validar objeto, estado, versión y ámbito aunque se conozca el UUID. No hay aislamiento individual entre empleados autorizados del mismo local.

| Método y ruta | Rol | Entrada | Salida |
|---|---|---|---|
| GET /health | P | — | status, 503 si falla SELECT 1 |
| GET /auth/csrf | P | — | csrf ligado a sesión previa |
| POST /auth/login | P | username,password | user_id,role,csrf,must_reset |
| GET /auth/me | U | — | user_id,username,role |
| POST /auth/logout | U | — | 204 |
| POST /auth/password | U | current_password,new_password | 204 |
| POST /auth/reset | P | token,new_password | 204 |
| GET /users | A | active? | [id,username,role,active,locked,version] |
| POST /users | A | username,role | id,activation_token de un uso |
| PATCH /users/{id} | A | role?,active?,version | id,role,active,version |
| POST /users/{id}/unlock | A | reason | 204 |
| POST /users/{id}/reset | A | reason | reset_token de un uso |
| POST /customers | U | name,phone,email? | id |
| GET /customers | U | cursor?,limit? | [id,name,masked_phone] |
| GET /customers/{id} | U | — | id,name,phone,email? |
| GET /models | U | category? | [id,name,category,description,active] |
| POST /models | U | name,category,description | id |
| PATCH /models/{id} | A | name?,category?,description?,active? | id,active |
| GET /units | U | sku?,size?,category?,state?,from?,to? | [id,sku,model_id,size,state,available,version] |
| GET /units/{id} | U | — | id,sku,model_id,size,state,version,components:[id,name,expected_qty,condition,replacement_cost] |
| POST /units | U | sku,model_id,size,components:[name,expected_qty,condition,replacement_cost] | id,version |
| PATCH /units/{id} | U | size?,physical_state?,reason,version | id,state,version. Baja solo A |
| GET /tariffs | U | model_id | [id,model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit] |
| POST /tariffs | A | model_id,valid_from,base_days,base_price,extra_day,late_day,cleaning,repair,advance_pct,deposit | id |
| POST /quotes | U | unit_ids[],pickup_date,due_date,mode | total,advance,deposit,balance,quote_hash |
| POST /tickets | U | customer_id,unit_ids[],pickup_date,due_date,mode,quote_hash,payment_reference? | T |
| GET /tickets | U | status?,from?,to?,customer_id? | [T] |
| GET /tickets/{id} | U | — | T + components:[id,unit_id,name,delivered_qty,condition_out],payments:[id,kind,amount] |
| POST /tickets/{id}/cancel | U | reason,version | T |
| POST /tickets/{id}/deliver | U | version,components:[id,qty,condition],payment_reference | T |
| POST /tickets/{id}/extend | U | version,new_due,payment_reference? | T |
| POST /tickets/{id}/return | U | version,items:[component_id,qty,condition],incidents:[unit_id,component_id?,kind,detail] | return_id,charges,retained,refund,outstanding |
| POST /returns/{id}/settle | U | confirmed,reference | id,retained,refunded,outstanding |
| POST /payments/{id}/reverse | A | reason,reference | id,amount |
| GET /dashboard | A | from,to | rented,overdue,laundry,repair,rental_income,retained,incidents_by_unit:[unit_id,rate] |
| GET /audit | A | from,to,actor_id?,action?,result? | [id,actor_id,action,entity_type,entity_id,result,request_id,occurred_at] |

Modo inmediato: crear ticket y entrega de piezas estándar confirmadas en una transacción, sin anticipo separado. Modo reserva: registrar solo anticipo, completar en deliver. Recalcular cotización en servidor. Si cambia, devolver 409. Exigir Idempotency-Key para mutaciones financieras. GET 200, creación 201, otras acciones 200 salvo 204 indicado. Errores 401, 403, 404, 409, 413, 422, 429, 500 y 503 con {code,message,request_id,fields:[{field,code}]}. Mensaje genérico de autenticación y de fallos internos. En formularios indicar correcciones seguras sin repetir valores privados. DTOs cerrados, también anidados. Antes de programar completar OpenAPI 3.1 con tipos, límites, ejemplos, esquemas y pruebas de contrato.

## 6. Fases y evidencia de salida

| Fase | Trabajo y criterio para avanzar |
|---|---|
| 2 · Diseño | Entregar STRIDE, ERD, DDL, permisos, ADR de sesión y OpenAPI. Validar referencias, restricciones y roles en base local desechable. Documentar bloqueos sin inventar resultados. |
| 3 · Interfaz | Wireframes a 320 y 1280 px para acceso, tablero, inventario, ticket, devolución, administración y auditoría. Vincular acciones a rutas. Incluir carga, vacío, error por campo, conflicto, desconexión, sesión expirada y éxito. Texto e icono para estados. Objetivo interno 44 × 44 px, foco visible, alternativa a arrastrar, pegado y gestores de claves. Texto #241B20, acción #702040 y bordes #77616B sobre #FFF8EF. Verificar 4.5:1 texto y 3:1 controles en cada estado. |
| 4 · Integración mínima | Preparar main protegida, revisión manual, .gitignore, .env.example ficticio, CHANGELOG, plantilla CAPA. Docker multi-etapa Vite y FastAPI no root. Compose con red interna para PostgreSQL sin publicar 5432. Desde el primer commit de frontend usar TS estricto y jsx-a11y. Actions por SHA, contents: read, Gitleaks, Semgrep, pip-audit, npm audit, Trivy y Pytest con PostgreSQL. Validar /health y despliegue de main tras CI aprobada en entorno académico autorizado. |
| 5 · Backend | Migraciones Alembic, SQLAlchemy 2, DTOs Pydantic v2 extra=forbid, límites de 1 MiB incluso sin Content-Length, CSP, HSTS en HTTPS, nosniff, X-Frame-Options y Permissions-Policy. Calibrar Argon2id con RAM real. Revocar sesiones al desactivar o cambiar rol. CLI de recuperación desde entorno administrativo autorizado, sin depender de shell en Render. Probar acceso denegado, campos extra, concurrencia y permisos SQL en pruebas propias. |
| 6 · Web y APK | React, Vite, Tailwind y Capacitor. Web con credentials same-origin, cookie HttpOnly Secure SameSite=Strict, validación de origen y X-CSRF-Token en mutaciones. APK con transporte separado, sesión opaca revocable y almacenamiento respaldado por Android Keystore si persiste. Validar mediante prototipo antes de completar autenticación. No relajar la web para acomodar Android. Sin tokens ni PII en almacenamiento web. PWA para navegadores compatibles, caché exclusiva de estáticos sin API, purga al salir. Playwright y axe, más instalación y pruebas físicas del APK. |
| 7 · Verificación | Solo laboratorio local con datos sintéticos. Revisión pasiva de cabeceras, cookies y respuestas, revisión de consultas parametrizadas, pruebas de autorización, CSRF, salidas de texto y límites mediante fixtures. No dirigir pruebas de seguridad a Render o Neon. Registrar alcance y limitaciones. CAPA con evidencia saneada, causa, responsable, PR, regresión y reverificación. Teclado, zoom, Orca o NVDA y TalkBack en flujos completos. |
| 8 · Entrega | Desplegar migraciones y datos ficticios aprobados, verificar permisos, generar SBOM CycloneDX y APK firmado sin exponer claves. Respaldo diario pg_dump cifrado con age, fuera del repositorio, clave privada separada. Restaurar localmente y medir RPO ≤ 24 h y RTO ≤ 2 h. Registrar fallos. Preparar v1.0.0, URL, APK, changelog y evidencia antes de publicar. Probar arranque en frío y disponer de demostración local. |

**Fuentes técnicas para verificar.** [Rangos PostgreSQL](https://www.postgresql.org/docs/current/rangetypes.html), [privilegios](https://www.postgresql.org/docs/current/ddl-priv.html), [OWASP CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [ASVS](https://owasp.org/www-project-application-security-verification-standard/), [MASVS](https://mas.owasp.org/MASVS/), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [Render](https://render.com/docs/free), [Neon](https://neon.com/docs/introduction/plans).
## 7. Entrega sin Android Studio local · Revisión 3.2

**Precedencia.** Esta sección actualiza RF-11, RS-16 y RNF-04. Entregar web instalable como PWA donde exista soporte y APK independiente con Capacitor. Ambos usan el mismo frontend y API. En navegadores sin instalación debe funcionar la web. Descartar Bubblewrap y TWA para esta versión. No exigir instalación local del IDE, SDK, JDK ni Gradle al estudiante. El trabajo Android se ejecuta en un runner de GitHub Actions. Verificar cuota disponible antes de usarlo.

### Android y web desde la fase 4

1. Resolver y registrar versiones compatibles de Node, React, Vite, Capacitor core/cli/android, JDK, SDK Android, Build Tools, Android Gradle Plugin y Gradle Wrapper. Fijar versiones, lockfile y checksum del wrapper. No adivinar compatibilidad. Documentar la matriz en docs/build/android.md.
2. Inicializar Capacitor una vez, establecer webDir según la salida Vite y crear android/ una sola vez. Versionar proyecto nativo y wrapper. Excluir local.properties, archivos de firma, credenciales y artefactos. No apuntar server.url al sitio remoto en la entrega.
3. Crear .github/workflows/android.yml con permisos contents: read. En un runner Linux limpio con JDK y SDK compatibles, instalar desde lockfile, ejecutar pruebas, compilar Vite y sincronizar con npx cap sync android. Desde android/ ejecutar ./gradlew --no-daemon :app:assembleDebug. No utilizar secretos de producción en PR. Fijar acciones por SHA completo verificado.
4. Comprobar que existe el APK en android/app/build/outputs/apk/debug/, validar la firma con apksigner, calcular SHA-256 y adjuntar APK, suma y referencia del commit al resultado del workflow. Distinguir APK debug para pruebas de APK release firmado. Para release usar un entorno protegido y claves bajo control del propietario. Nunca incluirlas en un artefacto, captura ni registro.
5. En fase 4 demostrar que la app mínima abre y consulta health desde Android. En fase 6 comprobar inicio de sesión, revocación, operación sin red, teclado, rotación, TalkBack y recuperación de conectividad. En fase 8 verificar instalación limpia y actualización firmada. Si falta un dispositivo, registrar la prueba pendiente, modelo y versión por completar.
6. Para PWA, registrar vite-plugin-pwa solo en web. Usar una lista permitida de estáticos versionados, excluir API y contenido privado, limpiar cachés propias al salir y volver a validar sesión al reabrir. Probar instalación en PC y Android compatibles por separado del APK. Nunca usar localhost del teléfono como dirección de la API desplegada.

**Criterios adicionales.** T09: compilar desde checkout limpio sin Android Studio interactivo. T10: tras cerrar sesión, volver atrás y pasar a modo avión no muestra datos. T11: reintentar una operación pendiente al reconectar no duplica cargos. T12: el APK y la PWA muestran la misma reserva creada desde el navegador. Documentar para cada prueba commit, entorno, pasos, esperado, observado y evidencia.

### Contrato y consistencia que debe cerrar la fase 2

- Para reserva, POST /tickets acepta mode=reservation. Para alquiler directo, mode=immediate exige además components con component_id, qty y condition y payment_reference si hay saldo. En ambos casos, usar campos explícitos y esquemas separados mediante oneOf. Impedir registrar dos veces una entrega. En deliver usar component_id. Comprobar que cada pieza pertenece a la unidad.
- Alquiler directo y reserva se cotizan en servidor. Al emitir con tarifas o disponibilidad cambiadas devolver 409 y pedir reconfirmación. No almacenar datos personales en la clave de idempotencia. Mismo usuario, operación, clave y cuerpo devuelven el resultado previo. Misma clave con cuerpo diferente devuelve 409.
- En la devolución se libera la agenda de la unidad dentro de la transacción y se marca pendiente de inspección mediante el estado del ticket. Excluir esa unidad de nuevas entregas hasta cerrar la inspección. La disponibilidad física inmediata y el calendario futuro se comprueban por separado.
- Registrar depósito recibido, devolución, retención y saldo con referencias reconciliables. Los importes de garantías reembolsables no son ingresos. Liquidar y contabilizar en una operación atómica.
- Para Android documentar la obtención, revocación y transporte de la credencial en el contrato antes de cerrar el diseño. No copiar el modo web sin una prueba real. Desactivar almacenamiento web persistente de secretos. Mantener interfaces nativas mínimas.
- El SQL de la sección 5 es una referencia. Probarlo en base desechable, verificar permisos efectivos incluyendo PUBLIC y membresías, añadir restricciones de estado, procedimientos de caducidad y rotación y un mecanismo de limpieza restringido para sesiones expiradas. No conceder propiedad ni privilegios de mantenimiento al runtime.

### Evidencia para la defensa

En cada entrega incluir una decisión, la alternativa descartada, el costo asumido y una prueba reproducible. Vincular las evidencias con ISO 9001 para gestión del proceso, ISO/IEC 25010:2023 para calidad del producto, WCAG 2.2 AA y controles aplicables de OWASP. Registrar versión y criterio verificable. Un escaneo sin hallazgos no acredita inmunidad.

Referencias: [Capacitor Android](https://capacitorjs.com/docs/android) y [compilación Android desde terminal](https://developer.android.com/build/building-cmdline).

## Apéndice · Requisitos originales de referencia

Las entradas siguientes son históricas. Las revisiones anteriores tienen prioridad.

### RF-01 · Login y Autenticación

Permitir el inicio y cierre de sesión seguro de usuarios internos registrados (Administradores y Empleados de mostrador) mediante credenciales únicas, invalidando la sesión activa en el servidor al cerrar sesión.

### RF-02 · Panel de Administración (Personal)

Permitir exclusivamente al rol Administrador gestionar cuentas del personal: crear usuarios, asignar o modificar roles, desactivar cuentas inactivas y restablecer accesos sin exponer contraseñas en texto plano.

### RF-03 · Inventario y Base de Datos

Permitir registrar, editar, consultar y dar de baja lógica disfraces y accesorios especificando: código SKU único, nombre, categoría, talla, detalle de piezas incluidas, valor de alquiler, monto de garantía y estado del ciclo de vida completo: disponible, reservado, alquilado, en_lavanderia, en_reparacion, danado o dado_de_baja.

### RF-04 · Inventario y Catálogo (Disponibilidad)

Permitir filtrar y consultar en tiempo real la disponibilidad real de disfraces por talla, categoría, código SKU, estado y rango de fechas, excluyendo ítems con reservas o alquileres activos solapados en ese período.

### RF-05 · Formulario / Tickets (Emisión y Concurrencia)

Proveer un formulario validado para emitir 'Tickets de Alquiler' vinculando datos del cliente, disfraces seleccionados, inventario de piezas entregadas, fecha de salida, fecha límite de retorno y depósito de garantía. Debe impedir reservas dobles (double booking) en operaciones concurrentes desde PC y Android mediante transacciones ACID y restricciones de solapamiento en PostgreSQL.

### RF-06 · Formulario / Tickets (Devolución e Incidencias)

Permitir registrar la recepción de prendas alquiladas y emitir un 'Ticket de Incidencia/Liquidación' ante retrasos, manchas graves, daño parcial o pérdida de piezas, calculando automáticamente la retención parcial o total de la garantía a partir del tarifario parametrizado (RF-09) y actualizando el estado del disfraz.

### RF-07 · Panel de Administración (Dashboard y KPIs)

Visualizar indicadores operativos y de calidad en tiempo real: total de disfraces alquilados activos, alertas de alquileres vencidos no devueltos, prendas en lavandería o reparación, ingresos por alquileres/garantías retenidas y tasa de incidencias por disfraz.

### RF-08 · Panel de Administración (Auditoría)

Permitir exclusivamente al Administrador consultar y filtrar bitácoras (logs) de operaciones críticas y eventos de seguridad: emisión de tickets, liberación/retención de garantías, modificaciones de inventario, cambios de rol y bloqueos de acceso.

### RF-09 · Panel de Administración (Tarifario)

Permitir al Administrador configurar y versionar las reglas de cobro de incidencias (mora diaria por retraso, limpieza especial, reparación por daño menor y costo de reposición por pieza perdida) para que RF-06 realice liquidaciones transparentes sin valores fijos en código.

### RF-10 · Recuperación de Acceso y Desbloqueo

Proveer un mecanismo controlado de desbloqueo de cuentas bloqueadas por fuerza bruta (RS-03) y recuperación de contraseña: el Administrador puede desbloquear Empleados u otros Administradores con auditoría obligatoria, y existe un comando administrativo CLI en servidor para evitar el bloqueo irreversible (lockout) del único Administrador.

### RF-11 · Capacidades Híbridas PWA y Política Offline

Permitir la instalación del aplicativo desde navegador en PC y Android con interfaz adaptable (responsive) y soporte opcional de lectura de código QR/barras del SKU mediante cámara móvil. Ante pérdida de conectividad, la PWA mostrará un aviso claro de estado offline manteniendo únicamente la interfaz estática cacheada y bloqueando toda creación o modificación de tickets/garantías hasta restablecer conexión.

### RS-01 · Almacenamiento Criptográfico de Contraseñas

Prohibido almacenar contraseñas en texto plano o con algoritmos obsoletos (MD5/SHA1/SHA256 simple). El Backend aplicará Argon2id (vía argon2-cffi) con salt único por usuario. Los parámetros de costo de memoria y tiempo deberán calibrarse y documentarse sobre el contenedor gratuito de Render para equilibrar resistencia a fuerza bruta sin provocar agotamiento de memoria (OOM) ante accesos concurrentes.

### RS-02 · Política Moderna de Credenciales (Alineada a WCAG)

Exigir una longitud mínima de 12 caracteres (mínimo absoluto 10), verificar que no coincida con el nombre de usuario/correo ni figure en listas de contraseñas comunes o filtradas. Se permite expresamente pegar contraseñas y utilizar gestores de contraseñas (sin restricciones arbitrarias que perjudiquen WCAG 2.2 AA).

### RS-03 · Protección Persistente contra Fuerza Bruta

El endpoint de autenticación implementará limitación de tasa (Rate Limiting) y bloqueo temporal progresivo (ej. 15 minutos tras 5 intentos fallidos consecutivos por cuenta o dirección IP). Tanto los contadores de intentos como los bloqueos activos deberán persistirse en PostgreSQL para sobrevivir a reinicios o suspensión (spin-down) de Render.

### RS-04 · Gestión Segura de Sesiones y Cookies Same-Origin

Los identificadores de sesión serán criptográficamente aleatorios y almacenados (o su revocación gestionada) en PostgreSQL con expiración por inactividad de 30 a 60 minutos y expiración absoluta máxima de 8 horas. Se invalidarán inmediatamente en servidor al cerrar sesión y se transmitirán exclusivamente en cookies con banderas HttpOnly, Secure y SameSite=Strict. Prohibido guardar tokens de sesión en localStorage o sessionStorage.

### RS-05 · Control de Acceso Basado en Roles (RBAC) y Mínimo Privilegio

El Backend FastAPI verificará el rol del usuario autenticado en cada petición mediante dependencias de autorización obligatorias (fail-closed por defecto). El rol 'Empleado' podrá gestionar alquileres, devoluciones y consultar inventario; las rutas del Panel de Administración, gestión de personal, bajas definitivas, tarifario y consulta de logs estarán restringidas exclusivamente al rol 'Administrador'.

### RS-06 · Prevención de IDOR / BOLA

Todo acceso, edición o cierre de tickets, clientes o ítems de inventario empleará identificadores no predecibles (UUID v4) y verificará en el servidor la autorización a nivel de objeto antes de ejecutar cualquier lectura o escritura.

### RS-07 · Validación Estricta de Entradas (Allow-Lists)

Toda entrada de formularios, parámetros de consulta y rutas será validada en Frontend (usabilidad) y obligatoriamente en Backend mediante esquemas Pydantic v2 con listas blancas: tipos estrictos, longitudes máximas, valores monetarios positivos precisos (Decimal, prohibido float binario en montos), fechas coherentes (fecha_devolucion >= fecha_entrega) y expresiones regulares estrictas para cédula/DNI y SKU.

### RS-08 · Prevención Total de SQL Injection y Roles SQL Segregados

Prohibida la concatenación o interpolación de cadenas en SQL. Toda consulta utilizará exclusivamente sentencias parametrizadas vía SQLAlchemy 2.0. En Neon/PostgreSQL se configurarán dos roles separados: un rol propietario usado únicamente en migraciones Alembic y un rol 'app_runtime' con privilegios mínimos (sin DROP, ALTER, GRANT ni permisos UPDATE/DELETE sobre la tabla de auditoría).

### RS-09 · Prevención de XSS y Seguridad del Service Worker

El Frontend React aplicará codificación de salida contextual por defecto, prohibiendo el uso de dangerouslySetInnerHTML o inyección directa en DOM sin sanitización estricta. Se configurará una cabecera Content-Security-Policy (CSP) restrictiva sin 'unsafe-inline' compatible con el manifiesto y Service Worker PWA. El Service Worker tiene estrictamente prohibido cachear respuestas de /api/* (PII o tickets) y deberá limpiar cachés privadas al cerrar sesión.

### RS-10 · Protección contra CSRF y Mass Assignment

Todas las operaciones que alteren estado (POST, PUT, PATCH, DELETE) combinarán cookies SameSite=Strict, validación estricta de cabecera Origin/Referer y token Anti-CSRF (patrón Double Submit o sincronizado en sesión). Los DTOs de entrada en Pydantic v2 establecerán model_config = ConfigDict(extra='forbid') para rechazar cualquier campo no autorizado en el JSON (p. ej., rol, estado_pago o monto_total).

### RS-11 · Cifrado en Tránsito Extremo a Extremo (HTTPS/TLS)

Toda comunicación entre cliente híbrido y Render utilizará HTTPS (TLS 1.2/1.3) con redirección forzada desde HTTP. Toda conexión entre Render y Neon PostgreSQL exigirá cifrado TLS con verificación activa (sslmode=require).

### RS-12 · Endurecimiento de Cabeceras HTTP y Política CORS

Un middleware global en FastAPI inyectará: Strict-Transport-Security (HSTS), X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy: strict-origin-when-cross-origin y Permissions-Policy (restringiendo cámara solo a mismo origen si se habilita escáner SKU). Al operar Same-Origin, CORS no permitirá orígenes externos arbitrarios ni comodines '*' con credenciales.

### RS-13 · Manejo Seguro de Excepciones y Errores

Ante fallos de validación, servidor o base de datos, la API responderá con códigos HTTP estándar y mensajes genéricos amigables (RFC 7807 / JSON controlado), registrando el detalle técnico únicamente en logs internos sin exponer trazas de pila (stack traces), nombres de tablas, versiones de librerías ni rutas del servidor.

### RS-14 · Auditoría Estructurada e Inmutable (Append-Only)

Se registrarán logs estructurados en formato JSON de eventos críticos (logins exitosos/fallidos, bloqueos, violaciones de validación/CSRF, cambios de rol, emisión/liquidación de tickets y ajustes de inventario/garantía). La inmutabilidad se refuerza técnicamente mediante permisos SQL append-only (el rol app_runtime solo dispone de INSERT y SELECT en la tabla de auditoría). Prohibido registrar contraseñas, cookies, tokens o PII innecesaria.

### RS-15 · Política Segura de Carga de Archivos (Condicional)

En la línea base v2.0 el sistema gestiona exclusivamente datos textuales estructurados para respetar el disco efímero de Render. Si en una fase posterior se habilita carga de fotografías de disfraces o evidencias de daño, se prohíbe enviarlas en Base64 en JSON o guardarlas en el contenedor; deberá usarse almacenamiento de objetos externo con URLs firmadas, validación de magic bytes/MIME, límite estricto de tamaño y eliminación de metadatos EXIF.

### RS-16 · Seguridad de Cliente Híbrido PWA / Extensión TWA

Prohibido persistir PII, tickets o credenciales en localStorage, sessionStorage o IndexedDB. Si se genera un paquete Android (.apk) opcional mediante Bubblewrap TWA, se deberá configurar Digital Asset Links (/.well-known/assetlinks.json), deshabilitar tráfico en claro (usesCleartextTraffic=false), deshabilitar respaldo automático del sistema (allowBackup=false) y custodiar el keystore de firma fuera del repositorio Git.

### RACC-01 · HTML5 Semántico, Landmarks y Regiones ARIA

Todas las vistas usarán estructura semántica genuina (<header>, <nav>, <main>, <section>, <article>, <dialog>), jerarquía ordenada de encabezados (h1–h3), etiquetas <label> asociadas a cada campo de formulario y regiones ARIA (aria-live='polite'/'assertive') para notificar errores de validación, cambios de estado y avisos offline a lectores de pantalla.

### RACC-02 · Operabilidad Total por Teclado y Visibilidad de Foco (WCAG 2.2)

Todas las funciones (login, filtros de inventario, emisión/devolución de tickets, modales) serán 100% operables únicamente con teclado, sin trampas de foco. Se cumplirán los criterios WCAG 2.2 Focus Not Obscured y Focus Appearance: el indicador visual de foco tendrá alto contraste y nunca quedará tapado por barras de navegación fijas o banners.

### RACC-03 · Diseño Responsive, Objetivos Táctiles y Sin Gestos Forzados

La interfaz se adaptará desde 320 px CSS (móvil / zoom 400%) hasta pantallas de escritorio sin pérdida de contenido ni desplazamiento horizontal bidireccional (Reflow). Todos los elementos interactivos cumplirán Target Size Minimum (>= 24x24 px CSS; mínimo recomendado 44x44 px en uso táctil Android). Ninguna acción dependerá exclusivamente de arrastrar y soltar (Dragging Movements).

### RACC-04 · Autenticación Accesible (Accessible Authentication)

El formulario de login será totalmente compatible con gestores de contraseñas, autocompletado estándar (autocomplete='username'/'current-password') y pegado de texto. Se prohíben pruebas cognitivas o CAPTCHAs inaccesibles sin alternativa equivalente.

### RACC-05 · Prevención de Entrada Redundante y Ayuda en Errores

En flujos de emisión y liquidación de tickets, el sistema evitará solicitar nuevamente datos ya ingresados del cliente en la misma sesión (Redundant Entry). Los errores de formulario identificarán el campo exacto, explicarán cómo corregirlo y estarán vinculados mediante aria-describedby.

### RACC-06 · Contraste Visual y Uso No Exclusivo del Color

La paleta visual garantizará una relación de contraste mínima de 4.5:1 para texto normal y 3:1 para texto grande, bordes de campos, iconos y controles de estado. Ningún estado de inventario o alerta (ej. vencido, dañado, disponible) se comunicará únicamente mediante color; siempre incluirá texto explícito o icono etiquetado.

### RACC-07 · Verificación Automatizada y Auditoría Manual Obligatoria

El desarrollo integrará linting estático (eslint-plugin-jsx-a11y) y pruebas automáticas en CI con Playwright + @axe-core/playwright sin violaciones críticas o serias. Dado que las herramientas automatizadas detectan menos del 50% de las barreras reales, cada release mayor exigirá una lista de verificación manual por teclado y lector de pantalla (NVDA/Orca en PC y TalkBack en Android).

### RCAL-01 · Objetivos e Indicadores de Calidad Medibles (KPIs)

Definir y monitorear por iteración indicadores cuantitativos: (a) 0 vulnerabilidades críticas/altas abiertas en producción, (b) >= 95% de cumplimiento de checks automáticos en PR, (c) tiempo medio de emisión de ticket <= 90 segundos en pruebas de usabilidad, (d) tasa de defectos escapados a producción y (e) tasa de incidencias/daños por prenda en el local.

### RCAL-02 · Gestión Ampliada de Riesgos y Oportunidades

Mantener un registro vivo que integre tanto amenazas de seguridad (STRIDE / OWASP) como riesgos operativos del entorno costo cero (latencia por spin-down de Render, cuota de almacenamiento/cómputo de Neon, pérdida de acceso de administrador, fallos de conectividad en el local y exposición accidental de PII).

### RCAL-03 · Control de Cambios e Información Documentada

Aplicar versionado semántico (SemVer: MAYOR.MENOR.PARCHE), mantener un CHANGELOG.md actualizado y garantizar trazabilidad bidireccional completa desde cada requisito (RF/RS/RACC/RDS) hasta el Issue, Pull Request, evidencia de prueba automatizada y etiqueta de release.

### RCAL-04 · Gestión de No Conformidades y Acciones Correctivas (CAPA)

Toda vulnerabilidad hallada en CI o pentesting y todo defecto crítico funcional se registrará como No Conformidad en GitHub Issues documentando: severidad, análisis de causa raíz, acción correctiva aplicada, prueba de regresión automatizada para evitar recurrencia y verificación formal de cierre.

### RCAL-05 · Retroalimentación, Mejora Continua (PDCA) y Eficiencia Digital

Establecer revisiones al cierre de cada hito académico incorporando retroalimentación de pruebas reales y del docente evaluador. Como buena práctica alineada con criterios contemporáneos de contexto ambiental y eficiencia en sistemas de gestión, el código evitará consultas SQL N+1, optimizará el tamaño del bundle Vite y reducirá cómputo y transferencia de red innecesarios.

### RDS-01 · Gestión de Secretos en Repositorio Público

Prohibido almacenar credenciales de Neon, claves de firma o variables sensibles en el código fuente (Hardcoded Secrets). Toda configuración sensible se inyectará vía variables de entorno en GitHub Secrets y Render. El archivo .gitignore excluirá .env, dumps SQL (*.sql, *.dump) y keystores (*.jks, *.keystore). El archivo .env.example publicado empleará únicamente marcadores claramente sintéticos (p. ej., CHANGE_ME_LOCAL_ONLY) para evitar falsos positivos en Gitleaks.

### RDS-02 · Detección Automática de Secretos en CI

GitHub Actions ejecutará Gitleaks en cada push y pull request sobre el historial de cambios, deteniendo obligatoriamente el pipeline ante cualquier detección de credenciales o claves filtradas.

### RDS-03 · SAST, SCA, Escaneo de Contenedores y SBOM

El pipeline integrará de forma bloqueante ante severidad Alta/Crítica: análisis estático (Semgrep sobre Python/TypeScript), análisis de composición de dependencias (pip-audit y npm audit), escaneo de la imagen Docker final y Dockerfile con Trivy, generación automática de SBOM en formato CycloneDX por release y alertas/PRs de actualización con Dependabot.

### RDS-04 · Pruebas Automatizadas con PostgreSQL Real, Migraciones y WCAG

Cada PR ejecutará la suite de pruebas unitarias y de integración (Pytest) contra un contenedor de servicio PostgreSQL real dentro de GitHub Actions —prohibiendo sustituirlo por SQLite en tests para no ocultar incompatibilidades de tipos, bloqueos ni rangos de fechas—. También validará la ejecución limpia de migraciones Alembic desde cero y correrá pruebas E2E con Playwright + @axe-core/playwright (WCAG 2.2 AA).

### RDS-05 · Gobernanza y Seguridad del Repositorio GitHub

La rama main estará protegida (sin push directo, PR obligatorio y todos los status checks en verde). Todos los workflows declararán permisos mínimos explícitos en el GITHUB_TOKEN (permissions: contents: read por defecto) y fijarán las GitHub Actions de terceros por SHA completo de commit para mitigar ataques a la cadena de suministro.

### RDS-06 · Despliegue Continuo Controlado (CD)

La construcción de la imagen Docker multi-etapa (Etapa 1: build estático Vite; Etapa 2: runtime Python FastAPI con usuario no-root) se verificará antes del despliegue. El despliegue automático en Render solo se disparará desde main tras superar todos los security & quality gates y utilizando GitHub Environments con secretos aislados.

### RDS-07 · Respaldos Externos Automatizados y Cifrados

Un workflow programado (cron diario) ejecutará pg_dump contra Neon por TLS, cifrará el respaldo mediante age o gpg usando clave pública en secretos y lo transferirá a almacenamiento externo privado fuera del repositorio público, validando mensualmente una restauración de prueba en entorno local.

### RDS-08 · Pentesting Controlado y Aislado

Las pruebas de penetración (SQL Injection, XSS reflejado/almacenado, fuerza bruta, IDOR/BOLA, CSRF, Mass Assignment y auditoría de cabeceras) con OWASP ZAP, SQLMap y Burp Suite Community se ejecutarán única y exclusivamente contra el entorno local aislado en Docker Compose cargado con datos 100% sintéticos. Queda estrictamente prohibido dirigir escaneos ofensivos contra Render, Neon o infraestructura de terceros.

### RNF-01 · Arquitectura en Capas y Modelo Dual de Aislamiento de Red

Separación lógica estricta entre Frontend PWA, API REST FastAPI y Base de Datos PostgreSQL.
• Entorno Local / Staging (Docker Compose): red privada interna real entre contenedor App y PostgreSQL, sin ningún puerto de base de datos expuesto al host.
• Entorno Producción Costo Cero (Render + Neon): al no disponer de VPC privada gratuita entre ambos proveedores, se documenta el riesgo residual aceptado y se aplican controles compensatorios obligatorios: TLS forzado (sslmode=require), credenciales de alta entropía en secretos y segregación de roles SQL (app_runtime con mínimos privilegios).

### RNF-02 · Respaldo y Plan de Contingencia (Backups)

Garantizar un Objetivo de Punto de Recuperación RPO <= 24 horas y un Objetivo de Tiempo de Recuperación RTO <= 2 horas mediante la combinación de la restauración puntual del tier de Neon y copias diarias cifradas externas ejecutadas vía RDS-07, con procedimiento documentado de recuperación ante desastres.

### RNF-03 · Rendimiento, Arranque en Frío (Cold Start) y Límites de Carga

En estado activo (warm), la API responderá a consultas de disponibilidad y emisión de tickets en un tiempo inferior a 500 ms bajo carga normal del local. Se documenta explícitamente la limitación del plan gratuito de Render: tras ~15 minutos de inactividad el servicio entra en suspensión (spin-down) y la primera solicitud de reactivación puede requerir entre 30 y 50 segundos. El middleware limitará todo payload JSON a un máximo de 1 MB para prevenir ataques DoS por agotamiento de memoria.

### RNF-04 · Portabilidad y Compatibilidad Híbrida Multiplataforma

El sistema operará de manera consistente en versiones actuales de Chrome, Edge, Firefox y Safari, permitiendo instalación como aplicación independiente (PWA) en Windows, Linux, macOS y Android, manteniendo operabilidad total desde pantallas móviles (320 px) hasta monitores de escritorio.
