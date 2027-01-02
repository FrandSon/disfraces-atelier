# Auditoría independiente final del rediseño · 31-12-2026

## Decisión de alcance

Base estable `work/atelier-foundation` 415a310; entrega de rediseño auditada 341ba26. La especificación 3.2 §§1–5 y el glosario definen dos perfiles internos. Cliente = entidad del alquiler, no usuario. RD07–08 son propuestas descartadas por el propietario; no se incorporan venta, pedido, carrito ni cuenta de comprador. No se alteran RF-03/04/05/06/07/08/09/10/11/12/13 ni 53 IDs históricos. Se conservan las 98 referencias originales y el expediente anterior como evidencia histórica, no aprobación del alcance.

**Resultado local de SP-01 (P1):** TDD en UI existente: nueva aserción sobre el acceso sin sesión falló porque existía Explorar catálogo; tras retirar la entrada, estado y componente, supera la prueba. Se retiraron dos pruebas obsoletas exclusivas de Showroom y se reemplazaron los dos recorridos de navegador por alcance negativo y flujo interno real. No se toca el catálogo visual, imágenes, galería ni asignación de unidad; la semilla de datos conserva bytes idénticos en backend/scripts/demo_collection.json. Guiones visual/performance ahora usan únicamente personal. La matriz de acceso y trazabilidad se actualizan. El shell PWA adquiere nuevo hash; activación borra cachés estáticas anteriores y nunca cachea API. La actualización en una instalación existente queda por probar, no se ha publicado una PWA de rediseño.

## Dos ejes de revisión

| ID | Eje | Hallazgo / evidencia | Estado |
|---|---|---|---|
| STD-01 | Estándares | DESIGN.md describía menú en flujo y foto por nombre. Ahora especifica diálogo lateral, foco y etiqueta sintética sin autoridad. | Corregido; no cambia comportamiento |
| STD-02 | Estándares | WCAG 1.3.1, 2.1.1, 2.4.3, 2.4.7, 3.3.2, 3.3.8, 4.1.3: formularios semánticos, foco, acceso, retorno y estados. Pruebas web/axe y teclado; no equivalen a cobertura integral. | Parcial; AT real y zoom/teclado físico pendientes |
| STD-03 | Estándares | Conservación de límites de confianza: 44 rutas, roles y CSRF/bearer sin cambio; PWA no cachea API, sin IDs completos de fixture en paquete. | Inspección y regresiones locales; CI y APK pendientes |
| STD-04 | Estándares | Rendimiento: retirar componente reduce JS gzip 123,63→121,15 kB (-2,48 kB), CSS 8,07→7,93 kB. El recorrido público histórico es incomparable con el nuevo autenticado. | Medición del bundle y recorrido sintético PASS (sin objetivo de LCP fijado); RNF-03, tiempos humanos y dispositivo requieren evidencia de la entrega |
| STD-05 | Estándares | Revisión de suministro: sin cambios de lockfiles, schema, migraciones, SQL ni Java respecto a 341ba26. Gitleaks 8.30.1 verificado por SHA-256, sobre los 21 commits de base a entrega sin hallazgos; npm audit sin vulnerabilidades notificadas. | Revisar commit nuevo, CI SCA/SAST/Trivy y APK; licencias comerciales de imágenes no acreditadas |
| SPEC-01 | Especificación | P1 escaparate público fuera del SRS eliminado, sólo perfiles internos; visual interno sigue ligado al modelo real, talla/fecha y unidad. | PASS local tras regresión específica |
| SPEC-02 | Especificación | Diferencias visuales respecto a Stitch: menú compacto, alta bajo demanda y resumen lateral mejorados; tickets desktop aún listas en dos líneas en vez de columnas; SKU rápido en móvil dentro de filtros; en ficha visual la galería grande deja la disponibilidad bajo el primer pliegue (390/1440 px). | P2 recuperable; no es bloqueo de alquiler; refinamiento futuro tras aceptación |
| SPEC-03 | Especificación | No inferir aceptación a partir de navegador: RC3 físico no es esta versión. | P2 pendiente real Android, AT escritorio y tiempos humanos RCAL-01 |

## Método y control de calidad

S-SDLC y DevSecOps, gestión de riesgo y cambios conforme a principios ISO 9001 y características ISO/IEC 25010:2023: adecuación funcional (SP-01), interacción/capacidad (SP-02), fiabilidad y seguridad (T01/T06/T08/T11; sesiones/roles/SQL), compatibilidad y mantenibilidad (React/Capacitor y API estable), eficiencia (bundle y futuras mediciones), flexibilidad y seguridad operacional (respaldo, firma y reversión). Aplicación de criterios WCAG 2.2 AA y OWASP ASVS/MASVS de las matrices existentes. Sin certificación ni conformidad integral. Alineación metodológica, no auditoría ISO oficial. Comparación visual experta previa: acceso, inventario, tickets, alta y menú con capturas de 341ba26 y Stitch. Inspección del nuevo render de acceso, tickets y ficha visual a 390/1440 px: identidad marfil/burdeos conservada, ficha/galería interna visible, sin llamada comercial. Sin comparación píxel a píxel. Determinar contraste/foco/gestos en dispositivo antes de aprobar entrega.

## Verificación local

