# Refinamiento del trazado SVG y navegación de seguridad · 2027-01-01
Base: ad1a13d4af9d93eb4294b8fcf61adf5471551e3e. Alcance: web híbrida, administración y empleado, sin cambio de RBAC, API, SQL, política MFA ni modelo de datos; APK pospuesto y PR #2 borrador. Se conserva identidad Atelier, modos de navegación y catálogo de cinco modelos.

| ID | Resultado verificable |
|---|---|
| UX5-01 | Dos recorridos decorativos suaves del contorno sin cambio de geometría, desaparición ni salto de ciclo; al terminar queda el icono completo. |
| UX5-02 | Reentrada hover en ratón real y acción táctil intencional; no trazos simultáneos ni movimiento continuo fuera de interacción; reduced motion y forced colors estáticos. Menú conserva su morph funcional y prioridad de estado. |
| UX5-03 | «Seguridad de la cuenta» como destino visible y nombre accesible de escritorio, empleado móvil y Más administrador; H1 homónimo y H2 «Cambiar contraseña» en acceso voluntario; no ampliar acceso obligatorio, preservar foco, lectura, cancelación, navegación y RBAC. |
| UX5-04 | Reflow de 320 a 1280px, objetivo táctil >=44px y texto visible incluido en nombre accesible. Correcciones verificadas por pruebas de regresión y navegador. |
| SEC5-01 | La configuración de TOTP/Telegram corresponde a variables de entorno del backend. No incluir valores en repo, capturas, mensajes ni logs; registro de webhook opt-in, exacto origen HTTPS, bot verificado, admin voluntario hasta prueba de recuperación. |

## Diagnóstico y justificación
La implementación previa aplicaba un segmento de trazo discontinuo directamente sobre la geometría original, desde un offset parcial a cero, y luego reiniciaba el offset al comienzo de la segunda iteración. Por eso el contorno podía perder píxeles abruptamente aun cuando la duración era consistente. Aumentar únicamente el tiempo prolongaría el defecto. Se exige conservar el contorno semántico y crear una capa exclusivamente decorativa con progresión periódica y limpieza controlada; animación cancelable, sin afectar áreas interactivas ni texto. El icono mantiene su geometría y visibilidad, incluyendo cuando el navegador reduce movimiento.

El nombre del destino describe toda la cuenta, no sólo una operación: cambio de contraseña, verificación en dos pasos y alertas. El flujo obligatorio de contraseña mantiene su título y su frontera protegida; la obligación MFA sigue separada. WCAG 2.2 AA: 1.3.1, 1.4.10, 1.4.11, 2.1.1, 2.4.7, 2.4.11, 2.5.3 y 2.5.8 pertinentes; reducción del movimiento es una preferencia adicional, no se declara certificación WCAG.

## Configuración separada
[Render Environment Variables and Secrets](https://render.com/docs/configure-environment-variables): los campos Environment Variables inyectan variables; los Secret Files son archivos y no equivalen a variables. La opción Save only conserva valores para el siguiente despliegue. El operador debe introducir las claves directamente en servicio autorizado; jamás transferir sus valores a código, chat o registros. No tocar la clave AEAD una vez inscritas cuentas.

[Telegram Bot Features: deep linking](https://core.telegram.org/bots/features#deep-linking): iniciar el chat desde el enlace temporal generado por Atelier, confirmar el código de vinculación de ocho dígitos dentro de la misma sesión. El identificador público del bot no autentica ni vincula por sí mismo; no se envían contraseñas ni códigos de recuperación. Verificar señal de registro del webhook y prueba de login después de vincular. Desactivar flag de registro después de verificarlo.

## Defensa académica
- ¿Por qué el trazo no modifica el SVG original? El significado y el contraste del control deben permanecer disponibles mientras la animación, que es decorativa, se reproduce y finaliza.
- ¿Por qué Seguridad de la cuenta en vez de Cambiar contraseña? Un nombre que representa el destino completo facilita descubrimiento y coincide con la etiqueta accesible, sin alterar las reglas de autorización.
- ¿Por qué no es suficiente guardar los secretos? La aplicación lee variables de entorno, no archivos arbitrarios, y el proceso en ejecución necesita un despliegue con los valores configurados.
- ¿Por qué no vincular por enlace ordinario? La prueba con nonce temporal, chat privado y código ligado a la sesión evita asociación no autorizada.

## Verificación integrada
- Trazado: [diagnóstico, cálculo de fase, contraste, referencias y evidencia de Chromium](svg-trazo-continuo-20270101.md). Recorrido de 860 ms ×2 (1720 ms total), contorno cerrado 0→−2 con periodo normalizado; abierto ida y vuelta. El icono base permanece intacto. El antisolapamiento agrupa interacciones rápidas y vuelve a reproducir después de terminar. Sin dependencias nuevas.
- Cuenta: Chromium 158 sobre build integrado con respuestas API sintéticas, roles administrador/empleado en 320×568,390×844,1280×900, cambio de contraseña obligatorio y MFA obligatorio: 8/8 PASS. Botón empleado en 320: 79×63 px, etiqueta 79×28; en desktop 215×44. Foco en H1, H2 y regiones nombradas, atajos y retorno comprobados; sin desbordamiento ni hallazgos Axe graves/críticos en recorridos examinados. Esto no certifica conformidad AA ni prueba entrega real de Telegram.
- Lint, 109 Vitest en 17 archivos, TypeScript y build integrado PASS. El gate CI de backend PostgreSQL y los E2E autenticados se ejecutarán sobre el commit exacto antes del despliegue web autorizado.
- Focales SVG del build combinado, Chromium real y backend sintético anónimo: 4 PASS/2 omisiones por plataforma, 26.8 s. Contorno abierto 99 frames, offset 0.128→−0.860→0.140; cerrado 101 frames −0.039→−1.996; geometría base estable. Gesto táctil cancelado/completado, reentrada, reduced y forced colors aprobados. El build combinado conserva los 8 recorridos de cuenta.
