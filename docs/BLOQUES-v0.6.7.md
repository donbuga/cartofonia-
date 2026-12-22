# Adquisición progresiva de MusicBrainz

Cartofonía recorre el volcado JSON oficial y fechado de lanzamientos por bloques XZ, sin descargar el archivo completo ni usar la API de búsqueda. Se obtienen la cabecera, el pie y el índice del flujo mediante HTTP Range. El índice determina la posición y el tamaño de cada bloque.

## Ejecución y protección

- GitHub Actions: lunes, miércoles y viernes a las 03:17 UTC, o manualmente con `snapshot=auto` y `budget_mib=128`. Presupuesto configurable entre 16 y 256 MiB. El presupuesto incluye las peticiones de índice y solapamiento. Cada ejecución tiene límites de tiempo, tamaño de línea, memoria y disco.
- La cola persistente conserva la fuente, identidad del índice, tamaño remoto, posición del miembro TAR y siguiente bloque. Se procesa el solapamiento para recuperar registros que cruzan una frontera sin volver a importar los registros completos ya recorridos. Si la fuente cambia o se corrompe, se cancela antes de escribir. Si el volcado desaparece (404) o termina, se busca uno más reciente; no se eluden respuestas de limitación o acceso.
- La primera ejecución sobre el volcado del 22 de diciembre puede retomar después del prefijo de 128 MiB de v0.6.6 cuando su procedencia verificada está presente en el catálogo. La frontera se solapa para no perder registros que cruzan la muestra.
- Se verifica el índice y cada bloque reconstruido con el mecanismo de integridad XZ. La procedencia guarda la huella SHA-256 de las peticiones de rango y sus bytes, además de la huella del índice y los bloques cubiertos. **No equivale al SHA-256 del archivo completo ni a verificar su firma completa.**
- Se admiten flujos XZ únicos, indexados y con comprobación de integridad. Si el formato oficial cambia, la descarga falla de forma segura.
- Solo se importan ediciones oficiales, álbumes con crédito verificable y listas completas; no se infieren género, idioma, instrumentalidad ni origen. El material copiado se limita a los campos de metadatos CC0. Las portadas son referencias externas.
- La escritura conserva el catálogo previo, verifica la selección, sus hashes y la cola. Un lote sin coincidencias avanza el cursor sin volver a publicar el mismo catálogo. No sobrescribe listas existentes. Si un lote supera el presupuesto de importación, se debe reducir el rango y volver a ejecutar. Se mantienen los límites de representación por artista/país para privilegiar diversidad.
- Desde v0.6.9, si un volcado es retirado antes de recorrerlo, se elige una posición proporcional como ancla de exploración en el siguiente. Es una muestra aproximada, no una continuación exacta: no se presume que las posiciones en dos archivos sean equivalentes. Los artistas conocidos pueden cambiar entre ejecuciones y no se promete cobertura exhaustiva.

## Pruebas

`python3 -m unittest discover -s test -p 'test_dump*.py'` prueba TAR/XZ multibloque real, continuidad, integridad y selección. `npm test` valida importación, almacenamiento y experiencia web. `npm run build` verifica la publicación.
