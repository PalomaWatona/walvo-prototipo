# Walvo · resumen para Claude

Este archivo es para que Claude (Claude Code o Claude Desktop) entienda el proyecto al abrir la carpeta: qué es, qué se construyó, qué está decidido y qué falta. El detalle técnico completo está en `README.md`; aquí va lo esencial. Actualizado al 14 de diciembre de 2026, con `main` en el PR #23.

## Antes de tocar nada

- **La base es una sola.** El proyecto de Supabase (región São Paulo, configurado en `js/config.js`) es el mismo que usa la app publicada. No hay una base aparte para probar, y el plan actual no tiene respaldos automáticos. Cualquier SQL que escriba o borre datos afecta a la app en vivo.
- **Las migraciones se aplican solas al fusionar a `main`.** La integración de GitHub de Supabase aplica las migraciones nuevas de `supabase/migrations` y despliega las Edge Functions declaradas en `supabase/config.jsonc`. Una migración fusionada ya está en producción.
- **No fusionar sin el sí de Martín.** Todo cambio va en una rama y un PR; Martín decide si se fusiona.
- **El repositorio es público.** Nunca subir claves, contraseñas, la clave `service_role`, correos personales ni datos reales. Los secretos van en Supabase (Edge Functions > Secrets, o Vault).
- Probar antes de abrir un PR: `node --test` y `tests/sql/correr.sh` (ver abajo).

## Qué es Walvo

Marketplace chileno de servicios a domicilio con precio fijo, prestadores verificados y pago con custodia. Hay tres roles: cliente, prestador (independiente o empresa con técnicos) y administrador. Es HTML, CSS y JavaScript sin compilación; con `js/config.js` usa Supabase (Auth, RLS, Storage, Edge Functions, pg_cron) y sin él funciona con datos de ejemplo en el navegador.

## Cotizar con fotos

Se construyó en la rama `claude/project-thread-2l5c49`; está en producción solo si su PR ya se fusionó a `main`. Al fusionar se puede sumar como un punto más de «Lo construido, por PR».

- **Qué hace:** el cliente sube de 1 a 5 fotos y describe lo que necesita (categoría y comuna). Los prestadores aprobados con un servicio activo de esa categoría en esa comuna responden con precio, nota y el servicio con que se agenda. El cliente elige una oferta y la agenda con el calendario y el pago con saldo de siempre, al precio ofrecido.
- **Archivos:** `js/cotizar.js` (datos, pantallas `#/cotizar` y `#/cotizacion/:id`, pestaña «Cotizaciones» del prestador; se carga antes de `app.js`), migración `20261217050000_cotizar_con_fotos.sql`, pruebas `tests/sql/cotizaciones.sql` y `COTIZACION` en `js/reglas.js`.
- **Base:** tablas `cotizaciones`, `cotizacion_fotos` y `cotizacion_ofertas` sin escritura directa; funciones `pedir_cotizacion`, `cerrar_cotizacion`, `cotizaciones_para_prestador` (sin datos del cliente), `ofertar_cotizacion` y `retirar_oferta`; `solicitudes.oferta_id`; `contratar()` con `p_oferta` al final (se borró la versión de 9 parámetros). Si la solicitud se rechaza, vence o se cancela, un trigger reabre la cotización.
- **Fotos:** bucket privado `cotizaciones` (5 MB, JPG, PNG o WebP), ruta `<id de la cotización>/<n>.jpg` sin el id del cliente, dueño por `storage.objects.owner_id`. El navegador las achica a 1600 px y las guarda como JPG, lo que quita los datos de ubicación.
- **Decisiones:** la cotización recibe ofertas 7 días; hasta 5 abiertas por cliente, 10 por día y 60 fotos por persona al día; precio de $1.000 a $10.000.000; nota de hasta 500 caracteres; descripción y nota sin datos de contacto. Comisión, retención, cargo de servicio y garantía no cambian.
- **Pendiente:** no hay aviso por correo al prestador cuando llega una cotización (la ve al abrir su panel). Las fotos de una cotización que no se llegó a enviar quedan en el bucket sin uso. La subida real a Storage solo se pudo probar con el Storage simulado de `tests/sql`; conviene probar una cotización de punta a punta en la app después de fusionar.

