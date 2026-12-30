# Guía de defensa académica — candidato 0.8.0-rc.1

El estudiante debe poder explicar, modificar, ejecutar y defender el proyecto, sin atribuirse trabajo que no realizó personalmente. Se usó asistencia de IA para arquitectura, implementación, pruebas, auditoría y documentación; el código y las decisiones se revisan por el estudiante. No se afirma aprobación docente ni certificación formal. Consultar también [preguntas F2](defense-phase2.md) y [F7/CAPA](../quality/phase7-audit.md).

## F3 · Diseño de interacción

- **¿Por qué diseño móvil primero?** Los formularios largos y operaciones rápidas del local requieren controles alcanzables y orden legible a 320 px. Responsive en vez de dos interfaces divergentes; contraste y foco forman parte de la calidad medible.
- **¿Cómo se reduce error de usuario?** Cotización explícita, desglose de anticipo/saldo/garantía, confirmación antes de cobro, estado offline y conflicto con alternativas. La interfaz no decide el precio ni disponibilidad final.
- **¿Qué se validó?** Wireframes y variaciones 320/1280; controles y color estáticos. No equivale a probar tareas reales con AT.

## F4 · Fundación y DevSecOps

- **¿Por qué monorepo y Docker multietapa?** Contrato/migraciones/web/API versionados juntos; el runner construye frontend, runtime no incluye Node ni CLI propietaria. Separar imagen de migración limita privilegios.
- **¿Qué hace CI?** Compila, ejecuta SQL en PostgreSQL real, tests backend/frontend/E2E, SCA/SBOM, semgrep, Gitleaks e imagen Trivy. Bloquea si un gate falla; un fallo no se silencia con exclusión.
- **¿Por qué compilar Android en nube?** Reproducibilidad del SDK/Gradle y no instalar herramientas en PC del estudiante. APK debug firmado por runner no es una release firmada bajo llave permanente.
- **¿Qué significa build APK exitoso?** Existe binario en runner y firma/hash se verifican. Descarga, instalación, actualización y llamada a HTTPS requieren evidencia distinta.

## F5 · Dominio, seguridad y datos

- **¿Cómo impide doble reserva?** PostgreSQL excluye intervalos coincidentes de la misma unidad; transacción y locks coordinan validación, versión y tarifas. No basta una consulta previa.
- **¿Por qué dinero Decimal?** Flotantes aproximan centavos; NUMERIC/Decimal y texto decimal exacto predicen resultado. Garantía recibida no es ingreso, retención tope y compensación en lugar de borrar.
- **¿Qué es idempotencia?** Cuenta, operación, UUID y hash de cuerpo permiten repetir solicitud sin duplicar efecto; clave misma, cuerpo cambiado se rechaza.
- **¿Cómo se limita acceso?** Cookie HttpOnly + CSRF en web; bearer aleatorio opaco en Android; servidor interpreta identidad/rol, no el cliente. Runtime SQL sin DDL ni permisos de propietario; sesiones revocadas no pueden consultar.
- **¿Para qué Alembic?** Revisión reproducible y ordenada, no editar migración aplicada. 0003 corrige snapshot/revocación; 0004 limpieza restringida de contadores.

## F6 · Web instalable y APK

- **¿PWA vs APK?** PWA usa navegador y puede instalarse donde soporte; Capacitor empaqueta web en WebView con código nativo. Comparten UI y API, no la credencial.
- **¿Por qué no guardar token en localStorage?** JS comprometido puede extraerlo. Web usa cookie HttpOnly; Android lo mantiene en memoria nativa, sin persistencia; restart obliga a iniciar sesión de nuevo.
- **¿Por qué offline no permite cobrar?** El servidor es fuente de verdad de dinero y agenda. No se inventa confirmación local, y al reconectar se consulta resultado usando idempotencia.
- **¿Cómo se comprueba accesibilidad?** DOM, teclado, foco, contraste, reflow y axe detectan parte; lector físico real y usuarios con discapacidad aún necesarios.

