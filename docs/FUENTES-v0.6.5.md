# Fuentes de metadatos complementarias — v0.6.5

## Decisión y alcance

Cartofonía publica datos en un sitio y repositorio públicos y gratuitos. MusicBrainz
sigue siendo la autoridad para identidad, origen contrastado y estado oficial de ediciones.
No se sustituye la comprobación por coincidencias aproximadas de títulos o nombres.
La nueva fuente no añade servicios de pago, cuentas de plataformas ni claves.

| Fuente | Evaluación | Decisión |
|---|---|---|
| Wikidata | Datos estructurados CC0, identificadores de artista P434, release group P436, edición P5813, relación edición P629, tracklist P658 y recuento P2635. Cobertura irregular de ediciones y pistas. | Integrar consulta complementaria de ediciones y listas verificables. |
| MusicBrainz | Núcleo CC0, datos suplementarios CC BY-NC-SA. API con límites y posibles 503. Dumps disponibles. | Conservar autoridad de identidad y edición; endurecer control de fallos. Estudiar importación offline de subconjuntos de dumps en el futuro. |
| Discogs | La API distingue datos CC0 de restringidos y establece condiciones de actualidad y caché. | No usar API como origen automático del catálogo persistente. Evaluar dumps y condiciones separadamente. |
| Spotify, YouTube, YouTube Music | Plataformas de escucha; Cartofonía no depende de su API de reproducción ni de sus recomendaciones. | Mantener enlaces externos, no importar catálogos de streaming. |

Referencias oficiales:
- https://www.wikidata.org/wiki/Wikidata:Main_Page
- https://www.wikidata.org/wiki/Wikidata:WikiProject_Music/en
- https://www.wikidata.org/wiki/Property:P5813
- https://www.wikidata.org/wiki/Property:P658
- https://www.wikidata.org/wiki/Property:P2635
- https://musicbrainz.org/doc/MusicBrainz_Database
- https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting
- https://support.discogs.com/hc/en-us/articles/360009334593-API-Terms-of-Use

## Flujo

1. Antes del lote MusicBrainz, consultar con el mismo cliente Wikidata usado para
   descubrir artistas. Seleccionar hasta 16 trabajos elegibles, priorizando ediciones
   oficiales previamente comprobadas y grupos pendientes de expansión. No consultar si
   el proveedor está bloqueado o en pausa.
2. Exigir MBID exacto de grupo y artista, crédito único y enlace inequívoco de edición.
   Guardar la pista de búsqueda en la cola interna de adquisición (rama catalog-data,
   no se exporta al navegador). No modificar metadatos existentes.
3. Para publicar una lista exclusivamente desde Wikidata: exigir la edición oficial
   ya comprobada en el catálogo, entidad separada asociada al grupo y a ese mismo MBID
   de edición, número total explícito, títulos explícitos (P1476), todas las posiciones
   consecutivas y sin duplicados. No atribuir distribución en discos no indicada.
   Mostrar enlace a Wikidata y conservar el ID de edición MusicBrainz comprobado.
4. Si solo hay una pista de búsqueda, intentar lookup directo de esa edición en el
   flujo normal MusicBrainz, verificar estado oficial y grupo (y crédito completo al
   añadir álbum nuevo). Si no sirve, continuar el procedimiento de búsqueda.
5. Ausencia / insuficiencia de datos no significa ausencia de álbum o canciones:
   reconsultar Wikidata después de 30 días, o esperar al menos un día tras un fallo.
   Un 403 bloquea la fuente y un 429 o circuito de fallos la pausa. No evitar pausas.

La limitación de resultados se detecta y descarta antes de interpretar listas.
El informe diario distingue destinos consultados, filas, pistas de búsqueda de edición y
listas completadas por Wikidata; los incrementos se contabilizan por resultado real.
El lote conserva los datos anteriores por hash de regresión. No se publican los fixtures
de pruebas. El frontend conserva el mismo diseño y carga diferida de fichas.

## Limitación

Wikidata no es un sustituto masivo de MusicBrainz. Su cobertura para música poco
conocida puede ser escasa; la nueva consulta no garantiza encontrar canciones o nuevas
ediciones. El valor del proveedor se debe medir con resultados efectivos. Una fuente
adicional de datos descargables CC0 podría permitir crecimiento offline posterior.
