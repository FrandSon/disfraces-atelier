# Acta técnica de aceptación del piloto RC3 — Fase 8 (30-12-2026)

**Decisión actual:** GO para demostración funcional académica con datos sintéticos en el piloto ya autorizado; **NO-GO** para release estable 1.0.0, distribución real, merge o uso de datos reales. La aprobación funcional del propietario no sustituye los criterios operativos del SRS ni autoriza operaciones nuevas. No es certificación ISO, conformidad WCAG completa ni auditoría de seguridad completa.

## Identidad de candidato y evidencia

| Elemento | Evidencia comprobada |
|---|---|
| Código desplegado | cd807a080ce73d8e961a68edacd3dd594d747abc; Render deploy dep-dcqnq5pksfps739nr9h0, Live |
| Rama técnica | 3a7aabaf2ae6a7f504aed89b0a39337e3f078f61; PR #1 draft; main 911cb11caebe667d5008d23dfbfa5e98d72bab4c (refs consultadas 30-12) |
| APK debug | 4.987.258 bytes; SHA256 7787b0da385e6934a9f2c4bef36fa8cdea18ed4efc75ae514fd29246c2100dfa, cotejado localmente; CI firma v2, API35 MainActivity inicia; versionCode 5 |
| CI candidato | 52841619709 core 5/5 y 52841619708 Android PASS; contrato 44/44, 51 pytest PG y 70 Vitest, 23 Playwright / 3 skip |
| CI cierre | 52855607251 y 52855607268, 6/6 PASS tras retest; fallo intermitente de teclado (22 PASS/1 FAIL/3 skip en primera corrida; 23 PASS/3 skip segunda), no se ocultó; upload APK omitido |
| SBOM | CycloneDX frontend 1.5 (432 componentes del lock, incluidas variantes de plataforma) y backend 1.6 (22/22 pins exactos), generados con npm 11.21.3 y cyclonedx-bom 9.0.2; hashes de inputs/outputs, refs únicos e inspección de indicadores sensibles; ZIP privado 61.940 bytes. SBOM imágenes generados en CI pero no descargados. |
| Seguridad | Gitleaks, Semgrep, SCA, Trivy HIGH/CRITICAL sin excepciones y ZAP pasivo (61 PASS, 1 aviso informativo, 0 FAIL). Alcance local/CI; no pentest del proveedor |
| Rendimiento | RNF-03 local, 600 s, 5 usuarios, 1000 unidades: 600 consultas/600 cotizaciones/600 emisiones, cero errores; p95 disponibilidad 225,807 ms; emisión 361,272 ms |
| Reflujo y accesibilidad | 42 mediciones 320–1440, 6 axe scans sin violación; no sustituye prueba manual ni AT real |
| Pruebas físicas | **P por reporte del propietario** 17:54 Ecuador: todas las pruebas RC3 realizadas funcionaron bien. No se inspeccionó independientemente el dispositivo ni se registraron valores por caso. Hardware previamente identificado Galaxy A16, One UI 8.5 |
| DB/recuperación | Respaldo Neon privado cifrado en reposo por proveedor, restauración aislada; conteos 0004 coinciden, 0005 migrada transaccionalmente, ACL PASS y owner NOLOGIN/PASSWORD NULL. Ensayo age local 28 tablas PASS; no equivale a backup diario remoto |

## Gate F8: evidencias pendientes y orden

P = pass verificado; PR = pass por reporte humano; NE = no ejecutado; BL = bloqueado; PAR = parcial.

| Requisito/criterio | Estado | Próxima evidencia |
|---|---|---|
| T01–T06,T08,T10,T11 | P local/CI según matriz; PR piloto general | conservar casos y notas específicas; no atribuir evidencia remota individual ausente |
| T07 Android/TalkBack | PR (pruebas físicas del propietario); P laboratorio web teclado/reflujo/axe | conservar informe; prueba escritorio con lector y tiempos/errores específicos pendiente |
| T09 APK desde limpio | P | CI, binario/debug SHA verificado |
| T12 experiencia web/APK | PR global piloto, P conexión HTTPS/emulador | no inferir evidencia sincronización particular sin registro específico |
| RNF-03 en caliente | P laboratorio | no inferir latencia externa; medir arranque frío separado sin forzar suspensión |
| RCAL-01 media emisión ≤90 s | NE | muestra pequeña representativa, misma tarea y fixtures, inicio/fin, errores y abandono; no sustituir con p95 API |
| RDS-07/RNF-02 recuperación periódica | PAR | local age y snapshot restaurado; falta destino privado, rol de copia, cron y restore externo controlado; RPO/RTO real no acreditado |
| RNF-04 instalación y actualización firmada | PAR | instalación debug aceptada; continuidad firma anterior→posterior no demostrada |
| V36 operación | PAR | piloto limitado, cuota comprobada antes; eliminar los restos de los secretos/variables temporales requiere reautenticación; la credencial SQL ya fue revocada |
| ASVS/MASVS/WCAG | PAR | controles y evidencias individuales en matrices, hipótesis y brechas abiertas; no certificación |
| Liberación 1.0.0 | BL | reunión de evidencia, aceptación riesgos residuales, autorización explícita de publicación/merge/despliegue |

## Decisiones para completar los dos controles operativos

