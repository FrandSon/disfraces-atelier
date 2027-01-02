# Rol propietario separado, runtime limitado y bitácora de solo anexado
**Estado:** decisión de diseño.

migraciones es propietario de objetos de Atelier y solo se usa para migraciones autorizadas; app_runtime no hereda ese rol ni tiene CREATE, DROP, ALTER o GRANT sobre objetos. Revocar privilegios de PUBLIC pertinentes. Conceder tablas explícitas según operación; INSERT a audit_logs y SELECT únicamente de audit_summary sin campos sensibles. RBAC de aplicación (administrador/empleado) es distinto del rol SQL. El servidor valida ambos niveles. No afirmar inmutabilidad frente al propietario/operador de base; proteger respaldo y gestionar riesgos.

## Alternativas
- Un solo rol propietario para app: una vulnerabilidad amplifica impacto a manipulación DDL y bitácora.
- Dos cuentas web con credenciales SQL distintas por rol: expone complejidad de pools y no reemplaza autorización de objetos.
- Log únicamente en stdout: evidencia se pierde por rotación/suspensión.
- Trigger para ver toda la PII: descartar; almacenar detalles permitidos y correlación.

## Consecuencias
Pruebas SQL positivas y negativas sobre base desechable; no usar Neon. Auditar intentos denegados sin revelar datos, contraseñas ni tokens. Política de retención y restauración requiere validación operativa. Seguridad frente al propietario SQL es un riesgo residual, no garantía.
