# Importación de metadatos por lote — v0.6.6

## Fuente y recursos

MusicBrainz distribuye archivos JSONL (un registro por línea) comprimidos en
`tar.xz`. En el snapshot oficial **20261222-001001**, el archivo de ediciones
pesa aproximadamente 21 GB comprimidos. No se puede considerar una descarga
completa habitual en los runners gratuitos ni se debe publicar el dump en Pages.

- Fuente: https://musicbrainz.org/doc/Development/JSON_Data_Dumps
- Directorio oficial: https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/
- Licencia: https://musicbrainz.org/doc/About/Data_License

Se importan únicamente campos del núcleo CC0: identificadores, créditos,
títulos, fecha, edición oficial y canciones (título, posición, duración cuando
está indicada), además de una referencia a la portada si consta que existe.
No se copian anotaciones, etiquetas, valoraciones, géneros suplementarios, audio,
imágenes o letras. Idioma, instrumentalidad y género quedan desconocidos si no
constan ya en el catálogo.

## Mecanismo

1. Generar objetivos desde el snapshot actual: artistas de país de origen único
   ya comprobado, incluidos candidatos de identidad y origen validados antes de
   su publicación. Se incluyen listas pendientes de esos artistas.
2. Leer `mbdump/release` en streaming, sin extraer el TAR a disco. Conservar solo
   líneas JSON completas y ediciones de los artistas objetivo.
3. Verificar grupo de lanzamiento, tipo primario Album para nuevas fichas,
   crédito de grupo y edición exactos, edición oficial y lista completa con
   posiciones consecutivas y únicas. Si el grupo anidado no trae crédito, solo
   se acepta el grupo previamente verificado en la cola de expansión.
4. Deduplicar por MBID de álbum. Priorizar ediciones oficiales previamente
   verificadas; de lo contrario, escoger de forma determinista entre las listas
   completas encontradas. Rechazar contradicciones de identidad o datos básicos.
5. Completar listas pendientes y añadir hasta 80 álbumes por lote, equilibrando
   artistas y países (hasta 10 álbumes por artista del catálogo, hasta 5 por
   nuevo artista, respetando el objetivo de 10 artistas por país).
6. Validar el hash de la selección y contar registros, conservar el suelo de
   migración y todos los hashes del snapshot anterior, actualizar la cola y
   persistir de forma atómica. El exportador publica únicamente el índice y
   las fichas del catálogo. El volcado nunca queda en el repositorio.

## Dos modos

### Piloto acotado en GitHub Actions

El workflow **Importar volcado musical en lote** se ejecuta una vez al incorporar
esta versión, y se puede ejecutar manualmente desde Actions. Descarga un único
rango inicial de 128 MiB por HTTPS del archivo oficial, configurable hasta 256 MiB.
Si el servidor no confirma el rango HTTP 206, se cancela en vez de descargar
21 GB. No hay reintentos automáticos. El tiempo de descarga se acota a tres
minutos y el job a doce minutos. No hace consultas individuales a MusicBrainz.
La cola y la rama de datos comparten el bloqueo de escritura con la adquisición
habitual; solo se publica si cambió el catálogo.

El modo prefijo es **una muestra**, no un recorrido completo ni representativo:
pueden no aparecer todos los artistas objetivo. Los registros completos se
leen desde la fuente oficial HTTPS; el SHA256 guardado identifica exclusivamente
los bytes recibidos (no se puede contrastar con la firma del volcado completo).
No se procesa una línea final incompleta y una corrupción de sintaxis detiene
la importación. No se programan descargas grandes diarias.

### Archivo completo local, verificado con SHA256

En una máquina con espacio suficiente, descargar el volcado fechado y cotejar
el SHA256 con `SHA256SUMS` oficial; se puede verificar también la firma GPG de
MusicBrainz según su documentación. Ejecutar desde la raíz del repositorio:

```bash
STORE=.catalog-data/catalog-store
node scripts/import-dump.mjs targets "$STORE" /tmp/cartofonia-targets.json
python3 scripts/extract-mb-dump.py \
  --source https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/20261222-001001/release.tar.xz \
  --archive /ruta/release.tar.xz --sha256 SHA256_OFICIAL_DEL_ARCHIVO \
  --targets /tmp/cartofonia-targets.json \
  --output /tmp/cartofonia-selection.ndjson --report /tmp/cartofonia-report.json
node scripts/import-dump.mjs preview "$STORE" /tmp/cartofonia-selection.ndjson /tmp/cartofonia-report.json
node scripts/import-dump.mjs apply "$STORE" /tmp/cartofonia-selection.ndjson /tmp/cartofonia-report.json
node scripts/export-catalog.mjs "$STORE" public/data
```

Sustituir la ruta y el SHA256 por los reales. El archivo completo se procesa
localmente; el importador no lo sube ni descarga. Si la selección supera 20.000
registros o 128 MiB, dividir objetivos por artista en el JSON generado y ejecutar
lotes independientes. La previsualización no escribe datos.

## Control e información visible

Cada lista incorporada conserva el enlace a la edición MusicBrainz y la
procedencia del volcado (URL fechada, modo y hash), que se valida en servidor
y frontend. La ficha identifica «MusicBrainz (datos descargados)». Se mantiene
la política de no reemplazar ninguna lista ya publicada y de no inferir el
origen de un artista del país de edición de un disco.

El proceso habitual de Wikidata, MusicBrainz y ListenBrainz sigue funcionando
sin cambios en sus límites. El importador masivo no reanuda proveedores
pausados ni usa una API alternativa para saltarse sus límites.
