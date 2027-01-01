# Continuidad técnica de Atelier

## Estado de revisión · 31-12-2026 · rediseño, sin integración

La versión funcional RC3 sigue separada del rediseño. Rama de revisión independiente `work/atelier-redesign`; base `work/atelier-foundation`. Alcance aprobado: sólo administrador/empleado; cliente es registro interno. Se retiró Showroom y toda entrada al flujo comercial, sin romper la galería interna ni sus datos sintéticos. RD07/08 descartados en la propuesta 3.3 y la matriz, histórico preservado. No hay cambios de API, SQL, migraciones, Android Java, lockfile ni referencias Stitch. Véase [cierre de rediseño](docs/audits/cierre-redisenio.md).

- **Verificación local real:** TDD acceso anónimo red→green; 76/76 Vitest, lint/build; 58/58 pytest PostgreSQL 16.2, seed nuevo y repetido. Contrato 44/44, 53 requisitos históricos, 30 amenazas; 36 E2E PASS + 1 fallo de selector duplicado de vista oculta, 3 omisiones de plataforma; corregido el selector al artículo visible, retest 2/2. No se oculta el fallo original; los 37 casos ejecutables quedan cubiertos entre corridas, falta corrida CI exacta. JS gzip 121,15 kB, CSS 7,93 kB; escaneo del bundle sin rótulos comerciales o UUID completos. npm audit sin hallazgos; Gitleaks 21 commits anteriores sin fugas.
- **Diseño/accesibilidad:** 21 vistas × 9 anchos, 43 capturas y axe a dos anchos más menú, sin desbordamiento ni infracción notificadas en esas comprobaciones. Pendientes densidad de columnas de tickets, SKU prioritario y visibilidad de disponibilidad en ficha; no se declara conformidad WCAG, ISO ni OWASP. LCP inicial mediano local 180 ms normal y 4.088 ms red/CPU limitadas (3 contextos por perfil, recorrido autenticado, no métricas de campo); falta RNF-03 API p95 exacto, TalkBack/Android físico y AT escritorio, tiempos humanos y rendimiento físico del candidato.
- **CI:** verificar PR hacia foundation con seis gates de runners estándar públicos gratuitos, sin persistir artefactos de rediseño. Seed probado en dos bases aisladas añadido al gate backend. No merge, despliegue, migración, gasto ni cambio de main.
- **Siguiente:** esperar resultados de CI y corregir fallos reproducibles en la rama de rediseño, conservar evidencia, solicitar revisión/aceptación antes de integración y despliegue. La operación, los respaldos y la firma estable quedan fuera de este PR.

## Historial y documentos

- [Requisitos 3.2](docs/requirements/Atelier_SRS_3.2.md), [glosario](GLOSSARY.md), [trazabilidad](docs/traceability.md) y [ADR](docs/adr/).
- [Rediseño e historial de verificación](docs/REDESIGN_PROGRESS.md), [auditoría de cierre](docs/audits/cierre-redisenio.md).
- Evidencias anteriores se conservan en el historial técnico y el expediente privado. Los datos operativos de infraestructura y recuperación no forman parte de este documento público.

## Corrección del gate de contenedor

PR #2: primer CI pasó frontend, PostgreSQL y seguridad; el contenedor falló TS2307 porque el typecheck completo veía una prueba que importa una fixture sintética de backend, ausente en el stage frontend de Docker. Reproducido con una copia aislada de frontend. Se añadió tsconfig.build.json para compilar sólo código de aplicación en Docker; CI y npm run build mantienen typecheck de pruebas completo. Compilación aislada y completa PASS, Catalog.test 8/8, dist idéntico (diff -qr). Pendiente retest real del contenedor, Trivy y Compose; no se relajaron controles.

Primer CI del PR #2, SHA aaa80ec: backend PASS, seed doble, 58 pytest, restauración cifrada de 28 tablas, 37 E2E PASS / 3 omisiones en una única corrida, contrato y SCA PASS; frontend, SQL y seguridad PASS. Android compiló y verificó firma debug; emulador aún en curso al registrar este corte. Contenedor FAIL original preservado; no presentar resto como gate completo.

