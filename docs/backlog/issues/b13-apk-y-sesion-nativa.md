# B13: Fase 6 · APK independiente y sesión móvil

**Qué construir:** Personal usa APK autónomo con mismo backend, credenciales seguras separadas y comportamiento offline accesible.

**Bloqueado por:** B04,B12.

**Trazabilidad:** RF-11,RS-04/12/16,RNF-04,T08/T09/T10/T12 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Capacitor empaqueta estáticos locales, transporte HTTPS separado, sin tokens web persistentes; Keystore solo si se persiste y se verifica.
- [ ] Manifest sin cleartext/backup, permisos mínimos, revisión puente; logout conectado revoca y offline purga sin retener credencial.
- [ ] APK debug compilado/firmado y validado en físico con TalkBack, teclado, rotación, modo avión y reserva compartida T12.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
