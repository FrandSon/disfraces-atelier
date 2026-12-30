# Sesiones opacas revocables con transportes separados
**Estado:** decisión provisional de diseño; prototipo físico Android obligatorio.

Atelier entrega web/PWA con mismo origen y APK Capacitor con recursos empaquetados. El servidor valida identidades activas y roles en cada solicitud, almacena exclusivamente digest de credencial aleatoria de alta entropía, rota al autenticar, revoca al cerrar sesión, cambiar rol o desactivar usuario, y vence por 30 min de inactividad o 8 h absolutos. Generar secretos con CSPRNG, nunca JWT autónomo. Un usuario puede tener sesiones independientes y cerrar cada una inmediatamente.

- Web: cookie __Host-atelier_session (Path=/, sin Domain, HttpOnly, Secure, SameSite=Strict), Origin/Referer exacto y token sincronizado X-CSRF-Token incluso en login mediante pre-sesión de 10 minutos en cookie HttpOnly firmada y token sincronizado ligado criptográficamente a ella; no se crea sesión autenticada hasta el login. La cookie previa y su token dejan de ser válidos al iniciar sesión. El cliente no conserva identidad en almacenamiento web persistente. Rotar sesión y token al iniciar. Respuestas privadas Cache-Control: no-store. Cierre conectado revoca inmediatamente; sin conexión se purga el estado local y se informa que la revocación remota no pudo confirmarse. No guardar tokens para reintentar; expiran por TTL servidor. Al reconectar exigir nueva autenticación, no restaurar datos privados.
- Android: API HTTPS mediante puente nativo mínimo; login dedicado, bearer opaco en memoria nativa, sin persistir en WebView ni exponer a JavaScript. No admitir cookie en transporte nativo ni credenciales dobles/ambiguas. Sin persistencia inicial; si una necesidad real obliga a persistir, revisar Android Keystore y MASVS antes de implementarlo. Rechazar tráfico claro, respaldo automático y orígenes arbitrarios. El puente solo permite API conocida, no navegación remota ni URLs arbitrarias.
- Las operaciones administrativas sensibles exigen reautenticación con credencial de corta vigencia, ligada a usuario/sesión y de un solo uso. El restablecimiento usa token opaco de un uso, expira, no se registra ni en URL.
- No confiar en que CORS autentica al APK ni habilitar CORS comodín. El navegador mismo origen usa cookies y CSRF; la autenticación de aplicación se decide en el servidor.

## Alternativas
- Cookie única también en WebView: descartada hasta prueba real por diferencias de cookies/origen y CSRF.
- JWT autocontenido: revocación inmediata obliga a introducir consulta de estado y complica rotación; se prefiere opaco con consulta al servidor.
- OAuth externo: no necesario para dos roles internos y añade dependencias.
- Persistencia móvil desde el principio: no justificada en una app interna; obliga a proteger secretos y administrar ciclo de vida.

## Consecuencias y aceptación
La seguridad queda concentrada en un module de sesiones con interface estrecha (crear, validar, revocar, reautenticar). Costo: consultar PostgreSQL en cada petición; medir rendimiento T08, T10, T12. Implementar prototipo de fase 4/6: login, revocación en servidor, red caída, regreso Atrás y TalkBack; verificar transporte en dispositivo. Diseño no prueba que Capacitor cumpla esta política. Ante fallo, revisar ADR antes de relajar la web.
