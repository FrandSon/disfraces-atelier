# Atelier — Registro de riesgos operativos y de calidad

Complementa el [STRIDE técnico](../security/stride.md). Valoración inicial L×I, L (probabilidad) 1 rara, 2 posible, 3 frecuente; I 1 menor, 2 importante, 3 crítico. Umbral 1–2 bajo, 3–4 medio, 6–9 alto. El residual es **estimado** después del control, nunca evidencia de reducción real. Alto bloquea release hasta corrección o aceptación explícita y documentada (no aceptar una vulnerabilidad alta/crítica solo por conveniencia); revisar tras cada hito. Estados: abierto, mitigación diseñada, comprobado, aceptado con razón y fecha. Todas las filas iniciales abiertas.

| ID | Riesgo | Inicial | Mitigación y prueba de cierre | Residual estimado | Dueño |
|---|---|---:|---|---:|---|
| RK-01 | Render frío o suspensión interrumpe caja | 3×2=6 | Aviso carga/accesibilidad, idempotencia; medir frío separado y prueba normal autorizada V39, demo local alternativa. | 2×2=4 | CI/QA |
| RK-02 | Cuota Neon/Render/CI gratis insuficiente | 2×3=6 | Dataset reducido, monitor de uso, revisar límites y consumo antes de runner/uso real; parar antes de costo. | 2×2=4 | CI/PO |
| RK-03 | Único admin bloqueado o recuperaciones abusivas | 2×3=6 | último administrador protegido, CLI segura y auditoría; ensayo V09. | 1×3=3 | BE/SEC |
| RK-04 | Corte conexión y doble cobro/replay | 3×3=9 | Estado offline, consultar idempotencia y conciliar, no confirmar localmente; T08/T11. | 1×3=3 | BE/FE |
| RK-05 | PII o secreto filtrado a cache, log, Git o artefactos | 2×3=6 | sintéticos, minimización, lista de estáticos, redacción y escaneo; T10/V17/V32. | 1×3=3 | SEC/CI |
| RK-06 | Borrado/alteración de registros por propietario SQL | 2×3=6 | roles separados, bitácora solo anexar runtime, propietario aislado y copias cifradas; V16/V37. No inmutabilidad absoluta. | 1×3=3 | DB/SEC |
| RK-07 | Copia no restaurable o sin destino privado gratis | 2×3=6 | prueba desechable, cifrado, claves separadas; medir RPO/RTO V37; proveedor/destino pendiente de autorización. | 1×3=3 | DB/CI |
| RK-08 | Solapamiento, entrega sin inspección o datos obsoletos | 3×3=9 | exclusión DB, transacción, versión y lock por unidad; T01/02/V06; demo de conflicto. | 1×3=3 | DB/BE |
| RK-09 | Divergencia web/APK por sesiones/cookie/Keystore | 2×3=6 | transporte separado, prueba física temprana y fail-closed; T08/T09/T10/T12. | 1×3=3 | AND/SEC |
| RK-10 | Usuario excluido por UX/AT o falta dispositivo | 3×2=6 | diseño accesible, pruebas manuales y automáticas, AT física, log de ausencias; T07/V24–26. | 1×2=2 | FE/QA |
| RK-11 | Dependencia/acción CI no confiable o APK firma filtrada | 2×3=6 | lockfiles, full SHA, gates y SBOM; firma release protegida, apksigner; V23/V33/V35. | 1×3=3 | CI/SEC |
| RK-12 | Despliegue automático sin aprobación/costo imprevisto | 2×3=6 | entorno protegido, aprobación explícita y auto-deploy desactivado hasta autorizado, V36. | 1×3=3 | PO/CI |
| RK-13 | Tarifa cambia o anticipo/devolución contabilizados mal | 3×3=9 | versionado y Decimal, compensaciones, casos manuales T03–05/V04/V06. | 1×3=3 | BE/DB |
| RK-14 | Política anticipo cancelación indefinida o excepción monetaria | 2×2=4 | conservar saldo en resolución administrativa; no automatizar reembolso; PO decide antes uso real; V05. | 1×2=2 | PO |
| RK-15 | Falsa afirmación de cumplimiento/IA o evidencia no reproducible | 2×3=6 | matriz ID, fuente, SHA, evidencia, limitaciones, feedback docente y transparencia; V29. | 1×3=3 | PO/QA |
| RK-16 | Dependencia de conexión pública API↔DB sin VPC gratis | 2×3=6 | TLS con verificación identidad, secretos alta entropía, roles mínimos y revisión configuración V20. | 1×3=3 | SEC/CI |

**Oportunidades:** prototipar APK desde fase 4 reduce incertidumbre de build/transporte; reutilizar contrato para pruebas y UI reduce errores; local demo permite defender aun sin servicio gratuito; una sola matriz de evidencias evita duplicación; comprobaciones automáticas no reemplazan revisión manual.

Campos de revisión futura: fecha, cambio disparador, probabilidad/impacto observados, acción, resultado prueba, residual medido/estimado, aceptación, responsable y fecha siguiente.
