# Continuidad técnica de Atelier

Fases 2–3: diseño y evidencia verificable de arquitectura, contrato y prototipos responsive. Fase 4: base local web/API comprobada; CI alojado y Android pendientes. Fases 5–8 no iniciadas.

- 53 requisitos trazados, 30 amenazas STRIDE, OpenAPI 3.1 con 44 operaciones y 109 esquemas; PostgreSQL desechable DB01–08 y concurrencia real.
- Siete wireframes y estados a 320/1280 px; contraste y controles verificados en maqueta.
- React/Vite/TypeScript/Capacitor: typecheck, lint, Vitest y build local. FastAPI y PostgreSQL: 11 pruebas backend; Playwright+axe, dos pruebas de health. No se afirma conformidad WCAG completa.
- Dockerfile, Compose, Gradle Wrapper, workflows por SHA y proyecto Android preparados; APK, Trivy e imagen Docker requieren ejecución real de CI. Ver docs/build/verification.md.

## Continuar
Ejecutar CI en runners estándar gratuitos; validar firma debug, checksum y commit del APK. Mantener artefactos pequeños y de retención mínima conforme a cuota disponible. Resolver fallos reproducibles por rama técnica sin adquirir servicios, modificar main ni desplegar. Tras gate F4 iniciar F5 según SRS, backlog y ADR. Actualizar evidencia y riesgos al cierre de fase. No registrar secretos ni datos personales.
