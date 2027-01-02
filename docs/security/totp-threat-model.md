# STRIDE · Seguridad de cuenta (TOTP)
Base eadf8f6, 2027-01-01. Análisis previo a implementación. El sistema conserva
dos roles internos. No se crea actor cliente ni canal de recuperación externo.

## Flujo y fronteras
- Web: navegador → HTTPS mismo origen → cookie HttpOnly Secure y CSRF preauth
  de un solo uso → backend FastAPI. Android: puente nativo autorizado, HTTPS,
  credencial bearer opaca solamente en memoria. Un reto sin autenticar nunca
  es credencial API.
- Usuario autenticado + contraseña actual → secreto de alta único / URI
  otpauth → aplicación autenticadora independiente. El QR se construye localmente,
  sin red. Confirmación TOTP de seis dígitos en la misma sesión, TTL 10 minutos.
- Backend → PostgreSQL: secreto AES-256-GCM cifrado con clave de entorno
  independiente, nonce aleatorio y datos asociados de usuario. Reto opaco
  aleatorio (hash); estado y contador TOTP persistentes, bloqueo de fila y
  limitadores transaccionales. Códigos de recuperación de 128 bits, hashes
  ligados a cuenta, emisión única; nunca en auditoría. Reto 5 minutos,
  ligado a versión de usuario, transporte y nonce preauth (web).
- Activos: secreto TOTP, clave de cifrado, recuperación, contraseña, sesiones,
  integridad de revocaciones, rol, audit_logs. Actor malicioso anónimo, operador
  autenticado, sesión/contraseña robada, lector de volcado DB, proveedor
  comprometido. Clave y DB están en fronteras distintas; autenticador fuera
  de confianza del backend, no acepta su reloj como autoridad.

## Riesgos (P=probabilidad, I=impacto: 1–3)
| ID | STRIDE | Amenaza | P×I | Control y prueba prevista | Residual |
|---|---|---|---|---|---|
| MFA-S1 | S | Contraseña robada o reto interceptado | 3×3 | Reto impredecible, vence, no inicia sesión; segundo factor; transporte, nonce, versión válidos; login anónimo/dos pasos | Proxy phishing en tiempo real |
| MFA-S2 | S | Restablecimiento o reautenticación sólo con contraseña evita TOTP | 3×3 | reset y cambio/step-up exigen factor existente; MFA no deshabilitada por reset; pruebas de negativa | Recuperación presencial propietaria requiere procedimiento |
| MFA-T1 | T | Reutilizar código/race de dos conexiones | 3×3 | Fila usuario serializada, contador estrictamente creciente y hashes de recuperación de un uso, transacción de sesión | reloj servidor fuera de sincronía |
| MFA-T2 | T | Sustituir secreto cifrado/pendiente con otra cuenta | 2×3 | AAD ligado a usuario, confirmación ligada a sesión/versión, expiración, nueva semilla aleatoria | compromiso de runtime |
| MFA-R1 | R | Negar activación/desactivación o uso recuperación | 2×2 | Auditoría mínima en misma transacción, eventos enumerados y pruebas sin secretos | pérdida por indisponibilidad DB |
| MFA-I1 | I | Volcado DB, logs, CSP/QR externo o caché filtran secreto | 2×3 | AES-GCM, clave separada, hashes, no-store, URI local, sin datos crudos en audit/errores; respaldo clave independiente | compromiso de backend o dispositivo |
| MFA-D1 | D | Guess/lockout, retos masivos/fallos de reloj | 3×2 | límites existentes por IP/cuenta, fila reto acotada por cuenta/transporte, TTL; opt-in; controles de reloj | DoS dirigido; RC3 preservada |
| MFA-E1 | E | Sesión anterior a alta/enforcement, token step-up obsoleto | 2×3 | revocación otras sesiones y tokens step-up; comprobación de política en auth y lock principal | rollback de aplicación antigua prohibido tras alta |
| MFA-E2 | E | Admin/empleado desactiva sin autorizar o bypass por rol | 2×3 | contraseña+factor, política admin opt-in → enforcement explícito; sesiones sin alta restringidas; sólo cuenta propia | decisión administrativa de rollout |

