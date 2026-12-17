// Reglas de negocio de Walvo que comparten el prototipo y las pruebas (tests/reglas.test.js).
// Las reglas del chat deben calzar con contiene_contacto() y ocultar_contacto() en
// supabase/migrations/20261213120200_procesos.sql: si cambias una, cambia la otra.

const REGLAS = (() => {
  const COMISION = 0.12;      // comisión de Walvo por servicio (por defecto; cada prestador puede tener la suya)
  const RETENCION = 0.15;     // retención de garantía
  const DIAS_GARANTIA = 7;    // debe calzar con confirmar_codigo() en la migración del saldo y con los términos (11.1)
  const INTENTOS_CODIGO = 5;  // códigos equivocados antes de que confirmar_codigo() rechace todo; un administrador los reinicia
  // Saldo en Walvo: recargas permitidas (lo mismo que la tabla recargas de 20261213200000_garantia_7_dias_y_saldo.sql).
  const RECARGA_MIN = 1000;
  const RECARGA_MAX = 1000000;
  const RECARGAS_PENDIENTES_MAX = 3;  // transferencias por confirmar a la vez
  const PAGO_CON_SALDO = 'Dinero en cuenta';  // único medio de pago de un servicio: descuenta el saldo (contratar() en 20261213210000_pago_solo_con_saldo.sql)
  // Mismo texto que contratar() cuando llega otro medio de pago.
  const ERROR_SOLO_SALDO = 'Los servicios se pagan solo con tu saldo en Walvo. Recarga tu saldo por transferencia o con Webpay.';
  // Cargo de servicio que paga el cliente por pedido y programa de referidos. Son los valores por defecto (modo local);
  // con Supabase manda la tabla configuracion (migración 20261214020100_cargo_de_servicio_y_referidos.sql).
  const CARGO_SERVICIO = 790;
  const REFERIDOS = { bonoReferente: 3000, bonoReferido: 3000, pedidoMinimo: 10000, maxMes: 10, diasVigencia: 60, diasParaIngresar: 7 };
  const HORAS_PARA_ACEPTAR = 24;
  const OCULTO = '[dato de contacto oculto]';

  // Unidad de cobro: los valores fijos del enum unidad_cobro del MER.
  const UNIDADES = {
    servicio: 'por servicio',
    bloque_horas: 'por bloque de horas',
    tamano: 'según tamaño',
    clase: 'por clase',
    unidad: 'por unidad',
    persona: 'por persona',
  };

  // Estados de la solicitud: valor en la base → texto en pantalla.
  const ESTADOS = {
    pagado: 'Pagado', aceptado: 'Aceptado', en_curso: 'En curso', confirmado: 'Confirmado',
    garantia_vigente: 'Garantía vigente', cerrado: 'Cerrado', rechazado: 'Rechazado', vencido: 'Vencido',
    cancelado: 'Cancelado', en_disputa: 'En disputa', reembolsado: 'Reembolsado',
  };

  function desglose(monto, comision = null, retencion = null) {
    const c = comision ?? Math.round(monto * COMISION);
    const r = retencion ?? Math.round(monto * RETENCION);
    return { monto, comision: c, retencion: r, neto: monto - c - r };
  }

  function contieneContacto(t) {
    t = String(t ?? '');
    return /(\+?56[\s.-]?)?9[\s.-]?\d{4}[\s.-]?\d{4}/.test(t)
      || /\d{8,}/.test(t.replace(/[\s.-]/g, ''))
      || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)
      || /(^|[^A-Za-z0-9_])@[A-Za-z0-9_.]{2,}/.test(t)
      || /(https?:\/\/|www\.|wa\.me\/|t\.me\/)/i.test(t)
      || /(whats?app|wsp|wasap|instagram|insta\b|telegram|facebook|tiktok|cuenta (rut|corriente|vista)|transfi[eé]reme|transferencia|por fuera)/i.test(t);
  }

  function ocultarContacto(t) {
    return String(t ?? '')
      .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, OCULTO)                       // correos
      .replace(/(https?:\/\/|www\.|wa\.me\/|t\.me\/)\S*/gi, OCULTO)        // enlaces
      .replace(/@[A-Za-z0-9_.]{2,}/g, OCULTO)                              // @usuario
      .replace(/(\b(instagram|insta|ig|tiktok|telegram|facebook|fb)\s*(:|es|como)?\s+)[A-Za-z0-9_.]*[0-9_.][A-Za-z0-9_.]*/gi, `$1${OCULTO}`)
      .replace(/\+?\d[\d\s.-]{6,}\d/g, OCULTO);                            // teléfonos y cuentas
  }

  // Calificación que se muestra: promedio de las reseñas visibles (lo mismo que el trigger de la base).
  function promedio(puntajes) {
    if (!puntajes.length) return 0;
    return Math.round((puntajes.reduce((a, n) => a + n, 0) / puntajes.length) * 100) / 100;
  }

  /* ---------- calendario de disponibilidad ----------
     Debe calzar con guardar_horarios(), horas_ocupadas y contratar() en
     supabase/migrations/20261213170000_disponibilidad.sql. */
  const PASO_MIN = 30;                  // el cliente elige horas de inicio cada 30 minutos
  const DURACION_POR_DEFECTO = 60;      // servicios sin duración: se reserva una hora
  const ANTICIPACION_HORAS = 2;         // no se contrata con menos de 2 horas de anticipación
  const CARGO_CANCELACION_TARDIA = 0.5; // se cobra la mitad si cancela con menos de 24 horas

  /* ---------- servicios de urgencia y plazo para aceptar ----------
     Debe calzar con contratar() en supabase/migrations/20261214050000_plazo_para_aceptar_antes_del_inicio.sql
     (lo revisa tests/reglas.test.js). El prestador marca un servicio como de urgencia, solo en las
     categorías que lo permiten. Ese servicio se contrata desde 30 minutos antes. Si se contrata para
     las próximas 2 horas, el prestador tiene 15 minutos para aceptar; si no, 24 horas. En todos los casos
     el plazo termina 30 minutos antes de la hora del servicio, pero nunca dura menos de 15 minutos.
     Si nadie acepta a tiempo, el pago vuelve al saldo. */
  const URGENCIA = { anticipacionMin: 30, minutosParaAceptar: 15, ventanaHoras: 2,
    categorias: ['veterinaria', 'reparaciones', 'auto'] };
  const MINUTOS_ANTES_DEL_INICIO = 30;  // el plazo para aceptar termina 30 minutos antes del servicio
  // Minutos de anticipación con que se puede contratar un servicio.
  const anticipacionMin = urgente => urgente ? URGENCIA.anticipacionMin : ANTICIPACION_HORAS * 60;
  // Hasta cuándo tiene el prestador para aceptar (milisegundos desde 1970), contado desde que se paga.
  function aceptaAntesDe(pagadoEn, inicio, urgente) {
    const pago = new Date(pagadoEn).getTime(), ini = new Date(inicio).getTime();
    const base = urgente && ini < pago + URGENCIA.ventanaHoras * 3600e3
      ? pago + URGENCIA.minutosParaAceptar * 60e3
      : pago + HORAS_PARA_ACEPTAR * 3600e3;
    return Math.max(Math.min(base, ini - MINUTOS_ANTES_DEL_INICIO * 60e3), pago + URGENCIA.minutosParaAceptar * 60e3);
  }
  // "15 minutos", "1 hora", "1 hora y 30 minutos", "24 horas".
  function textoDuracion(ms) {
    const m = Math.round(ms / 60e3), h = Math.floor(m / 60), r = m % 60;
    if (h === 0) return `${m} ${m === 1 ? 'minuto' : 'minutos'}`;
    return `${h} ${h === 1 ? 'hora' : 'horas'}${r ? ` y ${r} ${r === 1 ? 'minuto' : 'minutos'}` : ''}`;
  }

  const minutos = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
  const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

  // Ordena los rangos [desde, hasta] de un día y junta los que se cruzan o se tocan.
  function unirRangos(rangos) {
    const r = rangos.map(([a, b]) => [minutos(a), minutos(b)]).filter(([a, b]) => a < b).sort((x, y) => x[0] - y[0]);
    const out = [];
    for (const [a, b] of r) {
      const ult = out.at(-1);
      if (ult && a <= ult[1]) ult[1] = Math.max(ult[1], b); else out.push([a, b]);
    }
    return out.map(([a, b]) => [hhmm(a), hhmm(b)]);
  }

  // Quita de los rangos de un día el tramo [desde, hasta].
  function restarRango(rangos, desde, hasta) {
    const d = minutos(desde), h = minutos(hasta);
    return rangos.flatMap(([a, b]) => {
      const x = minutos(a), y = minutos(b);
      if (h <= x || d >= y) return [[a, b]];
      return [...(x < d ? [[a, hhmm(d)]] : []), ...(h < y ? [[hhmm(h), b]] : [])];
    });
  }

  // Horas de inicio de un día: cada 30 minutos, solo si el servicio completo cabe en un rango.
  // ocupadas: [[desde, hasta]] en minutos del mismo día. minimo: primer minuto permitido (anticipación).
  function horasDeInicio(rangos, duracionMin, ocupadas = [], minimo = 0) {
    const dur = duracionMin || DURACION_POR_DEFECTO;
    const out = [];
    for (const [a, b] of unirRangos(rangos)) {
      const fin = minutos(b);
      for (let t = Math.ceil(minutos(a) / PASO_MIN) * PASO_MIN; t + dur <= fin; t += PASO_MIN) {
        if (t < minimo) continue;
        out.push({ hora: hhmm(t), libre: !ocupadas.some(([x, y]) => x < t + dur && y > t) });
      }
    }
    return out;
  }

  // Cuánto se cobra al cancelar: nada si el prestador no había aceptado o faltan 24 horas o más; si no, la mitad.
  function cargoCancelacion(monto, aceptado, horasQueFaltan) {
    return aceptado && horasQueFaltan < 24 ? Math.round(monto * CARGO_CANCELACION_TARDIA) : 0;
  }


  /* ---------- motivos del reclamo de garantía ----------
     Lista cerrada: 5 motivos por categoría. El cliente elige uno al reclamar.
     Debe calzar con la tabla motivos_garantia de
     supabase/migrations/20261213190000_motivos_garantia.sql (lo revisa tests/reglas.test.js)
     y con la sección de garantía de docs/terminos-y-condiciones.md. */
  const MOTIVOS_GARANTIA = {
    aseo: [
      { codigo: 'aseo_incompleto', texto: 'No se hizo todo lo que incluía el servicio' },
      { codigo: 'aseo_calidad', texto: 'Quedó sucio o mal terminado' },
      { codigo: 'aseo_danos', texto: 'Se dañó, manchó o perdió algo de mi casa' },
      { codigo: 'aseo_productos', texto: 'Usaron productos o equipos inadecuados' },
      { codigo: 'aseo_tiempo', texto: 'Trabajaron menos tiempo del contratado' },
    ],
    mascotas: [
      { codigo: 'mascotas_incompleto', texto: 'No se hizo todo lo que incluía el servicio' },
      { codigo: 'mascotas_resultado', texto: 'El baño, corte o arreglo quedó mal' },
      { codigo: 'mascotas_salud', texto: 'Mi mascota quedó con una herida, irritación o malestar' },
      { codigo: 'mascotas_procedimiento', texto: 'Hubo un error en la vacuna, el microchip u otro procedimiento' },
      { codigo: 'mascotas_trato', texto: 'Trataron mal a mi mascota o dañaron algo' },
    ],
    belleza: [
      { codigo: 'belleza_incompleto', texto: 'No se hizo todo lo que incluía el servicio o duró menos' },
      { codigo: 'belleza_resultado', texto: 'El resultado no es el que acordamos o duró muy poco' },
      { codigo: 'belleza_salud', texto: 'Tuve una herida, quemadura, alergia u otra reacción' },
      { codigo: 'belleza_higiene', texto: 'Los materiales o equipos no estaban limpios' },
      { codigo: 'belleza_productos', texto: 'Usaron productos distintos, vencidos o de mala calidad' },
    ],
    auto: [
      { codigo: 'auto_incompleto', texto: 'No se hizo todo lo que incluía el servicio' },
      { codigo: 'auto_calidad', texto: 'El lavado o el trabajo quedó mal hecho' },
      { codigo: 'auto_danos', texto: 'Mi vehículo quedó con rayas, golpes u otro daño' },
      { codigo: 'auto_falla', texto: 'Mi vehículo presenta una falla después del servicio' },
      { codigo: 'auto_repuestos', texto: 'Los repuestos o insumos son distintos o vienen con fallas' },
    ],
    eventos: [
      { codigo: 'eventos_incompleto', texto: 'No se entregó todo lo contratado' },
      { codigo: 'eventos_calidad', texto: 'Los alimentos o materiales estaban en mal estado o eran de mala calidad' },
      { codigo: 'eventos_contenido', texto: 'La clase o actividad no fue la acordada' },
      { codigo: 'eventos_tiempo', texto: 'Duró menos de lo contratado o empezó muy tarde' },
      { codigo: 'eventos_danos', texto: 'Se dañó, manchó o perdió algo del lugar o de mis cosas' },
    ],
    reparaciones: [
      { codigo: 'reparaciones_incompleto', texto: 'No se hizo todo lo que incluía el servicio' },
      { codigo: 'reparaciones_falla', texto: 'Lo que repararon sigue fallando o volvió a fallar' },
      { codigo: 'reparaciones_calidad', texto: 'El trabajo quedó mal hecho o mal terminado' },
      { codigo: 'reparaciones_danos', texto: 'Se dañó, manchó o perdió algo de mi casa' },
      { codigo: 'reparaciones_materiales', texto: 'Los materiales o repuestos son distintos o vienen con fallas' },
    ],
    armado: [
      { codigo: 'armado_incompleto', texto: 'No se armó o instaló todo lo contratado' },
      { codigo: 'armado_firmeza', texto: 'Quedó suelto, inestable o mal nivelado' },
      { codigo: 'armado_funcionamiento', texto: 'No funciona bien por cómo lo armaron o instalaron' },
      { codigo: 'armado_danos', texto: 'Se dañó, rayó o perdió algo de mi casa o de lo que armaron' },
      { codigo: 'armado_ubicacion', texto: 'No quedó en el lugar, la altura o la forma acordada' },
    ],
    fletes: [
      { codigo: 'fletes_incompleto', texto: 'No se trasladó todo lo contratado' },
      { codigo: 'fletes_danos', texto: 'Algo llegó roto, rayado o dañado' },
      { codigo: 'fletes_perdida', texto: 'Se perdió algo en el traslado' },
      { codigo: 'fletes_inmueble', texto: 'Dañaron paredes, puertas, pisos o escaleras al cargar o descargar' },
      { codigo: 'fletes_tiempo', texto: 'Llegaron con mucho retraso o no cumplieron el horario acordado' },
    ],
    veterinaria: [
      { codigo: 'veterinaria_incompleto', texto: 'No se hizo todo lo que incluía la consulta' },
      { codigo: 'veterinaria_retraso', texto: 'Llegaron con mucho retraso a la hora acordada' },
      { codigo: 'veterinaria_salud', texto: 'Mi mascota quedó con una herida o malestar por la atención' },
      { codigo: 'veterinaria_medicamento', texto: 'Hubo un error en un medicamento, su dosis o un procedimiento' },
      { codigo: 'veterinaria_documentos', texto: 'No me entregaron la receta, el informe o el comprobante' },
    ],
  };

  /* ---------- saldo en Walvo ---------- */
  // Texto del error de la base cuando el saldo no alcanza (mismo mensaje que _mover_saldo()).
  const clp = n => '$' + Math.round(n).toLocaleString('es-CL');
  function saldoAlcanza(saldo, monto) { return Number(saldo) >= Number(monto); }
  function errorSaldo(saldo, monto) {
    return `Tu saldo en Walvo (${clp(saldo)}) no alcanza para pagar ${clp(monto)}. Recarga tu saldo para contratar este servicio.`;
  }
  function recargaValida(monto) {
    return Number.isInteger(monto) && monto >= RECARGA_MIN && monto <= RECARGA_MAX;
  }
  // Cuánto vuelve al saldo del cliente al cancelar algo pagado con saldo: el pago menos el cargo por cancelar tarde.
  const devolucionAlCancelar = (monto, cargo) => Math.max(0, monto - cargo);

  // Lo que se descuenta del saldo al contratar: el precio más el cargo de servicio.
  const totalAPagar = (precio, cargoServicio = CARGO_SERVICIO) => precio + Math.max(0, cargoServicio || 0);
  // Código de invitación: 6 letras y números, sin 0, O, 1 ni I. Se acepta con espacios, guiones o en minúsculas.
  const normalizarCodigo = c => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const codigoInvitacionValido = c => /^[A-HJ-NP-Z2-9]{6}$/.test(normalizarCodigo(c));

  // Ubicación en el mapa y costo aproximado del viaje del prestador.
  // Los límites de las coordenadas calzan con _coordenadas_en_chile() en 20261214060000_ubicacion_en_mapa.sql: Chile continental.
  const CHILE = { latMin: -56.0, latMax: -17.4, lngMin: -76.0, lngMax: -66.0 };
  // Valores por defecto del estimado. Con la base conectada se usan los de config_viaje y el precio del día de
  // Bencina en Línea (CNE) que guarda 20261214070000_precio_bencina.sql; estos quedan para el modo local y de respaldo.
  // Precio de respaldo: bencina 93, promedio de la Región Metropolitana con datos informados a la CNE al
  // 13 de diciembre de 2026, $1.510 el litro (en O'Higgins, $1.569).
  const VIAJE = { factorVial: 1.3, rendimientoKmL: 10, precioLitroClp: 1510,
    fuentePrecio: 'promedio de la bencina 93 en la Región Metropolitana informado a la CNE al 13 de diciembre de 2026' };

  const numero = v => (v === null || v === undefined || v === '' ? NaN : Number(v));
  function coordenadasValidas(lat, lng) {
    lat = numero(lat); lng = numero(lng);
    return Number.isFinite(lat) && Number.isFinite(lng)
      && lat >= CHILE.latMin && lat <= CHILE.latMax && lng >= CHILE.lngMin && lng <= CHILE.lngMax;
  }
  // Seis decimales: unos 10 cm. Es lo que guarda la base (numeric(9,6)).
  const redondearCoordenada = v => Math.round(Number(v) * 1e6) / 1e6;

  // Distancia en línea recta entre dos puntos {lat, lng}, en kilómetros (fórmula del haverseno).
  function distanciaKm(a, b) {
    const rad = x => x * Math.PI / 180, R = 6371;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Las calles no van en línea recta: se estima el camino como la línea recta por un factor (1,3 en ciudad).
  const distanciaVialKm = (a, b, factor = VIAJE.factorVial) => distanciaKm(a, b) * factor;

  // Estimado del viaje de ida y vuelta: kilómetros por calle, litros y pesos de combustible.
  // Si se pasa lo que recibe el prestador, también qué parte de eso se va en combustible.
  function costoViaje(desde, hasta, { rendimientoKmL, precioLitroClp, factorVial, recibe } = {}) {
    const rend = numero(rendimientoKmL) > 0 ? numero(rendimientoKmL) : VIAJE.rendimientoKmL;
    const precio = numero(precioLitroClp) > 0 ? numero(precioLitroClp) : VIAJE.precioLitroClp;
    const factor = numero(factorVial) >= 1 ? numero(factorVial) : VIAJE.factorVial;
    const kmIda = distanciaVialKm(desde, hasta, factor);
    const kmIdaVuelta = kmIda * 2;
    const litros = kmIdaVuelta / rend;
    const costo = Math.round(litros * precio / 10) * 10;
    return { lineaRectaKm: Math.round(distanciaKm(desde, hasta) * 10) / 10, kmIda: Math.round(kmIda * 10) / 10,
      kmIdaVuelta: Math.round(kmIdaVuelta * 10) / 10, litros: Math.round(litros * 10) / 10, costo,
      rendimientoKmL: rend, precioLitroClp: precio, factorVial: factor,
      pctDeLoQueRecibe: recibe > 0 ? Math.round(costo / recibe * 100) : null };
  }
  const textoKm = km => (km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km))) + ' km';

  // Datos que el prestador escribe al editar un servicio: los limpia y revisa antes de guardarlos.
  // La categoría no está aquí porque no se cambia al editar (los motivos de garantía de los pedidos dependen de ella).
  const PRECIO_MIN = 1000, PRECIO_MAX = 99999999, NOMBRE_MAX = 120, DURACION_MIN = 15, DURACION_MAX = 1440;
  function datosServicio({ nombre, precio, unidad, duracion, incluye } = {}) {
    const n = String(nombre ?? '').trim().replace(/\s+/g, ' ');
    if (n.length < 3) throw new Error('Escribe el nombre del servicio');
    if (n.length > NOMBRE_MAX) throw new Error(`El nombre puede tener hasta ${NOMBRE_MAX} caracteres`);
    const p = Number(precio);
    if (!Number.isInteger(p) || p < PRECIO_MIN || p > PRECIO_MAX) throw new Error(`El precio tiene que ser un número entero desde $${PRECIO_MIN.toLocaleString('es-CL')}`);
    if (!Object.hasOwn(UNIDADES, unidad)) throw new Error('Elige una unidad de cobro de la lista');
    let d = null;
    if (duracion !== undefined && duracion !== null && String(duracion).trim() !== '') {
      d = Number(duracion);
      if (!Number.isInteger(d) || d < DURACION_MIN || d > DURACION_MAX) throw new Error(`La duración va de ${DURACION_MIN} a ${DURACION_MAX} minutos`);
    }
    const lineas = (Array.isArray(incluye) ? incluye : String(incluye ?? '').split('\n')).map(x => String(x).trim()).filter(Boolean);
    if (!lineas.length) throw new Error('Escribe al menos una línea en «Qué incluye»');
    return { nombre: n, precio: p, unidad, duracionMin: d, incluye: lineas };
  }

  // Postulación de prestador: tiene que decir qué tipo de servicio va a prestar (al menos una categoría y un
  // detalle escrito) y dónde atiende. Devuelve el primer problema o null. La base revisa lo mismo en
  // enviar_postulacion (migración 20261214090000).
  const DETALLE_SERVICIO = { min: 10, max: 500 };
  function faltaEnPostulacion({ categorias, comunas, servicioDetalle } = {}) {
    if (!categorias?.length) return 'Marca al menos una categoría de servicios';
    const detalle = String(servicioDetalle ?? '').trim();
    if (detalle.length < DETALLE_SERVICIO.min) return `Detalla el servicio que vas a prestar (al menos ${DETALLE_SERVICIO.min} caracteres)`;
    if (detalle.length > DETALLE_SERVICIO.max) return `El detalle del servicio puede tener hasta ${DETALLE_SERVICIO.max} caracteres`;
    if (!comunas?.length) return 'Marca al menos una comuna donde atiendes';
    return null;
  }

  // Cotizar con fotos: el cliente sube fotos y cuenta qué necesita; los prestadores de la categoría y la comuna
  // responden con un precio. Debe calzar con supabase/migrations/20261217050000_cotizar_con_fotos.sql.
  const COTIZACION = {
    fotosMax: 5,                    // fotos por cotización
    fotoBytesMax: 5 * 1024 * 1024,  // tamaño máximo de cada foto en el bucket
    fotoLadoMax: 1600,              // la app achica cada foto a este lado mayor (px) y la guarda como JPG
    diasVigencia: 7,                // días que recibe ofertas
    descripcion: { min: 10, max: 1000 },
    precio: { min: 1000, max: 10000000 },
    notaMax: 500,
    abiertasMax: 5,                 // abiertas a la vez por cliente
    porDiaMax: 10,                  // pedidas por cliente en 24 horas
    diasFechaDeseada: 180,
  };
  // Revisa lo que el cliente llenó antes de subir nada. Devuelve el primer problema o null.
  function faltaEnCotizacion({ categoria, comuna, descripcion, fotos } = {}) {
    if (!categoria) return 'Elige una categoría';
    if (!comuna) return 'Elige una comuna';
    const texto = String(descripcion ?? '').trim();
    if (texto.length < COTIZACION.descripcion.min) return `Cuenta qué necesitas (al menos ${COTIZACION.descripcion.min} caracteres)`;
    if (texto.length > COTIZACION.descripcion.max) return `La descripción puede tener hasta ${COTIZACION.descripcion.max} caracteres`;
    if (contieneContacto(texto)) return 'Quita los teléfonos, correos, enlaces o redes sociales de la descripción. Los datos de contacto se comparten recién después del primer servicio';
    const n = fotos ?? 0;
    if (n < 1) return 'Sube al menos una foto de lo que necesitas';
    if (n > COTIZACION.fotosMax) return `Puedes subir hasta ${COTIZACION.fotosMax} fotos`;
    return null;
  }
  // Revisa una oferta del prestador. Devuelve el primer problema o null.
  function faltaEnOferta({ servicio, precio, nota } = {}) {
    if (!servicio) return 'Elige uno de tus servicios activos';
    const p = Number(precio);
    if (!Number.isInteger(p) || p < COTIZACION.precio.min || p > COTIZACION.precio.max) return 'El precio tiene que estar entre $1.000 y $10.000.000';
    const t = String(nota ?? '').trim();
    if (t.length > COTIZACION.notaMax) return `La nota puede tener hasta ${COTIZACION.notaMax} caracteres`;
    if (contieneContacto(t)) return 'Quita los teléfonos, correos, enlaces o redes sociales de la nota. Los datos de contacto se comparten recién después del primer servicio';
    return null;
  }
  const ESTADOS_COTIZACION = { abierta: 'Recibiendo ofertas', contratada: 'Contratada', cerrada: 'Cerrada', vencida: 'Vencida' };
  const ESTADOS_OFERTA = { enviada: 'Enviada', aceptada: 'Aceptada', no_elegida: 'No elegida', retirada: 'Retirada' };

  const motivosDe = categoria => MOTIVOS_GARANTIA[categoria] || [];
  const textoMotivo = codigo => Object.values(MOTIVOS_GARANTIA).flat().find(m => m.codigo === codigo)?.texto || null;

  return { COMISION, RETENCION, DIAS_GARANTIA, INTENTOS_CODIGO, HORAS_PARA_ACEPTAR, OCULTO, UNIDADES, ESTADOS,
    PASO_MIN, DURACION_POR_DEFECTO, ANTICIPACION_HORAS, CARGO_CANCELACION_TARDIA,
    URGENCIA, MINUTOS_ANTES_DEL_INICIO, anticipacionMin, aceptaAntesDe, textoDuracion,
    desglose, contieneContacto, ocultarContacto, promedio,
    minutos, hhmm, unirRangos, restarRango, horasDeInicio, cargoCancelacion,
    MOTIVOS_GARANTIA, motivosDe, textoMotivo, PRECIO_MIN, datosServicio, DETALLE_SERVICIO, faltaEnPostulacion,
    RECARGA_MIN, RECARGA_MAX, RECARGAS_PENDIENTES_MAX, PAGO_CON_SALDO, ERROR_SOLO_SALDO,
    saldoAlcanza, errorSaldo, recargaValida, devolucionAlCancelar,
    CARGO_SERVICIO, REFERIDOS, totalAPagar, normalizarCodigo, codigoInvitacionValido,
    COTIZACION, faltaEnCotizacion, faltaEnOferta, ESTADOS_COTIZACION, ESTADOS_OFERTA,
    CHILE, VIAJE, coordenadasValidas, redondearCoordenada, distanciaKm, distanciaVialKm, costoViaje, textoKm };
})();

if (typeof module !== 'undefined') module.exports = REGLAS;
