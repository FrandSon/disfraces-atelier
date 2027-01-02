# Defensa académica — fase 2

Esta entrega es arquitectura verificable, no una aplicación terminada. Los diagramas, contrato y SQL son evidencia de diseño; las pruebas SQL reales acreditan únicamente las restricciones y permisos ensayados. El producto aún necesita implementar y verificar API, UI, Android, CI y operación.

## 1. ¿Por qué no basta consultar antes de reservar?

Porque una lectura previa no bloquea de forma atómica una segunda solicitud. Si dos empleados de PC y Android consultan la misma unidad, ambos podrían verla libre. El límite autoritativo es PostgreSQL: rango [salida, devolución+1), exclusión GiST para asignaciones activas y bloqueo de la unidad por transacción. Una sola transacción confirma; la otra recibe conflicto 23P01, que el backend traducirá a HTTP 409 con alternativas y preservación del formulario. Un índice único parcial garantiza una única custodia activa, incluso si el rango de una renta vencida terminó. La agenda futura no es igual a posibilidad de entrega inmediata.

**Alternativa:** bloqueo global de tabla, descartado por serializar unidades independientes. Una consulta sin restricción no garantiza consistencia.
**Costo:** extensión btree_gist, coordinación de locks y pruebas reales.
**Demostración:** ejecutar sql/04_concurrency.sh en una instancia desechable (no Neon), inspeccionar códigos y resultado. No demostrar concurrencia con dos clics secuenciales o un mock.

## 2. ¿Por qué separar autenticación web y Android y los roles SQL?

El navegador envía cookies automáticamente, por lo cual requiere CSRF y origen estricto además de HttpOnly/Secure/SameSite. En Android, el puente nativo usa una credencial opaca en memoria y no mezcla cookies; la misma API valida usuario activo, rol, objeto y expiración. El APK todavía debe probar este supuesto en dispositivo. En la base de datos, migraciones posee el esquema; app_runtime solo opera los objetos permitidos y no pertenece al rol dueño. Si la aplicación falla o una consulta no es autorizada, la separación reduce el impacto: no puede alterar tablas ni borrar bitácora. El administrador web es un rol funcional, no un propietario SQL.

**Alternativa:** rol SQL propietario compartido y JWT de larga vida; más superficie y revocación difícil.
**Costo:** separación de credenciales y validación por solicitud.
**Demostración:** verificar pruebas positivas y negativas como app_runtime en 03_checks.sql, luego en API demostrar T06/T08/T10. Un propietario puede modificar logs: reconocer el riesgo residual. No afirmar seguridad total.

## 3. ¿Cómo se evita cobrar mal o duplicar pagos?

El precio es determinado en servidor a partir de tarifa versionada. 2 días incluidos por $15 y tercero $5 → $20; 30% por ticket = $6; garantía $30 no es ingreso; cobro al retirar $20 − $6 + $30 = $44. Los montos usan NUMERIC/Decimal y se representan como cadenas decimales en API. Se redondea anticipo una vez. Si faltan piezas por $35, retener máximo $30 y reportar $5 excedente; registrar garantía devuelta/restante, nunca editar pagos anteriores. La misma clave y cuerpo no ejecutan dos veces; distinta solicitud con esa clave devuelve 409. En devolución y liquidación la API debe operar atómicamente.

**Alternativa:** FLOAT, aplicar tarifa de hoy al contrato histórico o mutar filas de pago originales; pierde precisión y evidencia.
**Costo:** instantáneas, ledger compensatorio y almacenamiento de resultados idempotentes.
**Demostración:** los checks SQL verifican aritmética, referencias, restricciones, precios y límites. Después hay que probar T03–T05/T11 mediante HTTP y UI, incluyendo reintento tras cambio del recurso.

## ¿Cómo relacionarlo con normas?
ISO 9001 orienta proceso de calidad: trazabilidad, objetivos, evidencias y CAPA; no equivale a certificación del producto. ISO/IEC 25010:2023 permite objetivos medibles del software. STRIDE detecta amenazas; ASVS/MASVS especifican controles a verificar, no garantizan ausencia de vulnerabilidades. WCAG 2.2 AA requiere verificar personas y procesos completos en web y orientar componentes nativos con WCAG2ICT. Las pruebas automatizadas son evidencia parcial; la defensa debe distinguir diseño, implementación y resultado observado.
