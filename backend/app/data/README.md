# Lista local de contraseñas comunes

Lista combinada de **3.798 digest SHA-256 distintos y elegibles** (12–128 caracteres antes de `casefold()`), sin contraseñas en claro ni pares usuario/contraseña. Solo comprobación local para el registro/cambio/recuperación de clave; jamás se consulta un servicio externo con una contraseña.

## Fuentes y transformación reproducible

1. Fuente primaria [Dropbox/zxcvbn](https://github.com/dropbox/zxcvbn), archivo `data/passwords.txt`, commit `67c4ece9efc40c9d0a1d7d995b2b22a91be500c2`: [fuente fijada](https://github.com/dropbox/zxcvbn/blob/67c4ece9efc40c9d0a1d7d995b2b22a91be500c2/data/passwords.txt). MIT, incluida en `zxcvbn-LICENSE.txt`.
   - SHA-256 del archivo fuente: `6313cc5ef683a0461416318ee3b16f3d771a3cd10ea2aae54571d27ff95d951f`.
   - Leer UTF-8, separar cada una de 47.023 filas en dos columnas (término, frecuencia entera), conservar términos de 12–128 caracteres (los menores ya se rechazan), aplicar `casefold()` y SHA-256 de UTF-8, deduplicar. **298 digests** iniciales.
   - SHA-256 del artefacto inicial ordenado (un digest hexadecimal por línea, LF final): `da51da9a23503ea3c0ca3d3fa1906650b68e59d9360a04d373a38fab34ec84ed`.
2. Fuente complementaria mantenida por [SecLists](https://github.com/danielmiessler/SecLists) (MIT, incluida en `SecLists-LICENSE.txt`), corpus de palabras de contraseña comunes XATO, **solo archivo password-only sin frecuencias individuales, cuentas, usuarios ni pares de credenciales**: [archivo fijado por commit](https://github.com/danielmiessler/SecLists/blob/04314e6b06dc07e80da2f83175838c09f0bb0911/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt). No se accedió al corpus original de pares de cuentas ni a otras listas del repositorio; la atribución procede del nombre y documentación del corpus agregado.
   - Commit `04314e6b06dc07e80da2f83175838c09f0bb0911`; SHA-256 del archivo fuente `424a3e03a17df0a2bc2b3ca749d81b04e79d59cb7aeec8876a5a3f308d0caf51`; 1.000.000 líneas UTF-8, 8.557.632 bytes. Licencia MIT declarada por el repositorio distribuido.
   - Transformación: iterar líneas respetando orden de archivo, retener solo palabras de 12–128 caracteres ASCII alfanuméricos con al menos una letra (excluir conservadoramente valores puramente numéricos, delimitadores, correos, caracteres de control y puntuación), aplicar `casefold()`, SHA-256 de UTF-8. Descartar duplicados contra la lista inicial y contra sí misma. Detener al incorporar exactamente 3.500 digests nuevos (última línea leída: 382.773), sin exportar ni imprimir texto original.
   - El volumen se acota deliberadamente para el despliegue académico gratuito; el listado resultante no pretende incorporar el corpus crudo.

## Integridad y límites

Unir ambos conjuntos, ordenar lexicográficamente, escribir un digest hexadecimal por línea con LF final. Archivo final `common_password_hashes.txt`: **3.798 líneas, 246.870 bytes**, SHA-256 `bda50159bd22943d1b29a31ada1562bf2ec46c44f321381a876811885d94049a`. Se comprueba antes de usar.

SHA-256 aquí es exclusivamente una comparación de diccionario público, **no el algoritmo de almacenamiento de contraseñas**, que permanece Argon2id. No se almacenan contraseñas en claro, identificadores de cuentas, pares de credenciales ni datos de usuarios de Atelier. La lista inicial local, ambos diccionarios históricos y su combinación constituyen una defensa ampliada pero **no exhaustiva** de toda filtración contemporánea; revisar y actualizar periódicamente mediante una fuente autorizada. No transmitir contraseñas.
