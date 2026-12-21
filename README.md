# Cartofonía · MVP v0.5.0

Atlas editorial de descubrimiento musical. React + TypeScript + Vite. Sin reproducción, búsqueda directa de música, login, base de datos remota ni claves de API.

## Desarrollo

Requiere Node.js 22.12+ y npm.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

`npm run build:standalone` genera el HTML autónomo, con mapa, catálogo y tipografías integrados. Abre el archivo en un navegador moderno: los filtros funcionan sin servidor, pero las portadas y los enlaces externos necesitan Internet. La URL de filtros compartible está disponible en HTTP/HTTPS, no en el archivo local. El ZIP de producción contiene `index.html`, `assets/`, `data/` y licencias; debe servirse vía HTTP, no abrir su index.html directamente.

## Arquitectura

- `src/domain/engine.ts`: filtros estrictos, ranking diverso, azar, muestra y cobertura.
- `src/domain/exploration.ts`: estado tipado, opciones y consulta URL.
- `src/data/catalog.ts`: carga y validación del snapshot estático.
- `src/components/`: mapa SVG, vitrina, filtros, resultados, fichas y portadas.
- `public/data/`: catálogo v0.2 (226 grupos de lanzamiento, 54 artistas, 9 países), geometrías Natural Earth y referencias Cover Art Archive.
- `test/`: pruebas sobre catálogo real y comportamiento React.
- `docs/`: definiciones anteriores y evidencia de cobertura.

El motor combina OR dentro de cada dimensión y AND entre dimensiones, con tratamiento estricto de país y créditos: todo artista acreditado debe tener origen confirmado y sus países deben pertenecer a los seleccionados. No se relajan criterios ni se imputan idiomas, instrumentalidad o notoriedad. La vitrina se regenera con nuevas semillas; el orden de exploración evita concentraciones por artista y país. El sistema no recomienda según intereses comerciales.

## Publicación (GitHub Pages)

1. Usar el repositorio público `donbuga/cartofonia-` (independiente de `albumCovers`).
2. Subir la raíz de este proyecto (sin node_modules, dist y archivos temporales).
3. En **Settings → Pages → Build and deployment → Source**, elegir **GitHub Actions**.
4. Ejecutar el flujo «Verificar y publicar Cartofonía» en Actions o hacer push a main después de configurar Pages.
5. El entorno github-pages mostrará la URL final al terminar el deploy (prevista: https://donbuga.github.io/cartofonia-/). Comprobar la URL, recargar filtros, mapa y portadas y ver la web desde móvil.

El workflow verifica pruebas y compilación antes de desplegar. Vite usa base relativa (`./`), sin rutas de servidor ni API privada. Esta versión no ha sido publicada.

## Datos, límites y licencias

La ingesta periódica y ampliación del catálogo se implementarán en una etapa posterior: esta versión desacopla exploración de APIs en tiempo real. Los metadatos del piloto conservan procedencia y límites descritos en docs. Las portadas se consultan por referencia remota (no se distribuyen copias); respetar derechos correspondientes y aceptar que algunas no carguen. Natural Earth es dominio público. Las fuentes DM Sans, DM Mono y Fraunces incluyen su licencia OFL en public/fonts y en el HTML autónomo. Las condiciones de las fuentes de metadatos deben seguir respetándose según el tipo de dato. Licencia de código del proyecto pendiente de decisión del propietario.

Los enlaces exactos de álbum son muy escasos; los enlaces de búsqueda de Spotify/YouTube son alternativas claramente identificadas. No se alojan ni reproducen pistas. La clasificación de baja presencia es experimental: una sola candidata revisada; no equivale a popularidad real. El catálogo todavía no es representativo de la música mundial.

## Listas de canciones (v0.5)

El despliegue en main ejecuta `node scripts/import-tracklists.mjs` para obtener de MusicBrainz listas de pistas de ediciones identificadas por MBID, con una sola consulta cada 1,25 segundos y caché de datos. Se conservan las listas verificadas anteriores. Si falla el proveedor, se publica el catálogo con las listas documentadas disponibles, sin inventar pistas. Cuando hay una portada de edición se intenta usar esa misma edición; de lo contrario se elige una edición oficial documentada. La ficha identifica la edición y la fuente. Las búsquedas de canciones enlazan a Spotify y YouTube Music; no se garantiza disponibilidad ni reproducción. La primera compilación puede tardar varios minutos. En local, `npm run build` usa el catálogo local sin consultar MusicBrainz.
