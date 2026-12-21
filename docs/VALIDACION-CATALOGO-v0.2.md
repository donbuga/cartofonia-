# Cartofonía | PoC 0.2
## Enriquecimiento automático, cobertura y notoriedad
**Fecha de observación:** 21 de diciembre de 2026  
**Estado:** avance técnico validado; no listo para lanzamiento público.

### 1. Resumen ejecutivo

En comparación con la PoC 0.1, se obtuvo una mejora sustancial y reproducible de adquisición y géneros con APIs gratuitas. Se amplió el catálogo de 139 a 226 grupos de lanzamiento y de 21 a 54 artistas, conservando todo el catálogo original. El origen estricto y las fechas siguen siendo sólidos dentro de la muestra, pero los nuevos 87 grupos requieren comprobar tipos secundarios (p.ej. recopilatorio, en vivo) y el estado de edición antes de declararlos álbumes oficiales/de estudio. Los filtros de idioma e instrumental no alcanzaron cobertura adecuada para una aplicación pública. El filtro de notoriedad demostró un riesgo de falsos positivos culturales: ListenBrainz es útil como métrica bruta, no como medida de fama.

### 2. Comparación cuantitativa

| Métrica | PoC 0.1 | PoC 0.2 |
|---|---:|---:|
| Grupos de lanzamiento | 139 | 226 (+87) |
| Artistas | 21 | 54 (+33) |
| Países | 9 | 9 |
| Artistas con origen documentado | 20/21 | 53/54 |
| Álbumes elegibles por país estricto | 130/139 (93,5%) | 217/226 (96,0%) |
| Año documentado | 139/139 | 226/226 |
| Género del álbum | 46/139 (33,1%) | 172/226 (76,1%) |
| Idioma cantado confirmado | 3/139 (2,2%) | 9/226 (4,0%) |
| Instrumentalidad conocida (sí/no) | 5 | 14 |
| Exclusivamente instrumentales documentados | 2 | 5 |
| Métrica de oyentes disponible | 21/21 | 54/54 |
| Clasificados por proxy (no fama) | 21/21 | 50/54 |
| Tracklists de edición documentados | 2 | 2 |
| Enlaces exactos a álbum fuera de aplicación | 2 | 2 |

De los 126 álbumes que ganaron un género en la versión 0.2, 72 eran álbumes ya existentes sin género y 54 son nuevos con género. Se identificaron pistas de idioma P407 en 115 álbumes (110 carecen de idioma cantado confirmado); referencias Wikidata a pistas en 10 y una pista de ausencia de contenido lingüístico en 1. Estas pistas no constituyen un tracklist comprobado ni prueban el idioma efectivo del sonido. Los nueve aumentos editoriales (seis álbumes con idioma cantado y tres instrumentales) requirieron comprobación de fuentes, no fueron inferidos automáticamente.

### 3. Arquitectura experimental y adquisición

1. MusicBrainz es el identificador común: MBID de artista y release-group. El endpoint directo MusicBrainz WS/2 respondió HTTP 403 en este entorno. El bloqueo observado no demuestra que el servicio esté caído para otros clientes.
2. Wikidata: nueve consultas de cohortes por país, con P495 (país de origen, grupos), o coincidencia de P19/P17 (lugar de nacimiento y país) y P27 (ciudadanía, personas), P434 (MBID). Se excluyeron identidades con evidencia de varios países y un identificador inválido detectado por respuesta 400; se recuperaron las métricas de los 39 IDs válidos en ese lote.
3. Descubrimiento de discografías: consulta P175 (intérprete) + P436 (MBID release-group). 43 artistas, 122 grupos candidatos, 120 con metadatos obtenidos. Se aceptaron 87 con tipo primario Album, fecha y composición exacta de un artista identificado. El criterio de muestreo es determinista, no representativo. No se dedujo país por lugar de grabación o de publicación. El área actual de MusicBrainz puede diferir del origen. Un artista ya existente, Tinariwen, mantiene origen ambiguo.
4. ListenBrainz metadata release_group: respuesta real de metadatos 139/139 en la muestra inicial y 120/122 grupos descubiertos. Se aceptaron etiquetas con identificador de género y votos positivos en el grupo de lanzamiento; no se copiaron etiquetas de artista a álbum. La fecha usada es la reportada en el grupo, no en la edición de portada.
5. ListenBrainz top-release-groups-for-artist: devolvió HTTP 401 y pidió token. Se abandonó esa ruta, sin intentar sortear autenticación. Wikidata permitió continuar sin credenciales ni un ranking por número de escuchas.
6. Scripts reproducibles y snapshots auditables. No hay llamada externa desde la aplicación de demo: los filtros operan sobre un catálogo local. La descarga en lote y la actualización periódica serían procesos fuera de navegación.

