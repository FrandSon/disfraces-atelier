# Registro de cambios — Atelier

## Sin publicar · desarrollo
- F2: especificación trazable, STRIDE, OpenAPI 3.1, modelo PostgreSQL y separación propietario/runtime; ensayos SQL y contrato.
- F3: wireframes de siete vistas, comprobaciones de contraste, teclado y layout responsive.
- F4: fundación FastAPI/React/Capacitor, pruebas PostgreSQL, E2E accesible, workflows reproducibles, corrección de base runtime por CAPA. CI #2: todos los jobs pasaron, incluida compilación debug y verificación de firma v2. Artefacto no descargable hasta verificar cuota; instalación física pendiente.
- F5 en desarrollo: migraciones, seguridad de API y flujos de negocio; no se declara listo hasta cerrar criterios y pruebas. No hay release ni despliegue.
- F6: interfaz real híbrida, autenticación web, offline/PWA, puente Android restringido y pantalla por rol. 26 pruebas de interfaz y 10 pruebas E2E reales localmente. Android bridge pendiente de CI y dispositivo; sin release.
- F7 CAPA: límites de autenticación y auditoría anónima, limpieza restringida SQL, expiración local, protección de restauración, sincronización CSRF, generación de sesión Android, reflujo y etiquetas accesibles, revisión de lectura y cobro por unidad/tipo. Ver informe y regresiones reales; gate Android actualizado pendiente.

- 0.8.0-rc.2 (candidato debug, no release): CAPA carrera de verificación de sesión durante ocultación, regresión reproducida y corregida. Incremento versionCode 4 para distinguir binario de diagnóstico anterior.

- 0.8.0-rc.3 (candidato técnico, versionCode 5): CAPA de devoluciones, conflictos, errores por campo, autenticación, idempotencia y bitácora; migración aditiva 0005. Reutiliza la marca PWA en recursos Android y tokens semánticos. Evidencia y pendientes en docs/quality/ux-rc3.md; no release, merge ni actualización del piloto.
