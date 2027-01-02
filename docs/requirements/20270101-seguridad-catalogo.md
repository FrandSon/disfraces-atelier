# Cambio controlado: seguridad de cuenta y catálogo visual

Fecha: 2027-01-01. Base: `eadf8f6`, SRS 3.2 y alcance interno.
Origen: solicitud de ampliación del propietario. No se elimina ningún RF/RS histórico ni se incorpora un tercer rol. El cliente continúa siendo registro interno.

## Contrato de aceptación

| ID | Requisito y criterio observable | Riesgo | Verificación |
|---|---|---|---|
| SEC-A01 | TOTP (RFC 6238, 30 s, seis cifras) interoperable con Aegis; alta mediante QR local y texto manual; contraseña actual y prueba del código antes de activar. | Alto | API/SQL, navegador QR/manual, código de prueba RFC |
| SEC-A02 | Con MFA activo no hay identidad, cookie de sesión ni bearer antes de completar el desafío breve, ligado a cuenta/transporte y a preautenticación web. Solicitud inválida o expiración no otorga acceso. | Alto | HTTP web/nativo, CSRF, caducidad, carrera/replay, GET privado 401 |
| SEC-A03 | Secretos cifrados con clave dedicada fuera de DB; recuperación offline con códigos aleatorios de un uso, hash/HMAC y consumo atómico, nunca Telegram. | Alto | ACL/SQL, replay concurrente, fallo de clave, no filtración |
| SEC-A04 | Cambiar/desactivar/regenerar factor y acciones críticas con contraseña y factor vigente donde corresponda; revocación de sesiones anteriores y pruebas de recuperación; reset de contraseña no desactiva MFA. | Alto | API de roles, revocación, reset, navegador |
| SEC-A05 | Personal existente no queda bloqueado por instalar código o migrar. Administradores: política obligatoria preparada pero no activada hasta que todos tengan factor y recuperación comprobados; empleados opt-in. No ampliar roles. | Alto | instalación 0005→0007, cuenta existente, prueba de política y reversibilidad de flag |
| SEC-A06 | Telegram opt-in exclusivamente backend; cuenta autenticada con prueba fresca inicia vinculación de un uso, chat privado confirma posesión y el mismo contexto autenticado confirma explícitamente. Rechaza webhook no autenticado y prueba ajena/expirada. | Alto | HTTP, SQL, mock de contrato y, después de configuración, Telegram real |
| SEC-A07 | Preferencias explícitas para inicio de sesión completado, acceso sospechoso repetido, cambio/solicitud de reset y MFA on/off. Sólo evento mínimo y momento; sin credenciales, PII de negocio ni códigos de acceso. Desvinculación y revocación bloquean futuros avisos. | Alto | outbox, límite/dedupe, HTTP, retries y fallos |
| SEC-A08 | Token/API key de Telegram sólo secretos del hosting; verificación de webhook, sin rutas/URL de destino elegidas por cliente, sin fallar login por remoto caído; reintento finito y métricas sin secreto. Ningún mecanismo de recuperación vía bot. | Alto | fallo de transporte mock, timeout, redirección, secret scanning |
| UX-P01 | Catálogo visual máximo cinco modelos visibles por página en móvil y seis en escritorio (desde 64 rem, tres columnas por dos filas, salvo última página incompleta), controles de anterior/siguiente y números con selección semántica. Sin flecha flotante arriba únicamente en catálogo; resto de vistas conserva comportamiento. | Medio | DOM, navegador 320/390/1280, tecla/puntero |
| UX-P02 | Paginación mantiene búsqueda/filtros, restituye página al volver de detalle y conserva modelo de origen al cruzar de breakpoint, cambia al inicio con desplazamiento suave y respeta movimiento reducido; gestos de foto permanecen. | Medio | E2E navegación, historial, touch, reducido |
| Q-A01 | Revisión independiente estándar/especificación, CI gratuito, regresión 2 roles, API/ACL/DDL, accesibilidad WCAG 2.2 AA como objetivo sin certificación; no APK ni merge a main. La integración de PR #2 a foundation requiere autorización y evidencia. | Alto | gate CI, revisión, informe de evidencias |

Seams aprobados por el objetivo y establecidos en el repositorio: contratos HTTP y SQL real (autorización/replay), interfaz DOM accesible y navegador real (gestos/paginación), frontera HTTPS Telegram sustituida por adaptador de prueba según API oficial (entrega real pendiente de token). Pruebas red→green por flujo; preservar pruebas históricas. No ejecutar cambios en Neon/Render de RC3. La transición de esquema del piloto de rediseño requiere respaldo privado/restauración, permisos temporales, validación de cuotas y autorización específica antes de tocar base remota; el código y CI pueden avanzar mientras tanto.

## Referencias primarias
- [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238.html), [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html): ventana, secreto único, no reutilización, rate limiting y recuperación.
- [Telegram Bot API](https://core.telegram.org/bots/api), [Bot Features](https://core.telegram.org/bots/features): HTTPS, webhook, secret_token, chat privado/enlace profundo.
- [GOV.UK Pagination](https://design-system.service.gov.uk/components/pagination/): controles bajo resultados, filtros aplicados al listado y retorno a página inicial.
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): 2.1.1, 2.4.3/7/11, 2.5.7/8, 3.3.1/2/8, 4.1.2/3.
- ASVS 5.0, ISO 9001 y ISO/IEC 25010:2023 según la política del proyecto; no es auditoría certificadora.