## Criterios previos
MFA-01 autenticación en dos pasos, 6 dígitos RFC 6238 (HMAC-SHA1, 30s, ventana
±1), contador monotónico, recuperación 8×128 bits de un uso; nunca sesión tras
primer factor. MFA-02 alta confirmada en misma sesión y paso temporal nuevo,
contraseña actual, revocar otros accesos/reauth; baja y reemplazo de códigos
exigen ambos factores. MFA-03 límites persistentes y prueba de concurrencia,
falla cerrada si secreto no descifrable, no se degrada a password-only.
MFA-04 conservar cuentas existentes: por defecto opt-in; exigir administrador
sólo tras validar alta y recuperación y configurar APP_MFA_REQUIRE_ADMIN=1;
si no tiene alta, limitar acceso a alta/contraseña/salida. Nunca activar flag
sin APP_MFA_KEY válida. MFA-05 registro seguro y recuperación sin Telegram,
notificar cambios mediante evento sin credenciales. MFA-06 compatibilidad web
y contrato transporte Android; compilación física no autorizada aún.

Referencias: [RFC 6238 §5.2](https://www.rfc-editor.org/rfc/rfc6238.html);
[NIST SP 800-63B-4 Authenticators](https://pages.nist.gov/800-63-4/sp800-63b/authenticators/);
[OWASP MFA Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html).
Verificación parcial de controles ASVS 5.0 de MFA/autenticación, sesiones y
criptografía, no certificación; TOTP no es resistente a phishing.

## Evidencia de verificación local
Seams: API HTTP con ASGI y PostgreSQL 16.16 real, CLI propietaria local, ACL y
restricciones del motor, vector público RFC6238. RED: no existía configuración
MFA, falla de prueba de alta. Primer ensayo descubrió guarda de versión
(global a users) incompatible con contador/pendiente; se mantuvo incremento para
cambios de identidad y sólo se permitió actualización técnica específica,
contador no reversible. RED 2: acción de emergencia explícita ausente; GREEN.
En revisión, se reforzó CHECK de formato/cantidad de hashes y pruebas de
caducidad y marca de factor exigida por DB (legacy INSERT).

| Criterio | Evidencia | Estado local |
|---|---|---|
| MFA-01 | Web nonce/CSRF no reutilizado, Android 202 sin credencial, código repetido y dos conexiones simultáneas (un éxito, un rechazo real), recuperación de un uso | PASS |
| MFA-02 | Alta ligada a la sesión, alta errónea/caducada, invalida otras sesiones y step-up anterior, regeneración/baja requieren ambos factores | PASS |
| MFA-03 | Límite persistente 5 fallos incluso reemitiendo retos/cambiando origen, secreto AES-GCM/AAD, RFC6238 truncamiento, clave ausente/incorrecta, SQL legacy INSERT y contador retroceso rechazados | PASS |
| MFA-04 | Admin restringido tras flag y baja rechazada, empleado opcional, password recovery mantiene factor, CLI propietaria explícita exige confirmación y re-enrolamiento | PASS |
| MFA-05 | Evento seguro de recuperación y estado de hashes (sin crudos), endpoint reset exige factor, no canal Telegram de códigos | PASS |
| MFA-06 | Contrato web/native en backend; UX y APK físico no incluidos en esta prueba | PARCIAL |

12 pruebas MFA focales pasan; corrida completa del backend con DB principal y
clones CLI/demo desechables, seed ejecutada dos veces: **81 PASS**, sin
omisiones, una deprecación preexistente Starlette/httpx. Dependencias instaladas
PyOTP 2.12.5 y cryptography 51.0.1; `pip check` satisfactoria. CI, contrato
OpenAPI integrado, frontend y app web desplegada quedan pendientes de gate
por SHA; sin modificación de entorno remoto ni generación APK. El lector
de backup debe revalidar permisos para cualquier tabla nueva; clave de cifrado
se custodia fuera de sus dumps. Ver ADR 0008 para restauración y rollout.
