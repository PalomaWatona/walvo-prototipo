# Walvo · prototipo web

Prototipo navegable de Walvo, un marketplace de servicios con precio fijo, prestadores verificados y pago con custodia (versión 2.0 del documento de análisis).

Es HTML, CSS y JavaScript sin paso de compilación. Funciona de dos maneras:

- **Con Supabase:** si existe `js/config.js` con la URL y la clave pública de un proyecto, lee y escribe en Supabase, con cuentas de Supabase Auth, seguridad por fila (RLS) y documentos en un bucket privado.
- **Sin configuración:** igual que antes, con datos ficticios guardados solo en el navegador (localStorage).

En los dos casos los servicios se pagan solo con el saldo en Walvo: no hay pago con tarjeta al contratar, y la base rechaza cualquier otro medio. El saldo es real dentro de la base: se recarga por transferencia (la confirma un administrador) o con Webpay de Transbank, que por ahora corre en su ambiente de prueba (ver «Saldo en Walvo y recargas»).

## Qué se puede probar

- **Cliente:** buscar por categoría y comuna, ver la ficha del servicio y del prestador (nombre, sello y, una vez que lo contrata, su RUT), elegir día y hora en el calendario del prestador (los días y horas tomados se ven ocupados), contratar, pagar con su saldo en Walvo (el único medio de pago), recargar el saldo por transferencia o con Webpay, ver sus movimientos, ver el estado del dinero, el código de confirmación, chatear (se ocultan teléfonos, correos, @usuarios y enlaces a WhatsApp o Telegram), calificar y reclamar la garantía eligiendo el motivo de una lista cerrada (5 por categoría).
- **Empresa prestadora:** aceptar o rechazar solicitudes, asignar técnicos, marcar la llegada, ingresar el código del cliente, ver cobros (comisión, retención y liquidación), marcar en un calendario los días y horarios en que atiende cada servicio y, en «Mis servicios», elegir un servicio para editar su nombre, precio, unidad de cobro, duración y lo que incluye (la categoría no se cambia, y los pedidos ya pagados mantienen su precio).
- **Administrador:** métricas, aprobación de postulaciones (con los documentos subidos), mediación de disputas (si el prestador no soluciona un reclamo, la retención se abona al saldo del cliente), confirmación de transferencias para recargar saldo, mensajes marcados y plazos vencidos.

En modo local se cambia de rol con el selector «Ver como» y «Reiniciar datos» vuelve a los datos de ejemplo. Con Supabase, cada persona entra con su cuenta y ve solo lo que le corresponde.

### Una sola página, dos formas de entrar

Con Supabase todo está en `index.html`. Al tocar «Entrar» se elige cómo:

- **Cliente.** Se entra o se crea una cuenta de cliente para buscar, contratar, pagar y seguir servicios. El administrador (`usuarios.es_admin`) también entra así y suma su panel.
- **Prestador de servicios.** Solo pasan cuentas que Walvo aprobó: un prestador aprobado (o suspendido, para que vea su estado) y los técnicos de una empresa aprobada. Cualquier otra cuenta queda fuera y se le cierra la sesión. Aquí no se crean cuentas: quien todavía no es prestador envía su postulación. El navegador recuerda cómo entró la persona hasta que sale.

Cómo llega alguien a ser prestador:

1. En el link principal, en «Para profesionales» o en el cuadro para entrar (opción «Prestador de servicios», «¿Todavía no eres prestador de Walvo? Postula como prestador»), llena el formulario: tipo de cuenta, nombre o razón social, RUT, nombre de contacto, correo, teléfono, categorías, comunas, experiencia y documentos. No necesita cuenta.
2. La postulación queda **pendiente** en la tabla `postulaciones` y los documentos en el bucket privado `postulaciones`. Al administrador le llega un correo de aviso (Edge Function `avisar-postulacion`).
3. El administrador la revisa en Verificaciones. Al aprobarla (Edge Function `aprobar-postulacion`), Walvo crea la cuenta con el correo de la postulación como usuario, crea el perfil de prestador aprobado con sus categorías y comunas, y le manda al prestador un enlace para que **él mismo cree su clave**. Si el correo al prestador no está configurado, el panel muestra el enlace para que el administrador se lo mande. Si el correo ya tenía una cuenta de cliente con clave, se usa esa misma cuenta y entra con su clave de siempre.
4. El enlace lleva a la página principal: ahí el prestador crea su clave y queda dentro como prestador. Después entra con «Entrar» > «Prestador de servicios» y ve su panel: solicitudes, cobros, equipo y servicios.

Nadie elige ni envía la clave de otra persona: la cuenta se crea sin clave y el enlace (de un solo uso; vence según «Email OTP Expiration» en Authentication > Providers > Email, una hora por defecto) le permite al prestador elegirla. Si se pierde o vence, el administrador puede generar uno nuevo con «Nuevo enlace de acceso».