Fuentes técnicas:
- https://musicbrainz.org/doc/MusicBrainz_API
- https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html
- https://listenbrainz.readthedocs.io/en/latest/users/api/popularity.html
- https://www.wikidata.org/wiki/Wikidata:SPARQL_query_service

### 4. Calidad de los filtros

**País.** El país indica origen del artista. Las colaboraciones exigen unanimidad de créditos resueltos dentro de la selección. Ejemplo: 56 resultados elegibles para Chile, 38 Brasil, 31 Japón, 28 Alemania, 22 Mali, 14 Argentina, 11 Perú, 10 Etiopía y 7 Nigeria. Que exista un MBID no vuelve toda afirmación fiable: se debe conservar historial de fuentes y poder corregir contradicciones.

**Idioma.** Idioma confirmado es existencia de canto en ese idioma, no exclusividad. En las respuestas de Wikidata, P407 puede referirse al idioma de la obra o su denominación; no acredita el audio de la grabación. Se adjuntan candidatos y referencias sin permitir que generen coincidencias. La relación recording–work de MusicBrainz puede aportar señal, pero se descartan atributos ambiguos (instrumental, karaoke, traducción, medley, parcial). Se implementó y probó la extracción de candidatos con fixtures; no se ejecutó esa rutina con datos de la API MusicBrainz debido a su 403. La categoría zxx no implica instrumentalidad vocal estricta. Ver https://musicbrainz.org/doc/Work/Language y https://musicbrainz.org/relationship/a3005666-a872-32c3-ad06-98af558e99b0.

Ejemplos revisados manualmente (presencia, no cobertura exhaustiva):
- Solid State Survivor: inglés, pese a provenir de Japón. https://www.qobuz.com/us-en/album/solid-state-survivor-yellow-magic-orchestra/jl8rdosad3pbc
- Aman Iman / Tassili / Emmaar / The Radio Tisdas Sessions: tamashek. Su origen geográfico ambiguo todavía impide filtrarlos como exclusivamente malienses. https://pitchfork.com/reviews/albums/10055-aman-iman-water-is-life/ ; https://natlib.govt.nz/records/29936181 ; https://www.emptymirrorbooks.com/music-film/music-review-tinariwen-emmaar ; https://worldmusiccentral.org/songs-of-the-desert/
- Artaud: presencia de español. https://www.thatrecordgotmehigh.com/s7e349-pescado-rabioso-artaud-with-ale-campos/

**Instrumental exclusivo.** No confundir obra sin letra con álbum sin voces. Se agregaron Um violão na madrugada, À vontade y Tristeza on Guitar de Baden Powell mediante fuentes discográficas que clasifican los discos como instrumentales. No hubo audición exhaustiva de todas las pistas; la evidencia es documental. Fuentes registradas por MBID en el archivo manual de verificación. No se aceptaron simples etiquetas de artista ni ausencia de idioma.

### 5. Notoriedad: prueba y limitación crucial

Comparación por país sobre 295 artistas de referencia con oyentes positivos e identidad no ambigua. Se seleccionaron de consultas Wikidata ordenadas por hash de MBID; no es muestra aleatoria de toda la música mundial: sobre-representa artistas con documentación en Wikidata/MusicBrainz y usuarios ListenBrainz. Se excluye el propio artista del percentil; mínimo 20 referencias positivas. Se obtiene percentil por rango medio para empates.

Umbrales experimentales: muy baja presencia (<=500 oyentes y <= percentil 20), baja (<=2.000 y <= percentil 40), alta (>=10.000 y >= percentil 80); restantes con medición suficiente, intermedia; nulos, ceros, ambiguos o muestra insuficiente, desconocida. Estos valores fueron decisiones técnicas iniciales, no umbrales universales.

