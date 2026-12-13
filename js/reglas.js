// Reglas de negocio de Walvo que comparten el prototipo y las pruebas (tests/reglas.test.js).
// Las reglas del chat deben calzar con contiene_contacto() y ocultar_contacto() en
// supabase/migrations/20261213120200_procesos.sql: si cambias una, cambia la otra.

const REGLAS = (() => {
  const COMISION = 0.12;      // comisión de Walvo por servicio (por defecto; cada prestador puede tener la suya)
  const RETENCION = 0.15;     // retención de garantía
  const DIAS_GARANTIA = 14;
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

  return { COMISION, RETENCION, DIAS_GARANTIA, HORAS_PARA_ACEPTAR, OCULTO, UNIDADES, ESTADOS,
    PASO_MIN, DURACION_POR_DEFECTO, ANTICIPACION_HORAS, CARGO_CANCELACION_TARDIA,
    desglose, contieneContacto, ocultarContacto, promedio,
    minutos, hhmm, unirRangos, restarRango, horasDeInicio, cargoCancelacion };
})();

if (typeof module !== 'undefined') module.exports = REGLAS;
