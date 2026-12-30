# Atelier
Aplicación universitaria de gestión de alquileres de disfraces: web HTTPS instalable (PWA compatible) y APK Android independiente mediante React + Capacitor, API FastAPI y PostgreSQL.

**Estado:** candidato técnico `0.8.0-rc.2`, aún en desarrollo/verificación y PR de revisión. F2/F3 diseño verificado; F4 build y contenedores comprobados en CI; F5 backend y F6 UI integrada con PostgreSQL; F7 auditoría CAPA y F8 ensayo local de recuperación. Quedan pendientes gates finales, APK físico/descarga y piloto HTTPS autorizado. No se declara versión estable, conformidad integral ISO/WCAG/OWASP ni despliegue. Presupuesto $0 y datos ficticios.

- [SRS 3.2](docs/requirements/Atelier_SRS_3.2.md), [glosario](GLOSSARY.md), [arquitectura](docs/architecture/overview.md), [ADR](docs/adr/)
- [STRIDE](docs/security/stride.md), [modelo PostgreSQL y permisos](docs/db/model.md), [SQL](sql/), [contrato OpenAPI](docs/api/openapi.yaml)
- [Wireframes](docs/design/wireframes.html), [fundación F4](docs/build/verification.md), [backend](docs/build/backend-phase5.md), [frontend](docs/build/frontend-phase6.md)
- [Matriz de trazabilidad](docs/traceability.md), [auditoría F7](docs/quality/phase7-audit.md), [WCAG](docs/quality/wcag-plan.md), [recuperación](docs/db/recovery.md)
- [Piloto controlado](docs/build/promotion-runbook.md), [defensa académica](docs/architecture/defense-candidate.md), [continuidad técnica](HANDOFF.md)

## Demo y desarrollo
Se requiere Docker Compose local (o entorno equivalente PostgreSQL real + Python y Node en laboratorio), no Android Studio. Consultar [guía local](docs/build/local.md) y [migraciones/CLI](docs/db/migrations.md). Copiar `.env.example` a `.env` privado, sustituir marcadores por valores sintéticos exclusivos del laboratorio; nunca guardar secretos reales en Git. No ejecutar pruebas SQL destructivas fuera de una base desechable. Para Android, [guía de CI](docs/build/android.md) y [transporte nativo](frontend/NATIVE_PWA.md).

La autorización para una rama técnica/PR no autoriza fusionar, desplegar, publicar release ni contratar servicios. El diagnóstico y las evidencias de laboratorio no prueban disponibilidad gratuita o seguridad integral de proveedores.
