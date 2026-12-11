# Walvo · prototipo web

Prototipo navegable de Walvo, un marketplace de servicios con precio fijo, prestadores verificados y pago con custodia (versión 2.0 del documento de análisis).

Es HTML, CSS y JavaScript sin dependencias. Los datos son ficticios y se guardan solo en el navegador (localStorage); no se hacen pagos reales.

## Qué se puede probar

- **Cliente:** buscar por categoría y comuna, ver la ficha del servicio y del prestador (nombre, RUT, sello), contratar, pagar (simulado), ver el estado del dinero, el código de confirmación, chatear (se bloquean teléfonos y correos), calificar y reclamar la garantía.
- **Empresa prestadora:** aceptar o rechazar solicitudes, asignar técnicos, iniciar el servicio, ingresar el código del cliente y ver cobros (comisión, retención y liquidación).
- **Administrador:** métricas, aprobación de postulaciones, mediación de disputas y mensajes marcados.

Cambia de rol con el selector «Ver como» de la cabecera. «Reiniciar datos» vuelve a los datos de ejemplo.

## Ejecutar en local

Abre `index.html` en el navegador, o sirve la carpeta con cualquier servidor estático, por ejemplo `npx http-server .`
