# Cartofonía — implementación del MVP v0.4.0
21 de diciembre de 2026 · Estado: implementación compilable, probada, pendiente de publicación

## Alcance

Se migra la maqueta v0.3 a componentes React + TypeScript, conservando estética Atlas editorial, mapa, vitrina y motor v0.2. Se monta catálogo estático y se eliminan dependencias de API en la navegación. Portadas y links de escucha son remotos. Se incluye configuración de verificación y publicación en GitHub Actions.

## Entrega funcional

- Mapa real Natural Earth, selección múltiple, zoom, desplazamiento y lista de países.
- Vitrina dinámica (baja presencia revisada, país, género y viaje temporal); regeneración manual.
- País de origen, década, género, idioma, instrumentalidad, proxy experimental de notoriedad; combinación lógica, chips y vaciado sin relajar filtros.
- Cuadrícula de álbumes primero, cambio a artistas, 18 resultados por página, orden diverso/cronológico/alfabético/menos oyentes/aleatorio.
- Descubrimiento global y dentro de filtros; fichas con metadatos, evidencia, pistas cuando están disponibles, navegación artista/álbum y enlaces externos.
- Mensajes de carga, reintento, vacío y portada no disponible, URL con filtros compartibles en HTTP/HTTPS.
- Diseño adaptable, diálogo nativo, foco, etiquetas y controles de teclado.
- Versión estática y HTML autónomo para evaluación sin servidor.

## Validación

17 pruebas Vitest y Testing Library aprobadas, compilación TypeScript/Vite aprobada; npm audit: 0 vulnerabilidades detectadas al momento de la revisión. Verificación en Chrome de compilación estática y HTML autónomo servido por HTTP: inicio 226 álbumes; Brasil 38, Brasil + instrumental 3, cambio a artistas 1 (Baden Powell); acceso a ficha de álbum y artista, enlaces externos visibles, portadas cargadas, filtro Chile 56 en standalone. El HTML autónomo no se probó abierto por file:// y la experiencia táctil no se comprobó en un dispositivo físico. Está implementado el diseño responsivo, no certificado para todos los dispositivos.

| Cobertura de snapshot | Cantidad |
|---|---:|
| Álbumes / grupos de lanzamiento | 226 |
| Artistas | 54 |
| Países representados | 9 |
| Álbumes con procedencia estricta confirmada | 217 |
| Álbumes con géneros documentados | 172 |
| Álbumes con idioma cantado documentado | 9 |
| Álbumes instrumentales confirmados | 5 |
| Álbumes con enlace exacto | 2 |

El entorno de publicación real no ha sido habilitado ni probado; no se modificó el repositorio anterior. No se declara cobertura mundial o clasificación de fama fiable.

## Siguiente etapa

1. Crear y publicar un repositorio independiente, con licencia de código decidida por el propietario y GitHub Pages.
2. Construir ingesta reproducible y ampliación gradual: conservar snapshots versionados, evidencia, validaciones, cache, límites de solicitudes y control de errores; nunca meter claves en el frontend.
3. Medir cobertura por país y filtros, con objetivo inicial de mejorar idiomas, instrumentalidad, enlaces y diversidad geográfica antes de escalar cantidad. Incorporar nuevos países con artistas verificados.
4. Revisar navegación móvil táctil, contraste, accesibilidad y rendimiento con catálogo mayor.
5. Incorporar reporte de calidad y actualización programada según las condiciones y límites de cada proveedor.
