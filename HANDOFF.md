# Continuidad técnica de Atelier

Fases 2–3: diseño y evidencia verificable de arquitectura, contrato y prototipos responsive. Fase 4: base local web/API comprobada; CI alojado y Android pendientes. Fases 5–8 no iniciadas.

- 53 requisitos trazados, 30 amenazas STRIDE, OpenAPI 3.1 con 44 operaciones y 109 esquemas; PostgreSQL desechable DB01–08 y concurrencia real.
- Siete wireframes y estados a 320/1280 px; contraste y controles verificados en maqueta.
- React/Vite/TypeScript/Capacitor: typecheck, lint, Vitest y build local. FastAPI y PostgreSQL: 11 pruebas backend; Playwright+axe, dos pruebas de health. No se afirma conformidad WCAG completa.
- Dockerfile, Compose, Gradle Wrapper, workflows por SHA y proyecto Android preparados; APK, Trivy e imagen Docker requieren ejecución real de CI. Ver docs/build/verification.md.

## Continuar
Ejecutar CI en runners estándar gratuitos; validar firma debug, checksum y commit del APK. Mantener artefactos pequeños y de retención mínima conforme a cuota disponible. Resolver fallos reproducibles por rama técnica sin adquirir servicios, modificar main ni desplegar. Tras gate F4 iniciar F5 según SRS, backlog y ADR. Actualizar evidencia y riesgos al cierre de fase. No registrar secretos ni datos personales.

## CI #2
PR #1 cabecera cd1e956; CI 52663657382 y Android 52663657334: 6/6 jobs success. Docker Compose real healthy, Trivy HIGH/CRITICAL exit 0 sin exclusión; Android BUILD SUCCESSFUL y apksigner v2. APK generado en runner, no descargable aún por gate presupuestario de almacenamiento; dispositivo físico pendiente según §7. No merge/despliegue. Continuar F5 backend independiente; mantener APK y pruebas en dispositivo como pendientes abiertos hasta evidencia real.

## Fase 5 — backend y suite local
44/44 operaciones registradas. Migraciones Alembic 0001→0003, roles separados y CLI inicial/recuperación, sesión/CSRF/RBAC, Argon2id y lista local parcial, catálogo/cliente/tarifas, reservas y estados, devoluciones, compensación, dashboard/auditoría. 37 pruebas integradas PASS PostgreSQL real, 1 warning de TestClient; 110 esquemas, ejemplos y negativos válidos. Reasignación corregida por migración 0003 (alias OLD), carrera last_seen corregida con reloj efectivo + GREATEST. CI remoto F5 pendiente. Motivos libres de cancelación/reasignación no persistidos, solo código auditado sin PII; no afirmar detalle histórico completo. No desplegar ni mergear.

## Fase 6 — integración local
Siete vistas conectadas realmente: acceso, catálogo/clientes, tickets, devolución/liquidación, administración/tarifas, personal, tablero/auditoría. React/TS/Vite/Tailwind; web CSRF y reauth, sin tokens/PII en storage, PWA caché estática. Puente Android Java: HTTPS/origen fijado, bearer/reauth solo memoria nativa, genérico HTTP/cookies desactivados. 26/26 Vitest, 4 JUnit política, 10/10 E2E Chromium + FastAPI + Postgres real a 320/1280: admin reauth/alta, empleado, alquiler directo, cargos/garantía, logout/offline, no API cache. npm audit 0. Ver docs/build/frontend-phase6.md. Pendiente CI nativo completo, APK físico y descarga por cuota; no afirmar WCAG completo. No merge/despliegue.
