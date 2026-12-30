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

## Fase 7 — auditoría y CAPA en curso
Revisión independiente especificación/estándares sobre F6: 10 CAPA seguridad, accesibilidad y reglas financieras documentadas en docs/quality/phase7-audit.md. 44 pruebas backend PG16.2 (0001→0004), 26 Vitest, lint/build, 12/12 E2E primera corrida, segunda 12 PASS/1 FAIL/1 skip (reflow desktop), reflow al 200%/espaciado pasó; corregida espera en prueba de reloj virtual; tercera corrida 15 PASS, 1 skip intencional, eventos de restauración/verificación incluidos; cuarta 17 PASS/1 skip con cambio de cuenta entre pestañas. 7 JUnit nativas aisladas. F6 CI intento 4: 5 jobs éxito, Android falló por OkHttp SDK37; corregido 5.4.0 compatible SDK36, falta nuevo gate. Rendimiento primera carga real 5 usuarios/1000 unidades/10 minutos: disponibilidad p95 313.539 ms PASS, emisión 589.187 ms FAIL, pool acotado 5, smoke 15/15 emisión p95 446.540 ms, retest 600s en curso. Respaldo cifrado real restaurado 26 tablas, permisos conservados, sesiones invalidadas y manipulación rechazada. Siguen abiertos APK descargable y físico, TalkBack, producción HTTPS, frío/RPO/RTO real. Puertas no declaradas completas antes de evidencia.

Candidato técnico 0.8.0-rc.1: 3.798 hashes bloqueados de corpus públicos documentados, cabecera de contexto web evita confusión por cuenta diferente entre pestañas (no credencial), HSTS reforzado, guardia de URL runtime. SBOM CycloneDX generado localmente para frontend (395 componentes) y backend (22); SHA256 bba88c449a478d3048b9900a548e410d1bc7cb3789118c2115a26a22c288b837 y 239b16cfd71bbaf4ae217d33c798d015340881dc13cfdbbbdc1b372c6d6d53d8. Matrices WCAG 55 A/AA, ASVS 253 L1+L2 y MASVS 24 controles parciales. Quedan brechas de seguridad operacional, MFA no exigida por SRS, AT física, release y piloto. Ver docs/build/promotion-runbook.md, docs/architecture/defense-candidate.md.
