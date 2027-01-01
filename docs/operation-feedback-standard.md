# Estándar obligatorio de confirmación de operaciones

Toda función nueva que suba, guarde, modifique, genere, descargue o solicite información de forma asíncrona debe usar el sistema global `window.OperationFeedback`.

## Estados
- `pending`: círculo amarillo con signo de exclamación mientras se espera confirmación.
- `success`: círculo verde con palomita únicamente después de que el servidor confirme el resultado o el archivo se haya preparado.
- `error`: círculo rojo con X cuando el servidor rechace la operación, responda con error o falle la conexión.

## Comportamiento obligatorio
- Cada aviso incluye botón X para cerrarlo manualmente.
- Cada aviso finaliza automáticamente a los 10 segundos.
- No mostrar éxito antes de recibir la respuesta real.
- En procesos largos, mantener el estado pendiente mientras siga dentro del límite del aviso y actualizarlo al terminar.
- Para descargas creadas con Blob/ObjectURL o enlaces con atributo `download`, emitir confirmación explícita si el mecanismo automático no puede detectar el resultado.
- No mostrar éxito si el archivo está vacío, incompleto o la respuesta del servidor no es válida.
- Mantener contraste y legibilidad en modo claro y oscuro.
- En procesos masivos, consolidar avisos para no generar una notificación por cada archivo individual.

## Uso manual
```js
const feedback = window.OperationFeedback?.show(
  'pending',
  'Guardando información',
  'Esperando confirmación del servidor…'
);
try {
  const result = await saveOperation();
  feedback?.update('success', 'Información guardada', 'El servidor confirmó el cambio.');
  return result;
} catch (error) {
  feedback?.update('error', 'No se pudo guardar', error.message);
  throw error;
}
```

La capa global intercepta solicitudes HTTP de escritura y transferencias de Storage. Los flujos que no usan Fetch, o que construyen archivos localmente, deben integrar la misma API manualmente.
