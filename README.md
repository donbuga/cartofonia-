# Cartofonía · MVP v0.6.10

Atlas editorial de descubrimiento musical. React + TypeScript + Vite. Sin reproducción, búsqueda directa de música, login, base de datos remota ni claves de API.

## Desarrollo

Requiere Node.js 22.12+ y npm. Recupera primero la rama de datos (en un checkout limpio; no subas los JSON exportados a main):

```sh
git clone --single-branch --branch catalog-data https://github.com/donbuga/cartofonia-.git .catalog-data
npm ci
npm run catalog:export
npm run dev
npm test
npm run build
npm run preview
```

El catálogo versionado en `main/public/data` es el fixture piloto original (2 listas de canciones). Para trabajar exclusivamente sobre esos datos sin clonar la rama de producción, ejecuta `npm run catalog:fixture` antes de iniciar Vite. La publicación de GitHub Pages siempre usa el snapshot verificado de `catalog-data`, nunca ese fixture.

`npm run build:standalone` genera el HTML autónomo, con mapa, catálogo y tipografías integrados. Los filtros funcionan sin servidor, pero las portadas y los enlaces externos necesitan Internet. La URL de filtros compartible está disponible en HTTP/HTTPS, no en el archivo local. El contenido de `dist/` debe servirse vía HTTP.

Para restaurar los fixtures de main: `git restore public/data/catalog.json public/data/covers.json` y ejecutar `npm run catalog:fixture`. La rama `catalog-data` es la fuente persistente para producción; el frontend no la modifica.

## Arquitectura

- `src/domain/engine.ts`: filtros estrictos, ranking diverso, azar, muestra y cobertura.
- `src/domain/exploration.ts`: estado tipado, opciones y consulta URL.
- `src/data/catalog.ts`: carga, validación y caché de fichas estáticas por snapshot; `src/data/projection.mjs` comparte el contrato del índice compacto con el exportador.
- `src/components/`: mapa SVG, vitrina, filtros, resultados, fichas y portadas.
- `public/data/`: fixtures locales y artefactos de exportación, geometrías Natural Earth y referencias Cover Art Archive.
- `test/`: pruebas sobre catálogo real y comportamiento React.
- `docs/`: definiciones anteriores y evidencia de cobertura.

El motor combina OR dentro de cada dimensión y AND entre dimensiones, con tratamiento estricto de país y créditos: todo artista acreditado debe tener origen confirmado y sus países deben pertenecer a los seleccionados. No se relajan criterios ni se imputan idiomas, instrumentalidad o notoriedad. La vitrina se regenera con nuevas semillas; el orden de exploración evita concentraciones por artista y país. El sistema no recomienda según intereses comerciales.

## Publicación (GitHub Pages)

