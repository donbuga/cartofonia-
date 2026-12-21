# Cartofonía
## Definición funcional y visual del MVP · v0.3
**Fecha:** 21 de diciembre de 2026  
**Estado:** propuesta de diseño navegable para revisión de Víctor. No constituye aún una implementación definitiva ni publicación.

### 1. Propósito

Cartofonía es un atlas musical público y gratuito para personas que buscan descubrir música fuera de las recomendaciones convencionales. El proyecto propone caminos de exploración basados en geografía, época, sonido, idioma y azar; no aloja audio, no lo reproduce, no ofrece playlists ni exige cuentas. Su valor es el descubrimiento y la sorpresa, no la permanencia en el sitio ni las reproducciones.

El MVP debe permitir encontrar rápidamente un álbum interesante desde el mapa o una sugerencia editorial, examinar los datos disponibles y abrirlo en una plataforma externa.

### 2. Alcance y decisiones

| Incluido en MVP | Fuera del MVP |
|---|---|
| Mapa mundial seleccionable; lista alternativa de países y territorios | Reproducción, streaming propio, letras o alojamiento de audio |
| Vitrina dinámica regenerable | Búsqueda directa de álbumes o artistas |
| Filtros combinables por país, década y género | Cuentas, perfiles, historial, personalización y redes sociales |
| Exploración de álbumes por defecto, artistas seleccionable | Publicidad y ranking por intereses comerciales |
| Azar global y azar dentro de filtros | Edición comunitaria del catálogo desde la web |
| Fichas de álbum y artista; enlaces de salida | Afirmaciones de fama, idioma o instrumentalidad sin evidencia |
| Idioma/instrumental y notoriedad como experimentales mientras falten datos | Alojamiento de imágenes de portadas sin autorización |

La maqueta usa la instantánea validada de PoC 0.2: 226 grupos de lanzamiento, 54 artistas, nueve países con catálogo; 217 álbumes elegibles por origen documentado, 172 con género, 9 con idioma cantado confirmado, 5 instrumentales documentados. El filtro de notoriedad recoge un único candidato revisado de baja presencia, no certifica escasa fama. Los 87 grupos nuevos conservan aviso de tipo primario Album con subtipo y edición pendientes de verificar.

### 3. Arquitectura de información

```
Inicio / Explorar
├── Mapa sonoro (selección múltiple, zoom, lista alternativa)
├── Vitrina de rutas
│   ├── Fuera del radar (presencia digital baja revisada)
│   ├── País inesperado
│   ├── Exploración por género
│   └── Viaje en el tiempo
├── Filtros + selección activa
├── Resultados: álbumes | artistas
│   ├── Ficha álbum
│   │   ├── Ficha artista
│   │   ├── Pistas documentadas, si existen
│   │   └── Enlaces externos de escucha/búsqueda
│   └── Ficha artista → discografía de la muestra
└── Acerca del atlas / fuentes y cobertura
```

### 4. Comportamiento funcional

**F01 — Mapa y país.** Estado inicial sin países seleccionados. Las áreas geográficas con álbumes elegibles usan verde; las restantes, neutro. Un clic en un país o marcador alterna su selección; los países seleccionados se destacan en terracota. Seleccionar Chile significa exclusivamente álbumes con todos sus artistas acreditados de Chile, no discos publicados allí. La selección de varios países admite créditos de esos países exclusivamente. La lista alternativa permite regiones de tamaño pequeño, con conteo bruto y filtrado de nombres de países (no de música). El mapa es una representación cartográfica simplificada (Natural Earth, Equal Earth); 174 entidades tienen polígonos, la lista complementa territorios/ISO no representados (250 entradas, incluyendo territorios y Kosovo; no son 250 Estados soberanos).

**F02 — Vitrina.** Se regenera en cada visita mediante semilla aleatoria. El botón regenerar actualiza propuestas sin modificar filtros actuales. La ruta muestra su criterio y cantidad real. Pulsarla sustituye los filtros anteriores por la ruta explícita y lleva a resultados. Solo se muestran propuestas sustentadas por resultados; una ruta sin cobertura se desactiva. No se elige por conveniencia de reproducciones.

**F03 — Filtros.** País, década, género, idioma/instrumental y presencia digital. OR dentro de cada dimensión, AND entre dimensiones; el país aplica además la regla estricta de todos los créditos. Desconocidos no coinciden con un filtro positivo. Cada dimensión abre un selector multivalor; se aplican al pulsar Ver resultados, cancelar no modifica la selección previa. Chips permiten retirar criterios individuales; Limpiar filtros vuelve al catálogo global. No hay búsqueda directa de artistas o álbumes.

