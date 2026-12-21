# Cartofonía · Arquitectura de adquisición y actualización del catálogo (v0.6)

**Fecha:** 21 de diciembre de 2026  
**Estado:** diseño técnico propuesto para implementar; no modifica el sitio público v0.5.  
**Objetivo:** crecer desde el catálogo piloto a una colección diversa, trazable y gratuita, sin convertir Cartofonía en un servicio de reproducción o recomendación comercial.

## 1. Diagnóstico comprobado

El frontend actual es React/TypeScript/Vite y se publica en GitHub Pages. `public/data/catalog.json` contiene artistas, álbumes, metadatos, fuentes y pistas; `covers.json` contiene referencias remotas y `map.json` la cartografía. `src/domain/engine.ts` aplica las reglas de exploración y `src/data/catalog.ts` carga y valida los datos. La aplicación no consulta MusicBrainz para cada visita. Esta separación entre datos y navegación es una fortaleza que se conserva.

| Indicador | Base versionada en Git | Publicación comprobada v0.5 |
|---|---:|---:|
| Artistas | 54 | 54 |
| Álbumes/grupos de lanzamiento | 226 | 226 |
| Países con álbumes elegibles | 9 | 9 |
| Artistas con origen confirmado | 53 | 53 |
| Álbumes con género documentado | 172 | 172 |
| Álbumes con idioma cantado documentado | 9 | 9 |
| Álbumes exclusivamente instrumentales documentados | 5 | 5 |
| Álbumes con listas de canciones | 2 | 155 |
| Canciones documentadas | 19 | 1.783 |

