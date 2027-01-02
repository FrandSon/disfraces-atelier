# Frontend mínimo Atelier

Health diagnóstico, no aplicación de negocio. UI semántica mobile-first y estilos derivados Fase 3. Web consulta GET /api/v1/health en mismo origen; Vite desarrollo reenvía /api a localhost:8000. APK Capacitor usa HTTPS configurado con VITE_ATELIER_API_ORIGIN (origen público aprobado), nunca con credenciales o server.url; si falta, informa no configurado.
- npm ci; npm test; npm run lint; npm run build
- npx cap sync android
- No instalar Android Studio local. Consultar docs/build/android.md.

Prueba red (antes de crear App): fallo esperado por módulo ausente. Verde: 3 casos del estado de UI (respuesta correcta, 503, payload inesperado), mocks solamente en seam de fetch; no evidencia de red real. npm audit: 0 vulnerabilidades reportadas en snapshot actual. El paquete eslint 9.39.5 emite deprecation fin de soporte; seleccionado por compatibilidad actual de jsx-a11y. En próxima actualización resolver a versión soportada con plugin compatible y regresión; riesgo de mantenimiento, no sustituir SAST/SCA.
