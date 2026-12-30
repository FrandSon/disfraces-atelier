# Mejora incremental de UX y seguridad operativa · RC posterior a 0.8.0-rc.2

## Problema
El candidato RC2 cumple recorridos sintéticos y aceptación física reportada, pero la auditoría experta y laboratorio de navegador demostraron riesgos de interacción en recepción/liquidación, fechas, error de reautenticación y formularios; la bitácora ofrece cobertura parcial de observabilidad ante límites defensivos. Un diseño completamente nuevo no es necesario.

## Solución
Mantener Niebla de marfil, React/Capacitor, API, PostgreSQL y separación de seguridad. Entregar mejoras verticales, primero P1: impedir entrada ambigua y disposición involuntaria; facilitar recuperación de conflicto y conservar contexto; mensajes exactos; prueba errónea sin pérdida de sesión válida; señales agregadas durables con cardinalidad y acceso estrictamente acotados. Después compartir primitivas y mejorar consistencia/estado. Todo sin costo, sin publicar datos ni credenciales, sin merge/main/deploy.

## Historias y criterios
1. Como empleado, quiero borrar una cantidad sin confirmar cero, para evitar un faltante accidental.
2. Como empleado, quiero revisar cada faltante y decidir explícitamente si una pieza dañada o manchada requiere incidencia, para no cobrar o devolver al stock indebidamente.
3. Como operador, quiero elegir deliberadamente la disposición final de cada unidad, con su inspección y motivo, antes de liquidar.
4. Como operador, quiero distinguir los campos concretos que el servidor rechaza y corregirlos sin perder lo válido.
5. Como operador, quiero recibir alternativas compatibles ante conflicto de disponibilidad y volver a cotizar sin perder fechas/cliente/recibo/piezas no afectadas, para evitar una reserva incorrecta.
6. Como operador, quiero iniciar un ticket con rango fecha y SKU seleccionados desde inventario, y decidir si descarto un borrador previo.
7. Como usuario con sesión vigente, quiero que una prueba de contraseña incorrecta no expulse mi flujo ni autorice una mutación, y que una sesión inválida siempre bloquee acceso.
8. Como administrador, quiero señales de solicitudes bloqueadas y eventos suprimidos en intervalos acotados, sin registrar credenciales, IP o cuentas crudas, para distinguir visibilidad de detalle de agregación.
9. Como usuario, quiero mostrar/ocultar clave sin enviar ni perder foco, reglas públicas de creación y recuperación visibles, mensajes uniformes con acciones seguras.
10. Como administrador, quiero encontrar eventos por tipo comprensible, ver el intervalo aplicado y diferenciar UUID técnico de identidad autorizada.
11. Como administrador, quiero que las acciones prohibidas sobre mi cuenta no parezcan disponibles y no reaparezcan códigos temporales tras ocultar un módulo.
12. Como operador, quiero controles offline claros, confirmación vinculada a la selección actual y búsqueda/formatos coherentes, y comprobar servidor en arranque frío sin repetir mutaciones.
13. Como estudiante, quiero una interfaz y componentes coherentes en escritorio/móvil a partir de tokens y estados compartidos, con evidencia reproducible de funcionamiento y accesibilidad.
14. Como responsable de calidad, quiero preservar T01–T12, rastros y fallos reales, diferenciar aceptación de código, CI, navegador y dispositivo, y documentar las decisiones.

## Decisiones de implementación
- Mantener cálculo decimal e idempotencia exclusivamente en servidor; la interfaz previene errores pero no reemplaza las restricciones.
- Campo transitorio vacío distinto de cero; revisión de faltante, incidencia y estado explícitos. No cobrar incidencia automáticamente ni crear regla de severidad no aprobada.
- Tokens/estilos semánticos como CSS variables de la paleta aprobada; compartir campo, avisos y contexto, no duplicar bibliotecas. PasswordField oculta por defecto y admite paste/gestor; remask y purgas seguras.
- Distinguir error autenticado proof_failed (403) de sesión inválida (401); política de creación/recovery es 422 password_policy, credenciales de acceso inválidas permanecen genéricas, límites 429 intactos. Compatibilidad con versiones anteriores: no prometer cliente actualizado sobre backend piloto antiguo hasta gate de despliegue.
- Agregado de seguridad: revisión de esquema nueva separada del baseline inmutable, conjunto fijo de fechas/shards, proyección limitada, evento detallado append-only, no datos de origen/credenciales en aggregate. Mostrar cobertura y límites; no prometer exactitud de eventos que nunca pudieron llegar a almacenamiento o fallo de telemetría. No aumentar presupuesto de eventos ni probar ataques sobre el piloto.
- No añadir dependencias de pago, Storybook, cambios a permisos externos, MFA obligatorio u otra nueva regla del negocio sin decisión de alcance. No merge/main ni despliegue del nuevo candidato.

## Decisiones de pruebas y seams
Los límites aprobados por criterios de auditoría son los ya existentes: (1) React DOM/flujo real a través de interfaz de API para validación y recuperación, (2) HTTP FastAPI con PG real para sesión, bloqueo, autorización y contadores, (3) contrato SQL/ACL y migración, (4) bridge JVM/native y E2E Chromium/CI. Fixtures sintéticos, sólo loopback para pruebas agresivas; asserts de resultados y no mocks internos. Ejecutar casos negativos, boundary y red→green; revisar código respecto de documentación y especificación. Reutilizar pruebas previas y no reproducir prueba de teléfono de RC2 como si aplicara a futuro APK.

## Fuera de alcance inmediato
Rediseño total, PWA/APK separados, MFA o cambio de perfiles/roles de negocio sin rúbrica, firma release definitiva, producción real, eliminación de bitácora, copias externas/datos reales y despliegue nuevo. Gate pendiente de revisión y autorización separado.
