# F7 — rendimiento reproducible (RNF-03 / ST-INV-D)

**Alcance:** exclusivamente laboratorio sintético y desechable; sin solicitudes a Render, Neon ni terceros. HTTP real de loopback con Uvicorn y FastAPI, sesión nativa Bearer de cinco operadores, PostgreSQL real migrado. No se mide interfaz, latencia de WAN/TLS real ni capacidad del plan gratuito.

## Criterio y diseño de la carga

- 1000 unidades físicas (10 modelos, 100 unidades por modelo, una pieza pactada por unidad), 5 cuentas y clientes sintéticos. Tarifas y referencias ficticias. Base inicialmente vacía; tras la prueba se descarta la base.
- Cinco usuarios virtuales, cada uno con conexión HTTP independiente, login y consulta previa de calentamiento. Arranque común mediante barrera; cada 5 s por usuario: consulta de disponibilidad de hasta 100 resultados para la fecha de negocio, cotización para unidad distinta y emisión real de ticket. Alternan reserva y alquiler inmediato, con pieza y referencias únicas; no reutilizan unidades. Carga nominal: 120 rondas por usuario, 600 consultas, 600 cotizaciones y 600 emisiones durante 600 s.
- Medición monotónica del tiempo de respuesta HTTP; p95 por rango más próximo (ordenar los n tiempos y seleccionar índice ceil(0,95 × n)−1), además de p50, máximo, conteo, códigos HTTP y fallos. No se eliminan errores de la estadística; umbral <500 ms para disponibilidad y emisión por separado, y exigir todas las operaciones esperadas exitosas. Se informa también la cotización y el ciclo de las tres solicitudes como datos complementarios.
- Se mide por separado el arranque local hasta primera respuesta de /health, sin confundirlo con el cold start de Render. La medición de diez minutos excluye el sembrado y la autenticación inicial. No es una prueba de estrés máximo ni certifica escalabilidad de producción.

## Reproducción

Usar dependencias fijadas de backend y una instancia PostgreSQL desechable que solo escuche loopback. Crear una base nueva con prefijo `atelier_lab_performance`, preparar los roles de `sql/00_roles.sql`, ejecutar migraciones Alembic hasta head con rol migraciones y configurar credencial local del runtime. No reusar una base que contenga datos.

```bash
# Ejecutar desde la raíz del repo utilizando las dependencias Python de backend.
# La variable ATELIER_TEST_DATABASE_URL se configura fuera del repositorio:
# URI del runtime app_runtime en 127.0.0.1 o ::1 y BD atelier_lab_performance*
export ATELIER_PERFORMANCE_LAB=1
python scripts/measure_performance.py --duration 600 --output /tmp/atelier-performance-results.json
```

`--duration 15` existe solo para ensayo de funcionamiento, no satisface RNF-03. El script rechaza URLs no locales, credenciales de rol no-runtime, nombres de base fuera del patrón, y tablas de dominio no vacías. No registra secretos, cuerpos de petición, identificadores personales ni respuestas JSON completas.

## Resultado — 30/12/2026

Ejecutado contra PostgreSQL 16.2, Python 3.12.16 y Linux x86_64, HTTP real por Uvicorn/loopback. Revisión base Git `1a4229aca4230353b07a2c8cf70358c1fffc13cb` con cambios F7 todavía en el árbol (autenticación/main y migración Alembic 0004 entre otros). El código de aplicación fue importado al iniciar la ejecución. No se atribuye este resultado a un commit final limpio. El script revisado registra también una huella SHA-256 del árbol backend y las migraciones al comenzar futuras ejecuciones; aquella ejecución no llevaba aún ese campo. No se cambió la aplicación para la prueba.

| Métrica | Muestras HTTP válidas | p50 (ms) | p95 (ms) | Máximo (ms) | Resultado |
|---|---:|---:|---:|---:|---|
| Disponibilidad `GET /units` | 600 de 600, HTTP 200 | 139.095 | **313.539** | 649.163 | **Aprobado** (<500 ms p95) |
| Cotización `POST /quotes` | 600 de 600, HTTP 200 | 197.021 | 447.239 | 1352.899 | Complementario |
| Emisión `POST /tickets` | 600 de 600, HTTP 201 | 272.116 | **589.187** | 1504.221 | **Fallido** (89.187 ms sobre umbral) |
| Ciclo disponibilidad→cotización→emisión | 600 de 600 | 628.933 | 1282.668 | 2057.013 | Complementario |

Duración medida: **600.003 s**; cinco usuarios × 120 rondas por usuario. 300 reservas y 300 alquileres inmediatos confirmados; cero fallos HTTP/transporte/esquema ni rondas omitidas. Arranque local del proceso y primera respuesta health: 180.959 ms. La prueba devolvió código 1 deliberadamente por umbral incumplido, no por fallo de ejecución.

**RNF-03/ST-INV-D: no se aprueba integralmente.** La consulta de disponibilidad supera el criterio de rendimiento; la emisión no. No sustituir el p95 de emisión por su p50 ni promediarlo con la consulta para declarar éxito. El tiempo de arranque de Render y la latencia de red con Neon siguen sin medir.

Evidencia agregada (sin datos privados): [performance-results-2026-12-30.json](performance-results-2026-12-30.json).

### Acción correctiva propuesta