- Node 24.24.0: lint, 76/76 Vitest en 11 archivos, TypeScript/Vite PASS. Diferencia de recuento de 78 a 76 = eliminación del módulo comercial, no reducción de pruebas de alquiler. TDD del acceso falló antes del cambio y pasó después.
- Python 3.12.16 y PostgreSQL 16.2 UTF-8 desechable: 58/58 pytest; una advertencia histórica Starlette TestClient. Semilla nueva y repetición sin duplicación, prueba de base ocupada y cliente adicional. Contrato 44/44, 111 esquemas, 893 refs, 466 ejemplos, 23 casos negativos; 53 requisitos históricos y 30 amenazas/pruebas.
- Bundle: sin rótulos ni componente de escaparate; 12 UUID de fixture completos ausentes, colección de semilla idéntica, fotos compartidas preservadas. No se exponen registros de negocio por estáticos; las imágenes sintéticas ilustrativas son recursos, no datos operativos.
- Chromium 158: prueba de acceso anónimo, recuperación, health y axe; recorrido autenticado modelo→fechas/talla→unidad→borrador probado a 320 y 1280. La primera ejecución del nuevo caso detectó selector de talla ambiguo entre una vista visible y otra oculta (fallo del test); acotado a artículo de disponibilidad y retest 2/2 verde. Corrida completa: 36 PASS, 1 FAIL de selector y 3 omisiones por proyecto; retest corregido 2 PASS (incluida la falla). Los 37 casos ejecutables se verificaron entre las corridas; todavía no se afirma una suite completa verde en un solo run. CI repetirá la suite sin modificar límites del servidor. Guion visual de personal: 21 estados × 9 anchos (189 verificaciones), más captura de menú, 43 capturas y axe en 390/1440 sin infracciones notificadas para las etiquetas evaluadas. Sin AT real.
- Rendimiento de navegador autenticado: seis contextos nuevos Chromium a 390 × 844 (3 normales, 3 con red lenta de 150 ms/200 kB/s y CPU ×4). Mediana LCP inicial 180 ms normal y 4.088 ms lenta; recursos iniciales codificados 528.188 bytes; desplazamiento acumulado mediano aprox. 0,00002 y 0,06677. Es laboratorio local, no INP/CLS de campo ni medición de tarea humana; no comparar con carrito retirado. RNF-03 API p95 de este candidato y RCAL-01 no medidos.
- CI: repo público; runners estándar ubuntu-24.04 gratuitos según [GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Se mantienen los análisis, se amplía gate de seed con dos bases aisladas y se impide subida persistente de SBOM en PR de rediseño. APK debug se compila/valida en runner, sin subir artefacto de rediseño, sin origen del piloto; no se modifica configuración de facturación, despliegue o migración. Verificar seis gates y logs del PR; no confundir código revisado con run verde.

## Próximos controles y defensa académica

1. ¿Por qué quitar el escaparate en lugar de implementar ventas? No está en SRS: aumenta superficie/autorización, reglas financieras y alcance de validación. Mantener un dominio coherente reduce riesgos.
2. ¿Por qué un cliente no es usuario? Cliente identifica el contrato de alquiler; sólo el personal tiene identidad y permisos. El servidor sigue verificando roles y objetos, no basta ocultar botones.
3. ¿Por qué pruebas verdes no bastan? Una prueba puede demostrar funcionalidad que viola el alcance; los criterios de aceptación derivan de requisitos, y la seguridad/accesibilidad requieren pruebas negativas, dispositivo/AT y revisión independiente.
4. ¿Cómo protege PWA? Shell estático versionado, sin caché API/PII; tras nueva activación se retira shell anterior. Validar actualización y logout en una instalación real.
5. ¿Qué diferencia hay entre revisión y entrega estable? PR y CI son evidencia del candidato. APK con firma custodial, retorno seguro, TalkBack, escritorio y tiempos humanos se prueban antes de autorización de despliegue. Main y piloto quedan intactos.

**Decisión:** corrección de alcance local verificada; encaminada a PR de revisión, no aprobación de integración, publicación de APK ni despliegue.

### CAPA contenedor · primer CI del PR #2

TS2307 al compilar el stage frontend aislado: prueba Catalog.test.tsx importa la fixture de backend. No es un fallo de runtime. Se reprodujo localmente sin backend; el nuevo tsconfig.build.json excluye únicamente tests del typecheck de producción del Dockerfile, manteniendo el typecheck normal completo, npm test y lint de CI. Compilación aislada y completa correcta, Catalog.test 8/8, ambos dist idénticos. Docker real, Trivy y Compose requieren nuevo gate.

Primer CI del PR #2, SHA aaa80ec: backend PASS, seed doble, 58 pytest, restauración cifrada de 28 tablas, 37 E2E PASS / 3 omisiones en una única corrida, contrato y SCA PASS; frontend, SQL y seguridad PASS. Android compiló y verificó firma debug; emulador aún en curso al registrar este corte. Contenedor FAIL original preservado; no presentar resto como gate completo.

### CAPA prueba de arranque Android

Primer APK debug compiló, verificó firma, se instaló y MainActivity inició en emulador API35. El smoke falló porque buscaba el título histórico “Bienvenido a Atelier” que el rediseño sustituyó por “Iniciar sesión”. Se cambia el oráculo para exigir nodos de acceso actual (Iniciar sesión, Usuario, Comprobar conexión) y ausencia de entrada comercial. Se conserva la pulsación por bounds y comprobación de estado real de diagnóstico. YAML/bash válidos, fixtures XML local: texto viejo, incompleto y comercial rechazados; login correcto aceptado. Falta confirmar la jerarquía real de WebView y el diagnóstico en nuevo CI. No se atribuye el fallo a la aplicación sin prueba.