La primera ejecución de adquisición de pistas (run [50834013874](https://github.com/donbuga/cartofonia-/actions/runs/50834013874)) alcanzó 76 álbumes/864 pistas, con 38 errores de consulta. La siguiente (run [50836730954](https://github.com/donbuga/cartofonia-/actions/runs/50836730954)) recuperó la caché, sumó 79 listas y publicó 155 álbumes/1.783 pistas, con 47 errores. Ambas compilaciones y despliegues finalizaron correctamente. Esta es evidencia de que la adquisición parcial es útil, pero también de la fragilidad del proveedor y de que las pistas no están versionadas de forma duradera. El archivo Git contiene solo las dos listas iniciales; las futuras migraciones deben rescatar las 155 listas publicadas/caché actual antes de sustituir la ingesta v0.5.

El archivo local actual pesa 355.529 bytes sin comprimir; su representación JSON compacta pesa 267.720 bytes (26.304 bytes con gzip), con solo dos listas incluidas. Extrapolar linealmente la misma estructura a 10.000 álbumes sugiere aproximadamente 12 MB de JSON compacto antes de añadir las listas masivas; es una estimación, no una medida del catálogo futuro. El cálculo de facetas y vitrina actual también recorre repetidamente el catálogo. Por ello no conviene hacer crecer indefinidamente un único archivo ni descargar todas las pistas al entrar al atlas.

## 2. Decisiones de arquitectura (ADR)

- **ADR-01 — Frontend estático:** conservar React, TypeScript, Vite y GitHub Pages; sin servidor siempre encendido, base de datos remota de pago, registro obligatorio, claves en el navegador ni reproducción.
- **ADR-02 — Ingesta separada:** Node.js 22+ en GitHub Actions, ejecución manual o programada, con adaptadores por fuente, cola persistente, límites y checkpoints. La compilación del frontend nunca necesita acceder a los proveedores. El despliegue solo consume un snapshot validado.
- **ADR-03 — Fuente persistente:** los registros normalizados y decisiones editoriales son datos, no una caché. Una rama dedicada `catalog-data` almacena los registros normalizados en archivos de texto fragmentados y el estado de la cola. `main` conserva código, esquemas, pruebas, configuración y correcciones editoriales. Git actúa como historial de cambios y referencia de último catálogo válido. No almacenar dumps enteros, imágenes, audio ni respuestas de API sin filtrar; no usar Git LFS o servicios de pago. Un SQLite local temporal (opcional, reutilizando la PoC) permite joins, integridad y exportación; se reconstruye desde los registros, no se versiona su binario. La caché de Actions puede acelerar, nunca será la única copia. La retención de Git se revisará mediante métricas de crecimiento, evitando duplicar snapshots completos en cada commit.
- **ADR-04 — Publicación separada por uso:** índice global compacto de álbumes/artistas y facetas; fichas enriquecidas en fragmentos estáticos por prefijo de MBID, solicitados al abrir una ficha. Una versión de manifiesto identifica la totalidad de archivos; publicación del conjunto en un único Pages artifact y rutas con versión/hashes. No mezclar index de una versión y detalles de otra.
- **ADR-05 — Calidad antes de cantidad:** conservar las reglas estrictas de origen, créditos, idioma e instrumentalidad; un dato no verificado queda desconocido. Medir presencia digital, no fama ni calidad musical. No rellenar vacíos por semejanza, título, país de distribución, número de oyentes o imaginación.

## 3. Flujo de información

```mermaid
flowchart TD
  WD[Wikidata: candidatos y evidencia de origen] --> Q[Cola persistente por país y entidad]
  MB[MusicBrainz: identidad y discografía] --> Q
  LB[ListenBrainz: metadatos y métricas en lotes] --> Q
  Q --> N[Normalización y deduplicación por MBID]
  N --> V[Verificación de país, álbum, créditos y procedencia]
  V -->|Pendiente o conflicto| Q2[Cola de revisión y reintentos]
  V -->|Datos válidos| S[Registros duraderos: catalog-data]
  C[Correcciones editoriales versionadas] --> V
  S --> E[Exportador y pruebas de integridad]
  E -->|Válido| A[Snapshot estático versionado]
  E -->|Inválido| P[Conservar publicación previa]
  A --> GP[GitHub Pages]
  GP --> I[Mapa, filtros y vitrinas: índice liviano]
  GP --> D[Ficha y canciones: detalle bajo demanda]
  D --> X[Spotify / YouTube / YouTube Music]
```

## 4. Fuentes y responsabilidad de cada adaptador

| Fuente | Función | Regla de calidad |
|---|---|---|
| MusicBrainz WS/2 | Artista MBID, release-group MBID, créditos, fecha, tipo, ediciones, pistas, géneros definidos | Fuente canónica de identidad discográfica. Usar browse paginado por artista, no una búsqueda por título para unir entidades. |
| Wikidata | Candidatos por país, QID, P434 (MBID de artista), P436 (MBID de grupo de lanzamiento), origen, ciudadanía, nacimiento y referencias | Vincular por MBID explícito; revisar contradicciones e identidades; consultar dominios específicos en lotes. No usar P407 o P495 del álbum como prueba automática de lengua cantada o país del artista. |
| ListenBrainz | Metadatos en lote de grupos y métricas agregadas por MBID | `GET /1/metadata/release_group/` con MBIDs conocidos, solo campos necesarios; no sustituye la verificación de tipos secundarios/edición oficial. `POST /1/popularity/artist` en lotes iniciales de 25, sujeto a límites documentados; nulo no significa cero. No obtener discografías desde un ranking de reproducciones. |
| Cover Art Archive | URL de portada de edición comprobada | Usar miniaturas remotas y referencias, sin copiar imágenes al repositorio. Confirmar que la edición pertenece al grupo; marcador visual en ausencia de portada. |
| Fuentes editoriales | Origen conflictivo, géneros, voz, instrumentalidad y notoriedad local | Correcciones revisadas con MBID, fuente URL, fecha, alcance y razón. No sobrescribir por automatismos. |

Spotify, YouTube y YouTube Music siguen siendo destinos de búsqueda (y enlaces exactos documentados si existen). No son fuentes necesarias para la adquisición ni determinan el ranking.

### 4.1 APIs frente a descarga masiva

En primera instancia usar adquisición incremental, búsquedas de candidatos acotadas y consultas en lote; la PoC previa ya contiene una ruta Wikidata + ListenBrainz. MusicBrainz documenta snapshots en bases relacionales y JSON lineal. Para una importación grande y repetible, evaluar los dumps de artistas, release groups y releases mediante procesamiento por líneas, filtrando exclusivamente los IDs elegibles. No descargar toda la base en cada build: los runners Linux estándar tienen disco limitado (14 GB según documentación consultada); la capacidad real de dumps, tiempo de extracción y espacio se medirán antes de adoptarlos. Si el volumen de peticiones o las restricciones de API impiden continuar, preferir la importación no interactiva de dumps en equipo local con suficiente espacio, no más paralelismo, rotación de IP, scraping, ni evasión de límites. Exportar solo registros normalizados permitidos por las licencias. No es requisito de la primera entrega.

## 5. Contrato de datos normalizado

El modelo `schemaVersion: 1` continúa como compatibilidad hasta disponer de exportador v2 probado. Las claves son MBID canónico; nombres no son claves.

| Entidad | Clave | Campos mínimos y reglas |
|---|---|---|
| `artist` | `artistMbid` | Nombre, tipo, países ISO, estado de origen, QID si comprobado, pruebas de origen, métricas y fecha; conflictos explícitos. |
| `releaseGroup` | `releaseGroupMbid` | Título, año de primera edición, identificadores y texto de todos los créditos, estado de completitud, tipo primario/secundarios, género, idioma e instrumentalidad con evidencia y origen derivado; estado y motivos de revisión. |
| `release` | `releaseMbid` | Grupo padre, título, fecha y estado oficial, formatos/medios, referencia de portada. Una edición por lista de pistas publicada; no confundir reediciones con nuevos álbumes. |
| `track` | `releaseMbid + disc + position` | Número editorial original, grabación MBID si existe, título, intérprete, duración opcional y enlace de fuente. Respetar posiciones incluso para numeración A1/B1. |
| `evidence` | clave estable | Entidad/atributo, valor normalizado, clase de fuente, URL y fecha de observación, confianza/estado y licencia. Cualquier metadato que activa un filtro debe tener procedencia verificable. |
| `job` | `type + canonicalMBID/country + schemaVersion` | Estado `pending`, `done`, `retry`, `review`, `not-found`, `blocked`; intentos, fecha de último intento, próximo intento, cursor, motivo y checkpoint. |
| `override` | entidad + atributo | Valor/estado revisado y fuente; prioridad explícita sobre datos automáticos salvo conflicto posterior enviado a revisión. |

- Resolver redirecciones/merges MBID con mapa de alias y conservar procedencia; no eliminar ni fusionar artistas homónimos por similitud textual. Si aparece una identidad duplicada o ambigua, detener esa entidad y revisar.
- Crédito de álbum completo: todos los artistas acreditados tienen identidad conocida; créditos faltantes o Various Artists no pueden activar país ni notoriedad estrictos. No confundir crédito principal con los músicos invitados de cada pista.
- Ingesta idempotente: repetir lote sin cambios produce el mismo resultado (excluyendo fechas de observación), y nunca borra un valor confirmado por recibir `null`, timeout o una respuesta incompleta.

## 6. Estrategia de adquisición y criterios musicales

### 6.1 Cobertura geográfica

1. Mantener una lista de países/territorios compatibles con el mapa, asociada a QIDs y códigos ISO; aclarar excepciones históricas/territoriales. Priorizar regiones sin catálogo y países con pocos artistas elegibles; no empezar por los países con mayor volumen de datos.
2. Obtener candidatos por país con consultas pequeñas a Wikidata (grupos P495, personas P27 y ubicación de nacimiento P19); exigir MBID P434 y coincidencia de identidad. MusicBrainz `country` sirve como pista de descubrimiento, no como confirmación; su área principal puede no corresponder al nacimiento ni a la formación.
3. Personas: mantener la política piloto de ciudadanía y nacimiento concordantes dentro del mismo país, o una evidencia biográfica editorial explícita de origen nacional; casos de diáspora, naturalización, ciudadanía múltiple o fronteras históricas van a revisión, no se fuerzan. Grupos: país de origen/formación documentado (no país de sello o lanzamiento); múltiples países se conservan si documentados.
4. En una primera ronda, aspirar a 10 artistas distintos por país y hasta 5 grupos de lanzamiento por artista, desplegando diversidad de género y época cuando existan fuentes. En rondas sucesivas, priorizar nuevos artistas y luego ampliar discografías (p.ej. hasta 10 álbumes por artista por ronda de objetivo). Son cuotas objetivo, no condiciones de publicación ni garantía de disponibilidad. Selección estable pseudoaleatoria/estratificada por MBID, no por oyentes. No seleccionar artistas falsos para completar una cuota.
5. Para Chile, todos los créditos de un álbum deben tener origen confirmado y exclusivamente CL; con varios países seleccionados, todos los orígenes deben estar dentro de ese conjunto. Conservar la semántica AND entre dimensiones y OR dentro de una dimensión; los valores desconocidos nunca generan coincidencias positivas. Álbumes ambiguos pueden existir en la exploración global como no documentados, no cuentan como cobertura geográfica.

### 6.2 Discografías y ediciones

Para cada artista validado, `GET /ws/2/release-group?artist={mbid}&type=album&limit=100&offset=...` (parámetros y respuesta a probar en fase A). Incluir créditos completos y metadatos según los `inc` admitidos; paginar mediante cursor/offset, excluir duplicados. Candidatos de Wikidata y lotes ListenBrainz pueden acelerar este proceso, pero se validan contra los grupos/ediciones de MusicBrainz.

- Requisito para nuevos álbumes publicados: tipo primario Album, título e identidad, créditos documentados y evidencia de al menos una edición oficial. No se impondrá que todo sea álbum de estudio: conservar y etiquetar tipos secundarios (en vivo, recopilación, soundtrack, etc.) cuando estén confirmados. Priorizar discos originales para la primera ronda; los subtipos no se excluyen definitivamente sin una decisión del producto. Singles/EP/bootlegs no serán incorporados automáticamente como álbumes. Revisar los 87 grupos del piloto con subtipo sin confirmar sin borrar sus datos históricos.
- Año: primera fecha documentada del grupo, no confundir año de la portada o reedición de la pista; fecha incierta queda nula o anotada.
- Pistas: reutilizar la normalización v0.5 y las listas ya publicadas, elegir edición oficial documentada, preferir la edición asociada a la portada cuando corresponda; comprobar conteos, medios, posiciones y títulos. Los cambios de edición deben reemplazar el conjunto de pistas de modo atómico; no mezclar dos ediciones. La duración puede faltar. La lista no se publica si está incompleta; el álbum sí puede publicarse con estado pendiente y enlace de fuente.

### 6.3 Géneros, idioma, instrumentalidad, presencia digital

- Género: taxonomía de géneros MusicBrainz y fuentes de álbum con evidencia; normalizar sinónimos y ascendientes con una tabla versionada, conservar tanto valor original como normalizado. Etiquetas libres o género del artista son candidatos de álbum, no prueba definitiva. No etiquetar automáticamente un álbum por nacionalidad.
- Idioma: metadata del lanzamiento de MusicBrainz describe texto de títulos, no letra cantada. Wikidata P407 y relaciones grabación–obra aportan candidatos. Solo activar idiomas con evidencia del contenido musical a nivel de pista/álbum, conservando `partial`, `complete`, `unknown`. No tratar códigos de idioma ausentes como sin voz.
- Instrumental: exclusivamente instrumental significa todas las pistas sin voces cantadas, con documentación de la edición completa. Estado `mixed`/`not-instrumental` cuando hay evidencia contradictoria a exclusividad, `unknown` en ausencia de datos. No deducir de títulos, género, códigos zxx, silencio en campos o ausencia de letras.
- Artistas poco conocidos: métrica de ListenBrainz por artista (oyentes/presencia registrada, fecha y fuente). No usar para selección inicial ni ranking comercial. Mantener el método v0.2 y sus cautelas: cohortes suficientes, positivos, revisión de baja presencia y posibles figuras reconocidas localmente. No equiparar cero, falta de datos o un proxy bajo con poca fama. Revisar umbrales sobre la nueva muestra antes de expandir automáticamente el filtro. El usuario puede seguir descubriendo por demás criterios aunque esos datos falten.

## 7. Operación, reintentos y publicación segura

Propuesta inicial conservadora: un solo proceso de adquisición activo, 2 segundos mínimos entre inicios de solicitudes a MusicBrainz (límite oficial máximo una por segundo), un proceso también para ListenBrainz y sus cabeceras de cuota, Wikidata en consultas pequeñas serializadas. User-Agent significativo con versión y canal de contacto en GitHub. Para comenzar, presupuesto por ejecución de 12–15 minutos y máximo 250 peticiones MusicBrainz, ajustado por tasa de errores; progreso no es sinónimo de cantidad de requests. Esto es un parámetro operativo propuesto, no garantía de ritmo.

- `429`/`503`: esperar `Retry-After`/cabeceras según fuente y hacer backoff exponencial con jitter **por proveedor**, no solo por entidad. Al rebasar cuatro fallas consecutivas o 20% de errores en las últimas 20 consultas, pausar ese proveedor durante el resto de la corrida, conservar datos y planificar siguiente ejecución. El presupuesto incluye reintentos. `403`: detener esa fuente, diagnóstico sin evadir controles. `404`: registrar estado y revalidar posteriormente en un intervalo largo; `500`/timeouts: reprogramar con backoff. No hacer bucle de consultas a álbumes que acaban de fallar. Ajustar criterios a evidencia del piloto y política de cada proveedor.
- Cola estratificada por países, trabajos de identidad/discografía antes de enriquecimiento; reservar un porcentaje de presupuesto (p.ej. 1/3) para completar álbumes existentes y 2/3 para expansión, variando por métricas de cobertura. FIFO dentro de prioridad con cursor persistido; impedir inanición y no reiniciar desde Chile siempre. Checkpoints cada lote o cada 10 cambios.
- `refresh-catalog.yml` programado (diario inicialmente, se puede reducir al alcanzar objetivos) y manual: checkout de `main` y `catalog-data`, validar snapshot previo, importar, guardar registros/cola mediante commit solo si hay cambio, comprobar integridad y restaurabilidad. Permiso `contents: write` solo en el job escritor, con `GITHUB_TOKEN` de Actions; este permiso es de repositorio, no de rama. Restringir las escrituras mediante verificación explícita de la rama de destino `catalog-data` y reglas de protección existentes; los jobs de compilación/lectura conservan `contents: read`. No publicar secrets/credenciales. Los cambios del usuario en `main` no serán sobrescritos. Utilizar exclusión mutua y comprobar cabeza esperada de la rama para evitar pérdidas. Si la escritura está restringida por reglas del repositorio, resolver explícitamente con el propietario; no ampliar permisos silenciosamente.
- `deploy.yml` de código: `npm ci`, pruebas, lectura del último snapshot válido/controlado por commit SHA, exportar/compilar, verificar manifiesto/archivos, desplegar Pages. Actualización programada: la misma ejecución de ingesta pasa al build/deploy reutilizable tras validar el snapshot, sin confiar en que un push hecho por `GITHUB_TOKEN` dispare automáticamente otro workflow. Solo publicar si cambió el catálogo válido o se solicitó un despliegue de código; no bloquear el sitio cuando MusicBrainz esté caído. Build offline del frontend con snapshot local. No publicar archivos parciales/incoherentes.
- Transición segura: recuperar primero las listas publicadas mediante snapshot actual/artefacto de Pages autenticado o caché existente, validar fuente, grupo y edición, preservar todos los 226 grupos y aquellas 155 listas (o las que consten en la publicación más reciente). Guardar dato persistente, probar exportador en paralelo, finalmente sustituir el workflow v0.5. Si no se recuperan las listas, detener la migración e informar; no desplegar una regresión de cobertura. Mantener al menos un artefacto anterior recuperable por referencia de commit del snapshot + código; rollback por referencia/redeploy, sin consultas al proveedor.

## 8. Formato de publicación propuesto (schema v2)

Todos los archivos están alojados en el mismo sitio estático. Las rutas concretas y los tamaños se validarán con datos reales de fase A.

```text
public/data/
  manifest.json                   # schema, snapshotId, fecha, estado y hashes
  map.json                        # cartografía actual, independiente
  snapshots/<snapshotId>/
    index.json                    # álbumes resumidos, IDs, artista, año, género, idioma,
                                  # instrumental, país confirmado, notoriedad, portada
    artists-index.json            # nombres, identificadores y campos de filtro
    facets.json                   # índices invertidos, opcionales con pruebas de paridad
    coverage.json                 # cantidades según país/dimensión y fecha
    album-details/<prefix>.json   # pistas, edición, créditos detallados, fuentes y enlaces
    artist-details/<prefix>.json  # ficha de artista y procedencia
    licenses.json                 # licencias y atribuciones por dataset
```

Fragmentar detalles por dos primeros caracteres hexadecimales de MBID inicialmente (256 posibles shards; solo publicar los existentes). Un álbum tiene una ruta resoluble sin consulta a otro servicio. El índice no contiene las pistas ni fuentes detalladas. La ficha obtiene solo su shard, contempla estado cargando/error y reintento, conserva navegación y enlaces de búsqueda aunque el archivo de detalle no se descargue. Usar referencias versionadas y manifest coherente; evitar imágenes y JSON gigantes. Considerar fallback por snapshot anterior, no mezclar datos. Para la exportación standalone, conservar el modo autocontenido como variante de build con un presupuesto específico; medir tamaño, no obligar a distribuir 10.000 detalles embebidos en una web normal.

Índices de país/década/género/idioma y conjuntos de ID precomputados permiten combinar filtros sin escanear una y otra vez por faceta. Mantener motor referencial actual como oráculo de pruebas; para 10.000 grupos medir primero, y usar Web Worker únicamente si la latencia justifica la complejidad. La vitrina y el azar deben operar en todo el conjunto elegible, no solo en un shard de detalles o la primera página. No cambiar estética ni introducir búsqueda musical directa.

## 9. Observabilidad, pruebas y calidad

Generar un reporte legible por máquina y humano por snapshot: número de países con al menos un álbum de origen confirmado, artistas y álbumes únicos; distribución por país/género/década; porcentajes y denominadores de cobertura de créditos, año, género, idioma, instrumental, listas, portadas y métricas; conflictos, candidatos separados, llamadas por proveedor, errores por tipo, reintentos, pendientes, antigüedad y tiempo de corrida. Comparar con snapshot anterior, no declarar cobertura total por haber llegado a cierto número de discos. Visualizarlo en `Fuentes y cobertura` sin duplicar números con el mapa.

| Criterio de aceptación | Verificación |
|---|---|
| 100% de grupos/artist IDs únicos y referencias válidas | Validación de schema, integridad referencial, redirecciones, duplicados, pruebas de colisiones. |
| País estricto sin relajar reglas; falsos positivos bajo control | Suite automática incluye CL, múltiples países, band/emigración, créditos incompletos y ambiguos; auditoría editorial estratificada de al menos 100 álbumes y reporte de exactitud de datos confirmados. Meta de exactitud revisada >=95%; si no se cumple, no habilitar en la dimensión los candidatos dudosos. |
| Cero regresiones silenciosas | Comparar día anterior: no desaparecen álbumes o evidencia verificada por fallas de APIs, salvo cambio curatorial explícito (con razón y revisión). |
| Ingesta segura, reanudable | Simular desconexión, 403/429/503, JSON inválido, repetición de lote y merge concurrente; restaurar último snapshot. |
| Pistas correctas, misma edición | Comprobar relación grupo/edición, medios, posiciones y conteo; preservar lista anterior en timeout; pruebas de búsqueda por canción. |
| Paridad de filtros, azar y vitrina | Comparar motor v0.5 como referencia con índices v2, incluyendo fixture de 10.000 álbumes sintéticos (solo tests, nunca catálogo publicado). |
| Rendimiento responsive (objetivo a medir) | Para 10.000 álbumes, índice(s) iniciales <=1 MB comprimido agregado, p95 de filtros <=200 ms tras carga en móvil medio; carga de detalle nunca bloquea navegación. Medir con perfil de red/dispositivo explícito y ajustar índices/fragmentos si no se alcanza. No se confunde fixture sintético con datos obtenidos. |
| Alojamiento gratuito | GitHub Pages publicado por debajo de 1 GB y vigilar su presupuesto de ancho de banda; no activar runners grandes, servicios de pago o almacenamiento de portadas/audio. |

Cobertura de idioma/instrumental y notoriedad se reporta por separado con su denominador y estado experimental: no hay porcentajes mínimos forzados que incentiven inventar información. Para fuentes contradictorias, dejar estado pendiente y derivar cobertura filtrable solo de datos confirmados.

## 10. Plan de implementación incremental

Las cifras son metas propuestas, no compromisos de datos disponibles. Distribuir por región/país sin sacrificar evidencias; contabilizar países por álbumes realmente elegibles, no por candidatos.

| Entrega | Objetivo acumulado | Actividades y puerta de salida |
|---|---|---|
| A — Fundación v0.6.1 | Preservar catálogo existente (226 álbumes, 54 artistas, 9 países y últimas listas publicadas) | Migrar y versionar snapshot/datos/cola; separar importación de build; validación, reintentos, exportador compatible y rollback; **sin ampliar hasta garantizar que no se pierden datos**. |
| B — Piloto ampliado v0.6.2 | ~20 países, 100–200 artistas, 400–800 álbumes | Adaptadores y muestreo balanceado; verificar candidatos, tipos oficiales y origen; continuar pista/portada; auditoría por país de precisión y reporte de faltantes. |
| C — Escala intermedia v0.6.3 | ~50 países, 400+ artistas, ~3.000 álbumes | Índice v2 compacto y detalles diferidos probados; paridad de filtros/vitrina/azar, mediciones con móviles y datos sintéticos y catálogo real. |
| D — Catálogo v0.6 | 100+ países, 1.000+ artistas, 10.000+ álbumes | Expansión por lotes y cobertura, revalidación y presupuesto; evaluar dumps si API insuficiente. Publicar progresivamente, no esperar a meta final. |

Una sola consulta por álbum de 10.000 discos ya supondría 5 h 33 min de intervalos a 2 segundos, aun sin ningún reintento ni otras consultas; por eso la meta requerirá ejecuciones acumuladas, priorización, lotes donde existan o dumps. No prometer fecha de llegada sin medir tasa de adquisición y cobertura real. GitHub Actions estándar en repositorio público permite sostener el proceso sin pago por cómputo estándar; GitHub Pages y servicios externos imponen límites y pueden modificar condiciones.

**Próximo desarrollo recomendado:** entrega A (v0.6.1). No crear nuevas funcionalidades de interfaz hasta que el catálogo existente sea recuperable, normalizado y actualizable con pruebas. Definición de terminado: datos recuperados, snapshot duradero, workflow separado, fallos sin pérdida de datos, build reproducible, documentación y despliegue verificados.

## 11. Fuentes técnicas y licencias

Consultadas el 21-12-2026; revalidar requisitos antes de implementar cada proveedor.

- [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API), [límites e identificación](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting), [artista y área asociada](https://musicbrainz.org/doc/Artist), [búsqueda de artistas](https://musicbrainz.org/doc/MusicBrainz_API/Search/ArtistSearch), [tipos de grupos](https://musicbrainz.org/doc/Release_Group/Type), [idioma del lanzamiento](https://musicbrainz.org/doc/Style/Release_).
- [MusicBrainz Database](https://musicbrainz.org/doc/MusicBrainz_Database), [dumps JSON](https://musicbrainz.org/doc/Development/JSON_Data_Dumps), [licencia de datos](https://musicbrainz.org/doc/About/Data_License): datos centrales CC0; suplementarios CC BY-NC-SA 3.0. Mantener atribución/separación de capas y aplicar condiciones correspondientes al tipo de dato. No asignar una licencia general incompatible a los datos derivados. El código del proyecto tiene licencia por decidir, independiente de los datos.
- [Wikidata Query Service](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual), [licencia](https://www.wikidata.org/wiki/Wikidata:Licensing): datos estructurados CC0; la prueba de origen es una afirmación con procedencia, no licencia para reutilizar texto de sitios referenciados.
- [ListenBrainz metadata](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html), [popularidad](https://listenbrainz.readthedocs.io/en/latest/users/api/popularity.html), [cuotas de API](https://listenbrainz.readthedocs.io/en/latest/users/api/index.html), [actividad pública CC0](https://listenbrainz.org/about/). Usar solo recuentos agregados y metadatos licenciados, no historiales individuales de usuarios.
- [Cover Art Archive API](https://musicbrainz.org/doc/Cover_Art_Archive/API), [consideraciones de portadas](https://musicbrainz.org/doc/Cover_Art): la disponibilidad pública de una portada no equivale a permiso para distribuirla de nuevo. Vincular miniaturas remotas y respetar solicitudes de retirada/condiciones de uso; reevaluar si cambian.
- [GitHub Pages límites](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [runners estándar](https://docs.github.com/en/actions/reference/runners/github-hosted-runners), [caché de dependencias](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching). Pages: sitio máximo 1 GB y ancho de banda blando 100 GB/mes; caché puede desalojarse. Mantener proyecto sin costos, sujeto a condiciones actuales.