Mejora: Los Jaivas, Violeta Parra, Congreso, Quilapayún y Chabuca Granda dejan la etiqueta de baja presencia. No obstante, los cuatro candidatos brutos de baja presencia exigieron revisión:
- Álvaro Henríquez (70 oyentes): su identidad solista oculta su trayectoria en Los Tres. Fuente Biblioteca Nacional de Chile: https://www.memoriachilena.gob.cl/602/w3-article-97568.html
- Reminisce (49): la prensa nigeriana documenta gran reconocimiento local: https://tribuneonlineng.com/reminisces-new-album-el-hadj-set-new-rap-standards/
- TK (29): la agencia Andina documenta dos reconocimientos MTV y relevancia local: https://andina.pe/agencia/noticia-tk-sold-out-para-su-concierto-reencuentro-610654.aspx
- Profetas y Frenéticos (23): candidato provisional, con reseña de impacto acotado del proyecto en contraste con la carrera de su integrante Claudio Narea. https://www.musicapopular.cl/grupo/profetas-y-freneticos/

La regla final bloquea candidatos de presencia baja cuando no hay revisión o hay contradicción. Resultado: 14 alta presencia, 35 intermedia, 1 baja revisada, 0 muy baja, 4 desconocidas. No se ha logrado aún automatizar un filtro de poca fama. El usuario debe poder descubrir por país, género, década y azar sin depender de esta dimensión. Las métricas de presencia no representan calidad ni ingresos. La consulta automática de afiliaciones a grupos mediante P463/P527 agotó su tiempo en este entorno, por lo que no se la presenta como solución comprobada.

### 6. Pruebas de software

- 28/28 tests Node (19 de regresión inicial + 9 nuevos); paridad JS/SQLite de 504 condiciones de la base anterior y 540 de la nueva, 1.044 combinaciones en total.
- 15/15 comprobaciones HTTP locales: país estricto, Brasil + instrumental, tamashek, categorías de notoriedad, artista, azar, errores y facetas.
- HTML autónomo generado y módulo JavaScript verificado con node --check. No se hizo inspección interactiva o visual en móvil/escritorio.
- Fichas muestran pistas de idioma separadas de lo confirmado y aviso del tipo primario de grupos nuevos. No se implementó el mapa definitivo, las portadas reales ni despliegue público.

### 7. Decisión de viabilidad

| Funcionalidad | Estado |
|---|---|
| Origen estricto, año, combinación de filtros, aleatorio y catálogo local | Viable en la muestra |
| Enriquecimiento de género por álbum | Viable, aún incompleto |
| Adquisición gratuita de discografías | Viable vía Wikidata + ListenBrainz, cobertura no exhaustiva |
| Idioma e instrumental con criterios estrictos | Viable en ingeniería, insuficiente en evidencia automática |
| Poco conocido / underground | No validado como automatización sin sesgo; se recomienda proxy explícito + revisión |
| Enlaces exactos y portadas | Pendientes de enriquecimiento y verificación |

### 8. Siguiente paso recomendado: MVP de exploración con catálogo confiable

Empezar la siguiente fase en dos frentes:
1. Diseño y construcción del MVP de atlas editorial: mapa seleccionable responsive, vitrina regenerable, filtros de país/década/género, tarjetas de portada/artista/álbum, ficha y enlaces externos. Priorizar las dimensiones que ya funcionan. Mostrar cobertura y no ofrecer resultados inventados.
2. Pipeline de datos ampliable: lote de prueba de 100 álbumes estratificados con revisión ciega de idiomas/instrumental, contrastar candidatos automáticos con catálogo editorial, validar tipos secundarios y estado oficial de 87 grupos nuevos, investigar reconocimiento local independiente y afiliaciones. Para el lanzamiento, exigir exactitud revisada de 95% en criterios estrictos como meta propuesta, sin confundir exactitud con cobertura; no mostrar como confirmado lo que no se puede acreditar. Las funciones idioma/instrumental y notoriedad pueden habilitarse como experimentales con resultados parciales o permanecer desactivadas hasta superar criterios de aceptación acordados.

Infraestructura a decidir antes de desplegar: catálogo estático o SQLite en tareas de actualización y exportación de JSON, frontend TypeScript responsivo, alojamiento estático gratuito sujeto a límites de uso. Sin reproducción ni alojamiento de música. No se incurrió en compras ni servicio de pago, y no se desplegó nada públicamente.
