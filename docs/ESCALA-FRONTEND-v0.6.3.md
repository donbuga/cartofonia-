# Cartofonía v0.6.3 — Escala del frontend

## Objetivo

Preparar el atlas para al menos 10.000 álbumes sin servidor de aplicaciones, base de datos remota, servicios de pago ni nuevas consultas musicales desde el navegador. Mantener el diseño editorial, los criterios de descubrimiento y toda la información existente.

## Flujo

1. El workflow lee el store de `catalog-data`, verifica hashes y el mínimo histórico de datos.
2. El exportador produce `data/snapshot.json` y `data/v2/<snapshotId>/index.json`. El índice contiene únicamente metadatos necesarios para explorar, identidad de artistas y referencias de portadas. Las filas de álbum usan una representación posicional compacta; las referencias a artistas conocidos son enteros, la referencia de portada es solo el MBID de edición, y se reconstruye la URL original. Los créditos múltiples e incompletos conservan su identidad literal.
3. El mapa (sin cambios), manifiesto e índice se descargan al iniciar. Ninguna lista de canciones, prueba documental o enlace externo de ficha forma parte del índice.
4. El motor prepara mapas de identidad, discografía y facetas. Los filtros usan atributos precalculados y conjuntos; se reutiliza el orden entre páginas. El azar de un álbum busca el mínimo hash de la semilla sin ordenar todo el catálogo, conservando la misma distribución y resultado que la implementación anterior.
5. Al abrir una ficha, se solicita `data/v2/<snapshotId>/albums/<prefijo>.json` o `artists/<prefijo>.json`. Cada tipo tiene hasta 256 fragmentos (dos dígitos hexadecimales del MBID); cada fragmento se valida contra el índice y conserva íntegros los registros originales. Se deduplican solicitudes simultáneas y se retienen hasta 24 fragmentos en memoria de la sesión.
6. Un error se puede reintentar sin perder filtros; si un snapshot viejo ya fue sustituido, se puede recargar la página. No se combinan fichas de snapshots diferentes.
7. El build verifica la reconstrucción completa del catálogo, coteja las referencias originales y excluye los JSON monolíticos del artefacto web. Los conserva localmente para pruebas y HTML autónomo.

## Validación de referencia

Snapshot `3d213ce3d832db8a459b79f3ac28e42d2f7b3b8452f12de924a4c65f1b905298`: 229 álbumes, 57 artistas, 12 países, 155 listas, 1.783 canciones; exactamente la misma cobertura que v0.6.2.

| Medición gzip local (bytes) | v0.6.2 | v0.6.3 |
|---|---:|---:|
| Datos iniciales de catálogo y portadas (sin mapa) | 81.135 | 19.329 (incluye manifiesto) |
| Mapa + datos iniciales | 128.830 | 67.024 |
| Fragmentos de ficha publicados | — | 209 |

La reducción de los datos iniciales incluyendo mapa es 48%. Los valores son tamaños gzip calculados localmente, no tiempos ni mediciones de red de GitHub Pages. Excluyen HTML, JS, CSS, tipografías y portadas remotas. El total del artefacto puede crecer por encabezados JSON de fragmentos.

### Prueba sintética

- 10.000 álbumes, 1.000 artistas, 50 países posibles, múltiples créditos, casos ambiguos, décadas y géneros variados. Portadas con identificadores distintos para cada álbum; datos ficticios de prueba nunca publicados.
- 831.597 bytes estimados de datos iniciales gzip (índice, mapa y margen de 1.024 bytes para manifiesto); objetivo menor a 1 MB.
- 120 operaciones de filtrado, orden y paginación: p95 de 4,23 ms; máxima de 7,05 ms; preparación de índice 53,94 ms en una ejecución local de Node.js. Objetivo p95 menor a 200 ms.
- Paridad de IDs y totales simulados y reales con el motor v0.6.2; prueba de vitrina, cobertura, orden y paginación. Pruebas de todas las fichas reales, deduplicación, caché, incoherencias y reintento.

Reproducir: `npm run test:scale`, `npm test` y `npm run build` después de exportar el catálogo. Los tiempos varían por equipo; no demuestran la latencia de render, red o filtrado en un teléfono de gama baja. El motor sigue en el hilo principal por simplicidad y los márgenes medidos; reevaluar Web Worker y partición del índice al acercarse a los límites reales. Anotar el crecimiento y mantener controles de calidad y procedencia durante la ingesta.
