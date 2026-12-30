# Backlog local y dependencias

Borradores preparados para revisión del propietario, **no issues GitHub publicados**. El desglose por fases respeta la SRS: B01 puerta F2; B02 diseño F3; B03 fundación F4. B04–B11 son comportamientos verticales: primero implementar/probar cada backend en F5, después sus respectivos flujos UI en F6 (no saltar el orden acordado); cerrar cada ticket al disponer de evidencia end-to-end, no marcar backend como cierre total. B12/B13 cierran integración web/APK. B14–B17 siguientes fases; cualquier gate pendiente impide empezar la fase dependiente. Si fase 8 no tiene autorización para despliegue, B16 queda bloqueado y se conserva demo/candidato local.

Los números Bxx son claves locales; al aprobar publicación crear issues por orden con referencias reales, mantener relación de bloqueo, sin sustituir IDs de requisito. Estado borrador, sin triage remoto.

| Ticket | Bloqueado por | Resultado |
|---|---|---|
| [B01 Fase 2 · Diseño y control del riesgo](issues/b01-diseno-verificable.md) | Ninguno | El estudiante puede revisar la arquitectura, requisitos, amenazas y contrato verificable antes de escribir la aplicación. |
| [B02 Fase 3 · Flujos y sistema visual accesible](issues/b02-flujos-accesibles.md) | B01 | El personal puede recorrer wireframes de todas las tareas con variantes móvil/escritorio y estados predecibles antes de implementación. |
| [B03 Fase 4 · Fundación y demostración health](issues/b03-fundacion-y-health.md) | B02 | El estudiante ejecuta aplicación mínima web/Android que consulta health en entorno autorizado y comprende su pipeline reproducible. |
| [B04 Fases 5–6 · Acceso y cierre de sesión](issues/b04-sesion-segura.md) | B03 | Empleado y admin pueden iniciar, consultar sesión, cambiar contraseña y salir de manera segura, y un usuario revocado no accede. |
| [B05 Fases 5–6 · Administración y recuperación](issues/b05-personal-y-recuperacion.md) | B04 | Administrador gestiona personal y restablece acceso sin exponer contraseñas ni deshabilitar último admin. |
| [B06 Fases 5–6 · Catálogo y disponibilidad](issues/b06-inventario-y-disponibilidad.md) | B04 | Empleado filtra modelos y unidades, gestiona condiciones/piezas y ve disponibilidad por fechas; solo admin realiza baja. |
| [B07 Fases 5–6 · Versionado de tarifas](issues/b07-tarifas.md) | B06 | Admin configura precios/anticipo/garantía; personal consulta vigencia sin poder alterarla. |
| [B08 Fases 5–6 · Reserva sin doble cobro](issues/b08-cotizar-y-reservar.md) | B06,B07 | Empleado cotiza y confirma reserva con cliente, fechas y unidades; si otro usuario reserva simultáneamente, recibe alternativas sin perder datos. |
| [B09 Fases 5–6 · Entrega y extensión auditada](issues/b09-entrega-inmediata-y-prorroga.md) | B08 | Empleado completa reserva o atiende alquiler inmediato con piezas, saldo y garantía; puede cancelar, vencer, extender o reasignar según reglas. |
| [B10 Fases 5–6 · Devolución con incidencias](issues/b10-devolucion-y-liquidacion.md) | B09 | Empleado registra devolución, inspecciona componentes y liquida garantía con desglose; administrador atiende excepciones/compensaciones. |
| [B11 Fases 5–6 · Administración y trazabilidad](issues/b11-dashboard-y-auditoria.md) | B05,B10 | Administrador consulta KPIs y eventos auditados; empleado no puede extraer bitácora ni métricas restringidas. |
| [B12 Fase 6 · Web instalable y recuperación offline](issues/b12-pwa-y-flujos-web.md) | B04,B06,B08,B10,B11 | Personal ejecuta procesos completos en navegador y PWA compatible, mutación offline bloqueada y datos eliminados al terminar sesión. |
| [B13 Fase 6 · APK independiente y sesión móvil](issues/b13-apk-y-sesion-nativa.md) | B04,B12 | Personal usa APK autónomo con mismo backend, credenciales seguras separadas y comportamiento offline accesible. |
| [B14 Fase 7 · Verificación y CAPA](issues/b14-auditoria-integral.md) | B05,B06,B07,B08,B09,B10,B11,B12,B13 | Estudiante demuestra resultados reales de seguridad, calidad y accesibilidad, corrige fallos y documenta límites. |
| [B15 Fase 8 · Respaldo y recuperación](issues/b15-copia-y-restauracion.md) | B14 | Estudiante demuestra que puede reconstruir la operación desde copia cifrada sin depender del cliente ni de contraseña publicada. |
| [B16 Fase 8 · Promoción y piloto autorizado](issues/b16-promocion-controlada.md) | B14,B15 | Estudiante revisa candidato y, si lo autoriza de forma explícita, demuestra servicio HTTPS con datos ficticios y rollback. |
| [B17 Fase 8 · Release académico y defensa](issues/b17-entrega-y-defensa.md) | B14,B15,B16 | Estudiante entrega versión y pruebas reproducibles, sabe explicar decisiones y riesgos y conserva código bajo su control. |

**Frontera:** B01. Tras gate F2, abrir B02. No interpretar ausencia de un bloqueo local como permiso de publicación ni de gasto.
