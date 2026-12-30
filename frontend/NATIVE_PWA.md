# Transporte híbrido y PWA — Fase 6

## APK Android

El cliente web utiliza el contrato cookie HttpOnly + CSRF. El APK empaqueta los mismos recursos de React, pero **no usa ni comparte esa cookie**: `AtelierNative` realiza HTTPS en Java mediante un OkHttp 5.5.1 dedicado, sin CookieJar, caché HTTP, redirecciones, reintentos automáticos ni tráfico claro. La negociación TLS y el nombre del host se validan mediante las reglas estándar de plataforma sin trust manager personalizado. Dependencia fijada: [Maven Central, OkHttp 5.5.1](https://repo.maven.apache.org/maven2/com/squareup/okhttp3/okhttp/5.5.1/).

- `VITE_ATELIER_API_ORIGIN` es variable **de compilación** (origen aprobado por el propietario, no un secreto). Gradle la valida y genera `BuildConfig.ATELIER_API_ORIGIN`. Solo HTTPS sin ruta, usuario, query ni fragmento. Vacía produce APK no configurado, no realiza peticiones; inválida falla compilación. Java revalida antes de usar.
- `ApiPolicy` comprueba método, ruta exacta de `/api/v1`, UUID v4, consultas permitidas sin duplicados ni traversal; no acepta URL absoluta, host arbitrario, fragmento, ruta codificada, cabeceras Cookie/Authorization introducidas por JS ni métodos ajenos al contrato. GET health/reset Android público; login exclusivamente por método dedicado; resto exige credencial nativa. Cabeceras permitidas: Idempotency-Key y marcador local X-Reauth-Token, este último asociado a propósito exacto.
- Login usa `/auth/android/login`; reset usa `/auth/android/reset`. Solo Java conserva bearer opaco en memoria del proceso. Java recibe reauth token real y devuelve **otro marcador local aleatorio**, no el token real, para inyectarlo exclusivamente al endpoint/purpose correcto. No entrega bearer, cookie, hash, CSRF ni token real de reauth al WebView. Tokens de activación y recuperación administrativos sí se muestran al titular autorizado según contrato; no se persisten.
- Logout purga referencias y reauth antes de transmitir revocación. Si offline, se limpia localmente y no se declara revocación remota confirmada; el servidor aplica TTL. La generación de sesión impide entregar respuestas antiguas al JS después de logout/clear/login. Cambio de contraseña o 401 también purga. No se utiliza Keystore porque no hay persistencia nativa en esta decisión; tras destrucción del proceso se exige autenticación nueva. La liberación de referencias en JVM no garantiza borrado físico instantáneo de la memoria.
- Capacitor 8.7.2 permite desactivar el registro de `CapacitorHttp` y `CapacitorCookies` con `disabled:true`; no se emplean estos puentes genéricos. En APK incluso debug se desactiva logging Capacitor (los argumentos pueden incluir credenciales) y debugging de WebView. AndroidManifest conserva `allowBackup=false`, `usesCleartextTraffic=false`. El HTML de build incluye CSP meta sin unsafe-inline/eval.
- Plazos nativos: conexión 5 s, lectura 10 s, petición completa 15 s, máximo 1 MiB solicitud, 2 MiB respuesta, dos trabajos simultáneos y cola 16. Una respuesta perdida no autoriza repetir un cobro con nueva clave. El servidor sigue siendo la autoridad de RBAC, CSRF web, límites, reauth, concurrencia e idempotencia.

El JS usa `nativeTransport.ts`: `isNative`, `nativeLogin` (identidad saneada), `nativeRequest<T>` (ruta/método/cuerpo/cabeceras permitidas; errores tipados), `nativeClear`. La petición health móvil pasa por la misma interfaz y origen fijo.

## PWA web

`registerPwa()` solo se ejecuta en web; agrega manifiesto de instalación y registra `/sw.js` únicamente en build de producción y contexto seguro. El manifiesto usa iconos PNG 192 y 512, idioma es y modo standalone.

El plugin Vite `atelierPwaBuild` genera el service worker después del build a partir de la lista **exacta** de assets con hash y el HTML fijo de shell. La huella del contenido determina nombre único de caché. El shell está versionado por huella aunque su URL fija sea `/index.html`. Precache sin credenciales, sin redirecciones, sin guardar el resultado de navegación. Solo assets exactos sin query; navegación offline sirve exclusivamente el shell estático conocido. Nunca se interceptan ni guardan `/api`, variantes codificadas, mutaciones ni URLs de otro origen. No se cachean queries privadas. Al activar se eliminan cachés propias estáticas antiguas; el logout/arranque purgan defensivamente cachés privadas propias. No se usan LocalStorage, SessionStorage o IndexedDB para credenciales o PII.

**La aplicación** revalida la sesión conectada y descarta datos privados en memoria al salir/expirar; SW no restaura sesiones. Si se rechaza registro/instalación, funciona la web normal.

## Evidencia de verificación local

- TypeScript estricto: PASS.
- Vitest focalizado: 9 pruebas PASS (`nativeTransport.test.ts`, `pwaBuild.test.ts`), proyección sin token, URL/cabeceras rechazadas, reset Android, errores tipados, allowlist exacta estática, no interceptar API/queries/mutaciones, purga y fallback offline.
- Java puro, JDK 21 + JUnit 4.13.2: 4 tests PASS de `ApiPolicyTest`, sin simular compilación Android.
- Vite build de producción con Tailwind: PASS, se comprobaron tamaño real de iconos, manifiesto, CSP meta y sintaxis de worker, tres entradas estáticas (HTML, JS/CSS con hash) sin API.
- APK completo todavía requiere GitHub Actions: compilar/debug-sign, prueba JUnit en Gradle, checksum y revisión. El entorno local no tiene SDK Android completo; ninguna afirmación de ejecución en teléfono físico, transporte real, instalación o TalkBack hasta contar con evidencia. El APK de laboratorio sin origen HTTPS configurado no se conecta a un servicio real.
- El APK debug es únicamente una compilación de prueba; las garantías de release firmado, almacenamiento (si se añade), resistencia frente a dispositivo comprometido y MASVS quedan sujetas a verificación posterior.

Comandos de comprobación: `npm run typecheck`; `npx vitest run src/nativeTransport.test.ts src/pwaBuild.test.ts`; `npm run build`. En runner Android habilitado: `npx cap sync android`, `cd android`, `./gradlew --no-daemon :app:testDebugUnitTest :app:assembleDebug`. No se necesita SDK en el computador del estudiante.

Para revisar PWA real, servir `dist` con el backend local autorizado, abrir Chrome/Firefox, confirmar manifest/Service Worker y CacheStorage, desactivar red y recargar; deben quedar únicamente shell y archivos estáticos, sin datos privados ni respuestas de API. Volver a conectar exige sesión válida. Probar instalación y la misma operación en un teléfono real posteriormente.
