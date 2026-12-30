# B04: Fases 5–6 · Acceso y cierre de sesión

**Qué construir:** Empleado y admin pueden iniciar, consultar sesión, cambiar contraseña y salir de manera segura, y un usuario revocado no accede.

**Bloqueado por:** B03.

**Trazabilidad:** RF-01, RS-01–05/07/10/13/14, RACC-04, T08 (IDs y criterios en [matriz](../../traceability.md); pruebas en [catálogo](../../quality/verification.md)).

**Estado:** borrador local; pendiente revisión para publicación; no implementado ni verificado.

## Aceptación

- [ ] Argon2id calibrado, política y bloqueo persistente, cookie web segura, token CSRF, rotación y caducidad; V01/V11/V12/V19.
- [ ] API fail-closed y errores uniformes; pruebas con cuenta inactiva y campos extra.
- [ ] UI login/gestor/pegado y logout; con red revoca, sin red purga local y advierte; APK específico B13.

Al cerrar: incluir commit, método/entorno de prueba, resultados reales, enlace al reporte, limitaciones, responsable, actualización de matriz y HANDOFF.
