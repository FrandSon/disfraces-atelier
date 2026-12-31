# Demostración local de Atelier

Solo datos sintéticos. Usar Node 24, Python 3.12, PostgreSQL 16 aislado, con herramientas de cliente y variables PG configuradas para ese clúster nuevo. El script de roles se ejecuta una vez por clúster vacío. En una instalación ya inicializada, aprovisionar la base vacía con los mismos permisos y extensión. No dirigir comandos a través de túneles. No usar el piloto.

## Preparar el entorno

Desde la raíz del repositorio con el entorno virtual activo, configurar el acceso local de PostgreSQL de forma segura, por ejemplo con el archivo de contraseñas privado del cliente. PGPORT debe coincidir con el puerto local. Los roles se crean sin contraseña. Aprovisionar su autenticación local con el administrador del clúster. El servidor de demostración escucha exclusivamente en loopback.

```bash
export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=atelier_lab_demo
createdb atelier_lab_demo
psql -X -v ON_ERROR_STOP=1 -d atelier_lab_demo -f sql/00_roles.sql
export APP_ENV=local
export MIGRATION_DATABASE_URL="postgresql://migraciones@127.0.0.1:$PGPORT/atelier_lab_demo"
export ATELIER_DEMO_URL="postgresql://app_runtime@127.0.0.1:$PGPORT/atelier_lab_demo"
export DATABASE_URL="$ATELIER_DEMO_URL"
python -m pip install -r backend/requirements-dev.txt -r backend/requirements-migrations.txt
(cd backend && python -m alembic upgrade head)
(cd frontend && npm ci && npm run build)
```

## Credenciales y ejecución

Crear dos contraseñas distintas con un gestor local y conservarlas allí. Usar entre 20 y 128 caracteres aleatorios. El seed pide cada contraseña sin eco. En automatización admite DEMO_ADMIN y DEMO_EMPLEADO inyectadas por el gestor. Las cuentas son admin.demo y empleado.demo según la gramática de nombres sin @. No existe una cuenta o catálogo para visitantes. Repetir el seed no cambia contraseñas.

```bash
(cd backend && python -m scripts.seed_demo)
export APP_WEB_DIR="$PWD/frontend/dist" APP_ORIGIN=http://127.0.0.1:8023
export APP_AUTH_SECRET="$(openssl rand -hex 32)"
(cd backend && python -m uvicorn app.main:app --host 127.0.0.1 --port 8023)
```

El script usa el rol de ejecución para sembrar cuentas y artículos en una transacción. Para los cinco tickets usa la aplicación en proceso, con sesión temporal, cotización y pagos de laboratorio. Un bloqueo asesor serializa ejecuciones. Los recibos identifican operaciones ya emitidas, el último indica finalización. No editar esos recibos para reiniciar la demo. Una carga nueva requiere otra base limpia. Los UUID y secretos cambian por instalación. La agenda parte de la fecha de Ecuador al crear la muestra. No se generan ventas fiscales, notificaciones externas ni ventas comerciales.

## Revisión de los recorridos de acceso y los dos perfiles

1. Sin sesión comprobar acceso, recuperación y diagnóstico. Confirmar ausencia de catálogo, carrito y operaciones internas.
2. Con empleado.demo consultar Catálogo visual, una unidad y sus fechas. Iniciar un ticket y consultar un alquiler desde Devoluciones. Verificar que no hay acceso a usuarios, auditoría ni compensaciones.
3. Con admin.demo consultar indicadores para la fecha de carga y la bitácora. Revisar el personal, la versión vigente de una tarifa y la inspección pendiente. La muestra incluye una funda faltante, retención, lavado y reparación.
4. Para repetir las capturas ejecutar en otra consola local, con DEMO_ADMIN disponible de forma privada y Chromium de Playwright instalado o ATELIER_CHROMIUM definido. El script solo utiliza el puerto 8023 y escribe en una carpeta temporal nueva.

```bash
(cd frontend && AXECHECK=1 node scripts/visual.cjs)
```

Revisar visualmente los archivos antes de compartirlos. Los tests HTTP y E2E convencionales usan bases desechables separadas, no esta muestra. Seguir la configuración de CI para sus fixtures. La prueba de bootstrap requiere una base administrativa recién migrada y sin usuarios.

### Revisión posterior a 015feaa

Usar una base nueva para los identificadores sintéticos de la colección. Ante registros ajenos, montaje parcial o una semilla anterior, se interrumpe sin añadir datos. Un cambio de nombre o categoría ya no desvincula la foto. La repetición reconoce una muestra por las dos identidades y roles, IDs de modelos, SKU, asociaciones, correos de demostración y referencias de recibos. Es un control de prevención accidental. No protege frente a un administrador hostil ni repara una muestra.

Para incluir axe en ambos anchos ejecutar con AXECHECK=both. El guion comprueba también 844 × 390 y los anchos internos. Para la prueba negativa adicional definir ATELIER_EMPTY_DEMO_TEST apuntando únicamente a otra base local migrada y vacía con prefijo atelier_lab_ y rol app_runtime. Las inserciones de prueba revierten en la transacción.

La comprobación de una muestra repetida compara las cinco tuplas de cliente con su cantidad exacta. Para ejecutar también la regresión con cliente adicional, usar ATELIER_TEST_SEEDED_DEMO exclusivamente con la URL local de la muestra recién sembrada y APP_ENV=local. La transacción de control revierte aun cuando pase la prueba. La colección sintética de semilla se conserva en backend/scripts/demo_collection.json (no se incluye en frontend). El mapa de UUID completos se conserva en backend/scripts/demo_models.json. Las etiquetas de ilustración en demoPhotoTags.json usan únicamente un sufijo sintético y no sirven para consultar, autorizar ni identificar una unidad.

Para medir el recorrido interno a 390 px, ejecutar con DEMO_EMPLEADO disponible y la muestra recién creada: `cd frontend && node scripts/performance.cjs 8023`. Las mediciones históricas del visitante no son comparables a esta secuencia autenticada.
