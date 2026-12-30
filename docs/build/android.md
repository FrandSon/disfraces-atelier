# Build Android — Fase 4

No instalar Android Studio, SDK, JDK ni Gradle en PC del estudiante. Proyecto nativo generado una vez mediante Capacitor; web compilada empaquetada localmente (webDir dist; server.url no establecido). El APK mínimo solo diagnostica health, no maneja credenciales ni datos. El login móvil real exige puente nativo de origen permitido y token opaco en memoria F5/F6; no asumir que el puente HTTP genérico de Capacitor es solución final de secretos.

## Matriz compatible verificada documentalmente
| Tecnología | Selección |
|---|---|
| Node | 24.24.0 (verificado local) |
| npm | 11.21.3 local, lockfile versionado |
| React / ReactDOM | 19.3.1 |
| TypeScript | 5.9.3 strict |
| Vite / plugin-react | 8.4.6 / 6.4.0 |
| Capacitor core/cli/android | 8.7.2 exactos |
| JDK | 21; runner Temurin, versión local OpenJDK 21.0.13.1 |
| Android SDK | compile/target 36; min 26 |
| Android Gradle Plugin | 8.13.0 (plantilla oficial) |
| Gradle Wrapper | 8.14.3-all; checksum archivo: ed1a8d686605fd7c23bdf62c7fc7add1c5b23b2bbc3721e661934ef4a4911d7c |
| Gradle Wrapper JAR | 7d3a4ac4de1c32b59bc6a4eb8ecb8e612ccd0cf1ae1e99f66902da64df296172 concordante con checksum oficial |

Fuentes oficiales verificadas: [Capacitor v8 upgrade](https://capacitorjs.com/docs/v8/updating/8-0), [guía JDK/SDK](https://capacitorjs.com/docs/v8/updating/plugins/8-0), [versiones target](https://capacitorjs.com/docs/v8/android/setting-target-sdk), [Vite](https://vite.dev/guide/), [checksum ZIP](https://services.gradle.org/distributions/gradle-8.14.3-all.zip.sha256), [checksum JAR](https://services.gradle.org/distributions/gradle-8.14.3-wrapper.jar.sha256). Compatibilidad completa aún requiere ejecución del workflow, no inferir éxito.

## Comandos y evidencias
Desde frontend: npm ci, npm test, npm run lint, npm run build, npx cap sync android. Se comprobó npm install lockfile, pruebas, lint, typecheck/build y add/sync Android. Manifest allowBackup=false, usesCleartextTraffic=false, solo permiso INTERNET, no push notifications/Firebase ni claves. No apuntar a servidor remoto en Capacitor; variable VITE_ATELIER_API_ORIGIN admite solo origen HTTPS sin ruta/credenciales. Sin origen autorizado se muestra estado explícito sin llamada de red; no declarar health móvil superado.

En runner GitHub Actions Linux estándar: instalar SDK platform 36/build-tools, Java21, npm ci, tests/lint, build/sync, ./gradlew --no-daemon :app:assembleDebug, apksigner verify, sha256sum y publicación de artefacto debug con expiración corta solo si el propietario autoriza el uso del repositorio público y verifica almacenamiento gratuito. No secretos en PR. Firma release queda para F8 con custodia. La compilación nativa **pendiente de ejecución**; SDK no disponible en este cloud y no se instaló Android en el PC. La APK no existe todavía. La conexión real en dispositivo y API HTTPS requieren aprobación del backend destino.

Ver política de [GitHub Actions billing](https://docs.github.com/en/actions/concepts/billing-and-usage): runners estándar de repos públicos gratuitos; almacenamiento de artefactos sujeto a cuota. Verificar disponibilidad del titular antes de habilitar ejecución remota.

Primer CI: JDK instalado, fallo en command -v sdkmanager; se añade acción android-actions/setup-android v4.0.4 fijada por SHA be39fa834029ff78f1a44aa3bb0819b8fc2bd8fd (tag oficial verificado), con paquetes SDK36 requeridos. Reintento pendiente.
