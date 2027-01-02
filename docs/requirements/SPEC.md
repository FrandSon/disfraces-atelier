# Especificación de trabajo — Atelier 3.2

**Fuente única normativa del proyecto:** Atelier_SRS_3.2.md (secciones 1–7 prevalecen sobre el apéndice histórico). Este resumen facilita la planificación sin modificar los IDs ni duplicar reglas. Ver matriz de trazabilidad para criterios y pruebas.

## Problema y solución
El local necesita gestionar ejemplares físicos, períodos de alquiler, piezas, cobros y devoluciones desde escritorio y Android con consistencia, seguridad, usabilidad y evidencia para evaluación académica. Aplicación React+Capacitor con backend FastAPI, PostgreSQL, dos perfiles internos y datos ficticios.

## Historias de usuario
1. Como empleado, quiero entrar y cerrar sesión de modo accesible y revocable para operar en una cuenta propia. RF-01.
2. Como administrador, quiero crear, desactivar, cambiar rol y recuperar accesos para proteger cuentas operativas. RF-02, RF-10.
3. Como empleado, quiero distinguir modelo de unidades físicas y consultar piezas por SKU y talla, sin perder el historial. RF-03.
4. Como empleado, quiero consultar disponibilidad en fechas exactas y estado físico para ofrecer alternativas. RF-04.
5. Como empleado, quiero cotizar, confirmar reserva, registrar anticipo, crear alquiler directo y entregar piezas sin duplicar cobros o reservas. RF-05, RF-09, RF-12, RF-13.
6. Como empleado, quiero prorrogar, reasignar cuando una reserva resulte afectada y cancelar antes del retiro preservando el registro. RF-05.
7. Como empleado, quiero recibir e inspeccionar todo el ticket, registrar faltantes y daños, liquidar una única vez y dejar cada unidad en su estado físico correcto. RF-06.
8. Como administrador, quiero versionar tarifas, revisar excepciones y compensar movimientos sin alterar historia. RF-09, RF-12, RF-13.
9. Como administrador, quiero ver indicadores de alquileres, mora, mantenimiento, ingresos y tasa de incidencias. RF-07.
10. Como administrador, quiero consultar auditoría mínima y filtrar sin exponer secretos. RF-08.
11. Como usuario interno, quiero usar navegador o APK, conservar experiencia accesible a 320 px y recibir aviso al perder conectividad, sin mutar datos offline. RF-11, RACC-01–07.
12. Como estudiante, quiero demostrar autorización, concurrencia, controles de infraestructura, restauración, trazabilidad y calidad sin costo ni herramientas Android en PC. RS-01–16, RCAL-01–05, RDS-01–08, RNF-01–04.

## Decisiones de implementación
Ver ADR 0001–0005, contrato OpenAPI, esquema PostgreSQL y STRIDE. Un contexto de negocio con módulo de sesiones, catálogo/agenda, alquiler, devolución/liquidación y auditoría. API es contrato autoritativo y PostgreSQL impone restricciones transaccionales. No introducir abstracciones especulativas ni duplicar reglas de cálculo en clientes. No convertir cotización en reserva sin reconfirmar disponibilidad. No declarar cumplimiento de estándares hasta verificar.

## Decisiones de prueba
Interfaces de prueba acordadas por SRS: SQL real desechable (permisos, rangos y concurrencia), API HTTP (RBAC y comportamiento observable), journeys completos web/APK (incluyendo teclado, lector de pantalla, pérdida de internet). Pruebas por positivos, negativos, frontera, concurrencia y fallos. T01–T12 y STRIDE por flujo, evidencia reproducible y estados pasado/fallado/no ejecutado/bloqueado. Cada ticket vertical vincula requisito a criterio observable y prueba. No usar mocks para certificar transacciones.

## Fuera de alcance
Datos reales, cuentas de clientes en app, cobros en línea, pasarela, tarjetas, facturación fiscal, SaaS multi-local, fotografías y evidencia de daño (condicional futura), firma release sin custodia, despliegue público no autorizado, escaneo de hosts de terceros.

## Entrega
Desarrollar fases en secuencia, con revisión del propietario antes de publicación, integración y despliegue. Draft para GitHub Issues, no issue publicado. Revisar con el estudiante en defensa académica.
