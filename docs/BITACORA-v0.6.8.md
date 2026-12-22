# Bitácora personal y exploración contextual

## Objetivo
Permitir que un descubrimiento sobreviva a una visita y reducir las búsquedas sin coincidencias sin convertir Cartofonía en una plataforma de reproducción o de recomendaciones comerciales.

## Bitácora
- Cada ficha de álbum permite guardar o quitar el registro.
- El acceso en la cabecera muestra la cantidad guardada y abre un listado con las portadas y los datos del índice. No agrega elementos a las tarjetas del resultado normal.
- Los álbumes guardados más recientemente aparecen primero. La lista sigue funcionando con el catálogo fragmentado y abre las fichas bajo demanda.
- Se almacenan únicamente identificadores de MusicBrainz en localStorage (hasta 5.000). No se crea una cuenta, se envían estos datos al servidor ni se usan para personalizar el azar o la relevancia. Las pestañas del mismo origen sincronizan sus cambios de almacenamiento.
- Los cambios quedan en memoria si el navegador bloquea el almacenamiento, con una advertencia. Si el usuario limpia los datos del sitio, cambia de navegador o dispositivo, no hay sincronización ni recuperación automática.
- Las entradas ausentes en el snapshot actual no se eliminan silenciosamente.
  
## Filtros
Los diálogos muestran el número de álbumes disponibles para cada opción individual contemplando las otras dimensiones seleccionadas. El recuento al pie utiliza el borrador completo, incluidos los criterios estrictos de créditos multinacionales y notoriedad. Las opciones con cero coincidencias siguen disponibles. Los datos de idioma, instrumentalidad y origen desconocidos no cuentan como coincidencia positiva.

## Validación
Pruebas de persistencia, recarga, eliminación, sincronización, almacenamiento bloqueado, validación de datos y vista previa de filtros. Los resultados de álbumes conservan portada, título y artista.