Lo que protege esto está en la base (migración `20261213180000_postulacion_por_formulario.sql`) y vale aunque alguien llame a la API directamente: desde el navegador solo se puede enviar una postulación pendiente (máximo una pendiente por correo y por RUT, y 30 por hora en total); nadie puede leerla salvo un administrador; y aprobar solo lo puede hacer la Edge Function, que revisa que quien aprueba sea administrador. La postulación antigua desde la propia cuenta (`postular`) quedó desactivada. Igual que antes, solo un prestador aprobado puede crear o editar servicios, y solo en sus categorías (`20261213160000_publicar_solo_aprobados.sql`). Nadie puede contratar sus propios servicios.

### Correos y Edge Functions

Las Edge Functions están en `supabase/functions` y declaradas en `supabase/config.jsonc`, así que la integración de GitHub las despliega al hacer merge a `main`. Se configuran con secretos en Project Settings > Edge Functions > Secrets (nunca en este repositorio, que es público):

| Secreto | Para qué |
| --- | --- |
| `AVISO_CORREO` | Correo del administrador que recibe el aviso de cada postulación nueva. |
| `RESEND_API_KEY` | Clave de [Resend](https://resend.com), el servicio que manda los correos. Sin ella no sale ningún correo, pero todo lo demás funciona: las postulaciones se ven en el panel y el enlace para el prestador se muestra al aprobar. |
| `CORREO_REMITENTE` | Opcional. Remitente, por ejemplo `Walvo <hola@tudominio.cl>`, de un dominio verificado en Resend. Sin dominio verificado, Resend solo deja mandar correos a la dirección de la propia cuenta de Resend: llega el aviso al administrador, pero no el correo al prestador. |
| `SITIO_URL` | Dirección de la página principal, con https (por ejemplo `https://TU-USUARIO.github.io/walvo-prototipo/`). Es la única dirección que usa el aviso de postulación para el enlace «Revisar en el panel»: sin ella, el correo dice dónde revisarla pero no trae enlace. `aprobar-postulacion` y `recarga-webpay` la usan si no reciben la del navegador, para el enlace para crear la clave y la vuelta de Webpay. |
| `TBK_AMBIENTE` | `integracion` (por defecto) o `produccion`. En integración, `recarga-webpay` usa las credenciales públicas de prueba de Transbank y no mueve dinero real. |
| `TBK_CODIGO_COMERCIO`, `TBK_API_KEY` | Solo para `produccion`: código de comercio de Webpay Plus y llave secreta que entrega Transbank al firmar el contrato. Sin ellas, en producción la recarga con Webpay responde que no está habilitada. |

Además, en Authentication > URL Configuration la dirección de la página principal (por ejemplo `https://TU-USUARIO.github.io/walvo-prototipo/`) tiene que estar como Site URL o en Redirect URLs, porque ahí llega el enlace para crear la clave. Para que «Olvidé mi clave» llegue a cualquier correo, Supabase pide configurar un SMTP propio en Authentication > Emails > SMTP Settings; el correo de prueba de Supabase solo llega a los miembros del equipo del proyecto.

## Archivos

```
index.html, css/, js/
  js/data.js            datos de ejemplo del prototipo (también generan el seed)
  js/reglas.js          reglas de negocio compartidas: comisión, retención, estados, filtro de contacto
  js/datos.js           capa de datos: Supabase o navegador
  js/mapa.js            mapa del lugar del servicio y del punto de partida (Leaflet con OpenStreetMap)
  js/cotizar.js         cotizar con fotos: datos, pantallas del cliente y pestaña Cotizaciones del prestador
  js/app.js             pantallas
  js/config.example.js  plantilla de la configuración de Supabase
vendor/leaflet/         copia de Leaflet 1.9.4 (licencia BSD-2), para no depender de un CDN
vendor/supabase-js/     copia de supabase-js 2.120.0 (licencia MIT): la versión no cambia sola (ver «Pruebas y seed»)
supabase/
  config.jsonc          configuración de la CLI de Supabase (generada con supabase init)
  migrations/           esquema, seguridad y procesos, en orden
  seed.sql              datos de ejemplo (generado desde js/data.js)
scripts/generar-seed.mjs
docs/terminos-y-condiciones.md  borrador de términos y condiciones (para revisión legal)
tests/                  pruebas de las reglas (node --test)
```

Las migraciones:

1. `20261213120000_esquema.sql`: tablas y tipos del MER, triggers (historial de estados, nota promedio del prestador, validación de reseñas) y la vista materializada del catálogo.
2. `20261213120100_seguridad.sql`: RLS para cliente, prestador (independiente o empresa con técnicos) y administrador; vistas públicas que no exponen datos personales; bucket privado `documentos`.
3. `20261213120200_procesos.sql`: funciones que mueven cada solicitud de estado (contratar, aceptar, marcar llegada, confirmar con código, reclamar, resolver, procesar vencimientos, enviar mensaje, postular, verificar). Desde el navegador no se puede cambiar un estado directamente: solo a través de estas funciones.
4. `20261213150000_ajustes_seguridad.sql`: ajustes que pidió el revisor de seguridad de Supabase.
5. `20261213160000_publicar_solo_aprobados.sql`: deja crear o editar servicios solo a prestadores aprobados, en sus categorías (ver arriba).
6. `20261213170000_disponibilidad.sql`: calendario de disponibilidad y cancelación tardía (ver abajo). Si la base tiene los datos de demostración, además les carga horarios de ejemplo y 7 reservas aceptadas para que se vean horas ocupadas.
7. `20261213180000_postulacion_por_formulario.sql`: postulación de prestadores por formulario (ver arriba).
8. `20261213190000_motivos_garantia.sql`: motivos del reclamo de garantía (ver abajo).
9. `20261213200000_garantia_7_dias_y_saldo.sql`: garantía de 7 días, saldo en Walvo, pago con saldo y recargas (ver abajo).
10. `20261213210000_pago_solo_con_saldo.sql`: los servicios se pagan solo con el saldo en Walvo; `contratar()` rechaza tarjeta de crédito y de débito.
11. `20261214030000_categorias_reparaciones_armado_fletes.sql`: categorías Reparaciones del hogar, Armado e instalación y Fletes y mudanzas, con sus motivos de garantía (ver abajo).
12. `20261214040000_veterinaria_y_urgencias.sql`: categoría Veterinaria a domicilio, servicios de urgencia y `procesar_vencimientos()` cada minuto con pg_cron si se puede (ver abajo).
13. `20261214050000_plazo_para_aceptar_antes_del_inicio.sql`: el plazo para aceptar termina 30 minutos antes de la hora del servicio (ver abajo).
14. `20261214060000_ubicacion_en_mapa.sql`: punto en el mapa de cada solicitud (`solicitudes.latitud` y `longitud`), punto de partida del prestador (`prestador_ubicaciones`) y `contratar()` con el punto. Si la base tiene los datos de demostración, les pone el punto a las reservas de ejemplo y a Brillo Hogar (ver abajo).
15. `20261214070000_precio_bencina.sql`: valores del estimado del viaje (`config_viaje`) y precio diario de la bencina 93 desde Bencina en Línea de la CNE (ver abajo).
16. `20261214080000_cerrar_permisos_de_escritura.sql`: `anon` ya no escribe directo en ninguna tabla, y `authenticated` solo en las columnas que la app escribe (perfil, servicios, reseñas, documentos, punto de partida y valores del estimado del viaje), cada una con su política de RLS. Todo lo demás pasa por las funciones de la base. Las tablas nuevas de `public` parten sin permisos de escritura para la API: si la app tiene que escribir directo en una, dale el permiso por columna en su migración y súmala a la lista de `tests/sql/permisos.sql`.
17. `20261214090000_detalle_del_servicio_en_postulacion.sql`: quien postula como prestador tiene que detallar el servicio que va a prestar (entre 10 y 500 caracteres) además de marcar al menos una categoría. Se guarda en `postulaciones.servicio_detalle` y el administrador lo ve en Verificaciones y en el correo de aviso. `enviar_postulacion` suma el parámetro `p_servicio_detalle`; las postulaciones anteriores quedan sin detalle.
18. `20261217000000_ocultar_rut_de_prestadores.sql`: el RUT de los prestadores deja de ser público. La API ya no lee `prestadores.rut` (ni `comision_pct` ni `cuenta_pasarela_id`), y `prestadores_publicos.rut` viene vacío salvo para el propio prestador, un administrador y el cliente que tiene una solicitud con ese prestador. La ficha del servicio y el perfil del prestador ya no muestran el RUT; el detalle del pedido sí.
19. `20261217050000_cotizar_con_fotos.sql`: cotizar con fotos (ver abajo). Tablas `cotizaciones`, `cotizacion_fotos` y `cotizacion_ofertas`, bucket privado `cotizaciones`, las funciones `pedir_cotizacion`, `cerrar_cotizacion`, `cotizaciones_para_prestador`, `ofertar_cotizacion` y `retirar_oferta`, la columna `solicitudes.oferta_id` y `contratar()` con el parámetro `p_oferta` al final (se borra la versión anterior de 9 parámetros).

### Mapa del lugar del servicio

- Al reservar, el cliente toca el mapa donde se hará el servicio, o escribe la dirección y la busca. La búsqueda limpia lo escrito ("Av.", "N°", "depto 12", la comuna repetida), prueba varias consultas de la más precisa a la menos (calle y comuna, texto libre, toda Chile también sin "Pasaje" o "Calle" adelante, porque en el mapa muchas calles no lo llevan, y por último la calle sin número, que deja el punto como aproximado y lo avisa), pone primero los resultados de la comuna elegida y, si hay varias coincidencias, muestra botones para elegir otra. `tests/mapa.test.js` lo prueba con un buscador simulado. Se guarda el punto con la dirección. Solo lo ven el cliente, el prestador de esa reserva (y el técnico asignado) y el administrador; ninguna vista pública lo muestra. `tests/sql/mapa.sql` lo revisa.
- El prestador marca su punto de partida en Mi panel > Punto de partida, y puede indicar el rendimiento de su vehículo (opcional). Cada solicitud le muestra el mapa, la distancia por calle y cuánto costaría la bencina del viaje de ida y vuelta, antes de aceptar. Es una referencia: la distancia por calle se estima como la línea recta por 1,3, y no incluye peajes ni estacionamiento.
- Proveedores: el mapa es Leaflet con las teselas de OpenStreetMap, y la búsqueda de direcciones usa Nominatim. Ninguno pide clave ni cuenta, pero sus [reglas de uso](https://operations.osmfoundation.org/policies/nominatim/) limitan a una búsqueda por segundo para toda la app, no permiten autocompletar mientras se escribe y piden no enviarles datos personales: la dirección que el cliente busca viaja a sus servidores. `js/mapa.js` busca solo al tocar Buscar, espera un segundo entre consultas (también entre las de una misma búsqueda), guarda los resultados y, si el servicio responde que hay demasiadas consultas, se detiene y lo dice. Para producción con más volumen conviene un proveedor con contrato o clave (Google Maps Platform, Mapbox, MapTiler o LocationIQ) o un Nominatim propio; se cambia en `mapas` de `js/config.js` (ver `js/config.example.js`), y la búsqueda se puede apagar con `buscarDirecciones: false`.

### Precio de la bencina y valores del estimado

- `config_viaje` guarda los valores del estimado: rendimiento por defecto de 10 km por litro (el que se usa si el prestador no indica el suyo), factor de calle 1,3, un precio de respaldo y cuántas horas vale un precio descargado (26). Se cambian en la base, sin tocar código, por ejemplo `update config_viaje set rendimiento_km_l = 11;`.
- Todos los días a las 11:15 UTC, pg_cron corre `actualizar_precio_bencina()`: entra a la API de la CNE, descarga las estaciones y guarda en `precios_bencina` el promedio de la bencina 93 de cada comuna y del país. Cada intento queda en `precios_bencina_actualizaciones` (solo lo lee el administrador).
- La app usa el precio de la comuna del servicio; si esa comuna no tiene estaciones, el promedio del país. Si la última descarga tiene más de 26 horas, muestra el último precio guardado y avisa que está desactualizado. Si nunca hubo una descarga, usa el precio de respaldo: $1.510, el promedio de la Región Metropolitana informado a la CNE al 13 de diciembre de 2026.
- La API de la CNE pide una cuenta gratuita, que no viene en el repositorio. Para activarla, una vez:
  1. Crea la cuenta en api.cne.cl y revisa sus condiciones de uso.
  2. Guarda el correo y la clave en Supabase Vault (Project Settings > Vault), con los nombres `cne_email` y `cne_password`, o con SQL: `select vault.create_secret('tu-correo', 'cne_email'); select vault.create_secret('tu-clave', 'cne_password');`.
  3. Prueba con `select actualizar_precio_bencina();` y revisa `select * from precios_bencina_actualizaciones order by id desc;`.
- La descarga usa la extensión `http` de Postgres. La migración la activa y les quita a `anon` y `authenticated` el permiso de usar sus funciones, para que nadie haga pedidos a internet desde la base. Si no pudo activarla o programar la tarea (lo dice un aviso en el registro de la migración), actívala en Database > Extensions y ejecuta `select cron.schedule('precio-bencina', '15 11 * * *', 'select public.actualizar_precio_bencina()');`.

### Saldo en Walvo y recargas

- **Código de confirmación: 5 intentos.** Con 5 códigos equivocados, `confirmar_codigo` rechaza todo, incluso el correcto (`INTENTOS_CODIGO` en `js/reglas.js`; `node --test` revisa que calce con la base). El servicio aparece en «Códigos bloqueados» del Resumen del administrador, que puede reiniciar los intentos desde el pedido (`reiniciar_intentos_codigo`, migración `20261214010000`). El código no cambia y el reinicio queda en el historial del pedido.
- **Garantía de 7 días** desde que el prestador ingresa el código (`DIAS_GARANTIA` en `js/reglas.js`, `confirmar_codigo` en la base y sección 11 de los términos; `node --test` revisa que calcen). Las garantías que ya estaban vigentes al aplicar la migración conservan su fecha de término de 14 días.
- **Saldo:** cada cliente tiene un saldo, llevado como lista de movimientos (`movimientos_saldo`) con el saldo que dejó cada uno; nunca baja de cero. Solo se lee desde la API; todo cambio pasa por funciones de la base.
- **Pagar con saldo:** es el único medio para pagar un servicio. `contratar` descuenta del saldo el precio más el cargo de servicio y rechaza tarjeta de crédito o de débito, aunque llegue por la API (migración `20261213210000`); la app muestra solo el saldo y, si no alcanza, el enlace para recargar. Los pagos con tarjeta anteriores quedan como historial y, si se cancelan, se devuelven por la pasarela como antes. Si el servicio se cancela, se rechaza o vence sin aceptar, vuelve al saldo (con la cancelación tardía vuelve la mitad). Los pagos «Dinero en cuenta» anteriores a la migración no descontaron saldo, así que no abonan nada si se devuelven.
- **Reclamo sin solución:** al resolver un reclamo con «El prestador no lo solucionó», la retención se abona al saldo de quien reclamó (términos 11.5 b). «Devolver todo» devuelve al saldo si se pagó con saldo.
- **Recarga por transferencia:** el cliente ve los datos de la cuenta de Walvo y avisa el monto y el titular (`solicitar_recarga_transferencia`). Un administrador la confirma en Recargas cuando ve el dinero (`revisar_recarga`). Los datos bancarios están en `CUENTA_WALVO` en `js/app.js`, entre corchetes hasta tener los reales.
- **Recarga con Webpay:** la Edge Function `recarga-webpay` crea la transacción en Webpay Plus (API REST v1.2), el navegador lleva a la persona a Webpay y Transbank la devuelve a la misma función, que confirma el pago y abona el saldo solo si Transbank lo autorizó por el mismo monto. Volver a cargar la página de vuelta no abona dos veces. En el ambiente de prueba se paga con las tarjetas de prueba de Transbank.
- **Para recibir dinero real falta:** contrato de comercio con Transbank y sus llaves (`TBK_AMBIENTE=produccion`, `TBK_CODIGO_COMERCIO`, `TBK_API_KEY`), los datos reales de la cuenta bancaria, una revisión periódica de recargas de Webpay que quedaron pendientes porque la persona no volvió del pago, y la revisión legal del saldo frente a la Ley 20.950 (Anexo B de los términos).

### Cargo de servicio e Invita y gana

Los montos están en una sola fila de la tabla `configuracion` (migración `20261214020100`). La app la lee al cargar, y las funciones de la base la usan al cobrar y al dar bonos. Para cambiarlos, un administrador corre en el SQL Editor de Supabase, por ejemplo, `update configuracion set cargo_servicio_clp = 990;`. Nadie más puede escribir en ella. Los valores iniciales están también en `CARGO_SERVICIO` y `REFERIDOS` de `js/reglas.js`, que usa el modo sin Supabase; `node --test` revisa que calcen con la migración.

- **Cargo de servicio ($790):** el cliente lo paga aparte del precio, en el mismo descuento de saldo (`contratar`), y queda en `pagos.cargo_servicio_clp`. No toca la comisión (sigue en 12 %) ni lo que recibe el prestador. Vuelve al saldo con el precio cuando se devuelve todo: rechazo, vencimiento, cancelación a tiempo o «Devolver todo». En una cancelación tardía Walvo se lo queda. Con `cargo_servicio_clp = 0` no se cobra.
- **Invita y gana ($3.000 y $3.000):** cada cliente tiene un código (`codigos_referido`) y un enlace `?invita=CODIGO`. Quien entra por el enlace ve el código ya puesto al crear su cuenta; también lo puede escribir en «Mi saldo» dentro de 7 días si no ha contratado nada (`usar_codigo_referido`). Cuando su primer servicio pagado con saldo, de $10.000 o más y contratado dentro de 60 días, pasa a «Cerrado», un trigger abona `bono_referido` a quien invitó y `bono_bienvenida` a quien llegó. «Mi saldo» muestra el código y a quién invitaste (`mis_referidos`).
- **Para evitar abusos:** nadie usa su propio código, cada cuenta usa un solo código, no vale invitarse mutuamente, ni cuentas con más de 7 días o que ya contrataron. No hay bono si el servicio lo hizo quien invitó (como independiente, técnico o en su empresa), si se devolvió todo o si el pedido es de menos de $10.000. Quien invita recibe como máximo 10 bonos en 30 días. Los bonos solo pagan servicios y no se retiran. `referidos_activos = false` apaga el programa.
- El modo sin Supabase cobra el cargo, pero no tiene invitaciones, porque necesitan cuentas de verdad.

### Motivos del reclamo de garantía

Al reclamar la garantía, el cliente elige un motivo de una lista cerrada de 5 motivos por categoría y cuenta qué pasó. La lista está en tres lugares que deben calzar: `MOTIVOS_GARANTIA` en `js/reglas.js` (lo que ve la app), la tabla `motivos_garantia` (migración `20261213190000`) y la sección 11.4 de `docs/terminos-y-condiciones.md`, con la redacción formal. `node --test` revisa que los tres coincidan. El motivo queda en `reportes.motivo_garantia` y `reclamar_garantia(p_id, p_motivo, p_texto)` rechaza un motivo que no sea de la categoría del servicio. Los reclamos anteriores a este cambio quedan sin motivo.

Para agregar o cambiar un motivo: edita `js/reglas.js`, escribe una migración nueva que actualice la tabla, actualiza los términos y regenera el seed.

Para agregar una categoría: súmala a `CATEGORIAS` en `js/data.js`, dale ícono en `ICO` de `js/app.js` y color (`--t-` y su nombre, en modo claro y oscuro) en `css/styles.css`, escribe sus 5 motivos como arriba, crea la categoría con una migración nueva y regenera el seed. `node --test` avisa si falta alguna de estas piezas. Así se agregaron Reparaciones del hogar, Armado e instalación y Fletes y mudanzas (migración `20261214030000`), que quedan activas apenas se aplica la migración: aparecen en el buscador y en el formulario de postulación, aunque todavía no tengan servicios publicados. Veterinaria a domicilio se agregó igual (migración `20261214040000`); quien postula a ella adjunta su título de médico veterinario, y el panel avisa al administrador si falta.

### Servicios de urgencia

El prestador marca un servicio como de urgencia con la casilla "Es un servicio de urgencia", al crearlo o después en Mis servicios. Solo aparece en las categorías con `categorias.permite_urgencia` (hoy Veterinaria a domicilio, Reparaciones del hogar y Automotriz); la base rechaza la marca en cualquier otra. Un servicio de urgencia:

- se contrata desde 30 minutos antes (los demás, desde 2 horas antes);
- si se contrata para las próximas 2 horas, el prestador tiene 15 minutos para aceptar (los demás, 24 horas). Si no acepta, `procesar_vencimientos()` devuelve todo al saldo.
- en cualquier servicio, urgente o no, el plazo para aceptar termina 30 minutos antes de la hora del servicio si eso pasa primero, pero nunca dura menos de 15 minutos (migración `20261214050000`, `REGLAS.aceptaAntesDe` en `js/reglas.js`).

Los números están en `URGENCIA` de `js/reglas.js` y en `contratar()`; `node --test` revisa que calcen. Para habilitar urgencias en otra categoría: agrégala a `URGENCIA.categorias` y cámbiala en la base con una migración (`update categorias set permite_urgencia = true where slug = '...'`).

### Cotizar con fotos

Para cuando el cliente no sabe cuánto cuesta lo que necesita (una gotera, un mueble que armar, una mascota que cojea):

- **El cliente** entra a «Cotizar con fotos», elige categoría y comuna, cuenta qué necesita (de 10 a 1000 caracteres, sin teléfonos, correos ni redes, con el mismo filtro del chat) y sube de 1 a 5 fotos. El navegador achica cada foto a 1600 píxeles y la vuelve a guardar como JPG antes de subirla, así que pesa poco y pierde los datos de ubicación del celular. La cotización recibe ofertas por 7 días; puede cerrarla antes. Hasta 5 abiertas a la vez y 10 por día.
- **Los prestadores aprobados** que tienen un servicio activo de esa categoría y atienden en esa comuna la ven en su pestaña «Cotizaciones», con las fotos y la descripción, sin el nombre ni el id del cliente. Responden con un precio (de $1.000 a $10.000.000), una nota opcional (hasta 500 caracteres, con el mismo filtro) y el servicio con que se agenda, que tiene que tener horarios publicados. Pueden cambiar o retirar la oferta mientras el cliente no elija.
- **El cliente elige una oferta** y pasa a la ficha de ese servicio con el precio ofrecido: agenda en el calendario del prestador y paga con su saldo como siempre (custodia, código, garantía, comisión y cargo de servicio iguales). `contratar(..., p_oferta)` cobra el precio de la oferta y no el de lista, la marca aceptada, deja las demás como no elegidas y la cotización como contratada. Si después el prestador rechaza, no acepta a tiempo o el cliente cancela, la cotización vuelve a abrirse con las demás ofertas.
- **Fotos:** bucket privado `cotizaciones`, de hasta 5 MB por foto y solo JPG, PNG o WebP. Ruta `<id de la cotización>/<n>.jpg`, sin el id del cliente; quién la subió lo dice `owner_id`, que pone Storage. Solo se sube a la carpeta de una cotización que todavía no se envía, a lo más 5 fotos por carpeta y 60 por persona al día. Las ve el cliente, un administrador y los prestadores que pueden ver esa cotización; la app las muestra con enlaces firmados de una hora.
- Nadie escribe directo en las tablas: todo pasa por las funciones. El cliente ve las ofertas pero no quién de la empresa la escribió. Los límites están en `COTIZACION` de `js/reglas.js` y `node --test` revisa que calcen con la migración. Hoy no hay aviso por correo: el prestador ve las cotizaciones nuevas al abrir su panel.
- Si la migración todavía no está aplicada, la sección muestra que no está activa y el resto de la app sigue igual. Sin Supabase funciona con los datos del navegador: se pide como cliente y se responde cambiando arriba a la vista de prestador.

### Calendario y cancelación

- Cada servicio tiene sus horarios por día (`servicio_horarios`). Solo el prestador aprobado dueño del servicio los cambia, con la función `guardar_horarios`; cualquiera los puede leer. Un servicio sin horarios no se puede contratar.
- El cliente elige una hora de inicio cada 30 minutos, con al menos 2 horas de anticipación, y el servicio completo (`duracion_min`, o 60 minutos) tiene que caber en el horario. `contratar` lo vuelve a revisar en la base.
- Las reservas pagadas, aceptadas o en curso ocupan su hora (vista `horas_ocupadas`). Un independiente es una sola persona, así que una reserva ocupa esa hora en todos sus servicios. En una empresa ocupa solo ese servicio, porque tiene varios técnicos.
- Cancelación: sin costo mientras el prestador no acepta, o hasta 24 horas antes. Si ya aceptó y faltan menos de 24 horas, se devuelve la mitad y la otra mitad se liquida al prestador, descontada la comisión de Walvo. Después de la hora del servicio ya no se puede cancelar.

## Qué hace la integración de GitHub de Supabase con este repositorio

Según la [documentación de Supabase](https://supabase.com/docs/guides/deployment/branching/github-integration):

- **Al hacer merge a `main`** (la rama de producción), si tienes activado «Deploy to production», Supabase aplica a tu base de producción las migraciones nuevas de `supabase/migrations`. Aquí son las de arriba: crean todas las tablas, políticas, funciones y el bucket `documentos`. También despliega las Edge Functions declaradas en `config.jsonc`.
- **En producción no se carga `seed.sql`** y no se aplica la configuración de Auth o API de `config.jsonc`. Los datos de ejemplo los cargas tú si los quieres (paso 4).
- **Ramas de vista previa:** si tienes Branching con «Automatic branching», cada rama de GitHub con cambios en `supabase/` crea una base aparte en Supabase que corre las migraciones y el seed. Cada rama de vista previa se cobra por uso (desde US$ 0,01344 por hora en el tamaño Micro) y no la cubre el tope de gasto, según la [página de uso de Branching](https://supabase.com/docs/guides/platform/manage-your-usage/branching). Las puedes borrar desde el panel cuando termines de revisar.
- Si tu base de producción ya tuviera tablas con estos nombres, la primera migración falla y no se aplica nada.

En la integración (Project Settings > Integrations > GitHub), el «Working directory» de este repositorio es `.` porque `supabase/` está en la raíz.

## Conectar el prototipo a Supabase

1. **Proyecto:** crea el proyecto en Supabase (ya lo hiciste) y enlázalo con este repositorio.
2. **Migraciones:** se aplican solas al hacer merge a `main` si «Deploy to production» está activado. Sin la integración, puedes:
   - pegar los archivos de `supabase/migrations` en el SQL Editor, en orden, o
   - con la CLI: `npx supabase link --project-ref TU_REF` y `npx supabase db push`.
3. **Auth:** en Authentication > URL Configuration, pon como Site URL la dirección donde abres el prototipo (por ejemplo `http://localhost:8080` o la de GitHub Pages) y agrégala en Redirect URLs. Ahí llegan los correos de confirmación de cuentas nuevas.
4. **Datos de ejemplo (opcional):** pega `supabase/seed.sql` en el SQL Editor (o `npx supabase db push --include-seed`). Crea 36 cuentas de demostración, todas terminadas en `@walvo.test`, con una clave al azar que nadie conoce, porque este repositorio es público. Para poder entrar con ellas, ponles una clave tuya en el SQL Editor:

   ```sql
   update auth.users
      set encrypted_password = extensions.crypt('TU-CLAVE-DE-DEMO', extensions.gen_salt('bf'))
    where email like '%@walvo.test';
   ```

   Bórralas antes de cargar datos reales: `delete from auth.users where email like '%@walvo.test';`
5. **Claves en el navegador:** `js/config.js` tiene la Project URL y la clave pública (publishable) del proyecto de Supabase, y se sube al repositorio para que GitHub Pages use la base. La clave pública está hecha para ir en el navegador y la protege RLS. Si cambias de proyecto, edítalo con los datos de Project Settings > API (la plantilla es `js/config.example.js`). Nunca pongas ahí la clave `service_role` o la secret key.
6. **Abrir:** sirve la carpeta con un servidor estático, por ejemplo `npx http-server . -p 8080`, y entra a `http://localhost:8080`.

### Cuentas de demostración

| Correo | Qué ve |
| --- | --- |
| `cliente@walvo.test` | Camila Rojas, cliente con pedidos en distintos estados (entra como cliente) |
| `empresa@walvo.test` | Carolina Vidal, administradora de Brillo Hogar SpA, empresa con técnicos (entra por el acceso de prestadores) |
| `rocio.castillo@walvo.test` | Rocío Castillo, con una postulación antigua pendiente: no entra al acceso de prestadores hasta que se apruebe |
| `jorge.munoz@walvo.test` | Jorge Muñoz, técnico de Brillo Hogar SpA (entra por el acceso de prestadores) |
| `admin@walvo.test` | Equipo de Walvo, administrador |

Los técnicos y prestadores independientes también tienen cuenta. Para ver la lista: `select email from auth.users where email like '%@walvo.test';`

### Tareas programadas

El precio de la bencina se descarga una vez al día (ver Precio de la bencina, arriba). Las solicitudes que nadie acepta a tiempo se devuelven, y las garantías sin reclamo se cierran, con la función `procesar_vencimientos()`. El administrador la puede correr desde su panel. La migración `20261214040000` intenta activar `pg_cron` y programarla cada minuto, que hace falta para el plazo de 15 minutos de las urgencias. Si no pudo (lo dice un aviso en el registro de la migración, y `select * from cron.job;` no muestra `vencimientos`), activa `pg_cron` en Database > Extensions y ejecuta:

```sql
select cron.schedule('vencimientos', '* * * * *', 'select public.procesar_vencimientos()');
select cron.schedule('catalogo', '*/5 * * * *', 'refresh materialized view concurrently catalogo_busqueda');
```

## Diferencias con el MER publicado

Se agregaron, para que el prototipo funcione igual que antes: `categorias.descripcion`, `prestadores.descripcion`, `prestador_categorias`, `solicitudes.numero` (número corto R-1001), `solicitudes.indicaciones`, `solicitudes.intentos_codigo` (máximo 5 intentos), `solicitud_eventos.nota`, `pagos.medio` y `codigos_confirmacion` (el código en claro, visible solo para el cliente; el MER guarda solo el hash). La unidad de cobro usa los valores fijos del MER: servicio, bloque de horas, tamaño, clase, unidad y persona, con la duración en minutos.

## Ejecutar en local sin Supabase

Abre `index.html` en el navegador, o sirve la carpeta con `npx http-server .`. Sin `js/config.js` usa los datos de ejemplo del navegador.

## Pruebas y seed

- `node --test` corre las pruebas de las reglas (comisión, retención, filtro de datos de contacto, días de garantía, límites de recarga, cargo de servicio y códigos de invitación), de las Edge Functions (también `recarga-webpay`, con un Transbank simulado) y de que las dos páginas carguen los mismos archivos.
- `tests/sql/correr.sh` aplica todas las migraciones y el seed en un Postgres local temporal (15 o más nuevo, sin Docker) y corre `tests/sql/seguridad.sql`: revisa que nadie escriba a través de las vistas, que nadie lea el código de confirmación cifrado (`solicitudes.codigo_conf_hash`) y que `confirmar_codigo` rechace todo después de 5 códigos equivocados. También corre `tests/sql/cargo_y_referidos.sql`, que prueba el cargo de servicio, las devoluciones y los bonos de Invita y gana, incluidos los intentos de abuso; `tests/sql/urgencias.sql`; `tests/sql/mapa.sql`, que prueba quién ve el punto del mapa; `tests/sql/bencina.sql`, que prueba la lectura de la respuesta de la CNE con estaciones de ejemplo, el precio de respaldo y el aviso de desactualizado; y `tests/sql/permisos.sql`, que revisa la lista exacta de columnas que la API puede escribir y que lo que la app escribe directo siga funcionando; `tests/sql/postulacion.sql`, que prueba que no se puede postular sin categoría ni sin el detalle del servicio; `tests/sql/rut.sql`, que prueba quién ve el RUT de los prestadores; y `tests/sql/cotizaciones.sql`, que prueba cotizar con fotos: quién sube y ve las fotos, quién ve cada cotización, las ofertas, contratar al precio ofrecido y que la cotización se reabra si la solicitud cae. `seguridad.sql` también corre sobre una base de Supabase con el seed, porque deshace todo al terminar.
- `solicitudes` se lee columna por columna (todas menos `codigo_conf_hash`, migración `20261214000000`). Si le agregas una columna, dale permiso de lectura a `anon` y `authenticated`, o la app no la podrá leer; `seguridad.sql` avisa si falta.
- Si cambias `js/data.js`, regenera el seed con `node scripts/generar-seed.mjs`.
- supabase-js está fijo en 2.120.0, en `vendor/supabase-js/supabase.js` (es `dist/umd/supabase.js` del paquete de npm) y en el `import` de cada Edge Function. Para subir de versión: baja el paquete con `npm pack @supabase/supabase-js@X.Y.Z`, copia ese archivo, cambia la versión en `index.html` y en las tres funciones, y actualiza la huella de `tests/reglas.test.js`. `node --test` avisa si no calzan.
