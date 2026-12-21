# Cartofonía · Expansión del catálogo v0.6.2

Fecha: 21 de diciembre de 2026. Se conserva el contrato v1 del frontend y el store
versionado de v0.6.1. La optimización de índice y fichas queda para v0.6.3.

## Operación
El escritor diario usa el mismo presupuesto de MusicBrainz para ambas fases.
Wikidata y ListenBrainz tienen circuitos independientes; una pausa de MusicBrainz
no impide guardar candidatos nuevos. Un lote de push procesa hasta 1 página de
Wikidata y una consulta de métricas, y respeta la pausa previa. La ejecución
programada procesa hasta 3 páginas de 24 candidatos, una consulta de hasta 25
artistas y hasta 100 trabajos repartidos entre expansión y listas. No se
construye el frontend con consultas de proveedores.

1. Prioridad por países sin cobertura o con pocos artistas; lista inicial de
   35 países compatibles con el mapa. La cuota objetivo es 10 artistas por
   país, no un requisito. Los candidatos permanecen separados hasta confirmar.
2. Wikidata filtra MBID único, un solo país de origen de grupo o, en personas,
   ciudadanía y país de nacimiento concordantes. MusicBrainz contrasta tipo,
   identidad exacta y cualquier evidencia geográfica disponible. Los
   conflictos quedan sin publicar.
3. Se obtiene la discografía del artista en páginas de hasta 50 grupos.
   Solo Album, todos los créditos conocidos; para esta ingesta conservadora
   se automatizan únicamente créditos de un solo artista. Grupos de otros
   tipos o créditos múltiples quedan excluidos de la incorporación automática.
   La edición oficial se comprueba contra el release-group y el artista.
4. Hasta 5 álbumes por nuevo artista; hasta 10 para artistas que ya existían
   al iniciar su trabajo. Se priorizan álbumes sin tipo secundario cuando hay
   candidatos disponibles, sin excluir discos en vivo o recopilaciones.
5. Cada tercera posición empatada de selección favorece una presencia
   positiva menor en ListenBrainz; los demás candidatos se ordenan
   determinísticamente por MBID, sin ranking comercial. Los nuevos artistas
   no reciben etiqueta de notoriedad hasta revisión y calibración. No se
   deducen idiomas, instrumentalidad ni géneros a partir de origen o títulos.
6. Si una edición tiene una lista completa se normaliza de inmediato. Si no,
   el álbum puede publicarse con la edición oficial comprobada y una tarea
   de canciones pendiente. La portada remota se referencia solo cuando la
   edición indica portada frontal disponible.
7. Las adiciones no cambian artistas, álbumes, listas ni portadas ya
   verificados. Se mantiene la referencia de migración con el mapa original
   de portadas, y se compara cada estado previo. La cola y cursor se
   versionan; las peticiones fallidas reprograman o detienen su proveedor.

Los datos y la cola son restaurables desde el historial de catalog-data.
El informe de Actions registra las adiciones reales, pendientes y errores
por proveedor. La expansión puede demorarse por cuotas, disponibilidad o
falta de evidencia. No se promete alcanzar 20 países o 400 discos en una
fecha específica. Las métricas de notoriedad existentes no se recalculan.

## Incorporaciones editoriales iniciales

Estas tres semillas tienen fuente geográfica (biografía de sello o artista),
identidad y álbum/edición documentados en MusicBrainz. Se conserva una muestra
mínima sin forzar consultas a una API pausada. Fecha de revisión: 2026-12-21.

| País | Artista | Álbum | Evidencia |
|---|---|---|---|
| Islandia | múm | Yesterday Was Dramatic – Today Is OK (1999) | [Morr Music](https://morrmusic.com/artists/mum), [grupo de lanzamiento](https://musicbrainz.org/release-group/d4346597-ab4c-3d5b-a704-7314bf19c462), [edición oficial](https://musicbrainz.org/release/edbf82ce-c1a4-3d72-aea9-dc56970bde71) |
| Colombia | Meridian Brothers | Cumbia siglo XXI (2020) | [biografía](https://www.meridianbrothers.com/meridianBrothers_bio.pdf), [grupo de lanzamiento](https://musicbrainz.org/release-group/7b7c55f7-1316-4598-bdcc-a2a294e943cb), [edición oficial](https://musicbrainz.org/release/62c9876f-f675-4281-86ae-c2427cef0361) |
| Senegal | Orchestra Baobab | Adduna Jarul Naawo (1975) | [World Circuit](https://www.worldcircuit.co.uk/artists/orchestra-baobab/), [grupo de lanzamiento](https://musicbrainz.org/release-group/1aae0b4f-9905-42e0-8f12-2832d11cb376), [edición oficial y portada](https://musicbrainz.org/release/9d867435-1247-4cc9-b7a0-ddcb15278410/cover-art) |

Fuentes técnicas: [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API),
[Wikidata Query Service](https://www.mediawiki.org/wiki/Wikidata_Query_Service/Implementation),
[ListenBrainz Popularity API](https://listenbrainz.readthedocs.io/en/latest/users/api/popularity.html).
Respetar las licencias descritas en [arquitectura](ARQUITECTURA-CATALOGO-v0.6.md).

## Límites explícitos
- La identificación automática no equivale a una auditoría editorial exhaustiva
  de los datos de terceros: el objetivo de 100 álbumes revisados y los objetivos
  de cobertura ampliada se medirán conforme se incorporen registros reales.
- No se asigna notoriedad nueva automáticamente. No se amplía el criterio de
  idioma/instrumentalidad por aproximación. Para créditos múltiples, personas
  con origen ambiguo o identidades redirigidas se requiere revisión.
- El catálogo de frontend sigue siendo monolítico. La próxima versión medirá
  el tamaño, separará índices de detalles y probará paridad de filtros.