## Estructura del repositorio

```
index.html            única página (cliente, prestador y administrador)
css/styles.css
js/app.js             pantallas
js/datos.js           capa de datos: Supabase o navegador
js/reglas.js          reglas de negocio compartidas (comisión, retención, plazos, urgencias, cargo, referidos)
js/mapa.js            mapa (Leaflet + OpenStreetMap) y búsqueda de direcciones (Nominatim)
js/calendario.js      calendario de disponibilidad
js/data.js            datos de ejemplo (también generan supabase/seed.sql)
js/config.js          URL y clave pública de Supabase (la publishable, nunca la secreta)
vendor/               copias fijas de Leaflet 1.9.4 y supabase-js 2.120.0
supabase/migrations/  esquema, seguridad y procesos, en orden
supabase/functions/   Edge Functions: avisar-postulacion, aprobar-postulacion, recarga-webpay (+ _compartido)
supabase/seed.sql     datos de demostración (generado con scripts/generar-seed.mjs)
docs/terminos-y-condiciones.md  borrador de términos (pendiente de revisión legal)
tests/                pruebas de JS (node --test) y de SQL (tests/sql/)
```

Cómo correrlo y probarlo:

- Servir la carpeta: `npx http-server . -p 8080`.
- `node --test`: reglas, Edge Functions, mapa y que los archivos calcen entre sí (93 pruebas al 14 de diciembre).
- `tests/sql/correr.sh`: aplica todas las migraciones y el seed en un Postgres local temporal (15 o más nuevo) y corre `seguridad.sql`, `cargo_y_referidos.sql`, `urgencias.sql`, `mapa.sql`, `bencina.sql`, `permisos.sql`, `postulacion.sql` y `rut.sql`.
- Si cambias `js/data.js`, regenera el seed con `node scripts/generar-seed.mjs`.
- Al cambiar `js/` o `css/`, sube la versión de los archivos en `index.html` para que el navegador no use los viejos.

## Lo construido, por PR

Todos fusionados en `main`.

1. **#1 y #2:** prototipo conectado a Supabase (esquema, RLS, procesos) y ajustes del revisor de seguridad de Supabase.
2. **#3:** cuentas de cliente y de profesional separadas; solo prestadores aprobados publican, y solo en sus categorías.
3. **#4:** calendario de disponibilidad por servicio y cobro por cancelación tardía.
4. **#5:** postulación de prestadores por formulario (sin cuenta), aviso al administrador por correo y aprobación que crea la cuenta y manda un enlace para que el prestador cree su clave.
5. **#6 y #8:** borrador de términos y condiciones, correo de contacto y privacidad, y motivo obligatorio (lista cerrada de 5 por categoría) al reclamar la garantía.
6. **#7 y #9:** garantía de 7 días, saldo en Walvo con movimientos, recargas por transferencia (las confirma el admin) o Webpay, y pago de servicios solo con saldo.
7. **#10 a #12:** el prestador entra desde el mismo inicio de sesión («Prestador de servicios»); se quitó la página aparte y se versionan css y js.
8. **#13 y #14:** vistas de solo lectura, código de confirmación cifrado oculto, 5 intentos de código y reinicio de intentos por el administrador.
9. **#15:** cargo de servicio de $790 y programa Invita y gana.
10. **#16:** categorías Reparaciones del hogar, Armado e instalación y Fletes y mudanzas.
11. **#17:** categoría Veterinaria a domicilio y servicios de urgencia (contratables desde 30 minutos antes, 15 minutos para aceptar si es para las próximas 2 horas). La migración intenta programar `procesar_vencimientos()` cada minuto con pg_cron.
12. **#18:** el plazo para aceptar termina 30 minutos antes de la hora del servicio si eso pasa primero, y nunca dura menos de 15 minutos.
13. **#19:** el cliente marca en un mapa dónde se hace el servicio; el prestador marca su punto de partida y ve la distancia por calle y un estimado de bencina ida y vuelta antes de aceptar. Precio diario de la bencina 93 desde la API de la CNE con pg_cron.
14. **#20:** la API (`anon`, `authenticated`) ya no escribe directo en las tablas salvo columnas puntuales; supabase-js fijado en 2.120.0 con copia propia; el enlace del aviso de postulación sale solo del secreto `SITIO_URL`.
15. **#21 y #22:** búsqueda de direcciones más tolerante: limpia lo escrito, prueba varias consultas, ofrece opciones y también busca sin «Pasaje» o «Calle» adelante.
16. **#23:** el prestador edita nombre, precio, unidad, duración y qué incluye de un servicio desde «Mis servicios» (sin migración; los pedidos pagados conservan su precio).

