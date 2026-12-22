# Contraste de candidatos de artista mediante MusicBrainz

El importador de lanzamientos solo puede incorporar álbumes de artistas con identidad y país de origen ya contrastados. El paso de identidad puede demorarse si la API no responde; el volcado JSON oficial de artistas permite otra vía de acceso a datos publicados para descarga masiva.

## Adquisición y criterios
- Solo se buscan candidatos de la cola identificados por MBID y QID de Wikidata, cuyo origen se documentó previamente (P495 para grupos, P27 y P19/P17 concordantes para personas).
- La entrada del volcado `artist.tar.xz` debe corresponder al mismo MBID, nombre no vacío y tipo esperado. Se descartan conflictos de país, códigos del lugar de inicio y vínculos a otro QID. No se usa el país asociado de MusicBrainz como prueba independiente de nacimiento o formación.
- No se descargan imágenes, audio, valoraciones, etiquetas ni información suplementaria de género. Se proyectan únicamente los campos esenciales de identidad y enlaces de Wikidata relevantes.
- Si el contraste resulta positivo, el trabajo pasa a discografía. Su procedencia (fuente de Wikidata, MusicBrainz y volcado fechado con hashes y rango) queda en la cola. No se publica el artista hasta obtener un álbum verificado.
- La cola del volcado de artistas tiene un cursor independiente. Se verifica el XZ por bloque, no la firma del archivo completo. Los lunes, miércoles y viernes el flujo normal de álbumes puede utilizar las nuevas identidades. El flujo de artistas se programa los domingos a las 02:17 UTC, con 128 MiB por ejecución y solo si hay candidatos pendientes.
- No altera pausas o estados de proveedores de API. No altera el catálogo ya publicado, ni requiere una publicación nueva cuando solo cambian los trabajos pendientes. Comparte el bloqueo de escritura con los otros importadores.
- Un volcado retirado se reemplaza por otro más reciente; si el anterior no terminó, se aproxima una nueva zona por posición relativa. No es una garantía de recorrido completo entre archivos diferentes. El mecanismo no repite deliberadamente el prefijo de todos los snapshots.

Fuentes: https://musicbrainz.org/doc/Development/JSON_Data_Dumps y https://musicbrainz.org/doc/Artist.
