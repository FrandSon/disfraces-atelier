# Monorepo híbrido, backend separado y entregas controladas
**Estado:** decisión confirmada por SRS; disponibilidad real de proveedores y cuotas pendiente.

React+TypeScript+Vite, PWA donde el navegador permite instalarla, APK Capacitor independiente, FastAPI y PostgreSQL, monorepo. Web y API mismo origen en producción, HTTPS; cliente Android consume API HTTPS. Módulos de dominio desacoplados por interfaces orientadas a casos de uso y adaptadores HTTP/SQL. Docker Compose con PostgreSQL interno, CI por GitHub Actions. Render+Neon objetivos provisionales gratuitos: sin VPC compartida, TLS con validación del servidor y credenciales segregadas. No prometer cuota, disponibilidad ni recuperación hasta comprobación. No instalar herramientas Android en el PC del estudiante; CI construye debug APK verificable con hash. Firma release bajo control del dueño.

## Alternativas
- PWA sola: no cumple APK académico independiente.
- React Native: compartir frontend web no es tan directo y añade costo.
- Servicios separados del mismo dominio: CORS, sesiones y operación aumentan complejidad; preferir mismo origen web.
- Despliegue automático tras merge: desactivado hasta autorización explícita. El merge revisado no concede permiso de despliegue por sí solo.

## Consecuencias
Priorizar un hilo funcional mínimo en fase 4 para demostrar build/debug y health antes de invertir en todo el producto; runner sin credenciales de producción en PR, acciones fijadas por SHA, permisos mínimos. Separar despliegue y respaldos protegidos. Verificar T09–T12; no declarar app o APK construido hasta ejecución y dispositivo.