1. Usar el repositorio público `donbuga/cartofonia-` (independiente de `albumCovers`).
2. Subir la raíz de este proyecto (sin node_modules, dist y archivos temporales).
3. En **Settings → Pages → Build and deployment → Source**, elegir **GitHub Actions**.
4. Ejecutar el flujo «Verificar y publicar Cartofonía» en Actions o hacer push a main después de configurar Pages.
5. El entorno github-pages mostrará la URL final al terminar el deploy (prevista: https://donbuga.github.io/cartofonia-/). Comprobar la URL, recargar filtros, mapa y portadas y ver la web desde móvil.

El workflow verifica el snapshot, ejecuta pruebas y compila antes de desplegar. Vite usa base relativa (`./`), sin rutas de servidor ni API privada. La publicación no consulta MusicBrainz ni requiere la caché de Actions.

## Datos, límites y licencias

La ingesta periódica de artistas, álbumes y pistas está separada del despliegue. La expansión v0.6.2 usa candidatos documentados, cuotas objetivo y verificación previa a la publicación. Los metadatos del piloto conservan procedencia y límites descritos en docs. Las portadas se consultan por referencia remota (no se distribuyen copias); respetar derechos correspondientes y aceptar que algunas no carguen. Natural Earth es dominio público. Las fuentes DM Sans, DM Mono y Fraunces incluyen su licencia OFL en public/fonts y en el HTML autónomo. Las condiciones de las fuentes de metadatos deben seguir respetándose según el tipo de dato. Licencia de código del proyecto pendiente de decisión del propietario.

Los enlaces exactos de álbum son muy escasos; los enlaces de búsqueda de Spotify/YouTube son alternativas claramente identificadas. No se alojan ni reproducen pistas. La clasificación de baja presencia es experimental: una sola candidata revisada; no equivale a popularidad real. El catálogo todavía no es representativo de la música mundial.

## Catálogo persistente (v0.6.1)

- **`main`**: aplicación, esquema, pruebas y referencia de migración `data/migration-floor.json` (huellas de los 226 álbumes, 54 artistas, 155 listas y 1.783 pistas recuperadas del último artefacto publicado de v0.5). El snapshot no depende de una caché que pueda caducar.
- **`catalog-data/catalog-store`**: fragmentos NDJSON por primer dígito del MBID, portadas, cola de trabajos y manifiesto con hashes, cobertura, procedencia y orden. Se conserva el historial Git de las versiones verificadas. El archivo `data/snapshot.json` de la web identifica el catálogo desplegado.
- **`scripts/export-catalog.mjs`** valida hashes, integridad y la referencia de migración y genera el contrato v2: manifiesto, índice compacto y fragmentos diferidos. El formato v1 se conserva solo para tests y HTML autónomo; no se despliega.
- **`scripts/refresh-catalog.mjs`** orquesta la expansión y adquiere listas pendientes, normaliza ediciones oficiales completas y registra reintentos, tiempos y fallos. No reemplaza una lista verificada. Presupuesto de 12 minutos, máximo 250 peticiones, 3 segundos entre inicios de peticiones a MusicBrainz, backoff por proveedor y circuito abierto ante 403 o errores reiterados. La expansión comparte sus límites de peticiones con el importador de pistas; v0.6.4 alterna pequeños lotes para no monopolizar el presupuesto.
- Dos workflows: **Verificar y publicar Cartofonía** (push/PR/manual; solo lee el catálogo y compila) y **Actualizar catálogo musical** (diario 05:37 UTC o manual; también prueba un lote acotado al cambiar los adaptadores o la configuración). El job de ingesta tiene permiso de escritura solo mientras necesita guardar cambios, comprueba la rama y nunca fuerza un push. Si cambia el snapshot, invoca el compilador reutilizable con el commit guardado. Si falta una publicación programada anterior, intenta recuperarla. Ausencia de cambios musicales no exige volver a publicar.
- Si MusicBrainz responde 403, la cola queda bloqueada por seguridad. Revisar el motivo antes de ejecutar manualmente el workflow con `resume_provider`; no utilizar ese control para evadir bloqueos.

Rollback/recuperación: conservar el puntero de commit de un snapshot previamente validado. Se puede reproducir exportando el store de ese commit con la versión de código correspondiente, y verificar su `snapshotId` antes de desplegar. No restaurar mediante un force-push ni publicar snapshots que fallen el mínimo de migración. Fallos de proveedor afectan la cobertura futura, no la información ya publicada. GitHub Actions puede perder avances locales de una corrida cancelada **antes del commit**, pero no los snapshots previamente escritos. El plan y sus criterios de transición están en [Arquitectura v0.6](docs/ARQUITECTURA-CATALOGO-v0.6.md).

Las búsquedas de álbumes van a Spotify, YouTube y YouTube Music; las búsquedas por canción a Spotify y YouTube Music. No se garantiza disponibilidad en esas plataformas. La lista identifica la edición y la fuente cuando están documentadas. Portadas remotas, ninguna música alojada.


## Expansión del atlas (v0.6.2)

- Los 35 países de `data/expansion-countries.json` están asociados a códigos ISO y QID. Las consultas a Wikidata son pequeñas y persistentes por país; se prioriza cobertura insuficiente, no volumen de escuchas.
- `data/expansion-seeds.json` registra tres incorporaciones editoriales con origen explícito y ediciones oficiales; pueden importarse sin acceso de la API.
- `scripts/expand-catalog.mjs` mantiene candidatos aparte del catálogo. Valida MBID exacto, tipo y país; solo incorpora artistas al encontrar un álbum elegible con edición oficial y créditos completos. En esta fase las colaboraciones nuevas quedan para revisión. No se fuerza una cuota.
- Meta inicial: 10 artistas por país; hasta 5 discos por nuevo artista y 10 por artista anterior. Preferencia parcial por menor presencia positiva en ListenBrainz, no etiqueta de fama; el resto de los candidatos sigue una selección independiente del número de oyentes. Géneros, idiomas, instrumentalidad y listas permanecen desconocidos cuando falta evidencia.
- La cola de expansión (cursores, candidatos, grupos, reintentos y estado por proveedor) vive dentro de `catalog-store/queue.json`, sin cambiar la identidad musical del snapshot cuando solo cambia la cola. Los registros originales y sus portadas permanecen protegidos. El presupuesto de MusicBrainz se comparte entre adquisición y pistas, reservando al menos un tercio de peticiones para pistas.
- Más detalles y fuentes: [Expansión v0.6.2](docs/EXPANSION-CATALOGO-v0.6.2.md).


## Escala del frontend (v0.6.3)

- La carga inicial trae el mapa, el manifiesto y el índice de descubrimiento. No descarga canciones, evidencias o enlaces de las fichas.
- Las fichas completas se solicitan al abrirlas, con rutas vinculadas al identificador del snapshot y caché LRU de hasta 24 fragmentos en memoria. Un fallo de detalle no interrumpe la exploración. Si el snapshot anterior ya no está publicado, la interfaz ofrece recargar.
- Filtros, facetas, discografías y ranking reutilizan índices en memoria; paginar no vuelve a ordenar el catálogo.
- La prueba de escala genera 10.000 álbumes sintéticos exclusivamente durante los tests; jamás se exportan a producción. Consulta [la arquitectura y resultados](docs/ESCALA-FRONTEND-v0.6.3.md).


## Adquisición equilibrada y precisión del mapa (v0.6.4)

Se alternan lotes de listas pendientes y expansión de álbumes, priorizando candidatos ya verificados, con cursores persistentes para las ediciones y un turno de continuación. El diagnóstico distingue estado HTTP, agotamiento de tiempo, JSON y forma de respuesta por endpoint. Se conserva el bloqueo ante 403 y se pausa inmediatamente ante 429. La cola de candidatos limita el descubrimiento adicional para evitar acumular cientos de identidades sin discos.

Los países con catálogo tienen un marcador accesible con un área de pulsación independiente del polígono; las superficies geográficas y la lista de países siguen disponibles. La cobertura de países cuenta solo orígenes confirmados que aparecen en álbumes con créditos completos.

[Diagnóstico y criterios de esta iteración](docs/ADQUISICION-v0.6.4.md).

## Fuentes complementarias (v0.6.5)

- **Wikidata**: consulta por lotes de hasta 16 álbumes con canción pendiente o grupos en cola. Un ID de edición inequívoco se usa como pista para una consulta directa a MusicBrainz; no acredita por sí solo una edición oficial.
- Una lista de canciones estructurada en Wikidata se puede publicar sin usar MusicBrainz en ese lote únicamente si la edición oficial ya se había verificado, la entidad de edición es distinta del grupo y coinciden identidad, número de canciones y posiciones consecutivas. Se muestra la fuente real; no se deducen discos, duraciones ni idiomas.
- Si Wikidata no tiene datos suficientes, sigue el flujo MusicBrainz. El circuito abre antes si al menos 50 % de 6 o más peticiones recientes fallan; cada proveedor respeta sus propias pausas.
- [Estudio y criterios de integración](docs/FUENTES-v0.6.5.md).

## Importación por lote (v0.6.6)

- Importador incremental de ediciones JSON de MusicBrainz: genera objetivos verificados, filtra el archivo comprimido en streaming y completa listas o agrega álbumes con procedencia explícita.
- Workflow manual de muestra acotada (128 MiB por defecto); importación local del archivo completo con SHA256 oficial. No se descarga el archivo completo en Pages ni se copia contenido suplementario.
- [Guía de ejecución y criterios de calidad](docs/IMPORTACION-v0.6.6.md).

## Recorrido incremental del volcado (v0.6.7)

- Importación por bloques XZ verificables, con cursor persistente; máximo 128 MiB por ejecución programada (lunes, miércoles y viernes).
- [Funcionamiento, límites y recuperación](docs/BLOQUES-v0.6.7.md).

## Bitácora personal y filtros con vista previa (v0.6.8)

- Guarda y recupera álbumes desde sus fichas en una bitácora local, sin registro ni backend. Las preferencias no afectan el orden de descubrimiento.
- Cada filtro muestra coincidencias contextuales y un recuento exacto del borrador antes de aplicar. No se relajan los criterios cuando hay cero coincidencias.
- [Definición y límites de la experiencia](docs/BITACORA-v0.6.8.md).

## Identidades desde el volcado de artistas (v0.6.9)

- Contraste semanal de candidatos con origen ya documentado en Wikidata, mediante bloques verificables de MusicBrainz, sin utilizar su API.
- [Criterios, presupuesto y limitaciones](docs/ARTISTAS-v0.6.9.md).

## Compartir y azar sin repetición (v0.6.10)

- Enlaces directos a álbumes y artistas a partir de su identificador estable, con opción de compartir desde sus fichas.
- El azar global y con filtros evita repeticiones dentro del conjunto disponible durante la visita. No emplea información de escucha ni popularidad.
