# Cartofonía v0.6.4 · Adquisición equilibrada

## Diagnóstico de producción

El [job de adquisición del 22-12-2026](https://github.com/donbuga/cartofonia-/actions/runs/51062841108) terminó técnicamente con éxito, sin cambios musicales. Registró 28 solicitudes a MusicBrainz, 6 errores, 48 candidatos nuevos y 0 álbumes/artistas incorporados. El circuito se abrió durante expansión; la fase posterior de pistas no hizo peticiones. El snapshot mantuvo 229 álbumes, 57 artistas, 12 países, 155 listas y 1.783 pistas.

En la cola de ese snapshot había 74 listas sin completar (70 pendientes y 4 en reintento), 71 nuevos candidatos en proceso, 56 artistas existentes con discografía pendiente y una identidad en revisión. De los nuevos candidatos, 21 ya habían sido contrastados con MusicBrainz. Se observaron respuestas 503 y errores genéricos de conexión/JSON; no se puede determinar la causa concreta de cada fallo previo, porque no se registraba su categoría. La API documenta limitación por aplicación, IP y carga global: un 503 no demuestra por sí solo que hayamos excedido nuestra cuota.

## Cambios

- Un solo cliente MusicBrainz compartido, intervalo mínimo 3 s entre inicios, 25 s como máximo por petición y los presupuestos anteriores (250 solicitudes y 12 min). Ante 403 se mantiene revisión manual; ante 429 se pausa inmediatamente respetando Retry-After; los errores reiterados conservan circuito abierto. Nunca se cambian IPs ni se ignoran las pausas.
- Se reserva aproximadamente un tercio de los trabajos para listas de canciones y dos tercios para expansión, alternando lotes de hasta 2 y 4 trabajos respectivamente. El turno se persiste; si una fuente se interrumpe, la otra clase de trabajo tiene oportunidad al reanudar. Wikidata y ListenBrainz se consultan una sola vez por ejecución, también cuando MusicBrainz está en pausa.
- Primero se terminan grupos pendientes y discografías de nuevos candidatos verificados; cada siete pasos se permite una oportunidad para identidad. Se conserva prioridad por países con menos representación y, en empates, diversidad de selección. Límite suave de 96 nuevos candidatos pendientes antes de acumular páginas adicionales de Wikidata.
- Las listas pendientes intentan la edición oficial conocida (aunque no tenga portada), después la edición de portada si es distinta, y finalmente páginas de hasta cinco ediciones. Se almacena el cursor por número de resultados realmente recibidos; no se declara que no hay lista si existen páginas por consultar. No se aceptan bootlegs, listas incompletas ni ediciones de otro grupo. Para álbumes nuevos se prefiere una edición oficial elegible con lista completa cuando existe en la página; se incorporan los géneros positivos documentados de MusicBrainz sin inferir idioma o instrumentalidad.
- Diagnóstico por endpoint: consulta de artista, discografía, búsqueda de ediciones y consulta de edición. Distingue timeout, conexión, JSON inválido, estructura incompleta y estados HTTP. El informe incluye diferencias de cobertura; los tiempos de espera, cursores y turno se conservan en la cola existente. Esta cola no cambia el ID musical si no se añadieron datos.
- En el mapa se sustituye el botón accesible del polígono de países con catálogo por un marcador circular, con dot visible y área de interacción mayor. Se mantienen clics sobre las superficies y la lista. Esto evita seleccionar otro país por el centro de la caja de un polígono estrecho como Chile. La cobertura cuenta los países de álbumes con créditos completos y todos los orígenes confirmados.

## Verificación

Los fixtures automatizados prueban alternancia, prioridad de candidatos contrastados, paginación de ediciones y reintentos sin pérdida de fuentes, pistas o portadas. Ningún fixture sintético se publica. El crecimiento real depende de la respuesta de los proveedores en las siguientes ejecuciones; no se rellenan campos ni se fuerzan cuotas. El workflow diario continúa vigente.

Referencias:
- [MusicBrainz API: browse, filtros y paginación](https://musicbrainz.org/doc/MusicBrainz_API#Browse)
- [MusicBrainz API: límites](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting)
