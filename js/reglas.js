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

  return { COMISION, RETENCION, DIAS_GARANTIA, HORAS_PARA_ACEPTAR, OCULTO, UNIDADES, ESTADOS,
    desglose, contieneContacto, ocultarContacto, promedio };
})();

if (typeof module !== 'undefined') module.exports = REGLAS;