Abrir no conformidad de rendimiento (BE/DB/QA): la emisión excede en 17.84% el objetivo máximo. Hipótesis inicial a verificar, no causa raíz demostrada: conexiones PostgreSQL sin pool reutilizable (NullPool), autenticación/expiración separadas y transacción de cotización/confirmación hacen múltiples viajes a DB. Medir descomposición de tiempos (autenticación, adquisición de conexión, consultas, espera de locks, commit) y evaluar pool acotado según límite de conexiones del despliegue real. No quitar validaciones, autorización, bloqueo de concurrencia o auditoría para ganar velocidad. Repetir la prueba local completa con el candidato corregido y mismos parámetros, sin relajar umbral; comparar p95 y errores. Conservar el resultado fallido como línea base y mantener abierta la brecha hasta retest exitoso.

### Corrección candidata: reutilización acotada de conexiones

Se reemplazó NullPool por `AsyncAdaptedQueuePool` de SQLAlchemy: máximo cinco conexiones por **proceso** (`pool_size=5`, `max_overflow=0`), espera de adquisición máxima de 2 s, comprobación de conexión antes de préstamo (`pool_pre_ping=True`) y reciclado a 300 s. El pool devuelve la conexión con rollback de estado transaccional residual; las operaciones siguen utilizando su propia transacción y todas las verificaciones previas (roles, locks y auditoría) permanecen intactas. Se conserva validación TLS verify-full y rol app_runtime de producción, connect_timeout de 2 s y statement_timeout de 1000 ms; /health conserva límite de concurrencia y deadline. El límite de pool se multiplica por número de workers/instancias, por lo que verificar cuota Neon y número de procesos antes de despliegue.

Ensayo corto posterior: 15 s, cinco usuarios, 1000 unidades, 15 consultas/cotizaciones/emisiones válidas, cero fallos; p95 disponibilidad 168.257 ms, cotización 163.199 ms, emisión 446.540 ms, ciclo completo 731.057 ms. **Solo ensayo de funcionamiento**, no aprueba el criterio de 600 s. Se inició repetición completa en otra instancia PostgreSQL desechable bajo la configuración candidata.

## Retest completo con corrección candidata — 30/12/2026

La repetición de diez minutos usó una instancia desechable distinta con PostgreSQL 16.2, migración Alembic 0004 y la corrección de pool. Mismo método de medida, cinco usuarios distintos, 1000 unidades, intervalo de 5 s. Ejecución sobre el árbol de trabajo F7 iniciado en Git `1a4229aca4230353b07a2c8cf70358c1fffc13cb`; SHA-256 de archivos Python de aplicación backend + migraciones al inicio:

`54fa9650055b7ed0ab40ec8e69cb36904224d798cb807f63641fa7f67ee85c81`

| Métrica | Muestras válidas | p50 (ms) | p95 (ms) | Máximo (ms) | Resultado |
|---|---:|---:|---:|---:|---|
| Disponibilidad | 600/600, HTTP 200 | 87.253 | **186.001** | 508.408 | **Aprobado** |
| Cotización | 600/600, HTTP 200 | 117.127 | 218.820 | 616.593 | Complementario |
| Emisión | 600/600, HTTP 201 | 154.693 | **290.806** | 819.323 | **Aprobado** |
| Ciclo disponibilidad→cotización→emisión | 600/600 | 371.603 | 712.791 | 1073.877 | Complementario |

Duración **600.001 s**, cinco usuarios × 120 rondas, 300 reservas y 300 alquileres inmediatos, **cero fallos y rondas omitidas**. La primera respuesta health + arranque local fue 188.332 ms. Código de salida 0, `pass_thresholds: true`. Evidencia agregada: [performance-pool-results-2026-12-30.json](performance-pool-results-2026-12-30.json).

**RNF-03, p95 en laboratorio cálido: aprobado.** El p95 de emisión bajó de 589.187 a 290.806 ms (50.64% menos) y disponibilidad de 313.539 a 186.001 ms (40.68% menos). Esta evidencia demuestra el resultado después del cambio; no aísla causalmente el coste de cada consulta/conexión. La aplicación sigue siendo transaccional y su regresión de integridad debe mantenerse verde en CI. No se afirma que esos tiempos se reproduzcan en Render/Neon ni que el arranque frío remoto esté verificado. La capacidad real depende de recursos, separación de red entre proveedores, número de procesos y límites de conexiones del plan seleccionado.

Se volvió a calcular la misma huella de contenido a partir del árbol Git del RC `7f601dd` (archivos directos `backend/app/*.py` y `backend/migrations/versions/*.py`, ordenados por ruta y concatenados como ruta UTF-8, NUL, bytes). Coincidió **exactamente** con la huella registrada de la repetición; por tanto el código Python y las migraciones de ese RC son los mismos que se midieron.

## Retest RC3 — 30-12-2026
Commit cd807a080ce73d8e961a68edacd3dd594d747abc, huella backend+migraciones 32fc387d596ae92698f31d8f83f65f07857067e8285d7f260cb2991988a1b026. PostgreSQL 16.2, migraciones 0001→0005, loopback aislado, 5 usuarios, inventario 1000, intervalos 5 s, 600,001 s. 600 rondas válidas, cero errores, 300 reservas/300 directos. Disponibilidad p50 99,916/p95 225,807/max 413,293 ms; cotización p50 140,297/p95 232,484/max 403,032 ms; emisión p50 194,224/p95 361,272/max 595,221 ms; ciclo p95 774,244 ms. Umbral SRS p95 disponibilidad y emisión <500 ms: **PASS**. Inicio+primer health 177,99 ms. No certifica tiempo humano ni desempeño remoto. Un primer intento interrumpido por cierre de turno no produjo reporte, se descartó como evidencia.