## Decisiones de negocio vigentes

- **Comisión de Walvo:** 12 % por defecto (`COMISION` en `js/reglas.js`; cada prestador puede tener la suya). **Retención de garantía:** 15 %.
- **Garantía:** 7 días desde que el prestador ingresa el código del cliente.
- **Pago:** solo con el saldo en Walvo; la base rechaza tarjeta. Recarga por transferencia o Webpay.
- **Cargo de servicio:** $790 que paga el cliente aparte; no cambia la comisión ni lo que recibe el prestador. Se devuelve cuando se devuelve todo; en cancelación tardía Walvo se lo queda. Valor en la tabla `configuracion`.
- **Invita y gana:** $3.000 para quien invita y $3.000 para quien llega, cuando el primer servicio (de $10.000 o más, pagado con saldo, dentro de 60 días) se cierra. Máximo 10 bonos en 30 días por persona; los bonos no se retiran. Se apaga con `referidos_activos = false`.
- **Plazo para aceptar:** 24 horas (15 minutos en urgencias para las próximas 2 horas), pero termina 30 minutos antes del servicio si eso pasa primero y nunca dura menos de 15 minutos. Si nadie acepta, se devuelve todo al saldo.
- **Anticipación para contratar:** 2 horas (30 minutos en urgencias). Urgencias solo en Veterinaria a domicilio, Reparaciones del hogar y Automotriz.
- **Cancelación:** gratis mientras el prestador no acepta o hasta 24 horas antes; después se devuelve la mitad.
- **Estimado de bencina:** 10 km por litro por defecto, distancia por calle como línea recta por 1,3. Precio de la CNE por comuna o promedio del país; si no hay descarga, precio de respaldo fijo de $1.510. Todo en `config_viaje`, editable sin tocar código.
- Los números de `js/reglas.js` y los de la base deben calzar; `node --test` lo revisa.

## Pendientes conocidos

- **Cuenta de la CNE:** crear la cuenta gratuita en api.cne.cl y guardar el correo y la clave en Supabase Vault como `cne_email` y `cne_password`. Mientras no esté, la app usa el precio de respaldo.
- **Correos (Resend):** la cuenta está en modo de prueba, así que solo llega el aviso al administrador; el correo al prestador aprobado no sale. Falta verificar un dominio en Resend y agregar el secreto `CORREO_REMITENTE`. Para «Olvidé mi clave» a cualquier correo, falta un SMTP propio en Supabase Auth.
- **Extensión `http` de Postgres:** sigue en el esquema `extensions` con su permiso de ejecución por defecto. No es alcanzable desde la API, pero hay una propuesta sin aplicar de moverla a un esquema propio sin acceso para `anon` y `authenticated`.
- **CSP:** no hay política de seguridad de contenido (Content-Security-Policy) en `index.html`.
- **Webpay:** corre en el ambiente de integración (prueba) de Transbank. Para dinero real faltan el contrato y las llaves (`TBK_AMBIENTE=produccion`, `TBK_CODIGO_COMERCIO`, `TBK_API_KEY`), los datos bancarios reales en `CUENTA_WALVO` de `js/app.js` (hoy entre corchetes), revisar recargas de Webpay que quedan pendientes y la revisión legal del saldo (Ley 20.950).
- **Cuentas de demostración:** las 36 cuentas `@walvo.test` del seed están en la base viva con una clave al azar; para entrar con ellas se pone una clave con el `update` del README. Hay que borrarlas antes de cargar datos reales.
- **Términos y condiciones:** son un borrador para revisión legal.
- **Proveedor de mapas:** Nominatim y OpenStreetMap sirven para el prototipo (una búsqueda por segundo para toda la app); con más volumen conviene un proveedor con contrato o clave.