**F04 — Resultados.** Álbumes por defecto: portada, título y artista, sin datos secundarios. Artistas es una variante de vista con nombre, referencia visual de un álbum y cantidad de álbumes coincidentes. Orden predeterminado diversificado entre países y artistas; alternativos cronológico (antiguo primero), alfabético, menor número de oyentes (indicador, no fama) y aleatorio. Paginación de 18 resultados en la maqueta. Las dimensiones de artista resultan de álbumes que satisfacen simultáneamente los filtros.

**F05 — Azar.** Sorpréndeme ignora filtros y selecciona un objeto del modo actual. Azar con filtros respeta todos los criterios, elige de todo el conjunto elegible (no solo la página visible) y abre una ficha. En ausencia de resultados, se deshabilita el azar filtrado.

**F06 — Ficha álbum.** Portada si existe, título, artista, año, origen, géneros, idioma cantado (presencia, no exclusividad), instrumentalidad, métrica proxy, pistas cuando documentadas y trazabilidad. Se distinguen enlaces exactos verificados como relaciones de MusicBrainz de búsquedas de Spotify/YouTube, que pueden no devolver el álbum en la región. No se reproduce sonido dentro del sitio. Navegación a ficha artista y regreso conserva contexto.

**F07 — Ficha artista.** Identidad, origen y evidencia, métrica de presencia con explicación, discografía dentro de la muestra. La lista de álbumes del artista puede incluir discos que no satisfacen los filtros anteriores; el contexto de exploración se conserva al cerrar la ficha.

**F08 — Estados.** Estado vacío comunica que el catálogo no cubre la combinación; no relaja filtros silenciosamente. Imagen lenta/ausente muestra un marcador neutro. Falta de fecha, idioma, género o país se muestra como desconocida. Candidatos automáticos P407 a idioma se mantienen fuera de filtros. Las fuentes permiten inspeccionar errores y confirmar datos.

**F09 — Responsive y acceso.** Escritorio: mapa y vitrina lado a lado, rejilla de seis columnas (reduce a cinco/cuatro en intermedios). Móvil: mapa arriba, rutas 2×2, filtros en dos columnas, resultados en dos columnas, ficha en diálogo adaptable. Lista de país proporciona alternativa al mapa; teclado, foco visible, botones semánticos, estados ARIA y contraste. No se certifica conformidad WCAG hasta una auditoría específica.

### 5. Sistema visual: Atlas editorial

| Token | Valor | Uso |
|---|---|---|
| Papel | #F4F0E7 | Fondo |
| Lámina | #F9F6EE | Superficies |
| Tinta | #263932 | Texto primario |
| Verde profundo | #284B3E | Acciones principales |
| Verde cartográfico | #78917B | País con cobertura |
| Terracota | #AE502C | Selección y detalle editorial |
| Agua | #E6EBE4 | Fondo cartográfico |
| Línea | #D5CBBB | Bordes y separadores |

Tipografías: Fraunces (titulares, editorial), DM Sans (controles y contenido), DM Mono (leyendas y referencias cartográficas). Fuentes OFL incluidas en el código. Marca propuesta: esfera cartográfica con meridianos y pequeños nodos (original, no definitiva). Portadas originales a través de referencias de Cover Art Archive, sin replicarlas o almacenarlas. Jerarquía: apertura con mapa + vitrina; filtros; resultados visuales. Paleta de papel está elegida por la estética de atlas editorial aprobada. No se añade contenido ornamental a las tarjetas.

### 6. Arquitectura propuesta del producto definitivo

Para el MVP de ingeniería se recomienda React + TypeScript y Vite, considerando la experiencia frontend del responsable, con lógica de dominio extraída directamente de PoC 0.2. No es requisito técnico usar React: la maqueta se mantiene en HTML, CSS y JavaScript autónomos para validar primero la experiencia.