### CAPA prueba de arranque Android

Primer APK debug compiló, verificó firma, se instaló y MainActivity inició en emulador API35. El smoke falló porque buscaba el título histórico “Bienvenido a Atelier” que el rediseño sustituyó por “Iniciar sesión”. Se cambia el oráculo para exigir nodos de acceso actual (Iniciar sesión, Usuario, Comprobar conexión) y ausencia de entrada comercial. Se conserva la pulsación por bounds y comprobación de estado real de diagnóstico. YAML/bash válidos, fixtures XML local: texto viejo, incompleto y comercial rechazados; login correcto aceptado. Falta confirmar la jerarquía real de WebView y el diagnóstico en nuevo CI. No se atribuye el fallo a la aplicación sin prueba.

## Limpieza del árbol activo

Se archivaron, por solicitud del propietario, los 98 archivos originales de Stitch (hashes cotejados con el manifiesto original) y se eliminó exclusivamente `design-reference/` del árbol activo. El diseño implementado, los WebP de `frontend/public/coleccion`, tokens CSS, recursos de aplicación y auditorías se conservan. El histórico Git sigue recuperable; no se reescribe ni se elimina ninguna rama. El PR #2 permanece borrador; el candidato anterior `c7ab360` superó los seis gates y el laboratorio RNF-03 (p95 190/312 ms, cero fallos), y se revalida CI tras la limpieza.

## Piloto independiente de prueba (sin promoción)

El propietario autorizó un piloto sintético separado si cabe en cuotas gratuitas. Se preserva RC3 y se utiliza una base nueva, nombre `atelier_redesign_test`, con roles migraciones y app_runtime independientes. Inicializador de un uso con allowlist de host, SSL verify-full, identidad, ACL y base vacía (rechaza RC3 y datos existentes), Alembic 0001–0005 y semilla sintética de los dos roles; cuentas pendientes de activación. Ejecución manual restringida solamente a `work/atelier-redesign`, entorno separado; retirar secretos efímeros y revocar LOGIN de migraciones al terminar. El APK de pruebas usa identificador `com.atelier.academic.redesign`, origen HTTPS del nuevo piloto y nombre visible Atelier Pruebas para no desinstalar ni actualizar RC3; requiere compilación y prueba real. Sin publicación de credenciales, merge ni cambios del piloto estable. Pruebas de guarda de URI: 9/9 (un caso de URI malformada inicialmente detectó ValueError; captura explícita corregida y retest). YAML/bash verificados; CI y ejecución real pendientes.

GitHub no ofrece disparo manual de archivos de workflow ausentes en main. Se añade alternativa de un solo push en `work/atelier-redesign`, condicionada a SHA exacto y bandera explícita de CI, entorno restringido y destino aislado. En toda otra revisión se omiten las ejecuciones remotas especiales. Retirar bandera y SHA tras cada ejecución.

## Inicialización de piloto de rediseño verificada

SHA `7c43e1e`, GitHub Actions 53071778604: sólo job de rediseño SUCCESS, job RC3 omitido; Alembic 0001–0005, TLS/ACL, 2 perfiles, 12 modelos, 29 unidades, 5 tickets y cuentas pendientes de activación; rol migraciones revocado y copia temporal de runtime invalidada por rotación. El nuevo servicio gratuito respondió HTTP 200 a health HTTPS; no se cambió la versión estable. CI 53071783147 y Android 53071783162 SUCCESS en el PR. Se deshabilita disparo push de inicialización después de ejecución única. Se prepara APK de prueba independiente con almacenamiento temporal acotado, sin pago; pendiente prueba física y autorización de integración.