## F8 · Operación y release

- **¿Qué diferencia RPO y RTO?** RPO estima pérdida temporal de datos; RTO cuánto tarda recuperar servicio. Un ensayo sintético demuestra procedimiento, no SLA de proveedor.
- **¿Por qué age con clave pública?** Se cifra streaming antes de guardar; runner no necesita identidad privada. Hash detecta daños, autenticidad del almacenamiento/manifest evita restaurar una copia falsa.
- **¿Cómo recuperas sin reactivar sesiones antiguas?** Restaurar en base nueva aislada, validar esquema/filas/ACL, invalidar sesiones y tokens, auditar evento; promover solo tras aprobación.
- **¿Cómo demuestras cero gastos?** Revisar cuotas y stop de uso en cada cuenta, no habilitar almacenamiento compartido incierto, no comprar runner/servicio. Si Free insuficiente, demo local.
- **¿Hay certificación?** No. ISO 9001 guía gestión y CAPA, ISO 25010:2023 atributos de calidad, ASVS/MASVS pruebas de controles y WCAG criterios de accesibilidad. Matrices distinguen observado, pendiente y no aplicable; no sustituyen auditoría formal.

## Demo sugerida (datos ficticios)
1. Explicar DFD/STRIDE y exclusión de reservas en SQL (T01).
2. Iniciar sesión empleado, consultar inventario, elegir unidad, cotizar y emitir ticket; intentar consulta admin y mostrar rechazo.
3. Registrar devolución con faltante USD 35 y garantía 30, verificar retención máxima 30 y excedente 5.
4. Administrador consulta bitácora y dashboard; reautenticación y revocación.
5. Simular pérdida de red y salida. Enseñar reportes CI, prueba de restore y matriz de evidencias; identificar pendientes de APK/TalkBack y piloto antes de declararlo listo.

## RC3 · Defensa de acciones correctivas
- **¿Por qué diferenciar vacío y cero?** Vacío es un dato transitorio sin decisión; cero significa ninguna pieza devuelta. Confundirlos puede generar un cargo indebido. El servidor valida las cantidades y calcula el cargo con valores pactados.
- **¿Por qué confirmar una alternativa después de 409?** Una cotización no adquiere lock permanente sobre inventario. El servidor puede rechazar un conflicto tras cotizar, por lo que se mantiene contexto y se solicita elección explícita de una unidad compatible y nueva cotización.
- **¿Por qué distinguir 403 proof_failed de 401?** Una sesión vigente puede presentar prueba equivocada sin volverse inválida; se impide la mutación pero se conserva borrador. Una sesión inválida nunca se usa y se purga acceso local.
- **¿Cómo demuestras recuperación de cobro?** Se fuerza pérdida de respuesta tras HTTP 201 real; se consulta la clave original y el ticket confirmado. No se emite otra mutación al fallar una lectura. Idempotencia no sustituye control de concurrencia.
- **¿Qué protege el ledger de clientes?** HMAC de carga exacta, ámbito cuenta/operación/clave; resultado sólo UUID. Cliente antiguo sin clave mantiene semántica anterior; el nuevo cliente la envía y puede recuperar.
- **¿Qué diferencia bitácora y señales agregadas?** Detalle saneado sólo anexado y limitado; señales de mínimo observado acotadas en 248 posiciones, sin IP/cuenta y riesgo de último lote perdido. El resumen no revela identidades ni promete contar cada ataque.
- **¿Por qué cursor firmado y corte temporal?** Mantiene filtros, usuario, límite y orden cronológico (fecha/id), evita mezclar eventos producidos después del corte o por la paginación. No es snapshot MVCC completo; puede existir una transacción tardía. No se sacrifica auditoría de consultas.
- **¿Cómo sabes que un cambio de UX no perjudicó seguridad?** Revisión independiente de estándares/especificación, red→green, PostgreSQL real, reconocimiento de efectos, E2E y gates separados; aprobación física previa corresponde sólo a RC2.
