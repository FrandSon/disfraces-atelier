# Atelier — Plan de calidad y aprendizaje

**Alcance:** un local, aplicación de alquiler de disfraces para empleados y administradores; web HTTPS responsive/PWA compatible, APK Android Capacitor, API FastAPI y PostgreSQL. Evaluación académica con datos sintéticos, coste cero; posible futura comercialización no autorizada hoy. Interesados: estudiante/propietario (decisiones, aceptación, revisión educativa), docente (rúbrica), personal simulado (flujos, feedback), QA/seguridad/CI y arquitectura. Funciones del equipo no implican asignaciones reales ni contratación.

ISO 9001:2026 es la edición publicada actual a fecha 30-12-2026; usar sus principios de proceso, riesgo, cliente, calidad y mejora según [correspondencia](standards.md), no certificar un producto por tener documentación. Verificar si el docente exige 2015 y si dispone de texto autorizado antes de declarar cobertura de cláusulas. ISO/IEC 25010:2023 orienta objetivos de producto; ASVS/MASVS y WCAG se verifican con criterios propios. Las cuatro skills transversales se aplican por tipo de trabajo; no dibujar pantallas antes de superar el diseño fase 2.

## Objetivos medibles

| Objetivo/ID | Indicador y método | Umbral requerido | Responsable y frecuencia |
|---|---|---|---|
| Seguridad RCAL-01 | Conteo de hallazgos altos/críticos confirmados abiertos antes de release, con severidad y origen | 0 abiertas (bloqueo) | SEC cada PR/release |
| Gates RCAL-01 | Checks obligatorios exitosos / checks obligatorios ejecutados ×100 en iteración, excluir cancelados con motivo y no ocultar fallos | ≥95% iteración; 100% de checks requeridos en candidato a merge | CI/QA por iteración |
| Usabilidad RCAL-01 | Tiempo desde inicio del formulario de emisión hasta confirmación válida (dataset igual, n y escenario anotados), participantes representativos y dispositivos; reportar media y errores/abandono | ≤90 s de media; sin inventar medición ni usuario si faltan | FE/QA F3/F6/F7 |
| Defectos RCAL-01 | Defectos confirmados encontrados después de release / releases del periodo (y total por severidad); registrar también defectos pre-release | Tendencia y línea base primeras entregas, sin umbral no acordado | QA cada hito |
| Incidencias RCAL-01/RF-07 | Alquileres completados con ≥1 incidencia de unidad / alquileres completados de unidad en periodo, ×100; indicar 0 denominador como sin datos, no 0% falso; monto retenido separado | Medición, no objetivo arbitrario de operación | BE/QA hito |
| Rendimiento RNF-03 | p95 de consultas disponibilidad y emisión por separado; 5 concurrentes, 10 min, 1000 unidades sintéticas en caliente; registrar fallos; medir frío por separado | p95 <500ms caliente; cuerpo JSON ≤1 MiB | BE/QA F7 |
| Recuperación RNF-02 | RPO diferencia entre instante siniestro simulado y punto restaurado; RTO desde inicio de recuperación a disponibilidad verificada | RPO ≤24h, RTO ≤2h con evidencias | DB/CI F8 y mensual autorizado |
| Accesibilidad RACC | Todos criterios WCAG 2.2 A/AA aplicables en procesos completos, teclado+AT; axe/CI sin violaciones críticas/serias; diseños a 320 y 1280, objetivo 44×44 | Sin hallazgo bloqueante; no afirmar conformidad si alguna prueba no se ejecutó | QA/FE F3,F6,F7 |
| Exactitud RF-05/09/12/13 | T01,T03–05,T11; importes exactos a centavo y un solo movimiento por operación, sin solapamiento | todos escenarios prioritarios aprobados | DB/BE/QA cada cambio |
| Portabilidad RNF-04 | T09,T12,V40; compilación desde limpio, web compatible, APK físico | APK independiente build/validado, web PWA compatible, funcional en resto | AND/FE F4,F6,F8 |
| Eficiencia RCAL-05 | consultas por operación, tamaños bundle, transferencia y tiempos comparados con línea base | publicar base y justificar regresiones; evitar N+1 | BE/FE, cada hito |

## Gestión y revisiones

- Control de configuración con SRS versionada, ADR, matriz y glosario; GitHub Issues como tracker tras aprobación. Rama de trabajo y PR, main bajo protección/revisión propietaria. No asumir permisos o despliegue autorizado.
- Definition of ready: requisito ID, criterio de aceptación medible, riesgos, dependencias, interfaz de prueba y dataset. Definition of done: comportamiento implementado y test real, seguridad/accessibilidad correspondientes, revisión contra SRS, evidencia, changelog y HANDOFF.
- Riesgos se revisan al cambiar datos, autenticación, dependencia, plataforma o despliegue y al cierre de fase. Los hallazgos nuevos abren CAPA. Un criterio no probado o bloqueado sigue abierto.
- PDCA: planificar objetivo/ticket y riesgo; ejecutar incremento y pruebas; revisar métricas/evidencia y feedback del docente; actuar corrigiendo proceso, defecto y regresión; conservar razón/resultado del cambio.
- Feedback de usuario simulado no reemplaza usuarios reales: presentar tarea y tiempo/errores, consentimiento y resultado agregado; registrar si no se obtuvo.
- Release review: alcance, SHA, build reproducible, pruebas por requisito y rol; riesgos y CAPA pendientes; accesibilidad completa, pruebas manuales y Android, SBOM y rollback; recuperación; aprobación propietario. Si falta autorización o evidencia, etiquetar candidato, no desplegar ni declarar terminado.
- Entregas educativas: una decisión, alternativa descartada, coste asumido, prueba reproducible y explicación; distinguir autor humano/IA según reglas de la universidad y no ocultar contribuciones. La defensa responde qué se eligió, por qué, cómo se comprobó y amenazas restantes.

## CAPA (registro mínimo de no conformidad)

ID NC, fecha/SHA, requisito/control/ticket, entorno; síntoma y reproducción, evidencia saneada; severidad (impacto) y prioridad (urgencia) independientes; causa raíz comprobada o hipótesis pendiente; contención; corrección, acción preventiva, responsable/plazo; caso de regresión, resultado real y verificador; riesgo residual; estado abierto/cerrado con evidencia. Si un fallo es crítico de seguridad, bloquear release; no rebajar severidad para aprobar pipeline. No abrir issue con secretos ni datos reales.

## Hoja de liberación (plantilla)

Versión SemVer y alcance; SHA/artefactos/firmas; métricas y pruebas reales; riesgos/NC pendientes; cobertura de accesibilidad por criterio y proceso; configuración/gates; verificación restore y rollback; cambios de dependencias; aprobación explícita (integración ≠ despliegue). Estado por criterio P/F/NE/BL/NA justificado. Firma de APK release fuera de Git; no confundir debug con release.
