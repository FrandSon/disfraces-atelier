# Fase 5 — backend seguro (integración y evidencia)

## Alcance
Las rutas de negocio siguen la especificación OpenAPI versionada. Se implementan por interfaces de dominio: auth/personal, catálogo, tickets, devoluciones, informes, idempotencia. SQLAlchemy asíncrono; SQL parametrizado; DTOs cerrados. Contrato de error uniforme y límite de cuerpos 1 MiB aun sin Content-Length. Pruebas reales contra PostgreSQL desechable exclusivamente (no Neon/Render).

- Identidad y sesiones web/Android separadas; validación por petición, segundo control de sesión/rol en mutaciones, CSRF preauth y autenticado, revocación y expiración. Argon2id acotado fuera del bucle ASGI; política y lista local. CLI inicial y recuperación aisladas.
- Alembic propietario separado, migraciones inmutables verificadas; app_runtime sin credenciales de migración; Docker Compose lanza migración one-shot. Ver documentación de migraciones.
- Catálogo/tarifas con versionado optimista y reautenticación; cotización precisa servidor; reserva concurrente mediante bloqueo y exclusión SQL.
- Idempotencia: UUIDv4, HMAC del cuerpo normalizado+ruta y método; resultado exacto inmutable en la misma transacción, 409 si distinto. GET operación del mismo usuario; excluir secretos. La prueba DB real demuestra una fila y replay exacto; no sustituye todos los casos financieros.
- Devolución, liquidación, compensación, indicadores y auditoría; importes de movimientos no negativos, KPI neto SignedMoney para excepciones de compensación en períodos con ingresos negativos.

## Evidencia incremental observada
- Puerta F4: CI #2 6/6 jobs; APK debug verificado, descarga y dispositivo físico pendientes por cuota y entorno disponible. Sin merge ni despliegue.
- Estructura: 44/44 rutas, OpenAPI 3.1, 110 esquemas, 883 referencias, 466 ejemplos, 23 negativos de contrato validados; no acredita ejecución de todas las variantes.
- Entrada/idempotencia: 5/5 sobre laboratorio real (cap de bytes, streaming, campos de error no reflejan contenido, HMAC, replay y conflicto).
- Catálogo: escenario HTTP real cubre 14 operaciones, restricciones de rol/reauth, DTO, disponibilidad por fecha y cursor; prueba aprobada.
- Recepción/indicadores: 3 pruebas sobre PostgreSQL real aprobadas, T05, liquidación concurrente, reintentos y reversión/compensación.
- Migración y CLI: pruebas reales de versión, ACL, bootstrap único, recuperación y revocación; los resultados de la suite integrada determinarán el cierre.
- Ticket/concurrencia: prueba incremental confirmó 1 éxito 201 / 1 conflicto 409 con dos actores; se detectó defecto de trigger al reasignar. Reparación versionada y regresión pendiente de integración.
- Sesiones concurrentes: se detectó carrera de actualización de last_seen. Se conserva guardia SQL y se usa reloj real tras bloqueo con GREATEST; pendiente verificar suite completa.

No afirmar fase cerrada hasta suite integrada real, CI, riesgos y contratos. Quedan F6 UI móvil/PWA, F7 auditoría de procesos completos y F8 entrega autorizada.

## Suite integrada
Clúster PostgreSQL 16.2 real desechable (loopback), Alembic 0001→0003, roles efectivos separados, copia vacía independiente para CLI. Primer conjunto detectó una expectativa de F4 obsoleta (ruta /tickets ya implementada); se conservó prueba de fallback usando ruta realmente inexistente. Repetición completa: **37 passed, 1 warning** (deprecación httpx en Starlette TestClient), 17.11 s; exit 0. Incluye rutas/HTTP reales, autenticación, catalogación y tarifas, concurrencia de reserva y liquidación, idempotencia, migraciones/CLI, límites, devoluciones e informes. No prueba comportamiento UI/Android ni avala despliegue. CI alojado de F5 pendiente.