- Presentación: layout, map renderer SVG/GeoJSON, filtros, resultados, fichas, navegación y accesibilidad.
- Dominio: tipos Artist, ReleaseGroup, MetadataEvidence, FilterSet; funciones puras del motor de descubrimiento; composición; orden diversificado; azar reproducible.
- Datos: catálogo normalizado versionado por MBID, estado y fuente de cada campo; tablas de relación artista–país/álbum–género; referencias de portadas e hipervínculos.
- Repositorio: lectura de snapshot local exportado en JSON, no llamadas de búsqueda E2E a APIs en el navegador; tarjetas cargan portadas remotas de forma diferida y con fallback.
- Ingesta offline: tareas programadas bajo límites y políticas de servicios; MusicBrainz/Wikidata/ListenBrainz; priorizar géneros y origen, revisar idiomas, grabaciones y tipos secundarios; no depender de métricas de popularidad como ranking.
- Despliegue inicial sugerido: GitHub Pages para frontend estático, más GitHub Actions/ejecuciones locales para actualizar snapshot; comprobar límites y condiciones actuales de alojamiento antes de publicar. Si crece el catálogo, evaluar índices SQLite en proceso de ingestión, exportaciones separadas por país o almacenamiento/búsqueda backend. No incluir secretos en el navegador.

### 7. Criterios de aceptación antes del MVP público

- Un usuario nuevo descubre una ficha desde mapa o vitrina en 2–3 interacciones.
- Chile devuelve solo créditos de origen confirmado de Chile; no se relajan filtros.
- Brasil + instrumental devuelve únicamente casos confirmados que satisfacen ambos criterios.
- Filtros persisten durante navegación entre fichas; cero resultados no produce recomendaciones fuera de parámetros.
- La vitrina cambia con nueva visita/regeneración; sus rutas siempre corresponden a datos existentes.
- No hay búsquedas directas, reproducción integrada, cuenta obligatoria ni anuncios.
- Los vínculos exactos se diferencian de búsquedas externas; fuente y cobertura se explicitan.
- Verificación de exactitud de un lote estratificado para idioma, instrumental y notoriedad; decidir cobertura mínima para exposición pública. Meta sugerida: 95% de exactitud revisada en filtros estrictos, aún no acordada ni demostrada.
- Validación real en dispositivos móviles, escritorio, teclado y tecnologías de asistencia; revisar carga inicial, errores de imágenes, límites de recursos y licencias.

### 8. Verificación de esta maqueta

Se abrió la maqueta en navegador Chrome en un viewport de 1363 × 936; se inspeccionaron mapa, vitrina, cuadrícula y ficha con portadas originales cargadas remotamente. Se comprobó en la interfaz: 226 álbumes iniciales, Chile 56, Brasil 38, Brasil+instrumental 3, vista artista Baden Powell 1, navegación ida/vuelta artista/álbum, azar filtrado, azar global, Canadá 0 con estado vacío, regeneración de rutas, aplicación de una ruta, cambio a página 2 y zoom/restablecimiento de mapa. También se verificó selección por etiqueta del mapa y contador inline tras el ajuste final. La sintaxis del JS integrado se verificó con node --check.

**Limitaciones:** el entorno local carecía del binario Chromium para ejecutar el test Playwright automatizado, por lo que esa suite se entrega como prueba reproducible pendiente y se hizo verificación interactiva en el navegador disponible. No se inspeccionó un viewport móvil real. La maqueta contiene 201 referencias de portada a nivel de edición; no se ha comprobado individualmente que todas resuelvan ni que sean la portada histórica original. Las portadas cargadas en prueba fueron reales; el resto depende de red, disponibilidad y derechos. El HTML es autónomo para catálogo, tipografía y mapa; necesita conexión para portadas/enlaces. No se publicó ni modificó el repositorio anterior.

### 9. Priorización de próximas fases

1. Validar con Víctor la composición visual, ubicación de filtros/vitrina y comportamiento de fichas.
2. Implementar formalmente MVP en repositorio independiente o rama nueva, con componentes y tests del motor; mantener el prototipo original intacto.
3. Ampliar catálogo y validar cobertura por país, idioma/instrumental y notoriedad; comprobar tipo secundario y estado oficial de grupos nuevos.
4. Añadir URLs directas verificadas por plataforma y edición; revisar derechos de portadas.
5. QA responsive, accesibilidad, rendimiento y publicación estática gratuita, solo cuando se acuerde.

### Referencias

- Datos y evaluación de PoC 0.2 (catálogo y motor incluidos).
- Natural Earth: https://www.naturalearthdata.com/about/terms-of-use/ (cartografía en dominio público).
- Cover Art Archive API: https://musicbrainz.org/doc/Cover_Art_Archive/API (referencias de portadas; derechos de artwork independientes).
- MusicBrainz, ListenBrainz, Wikidata: fuentes registradas en cada objeto del catálogo y en las fichas.