## Refinamiento UX posterior a pruebas manuales
Se registran UX-R01–R10 en [matriz y auditoría de interacción](docs/audits/refinamiento-ux.md). Se conserva SRS interno, identidad visual y reglas de negocio; nueva navegación al catálogo, paneles contextuales, protección de borradores, carrusel manual y controles compactos. Red inicial en test del catálogo; verificación Vitest, lint y build local iniciales aprobados. Chromium local no disponible (binario faltante y descarga 403), PostgreSQL ausente; pendientes CI exacto, evidencia visual y aceptación de la nueva versión. PR #2 en borrador, sin integrar ni promover el piloto.


Primer CI de refinamiento db12280: frontend, seguridad, SQL, contenedor y Android PASS; backend 38 E2E PASS / 3 omisiones / 7 FAIL tardíos en acceso. Los 4 casos UX nuevos móvil aprobaron. Se mantiene el limitador de pre-sesión (40 intentos/10min), se separan instancias desechables por proyecto de navegador, se añade prueba PostgreSQL real del límite y se revalida la suite íntegra. Ver CAPA en el informe de refinamiento; falta confirmar nueva corrida.


CAPA e327035 verificada: 68 pytest, 80 Vitest, 45 E2E / 3 omisiones, 0 preauth 429 en ambas instancias y seis gates CI/Android aprobados. Evidencia visual sintética acotada. Ajuste visual final localizado por captura móvil (X junto al encabezado, selector 2×2 en ancho reducido); nueva verificación exacta de estilo antes de entregar.

SHA 4ed52c9: los seis gates exactos (CI 53082866921 / Android 53082866821) aprobaron 68 pytest, 80 Vitest, 45 E2E / 3 omisiones; capturas inspeccionadas. Revisión independiente final: P2 residual de pérdida de borrador tras 409 reproducido y corregido en nueva revisión con 81 Vitest y build locales PASS; CI exacta pendiente. Sin nueva promoción a piloto ni APK conectado. Pendiente confirmación de configuración de compilación y autorización de piloto independiente.

## Auditoría integral y refinamiento final de diseño

Se conserva la base `9b5e76a`, el alcance interno (sólo administrador/empleado), SRS 3.2, API, autenticación, reglas financieras y SQL. Véase [auditoría integral](docs/audits/refinamiento-integral.md) y [DESIGN.md](DESIGN.md). Refina la densidad, títulos, carruseles (controles fuera de las fotos, puntos y anuncio), contacto modal compacto, cifras escaneables, iconos y formularios protegidos. Colección sintética: 16 nuevas vistas generadas, 14 detalles derivados, 15 imágenes históricas = 45 vistas/90 WebP, para 14 modelos; icono y manifest PWA/Android. La seed ampliada **local** es optativa, repetible y requiere base desechable vacía: 9 clientes,14 modelos,35 unidades,9 tickets,5 devoluciones,3 liquidaciones y tipos de incidencia missing/repair/cleaning. No cambiar base remota existente.

Verificación local: 69 pytest PostgreSQL 16.16, 83 Vitest, lint/typecheck/build, contrato 44/44 rutas, 893 referencias y 53 IDs + 30 amenazas; 24 vistas × cuatro anchos (96 vistas por variante), sin errores de página, desbordamiento, imágenes ni hallazgos axe en los anchos auditados 320/1280. Comparación del primer contenido: foto visible desde y316 vs 475 px en 320 y y324 vs 433 px en escritorio. Se corrigió un fallo de Tab en el contacto y se añadió prueba de registro no fotografiado. E2E 45 PASS/3 omisiones, cero preauth 429, verificación local; dos microajustes visuales finales (stroke de marca y rótulo de correo móvil) retest: 9 E2E focalizadas PASS/1 omisión y nueva auditoría 96 vistas sin errores, desbordamiento ni hallazgos axe en 320/1280. CI remota y Android aún no verificados para este candidato. No se declara conformidad completa WCAG/ISO/OWASP ni aceptación física. RC3, main, foundation y datos del piloto no se alteran; PR #2 permanece borrador hasta aceptación/integración explícita.
