# Fase 3 — flujos y especificación de UX

Prototipo documental: [wireframes.html](wireframes.html). Siete vistas adaptables de media fidelidad con datos ficticios y controles de demostración deshabilitados (no simular aplicación funcional). Navegación por índice, no flujo real; diseñar rutas reales según rol. Escritorio 1280 px con tarjetas/columnas; móvil 320 px con una columna, controles 44×44, sin arrastre ni scroll horizontal. Usar encabezados, agrupaciones, etiquetas y feedback.

| Vista y actor | Rutas HTTP (prefijo /api/v1) | Flujo y casos |
|---|---|---|
| Login público | GET /auth/csrf; POST /auth/login o /auth/android/login; GET /auth/me; POST /auth/password, /auth/reset o /auth/android/reset; logout | Username y password con pegado/gestor, error uniforme, bloqueo temporal persistente, acceso restringido must_reset. Android bridge nativo. |
| Tablero A | GET /dashboard; GET /tickets?affected=true | KPIs de activos, vencidos, incidencias y dinero sin garantías reembolsables. Afectados permiten reasignar sin borrar historial. Empleado ingresa directo al inventario. |
| Inventario U/A | GET/POST /models; PATCH /models/{id}; GET/POST /units; GET/PATCH /units/{id}; admin POST/PATCH componentes | Filtrar, ver disponibilidad/condición, editar con version, registrar accesorios y baja lógica por A. Error de versión, vacío, sin conexión. |
| Ticket U/A | GET/POST /customers; GET /customers/{id}; GET /tariffs; POST /quotes; POST/GET /tickets; GET /tickets/{id}; POST cancel/deliver/extend/reassign | Cliente→fechas y modo→unidades→cotización→confirmación. Si directo, exigir piezas y recibo; si reserva, congelar términos y anticipo. Conflicto 409 conserva datos en memoria excepto sesión expirada, consultar alternativas, recotizar. Referencia y clave idempotente por operación; GET /operations/{key}?operation… tras pérdida respuesta. |
| Devolución U/A | POST /tickets/{id}/return; GET /returns/{id}; POST /returns/{id}/settle; POST /payments/{id}/reverse (A) | Recuperar ticket, mostrar piezas pactadas y entregadas; inspección de cantidad/estado, incidentes y foto no habilitada; disposición de cada unidad, liquidación con desglose sin volver a cobrar. Excedente revisión A, no automatizar. |
| Administración A | GET/POST /users; PATCH /users/{id}; POST unlock/reset; GET/POST /tariffs; POST /auth/reauthenticate | Personal y tarifa versionada, protección último admin, token de uso único no en URL, reauth con propósito para cambios sensibles. Confirmación resumen previa y acción con foco visible. |
| Auditoría A | GET /audit | Filtros acotados y cursor; solo proyección mínima, sin exportación masiva ni edición/borrado; error de acceso genérico. |

U=personal activo, A=administrador. No confiar en ocultar vistas, verificar RBAC/objeto en backend.

## Estados y comportamiento a implementar
- Carga: anunciar mediante role=status, bloquear duplicados y mantener indicador accesible (no animación obligatoria). Vacío: explicar y ofrecer acción.
- Error por campo: etiqueta, texto localizado, aria-describedby, aria-invalid. Al confirmar con errores enfocar resumen y enlazar campos sin mostrar valores privados.
- Conflicto: 409 razón recuperable, conservar valores en memoria, no duplicar pagos. Consulta de estado antes de reintento con clave original.
- Offline: banner textual, deshabilitar mutaciones; sin PII cacheada. Si se sale sin red, limpieza local y aviso de revocación remota no confirmada; no persistir credencial. Reingresar al volver online.
- Sesión expirada: borrar datos privados, cancelar mutaciones y llevar a login con mensaje; proteger foco y navegación Atrás.
- Éxito: anunciar recibo/ticket, un solo resultado, evitar parpadeo; siguiente acción clara. Desactivar acciones privilegiadas en UI no sustituye autorización backend.
- Confirmaciones: resumen de importes y consecuencias, botón cancelar y confirmar distinguibles; dialog semántico con foco retenido, Escape y restauración al activador. No utilizar diálogos para decisiones triviales.
- Teclado: Tab/Shift+Tab orden lógico, Enter/Espacio controles; navegación por enlace, no gestos exclusivos. TalkBack, teclado virtual, safe areas, 200% texto y 400% zoom requieren pruebas reales F6/F7. No adjudicar AA a la maqueta.

## Defensa
1. ¿Por qué separaste una unidad disponible de una reserva futura? Para evitar confundir condición física y ocupación, conservar alertas y mostrar alternativas.
2. ¿Cómo ayuda diseño accesible a la seguridad? Contraseñas pegables/gestores, errores útiles sin enumerar cuentas, confirmación financiera, aviso de sesión/offline y recotización reducen errores operativos y accesos indebidos.
3. ¿Por qué contrastes y etiquetas no bastan para AA? WCAG exige todos los criterios aplicables a procesos completos; hay pruebas manuales, lector de pantalla, teclado, reflow y dispositivo físico aún pendientes.