### Respaldo remoto diario (RDS-07)
**Autorizado; destino/rol preparados, cron y conexión aún no activados:** repositorio de operaciones **privado** separado del código público, sólo accesible al propietario, GitHub Free. Un workflow privado en su rama predeterminada realiza pg_dump de datos sintéticos por TLS verify-full, cifrado age antes de tocar disco con destinatario público, manifiesto de origen/fecha/revisión/hash y copia como artefacto privado verificable. Retención inicial 7 días, tamaño máximo 5 MiB por copia; hasta dos runs/día (redundancia para retraso cron), máximo 14 copias vigentes (~70 MiB), timeout pequeño, sin servicios de pago; confirmar capacidad real y límite de gasto antes de activar. No usar artifact público, no conservar clave privada age en runner, no utilizar el rol owner migraciones, no almacenar dump plano. Verificar ACL de un rol dedicado exclusivamente de lectura y sin membresías/elevación, incluyendo nueva tabla tras migración; fallar antes de upload si tamaño/identidad/destino/versión erróneos. La copia app contiene material sensible aun con datos ficticios. Los grants correspondientes y ensayo positivo/negativo deben ser verificados en base descartable primero; privilegios mínimos preservados al restaurar. El propietario conserva la clave privada de descifrado fuera de GitHub y runner. El acceso a los artefactos está limitado por repositorio y la identidad de ejecución revisada. Restauración mensual local de una copia obtenida del destino autenticado; medir RPO real respecto al instante simulado y RTO desde recuperación hasta verificación, no prometer SLA del plan Free. Que una ejecución cron se retrase no autoriza bajar seguridad ni comprar almacenamiento.

**Alternativas:** snapshot Neon incluido (ya probado, pero no externo/diario), almacenamiento local privado manual (independiente del proveedor, no automatizado si PC apagado), servicios de objetos gratuitos (algunos requieren tarjeta/cargo potencial; descartados si no hay garantía $0). GitHub cron corre en la rama predeterminada: repo privado separado permite operación sin merge a main de Atelier. Fuentes oficiales consultadas: [facturación Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [límites de cron](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows). Presupuesto / cuota compartida verificables en cuenta; $0 incluido no autoriza sobrepasar límites. La creación de destino privado/rol de lectura fue autorizada y realizada con $0; el receptor público bajo custodia del propietario y la conexión restringida siguen pendientes de validación.

### Firma estable Android
Una firma debug diferente no permite continuidad de actualizaciones; conservar la identidad de firma en custodia del propietario, fuera del repo/artefacto/secretos compartidos. Preparar workflow de release **deshabilitado por defecto**, secretos cifrados de entorno limitado, firma sólo al aprobar SHA, limpiar temporales; clave, contraseñas y backup de custodia por canal seguro, nunca chat/email. Validar con apksigner certificado y hash, instalación limpia y actualización de dos builds con mismo applicationId/certificado y versionCode creciente, probar datos y login de piloto. La versión debug existente puede requerir reinstalación para primer APK firmado estable, no borrar datos reales. No Play Store, publicación, merge ni nuevo despliegue sin autorización. Fuente: [firma de aplicación Android](https://developer.android.com/studio/publish/app-signing).

## Defensa académica — Fase 8
- ¿Por qué aceptar RC3 para demo pero no 1.0? La funcionalidad automatizada y humana está probada dentro de condiciones determinadas; nuestro proceso exige que el resguardo periódico, firma y otros límites se acrediten por separado.
- ¿Por qué revocar propietario antes de limpiar secret? El secreto cifrado pendiente es inutilizable: NOLOGIN, password NULL y cero sesiones. Eliminarlo y retirar marcadores es higiene adicional, sin perder separación de privilegios; un guard de CI impide disparo automático.
- ¿Por qué backup aislado? Restaurar sobre origen destruiría evidencia y podría reactivar sesiones antiguas. Rama nueva para prueba; validación de esquema/ACL/filas y revocación antes de servir.
- ¿Por qué una copia Neon no satisface RDS-07? Está en el mismo proveedor, no es un dump externo diario bajo clave del operador. La prueba local age demuestra integridad/restore, no disponibilidad garantizada remota.
- ¿Cómo se acredita RPO y RTO? Medir pérdida entre instante del incidente y último estado realmente recuperado, y tiempo desde comienzo de recuperación a servicio verificado; no igualar un ensayo de segundos con disponibilidad contractual.
- ¿Qué diferencia confianza de firma debug/release? Debug permite laboratorio. Android exige identidad de firma estable para aceptar actualización. Una clave privada comprometida o perdida impide tener una cadena de actualización fiable.
- ¿Qué debe mostrar la defensa? Modelo de amenazas, control de doble reserva, transacciones y Decimal, T11 idempotencia, seguridad de roles, accesibilidad, pipeline por SHA, evidencia de APK y recuperación. Señalar límites reales, no atribuirse trabajo no realizado personalmente.

Documentos de referencia: [SRS](../requirements/Atelier_SRS_3.2.md), [matriz de trazabilidad](../traceability.md), [plan calidad](quality-plan.md), [CAPA RC3](ux-rc3.md), [guía de recuperación](../db/recovery.md), [runbook](../build/promotion-runbook.md), [defensa](../architecture/defense-candidate.md).
