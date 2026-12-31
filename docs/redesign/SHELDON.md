# Entrega para Sheldon · revisión independiente

> **Corte histórico anterior a la corrección de alcance.** RD07/RD08 se descartaron; las capturas y resultados públicos se conservan sólo como historia. Para el estado vigente consultar [SRS 3.3](../requirements/Atelier_SRS_3.3-redesign.md) y el [informe de cierre de rediseño](../audits/cierre-redisenio.md).
> Para la revisión posterior a 015feaa usar el [informe vigente](../audits/DESIGN_QUALITY_AUDIT.md) y el [registro de hallazgos](../audits/QUALITY_FINDINGS.csv). Los resultados y las limitaciones que siguen corresponden al corte histórico.

Atelier conserva el flujo de alquiler y añade una colección pública de demostración aislada. La compra simulada no crea una venta, no afecta caja ni existencias y no solicita identidad al visitante. El trabajo se realizó con asistencia de Codex e imágenes sintéticas. Candidato de aplicación **79e5628**. Comparar con 4ef8d41 para aislar implementación y con work/atelier-foundation para revisar el PR completo, incluidos los recursos ya existentes de Stitch.

## Ruta de revisión

1. Leer [revisión de requisitos y matriz de acceso](../requirements/Atelier_SRS_3.3-redesign.md), [inventario de las 34 referencias](inventario.md) y [decisiones visuales](../../DESIGN.md).
2. Seguir el [laboratorio](laboratorio.md) y contrastar los recorridos con [46 capturas](../evidence/redesign/README.md). Revisar especialmente acceso y activación, navegación, selección por modelo y período, panel de alta con Escape durante guardado, reserva, entrega, faltante y retención.
3. Revisar el [contrato](../api/openapi.yaml), [amenazas nuevas](../security/stride.md) y la lista permitida de ApiPolicy en Capacitor. La API conserva 44 operaciones. GET /units admite model_id en filtros firmados. Lecturas de unidad incluyen modelo activo y existencia de tarifa. GET /tickets incluye nombre del cliente exclusivamente en la lista de personal y el tablero devuelve SKU con cada tasa. Sin DDL nuevo. Se aplicó 0001 a 0005 en PostgreSQL local nuevo.
4. Revisar CI y APK sin conectar al piloto. Validar el puente nativo con el filtro, teclado, TalkBack, cambio de aplicación, reanudación, desconexión, zoom y lectura de errores. Confirmar política comercial antes de diseñar una orden persistente.

## Evidencia local

Python 3.12.16, PostgreSQL 16.16, Node 24.24.0 y Chromium 156.0.8078.79. Los recuentos corresponden a suites distintas.

| Comprobación | Línea base | Candidato |
|---|---|---|
| python -m pytest -q en backend | 51 tras aislar bootstrap | 56 aprobadas, incluye SQL, concurrencia, autorización y guardas del seed |
| npm test en frontend | 70 | 75 aprobadas en 12 archivos |
| Playwright con FastAPI y base dedicada | 23 aprobadas, 3 omitidas | 31 aprobadas, 3 omitidas por proyecto. Teclado y carrera de sesión solo escritorio, reflujo ampliado solo móvil |
| ESLint y build | Build correcto | Lint y TypeScript/Vite correctos. npm audit sin vulnerabilidades informadas |
| Contrato y rutas | 44 operaciones de referencia | 44/44, 111 esquemas, 466 ejemplos, 23 especímenes negativos y comprobación de fase 2 aprobados |
| JS y CSS de producción, kB gzip | 114,05 y 4,95 | 121,08 y 7,28. Fuentes locales 86,81 kB sin gzip. Fotos WebP en dos anchos, unos 0,72 MB en disco |
| Guion visual | Sin comparación automatizada equivalente | 23 vistas en ocho anchos, 184 comprobaciones de ancho sin desbordamiento del documento. axe a 390 px sin infracciones de las etiquetas evaluadas |
| Seed en dos pasadas | Sin fixture equivalente | Ambas dieron 2 cuentas, 5 clientes, 12 modelos, 29 unidades, 5 tickets, 3 devoluciones, 1 incidencia, 2 liquidaciones y 12 eventos de auditoría antes de navegar |

La comprobación de ancho no detecta todo recorte interior. La revisión visual compara jerarquía y uso con las referencias. No se hizo comparación píxel por píxel. La regresión de contraste al pasar el puntero se corrigió en CSS. El test de foco espera la presencia del formulario antes del primer Tab. Se verificó por separado el cierre durante escritura y la vuelta de red sin perder el carrito. El módulo público se incluye en el JS principal para evitar una descarga de código al perder red. Las fotos no se precargan en la caché del service worker.

## Límites para la decisión de integración

- Pendientes de negocio en RD07–09. Sin ventas persistentes, reservas públicas, cuentas de comprador, cobros externos o notificaciones push. Avisos e indicadores proceden de operaciones del laboratorio.
- Los filtros de texto de modelos y clientes trabajan sobre las páginas cargadas. Las fotos de demostración dependen del nombre y categoría. Persistir fotos propias y buscar globalmente requieren trabajo adicional.
- El menú móvil es plegable en el flujo. Algunas altas se mantienen en línea. Se conservan campos técnicos de búsqueda manual y datos técnicos desplegables para recuperación. Hay formularios heredados con validación nativa. La edición de fechas depende del sistema. No hay paridad exacta de todas las variantes de Stitch.
- Las verificaciones de dispositivos físicos, lectores de pantalla, instalación PWA/APK, memoria, CPU, red lenta y pruebas humanas de tiempo siguen abiertas. También quedan avisos de deprecación de TestClient y del cargador de configuración futuro de Vite. No se afirma certificación ni conformidad WCAG, ISO, ASVS o MASVS.
- Sin merge, despliegue ni modificación de Neon, firma, permisos remotos o infraestructura del piloto. El archivo HANDOFF.md histórico conserva el estado anterior.
