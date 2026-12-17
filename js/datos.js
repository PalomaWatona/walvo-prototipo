// Capa de datos del prototipo de Walvo.
// - Con js/config.js (URL y clave pública de Supabase) lee y escribe en Supabase, con login de Supabase Auth.
// - Sin configuración, funciona como antes: datos ficticios guardados solo en el navegador (localStorage).
// La interfaz (app.js) usa siempre los mismos arreglos: CATEGORIAS, COMUNAS, PRESTADORES, SERVICIOS y el estado S.

const STORE = 'walvo-prototipo-v1';
const AVISO_CONTACTO = 'Por tu seguridad, no se comparten datos de contacto antes del primer servicio. Los pagos fuera de Walvo no tienen garantía.';

// Una sola página con dos formas de entrar, que se eligen en el cuadro para entrar:
// - como cliente: buscar, contratar, pagar y seguir servicios. Ahí se postula como prestador con un formulario.
// - como prestador de servicios: solo pasa una cuenta que un administrador aprobó (o un técnico de una empresa
//   aprobada). Cualquier otra cuenta queda fuera y se le cierra la sesión.
// PORTAL es la forma con que entró la persona; este navegador la recuerda hasta que sale.
const CLAVE_ENTRADA = 'walvo-entrada';
let PORTAL = localStorage.getItem(CLAVE_ENTRADA) === 'prestador' ? 'prestador' : 'cliente';
function fijarEntrada(perfil) {
  PORTAL = perfil === 'prestador' ? 'prestador' : 'cliente';
  if (PORTAL === 'prestador') localStorage.setItem(CLAVE_ENTRADA, PORTAL); else localStorage.removeItem(CLAVE_ENTRADA);
}
// Al abrir el enlace para crear o recuperar la clave, Supabase pone "type=recovery" en la dirección.
// Se lee antes de que supabase-js la limpie, para mostrar la pantalla de "Crea tu clave".
let ENLACE_CLAVE = /[#&?]type=(recovery|invite)\b/.test(location.href);
// Cada forma de entrar recuerda su propia vista.
const claveRol = () => PORTAL === 'prestador' ? 'walvo-rol-prestador' : 'walvo-rol';
// En SESION, con Supabase: perfil es cómo entró la persona ('cliente' o 'prestador') y accesoPrestador dice si la
// cuenta es de un prestador aprobado por Walvo (o de uno de sus técnicos).

// Quién está usando el prototipo y qué vistas puede abrir.
// perfil: con Supabase, cómo entró la persona: 'cliente' (contratar) o 'prestador' (ofrecer).
// Es el mismo correo para los dos; se elige al iniciar sesión. null en modo local.
// prestadorId: el prestador que administra (independiente o empresa). tecnicoDe: la empresa donde trabaja como técnico.
const SESION = { modo: 'local', usuario: null, perfil: null, esAdmin: false, prestadorId: null, tecnicoDe: null, documentos: [], roles: ['cliente'] };
let S = { rol: 'cliente', reservas: [], postulaciones: [], resenas: [], seq: 1013, serviciosNuevos: [], pausados: [], horarios: {},
  movimientos: [], recargas: [] };
// Saldo en Walvo de la persona que entró: { saldo, movimientos, recargas }, lo más nuevo primero.
// RECARGAS_POR_REVISAR: transferencias avisadas que un administrador debe confirmar.
const BILLETERA = { saldo: 0, movimientos: [], recargas: [] };
const RECARGAS_POR_REVISAR = [];
// Cargo de servicio y programa de referidos. Con Supabase se leen de la tabla configuracion; si no se pueden leer
// (por ejemplo, antes de aplicar la migración), no se muestra cargo ni invitaciones.
const CONFIG = { cargoServicio: REGLAS.CARGO_SERVICIO, referidosActivos: true, ...REGLAS.REFERIDOS };
// Invitaciones de la persona que entró: su código, a quién invitó y quién la invitó (mis_referidos() en la base).
const INVITACIONES = { disponible: false, codigo: null, invitados: [], invitadoPor: null, puedeIngresar: false };
// Código de invitación que trajo el enlace (?invita=CODIGO). Se guarda hasta que la persona crea su cuenta.
const CLAVE_INVITACION = 'walvo-invitacion';
const codigoGuardado = () => localStorage.getItem(CLAVE_INVITACION) || '';

// Calendario de cada servicio. HORARIOS: { servicioId: { 'AAAA-MM-DD': [['09:00', '13:00'], …] } }, de hoy en adelante.
// OCUPADAS: { servicioId: [{ fecha, desde, hasta }] } con desde y hasta en minutos del día: horas con una reserva activa.
const HORARIOS = {};
const OCUPADAS = {};
const ESTADOS_QUE_OCUPAN = ['Pagado', 'Aceptado', 'En curso'];

const COMUNA_ID = {};       // nombre → código CUT (solo con Supabase)
const COLOR_POR_NOMBRE = Object.fromEntries(PRESTADORES.map(p => [p.nombre, p.color]));
const SERVICIOS_BASE = SERVICIOS.map(s => ({ ...s }));   // catálogo de data.js, para reiniciar el modo local
const DOCUMENTOS = [['cedula', 'doc_cedula'], ['selfie', 'doc_selfie'], ['antecedentes', 'doc_antecedentes'], ['empresa', 'doc_empresa'],
  ['titulo', 'doc_titulo']];
const PALETA = ['#1F4FD8', '#C2410C', '#0F766E', '#7C3AED', '#15803D', '#DB2777', '#0369A1', '#B45309', '#4338CA'];
const ETIQUETA_DOC = { cedula: 'Cédula', selfie: 'Selfie', antecedentes: 'Antecedentes', empresa: 'RUT e inicio de actividades',
  titulo: 'Título de médico veterinario',
  rut: 'RUT de la empresa', inicio: 'Inicio de actividades' };

function partesSantiago(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
const colorDe = (id, nombre) => COLOR_POR_NOMBRE[nombre]
  || PALETA[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETA.length];
const reemplazar = (arr, nuevos) => arr.splice(0, arr.length, ...nuevos);
const vaciar = obj => { for (const k of Object.keys(obj)) delete obj[k]; return obj; };
const hoySantiago = () => partesSantiago(new Date().toISOString()).fecha;
const sumarDias = (fecha, n) => { const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = fecha => new Date(fecha + 'T12:00:00Z').getUTCDay() || 7;   // 1 lunes … 7 domingo

// Agrega una reserva a las horas ocupadas: de inicio a inicio + duración, en hora de Chile.
function marcarOcupada(servicioId, inicioIso, finIso) {
  const a = partesSantiago(inicioIso), b = partesSantiago(finIso);
  (OCUPADAS[servicioId] ??= []).push({ fecha: a.fecha, desde: REGLAS.minutos(a.hora), hasta: b.fecha > a.fecha ? 24 * 60 : REGLAS.minutos(b.hora) });
}

// Horas en que el cliente puede empezar el servicio un día dado: [{ hora, libre }].
// Un servicio de urgencia se contrata desde 30 minutos antes; los demás, desde 2 horas antes.
function opcionesDeHora(servicioId, fecha) {
  const s = SERVICIOS.find(x => x.id === servicioId);
  const rangos = HORARIOS[servicioId]?.[fecha] || [];
  const ocupadas = (OCUPADAS[servicioId] || []).filter(o => o.fecha === fecha).map(o => [o.desde, o.hasta]);
  const ahora = partesSantiago(new Date(Date.now() + REGLAS.anticipacionMin(s?.urgencia) * 60e3).toISOString());
  const minimo = fecha < ahora.fecha ? Infinity : fecha === ahora.fecha ? REGLAS.minutos(ahora.hora) : 0;
  return REGLAS.horasDeInicio(rangos, s?.duracionMin, ocupadas, minimo);
}

// Urgencias: qué categorías las admiten, hasta cuándo puede aceptar el prestador y cómo se dice ese plazo.
const permiteUrgencia = cat => !!CATEGORIAS.find(c => c.id === cat)?.urgencia;
const plazoParaAceptar = r => r.aceptaAntesDe ? new Date(r.aceptaAntesDe).getTime()
  : new Date(r.historial?.[0]?.fecha || Date.now()).getTime() + REGLAS.HORAS_PARA_ACEPTAR * 3600e3;
const textoPlazo = r => REGLAS.textoDuracion(plazoParaAceptar(r) - new Date(r.creadoEn || r.historial?.[0]?.fecha || Date.now()).getTime());

/* ---------- modo local (navegador) ---------- */
function setEstado(r, estado, nota) {
  r.estado = estado;
  r.historial.push({ estado, fecha: new Date().toISOString(), ...(nota ? { nota } : {}) });
}
function estadoInicialLocal() {
  const reservas = reservasSeed();
  return { rol: 'cliente', reservas, postulaciones: postulacionesSeed(), resenas: RESENAS_SEED.slice(), seq: 1013,
    serviciosNuevos: [], pausados: [], horarios: horariosSeed(reservas), puntosPartida: puntosPartidaSeed(), ...saldoSeed() };
}
// Saldo de ejemplo: Camila recargó $30.000 por transferencia hace 3 días.
function saldoSeed() {
  const fecha = momentoHace(3);
  return {
    recargas: [{ id: 'RC-1', usuarioId: CLIENTE_ACTUAL.id, medio: 'transferencia', monto: 30000, estado: 'aprobada',
      referencia: CLIENTE_ACTUAL.nombre, fecha, detalle: null }],
    movimientos: [{ id: 1, usuarioId: CLIENTE_ACTUAL.id, tipo: 'recarga', monto: 30000, saldoDespues: 30000, recargaId: 'RC-1',
      solicitudId: null, nota: 'Recarga por transferencia', fecha }],
  };
}
// Horarios de ejemplo para las próximas 4 semanas (lo mismo que carga el seed de Supabase).
function horariosSeed(reservas) {
  const hoy = hoySantiago(), out = {};
  for (const [sid, dias, rangos] of DISPONIBILIDAD_SEED) {
    const pid = SERVICIOS_BASE.find(x => x.id === sid)?.prestadorId;
    const conReserva = new Set(reservas.filter(r => r.prestadorId === pid && ESTADOS_QUE_OCUPAN.includes(r.estado)).map(r => r.fecha));
    for (let i = 0; i < DIAS_DISPONIBILIDAD_SEED; i++) {
      const f = sumarDias(hoy, i);
      if (dias.includes(diaSemana(f)) || conReserva.has(f)) (out[sid] ??= {})[f] = rangos.map(r => r.slice());
    }
  }
  return out;
}
// Calendario local: horarios guardados de hoy en adelante y horas ocupadas por reservas activas.
function armarCalendarioLocal() {
  const hoy = hoySantiago();
  vaciar(HORARIOS); vaciar(OCUPADAS);
  for (const [sid, dias] of Object.entries(S.horarios)) {
    for (const [f, rangos] of Object.entries(dias)) if (f >= hoy && rangos.length) (HORARIOS[sid] ??= {})[f] = rangos;
  }
  for (const r of S.reservas.filter(x => ESTADOS_QUE_OCUPAN.includes(x.estado))) {
    const sv = SERVICIOS.find(x => x.id === r.servicioId);
    const inicio = new Date(`${r.fecha}T${r.hora}:00-03:00`);
    const fin = new Date(inicio.getTime() + (sv?.duracionMin || REGLAS.DURACION_POR_DEFECTO) * 60e3);
    const indep = PRESTADORES.find(p => p.id === r.prestadorId)?.tipo === 'independiente';
    for (const s of SERVICIOS.filter(x => x.id === r.servicioId || (indep && x.prestadorId === r.prestadorId))) {
      marcarOcupada(s.id, inicio.toISOString(), fin.toISOString());
    }
  }
}
// Catálogo local: el de data.js más los servicios que se agregaron en el prototipo, con los pausados marcados.
function armarCatalogoLocal() {
  S.serviciosNuevos ??= []; S.pausados ??= []; S.urgencias ??= {}; S.ediciones ??= {};
  for (const c of CATEGORIAS) c.urgencia = REGLAS.URGENCIA.categorias.includes(c.id);
  reemplazar(SERVICIOS, [...SERVICIOS_BASE, ...S.serviciosNuevos].map(x => ({ ...x, ...S.ediciones[x.id], activo: !S.pausados.includes(x.id),
    urgencia: S.urgencias[x.id] ?? !!x.urgencia })));
  for (const p of PRESTADORES) p.categorias = [...new Set(SERVICIOS_BASE.filter(x => x.prestadorId === p.id).map(x => x.cat))];
}
function guardar() { if (SESION.modo === 'local') localStorage.setItem(STORE, JSON.stringify(S)); }

// La nota del prestador parte de sus reseñas históricas y suma las que se publican en el prototipo.
function recalcularLocal() {
  for (const p of PRESTADORES) {
    const nuevas = S.resenas.filter(r => r.nueva && r.prestadorId === p.id).map(r => r.puntaje);
    p.resenas = p.resenasBase + nuevas.length;
    p.rating = p.resenas ? (p.ratingBase * p.resenasBase + nuevas.reduce((a, n) => a + n, 0)) / p.resenas : 0;
  }
}

function confirmarLocal(r) {
  setEstado(r, 'Confirmado', 'Código de confirmación validado.');
  setEstado(r, 'Garantía vigente', `Pago al prestador y garantía retenida por ${REGLAS.DIAS_GARANTIA} días.`);
  r.garantiaVence = diasDesdeHoy(REGLAS.DIAS_GARANTIA);
}

/* Saldo en modo local: mismas reglas que _mover_saldo() y _devolver_al_saldo() en la migración del saldo. */
const saldoLocal = uid => S.movimientos.filter(m => m.usuarioId === uid).at(-1)?.saldoDespues ?? 0;
function moverSaldoLocal(uid, tipo, monto, { solicitudId = null, recargaId = null, nota = null } = {}) {
  const saldo = saldoLocal(uid);
  if (saldo + monto < 0) throw new Error(REGLAS.errorSaldo(saldo, -monto));
  if (solicitudId && S.movimientos.some(m => m.solicitudId === solicitudId && m.tipo === tipo)) return;
  S.movimientos.push({ id: S.movimientos.length + 1, usuarioId: uid, tipo, monto, saldoDespues: saldo + monto, solicitudId, recargaId,
    nota, fecha: new Date().toISOString() });
}
const pagadoConSaldoLocal = r => S.movimientos.some(m => m.solicitudId === r.id && m.tipo === 'pago_servicio');
// Devuelve al saldo solo lo que se pagó con saldo. Responde si lo hizo, para escribir la nota correcta.
function devolverAlSaldoLocal(r, monto, nota) {
  if (!pagadoConSaldoLocal(r) || monto <= 0) return false;
  moverSaldoLocal(r.clienteId, 'devolucion', monto, { solicitudId: r.id, nota });
  return true;
}
// Todo lo que pagó el cliente: el precio y el cargo de servicio. Es lo que vuelve en una devolución completa.
const totalPagado = r => r.monto + (r.cargoServicio || 0);
const aQuien = (r, monto, nota) => devolverAlSaldoLocal(r, monto, nota) ? 'al saldo en Walvo del cliente' : 'al cliente';
function armarBilleteraLocal() {
  const uid = SESION.usuario?.id;
  BILLETERA.saldo = saldoLocal(uid);
  reemplazar(BILLETERA.movimientos, S.movimientos.filter(m => m.usuarioId === uid).slice().reverse());
  reemplazar(BILLETERA.recargas, S.recargas.filter(x => x.usuarioId === uid).slice().reverse());
  reemplazar(RECARGAS_POR_REVISAR, S.recargas.filter(x => x.medio === 'transferencia' && x.estado === 'pendiente')
    .map(x => ({ ...x, usuarioNombre: x.usuarioId === CLIENTE_ACTUAL.id ? CLIENTE_ACTUAL.nombre : 'Cliente' })));
  for (const r of S.reservas) r.pagoConSaldo = pagadoConSaldoLocal(r);
}

// Columnas de solicitudes que lee la app. extra: las del mapa (migración 20261214060000), si la base ya las tiene.
// Valores del estimado del viaje cuando no hay base o no se pudieron leer: los de reglas.js, sin precio del día.
const viajePorDefecto = () => ({ rendimientoKmL: REGLAS.VIAJE.rendimientoKmL, factorVial: REGLAS.VIAJE.factorVial, precios: {},
  respaldo: { precio: REGLAS.VIAJE.precioLitroClp, fuente: REGLAS.VIAJE.fuentePrecio } });
const COLUMNAS_SOLICITUD = extra => `id, numero, cliente_id, servicio_id, prestador_id, tecnico_id, comuna_id, direccion, ${extra}
        indicaciones, inicio_programado, estado, precio_clp, intentos_codigo, acepta_antes_de, creado_en, cargo_cancelacion_clp,
        pagos (medio, proveedor, estado, comision_clp, retencion_clp, cargo_servicio_clp),
        garantias (vence_en, estado, resolucion, monto_retenido),
        solicitud_eventos (n, a_estado, nota, creado_en),
        mensajes (n, emisor_id, texto, contiene_contacto, creado_en),
        reportes (tipo, motivo, motivo_garantia, resolucion, creado_en),
        resenas (solicitud_id),
        codigos_confirmacion (codigo)`;

const Local = {
  async iniciar() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      S = s && Array.isArray(s.reservas) ? s : estadoInicialLocal();
    } catch (e) { S = estadoInicialLocal(); }
    S.horarios ??= horariosSeed(S.reservas);   // datos guardados antes de que existiera el calendario
    if (!S.movimientos || !S.recargas) Object.assign(S, saldoSeed());   // datos guardados antes de que existiera el saldo
    if (!S.puntosPartida) {   // datos guardados antes de que existiera el mapa
      S.puntosPartida = puntosPartidaSeed();
      const ejemplo = Object.fromEntries(reservasSeed().map(r => [r.id, r]));
      for (const r of S.reservas) if (r.lat === undefined && ejemplo[r.id]) Object.assign(r, { lat: ejemplo[r.id].lat, lng: ejemplo[r.id].lng });
    }
    Object.assign(SESION, { modo: 'local', usuario: { id: CLIENTE_ACTUAL.id, nombre: CLIENTE_ACTUAL.nombre }, esAdmin: true,
      prestadorId: PRESTADOR_ACTUAL, accesoPrestador: true, roles: ['cliente', 'prestador', 'admin'] });
    fijarEntrada('cliente');   // en el modo de demostración se cambia de vista con el selector de arriba
    for (const p of PRESTADORES) {
      p.ratingBase ??= p.rating; p.resenasBase ??= p.resenas;
      p.estado = 'aprobado';
      p.nTecnicos = p.tecnicos?.length || 0;
      p.equipo = (p.tecnicos || [p.nombre]).map(n => ({ id: n, nombre: n }));
    }
    for (const r of S.reservas) r.numero ??= r.id;
    armarCatalogoLocal();
    recalcularLocal();
    armarCalendarioLocal();
    armarBilleteraLocal();
  },
  async recargar() { recalcularLocal(); armarCalendarioLocal(); armarBilleteraLocal(); guardar(); },
  async reiniciar() {
    const rol = S.rol; S = estadoInicialLocal(); S.rol = rol;
    for (const r of S.reservas) r.numero = r.id;
    armarCatalogoLocal();
    await this.recargar();
  },
  async crearServicio(d, horarios) {
    const id = 's-' + (S.seq++);
    S.serviciosNuevos.push({ id, prestadorId: SESION.prestadorId, cat: d.cat, nombre: d.nombre, precio: d.precio,
      unidad: d.unidad, duracionMin: d.duracionMin, incluye: d.incluye, urgencia: permiteUrgencia(d.cat) && !!d.urgencia });
    armarCatalogoLocal();
    await this.guardarHorarios(id, horarios);
  },
  // horarios: { fecha: [[desde, hasta]] }. Reemplaza los de hoy en adelante; los días pasados quedan.
  async guardarHorarios(servicioId, horarios) {
    const hoy = hoySantiago();
    const previos = Object.fromEntries(Object.entries(S.horarios[servicioId] || {}).filter(([f]) => f < hoy));
    for (const [f, rangos] of Object.entries(horarios)) {
      if (f < hoy) throw new Error('No se pueden agregar horarios en días que ya pasaron');
      if (rangos.some(([a, b]) => a >= b)) throw new Error('Cada horario debe terminar después de empezar');
    }
    S.horarios[servicioId] = { ...previos, ...Object.fromEntries(Object.entries(horarios).map(([f, r]) => [f, REGLAS.unirRangos(r)]).filter(([, r]) => r.length)) };
  },
  // Editar los datos de un servicio propio. La categoría no cambia; los pedidos ya pagados guardan su precio.
  async editarServicio(id, d) {
    const s = SERVICIOS.find(x => x.id === id);
    if (!s || s.prestadorId !== SESION.prestadorId) throw new Error('Solo puedes editar tus propios servicios');
    S.ediciones[id] = REGLAS.datosServicio(d);
    armarCatalogoLocal();
  },
  async cambiarServicio(id, activo) {
    S.pausados = activo ? S.pausados.filter(x => x !== id) : [...new Set([...S.pausados, id])];
    armarCatalogoLocal();
  },
  // Punto de partida del prestador (en la base, tabla prestador_ubicaciones): { lat, lng, referencia, rendimientoKmL }.
  puntoPartida() { return (S.puntosPartida || {})[SESION.prestadorId] || null; },
  // Valores del estimado del viaje. Sin base no hay precio del día: se usa el de respaldo de reglas.js.
  viaje() { return viajePorDefecto(); },
  async guardarPuntoPartida(v) {
    S.puntosPartida ??= {};
    if (!v) { delete S.puntosPartida[SESION.prestadorId]; return; }
    if (!REGLAS.coordenadasValidas(v.lat, v.lng)) throw new Error('El punto de partida tiene que estar en Chile');
    S.puntosPartida[SESION.prestadorId] = { lat: REGLAS.redondearCoordenada(v.lat), lng: REGLAS.redondearCoordenada(v.lng),
      referencia: (v.referencia || '').trim().slice(0, 200), rendimientoKmL: v.rendimientoKmL || null };
  },
  async cambiarUrgencia(id, urgencia) {
    const s = SERVICIOS.find(x => x.id === id);
    if (urgencia && !permiteUrgencia(s?.cat)) throw new Error('Esta categoría no admite servicios de urgencia');
    S.urgencias[id] = !!urgencia;
    armarCatalogoLocal();
  },

  async contratar({ servicioId, comuna, direccion, fecha, hora, nota, metodo, latitud, longitud }) {
    const s = SERVICIOS.find(x => x.id === servicioId);
    // Igual que contratar() en la base: el punto del mapa es opcional, pero si viene tiene que estar en Chile.
    const conPunto = latitud !== undefined && latitud !== null && latitud !== '';
    if (conPunto && !REGLAS.coordenadasValidas(latitud, longitud)) throw new Error('El punto marcado en el mapa no está en Chile');
    const opcion = opcionesDeHora(servicioId, fecha).find(o => o.hora === hora);
    if (!opcion) throw new Error('Ese horario no está disponible. Elige un día y una hora del calendario del prestador');
    if (!opcion.libre) throw new Error('Esa hora ya está tomada. Elige otra del calendario');
    // Igual que contratar() en la base: los servicios se pagan solo con el saldo en Walvo.
    if ((metodo || REGLAS.PAGO_CON_SALDO) !== REGLAS.PAGO_CON_SALDO) throw new Error(REGLAS.ERROR_SOLO_SALDO);
    const cargo = CONFIG.cargoServicio, total = REGLAS.totalAPagar(s.precio, cargo);
    if (!REGLAS.saldoAlcanza(saldoLocal(SESION.usuario.id), total)) throw new Error(REGLAS.errorSaldo(saldoLocal(SESION.usuario.id), total));
    const id = 'R-' + (S.seq++);
    const r = {
      id, numero: id, clienteId: SESION.usuario.id, clienteNombre: SESION.usuario.nombre, servicioId, prestadorId: s.prestadorId,
      tecnico: null, comuna, direccion, fecha, hora, nota, monto: s.precio,
      lat: conPunto ? REGLAS.redondearCoordenada(latitud) : null, lng: conPunto ? REGLAS.redondearCoordenada(longitud) : null, cargoServicio: cargo, metodo: REGLAS.PAGO_CON_SALDO, estado: 'Pagado',
      codigo: String(Math.floor(1000 + Math.random() * 9000)), calificado: false, historial: [], mensajes: [],
      aceptaAntesDe: new Date(REGLAS.aceptaAntesDe(Date.now(), `${fecha}T${hora}:00-03:00`, s.urgencia)).toISOString(),
    };
    moverSaldoLocal(r.clienteId, 'pago_servicio', -total, { solicitudId: id,
      nota: cargo ? `Pago del pedido ${id}: ${s.nombre} (incluye ${clp.format(cargo)} de cargo de servicio)` : `Pago del pedido ${id}: ${s.nombre}` });
    setEstado(r, 'Pagado', cargo
      ? `Pago de ${clp.format(s.precio)} guardado en custodia y cargo de servicio de ${clp.format(cargo)}, descontados del saldo en Walvo.`
      : `Pago de ${clp.format(s.precio)} guardado en custodia, descontado del saldo en Walvo.`);
    S.reservas.push(r);
    return id;
  },
  async aceptar(r, tecnico) { r.tecnico = tecnico; setEstado(r, 'Aceptado', `Técnico asignado: ${tecnico}.`); },
  async rechazar(r) {
    setEstado(r, 'Rechazado', `Se devolvió el pago completo ${aQuien(r, totalPagado(r), `Devolución del pedido ${r.numero}: el prestador lo rechazó`)}.`);
  },
  async cancelar(r) {
    const cargo = REGLAS.cargoCancelacion(r.monto, r.estado === 'Aceptado', (inicioReserva(r) - Date.now()) / 3600e3);
    if (!cargo) { setEstado(r, 'Cancelado', `Se devolvió el pago completo ${aQuien(r, totalPagado(r), `Devolución del pedido ${r.numero}: cancelado`)}.`); return; }
    if (inicioReserva(r) <= Date.now()) throw new Error('La hora del servicio ya pasó. Si hubo un problema, escríbele a Walvo');
    r.cargoCancelacion = cargo;
    const vuelve = REGLAS.devolucionAlCancelar(r.monto, cargo);
    setEstado(r, 'Cancelado', `Cancelación con menos de 24 horas de anticipación: se devolvieron ${clp.format(vuelve)} ${aQuien(r, vuelve, `Devolución del pedido ${r.numero}: cancelado con cargo`)} y se cobró ${clp.format(cargo)} por cancelación tardía.`);
  },
  async llegada(r) { setEstado(r, 'En curso'); },
  async confirmarCodigo(r, codigo) {
    if ((r.intentosCodigo || 0) >= REGLAS.INTENTOS_CODIGO) throw new Error('Demasiados intentos. Walvo revisará este servicio');
    if (codigo !== r.codigo) { r.intentosCodigo = (r.intentosCodigo || 0) + 1; return false; }
    confirmarLocal(r); return true;
  },
  async reiniciarIntentos(r) {
    if (r.estado !== 'En curso') throw new Error('El servicio no está en curso');
    if (!r.intentosCodigo) throw new Error('Este servicio no tiene intentos fallidos');
    r.historial.push({ estado: r.estado, fecha: new Date().toISOString(),
      nota: `Un administrador de Walvo reinició los intentos del código de confirmación (había ${r.intentosCodigo} fallidos).` });
    r.intentosCodigo = 0;
  },
  async reclamar(r, motivo, texto) {
    if (!REGLAS.motivosDe(SERVICIOS.find(x => x.id === r.servicioId)?.cat).some(m => m.codigo === motivo)) throw new Error('Elige el motivo del reclamo de la lista');
    r.reclamo = { motivo, texto, fecha: new Date().toISOString() };
    setEstado(r, 'En disputa', `Reclamo de garantía del cliente: ${REGLAS.textoMotivo(motivo)}.`);
  },
  async resolver(r, res) {
    const d = REGLAS.desglose(r.monto);
    if (res === 'repetir') {
      r.resolucion = 'El mismo prestador repite el servicio sin cobrar mano de obra.';
      setEstado(r, 'Garantía vigente', r.resolucion);
    } else if (res === 'parcial') {
      // Términos 11.5 b: si el prestador no soluciona el problema, la retención se abona al saldo del cliente.
      moverSaldoLocal(r.clienteId, 'abono_garantia', d.retencion, { solicitudId: r.id, nota: `Garantía Walvo del pedido ${r.numero}` });
      r.resolucion = `El prestador no solucionó el problema: se abonaron ${clp.format(d.retencion)} de la garantía al saldo en Walvo del cliente.`;
      r.reembolso = d.retencion;
      setEstado(r, 'Cerrado', r.resolucion);
    } else {
      r.resolucion = `Se devolvió todo ${aQuien(r, totalPagado(r), `Devolución del pedido ${r.numero}: reclamo de garantía`)} y se descuenta al prestador.`;
      setEstado(r, 'Reembolsado', r.resolucion);
    }
  },
  async mensaje(r, texto) {
    const autor = S.rol === 'cliente' ? 'cliente' : 'prestador';
    const antesDelServicio = !r.historial.some(h => h.estado === 'Confirmado');
    const fecha = new Date().toISOString();
    if (antesDelServicio && REGLAS.contieneContacto(texto)) {
      r.mensajes.push({ autor, texto: REGLAS.ocultarContacto(texto), fecha, marcado: true });
      r.mensajes.push({ autor: 'sistema', texto: AVISO_CONTACTO, fecha });
      return true;
    }
    r.mensajes.push({ autor, texto, fecha });
    return false;
  },
  // En el navegador las fotos se guardan más chicas (800 px), como texto, para no llenar el almacenamiento local.
  async calificar(r, puntaje, comentario, archivos = []) {
    const fotos = [];
    for (const a of archivos) {
      const blob = await FOTOS_RESENA.preparar(a, 800);
      fotos.push(await new Promise((ok, mal) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = mal; l.readAsDataURL(blob); }));
    }
    r.calificado = true;
    S.resenas.push({ prestadorId: r.prestadorId, autor: 'Camila R.', puntaje, comentario, fotos, fecha: new Date().toISOString(), nueva: true });
  },
  async enviarPostulacion(f, d) {
    const fd = new FormData(f);
    const docs = DOCUMENTOS.map(([tipo, campo]) => [campo, ETIQUETA_DOC[tipo]])
      .filter(([k]) => fd.get(k) && fd.get(k).name).map(([, t]) => ({ nombre: t }));
    S.postulaciones.push({
      id: 'PO-' + (S.seq++), tipo: d.tipo, nombre: d.nombre, rut: d.rut, contacto: d.contacto, correo: d.correo, telefono: d.telefono,
      categorias: fd.getAll('categorias'), comunas: fd.getAll('comunas'),
      descripcion: d.descripcion, servicioDetalle: d.servicioDetalle, documentos: docs, fecha: new Date().toISOString(), estado: 'Pendiente',
    });
    return { avisoEnviado: false, documentosFallidos: [] };
  },
  async verificar(id, ok) {
    const p = S.postulaciones.find(x => x.id === id);
    p.estado = ok ? 'Aprobado' : 'Rechazado';
    return p.nombre;
  },
  // Solicitudes sin respuesta a tiempo (24 horas, o 15 minutos en una urgencia, y siempre 30 minutos antes del servicio) y garantías cumplidas
  // (en Supabase lo hace procesar_vencimientos()).
  async vencimientos() {
    let vencidas = 0, cerradas = 0;
    const ahora = Date.now();
    for (const r of S.reservas) {
      if (r.estado === 'Pagado' && ahora > plazoParaAceptar(r)) {
        setEstado(r, 'Vencido', `Nadie aceptó en ${textoPlazo(r)}: se devolvió el pago completo ${aQuien(r, totalPagado(r), `Devolución del pedido ${r.numero}: nadie lo aceptó`)}.`); vencidas++;
      } else if (r.estado === 'Garantía vigente' && r.garantiaVence && r.garantiaVence < diasDesdeHoy(0)) {
        setEstado(r, 'Cerrado', 'Sin reclamos: la garantía retenida se pagó al prestador.'); cerradas++;
      }
    }
    return { vencidas, cerradas };
  },
  // Controles de demostración: simulan lo que haría la otra parte.
  async simular(accion, r) {
    const p = PRESTADORES.find(x => x.id === r.prestadorId);
    if (accion === 'sim-aceptar') { r.tecnico = (p.tecnicos || [p.nombre])[0]; setEstado(r, 'Aceptado', `Técnico asignado: ${r.tecnico}.`); return 'El prestador aceptó tu solicitud'; }
    if (accion === 'sim-vencer') {
      const donde = aQuien(r, totalPagado(r), `Devolución del pedido ${r.numero}: nadie lo aceptó`);
      setEstado(r, 'Vencido', `Nadie aceptó en ${textoPlazo(r)}: se devolvió el pago completo ${donde}.`);
      return `Pasaron ${textoPlazo(r)} sin respuesta. Te devolvimos el pago completo${donde.includes('saldo') ? ' a tu saldo en Walvo' : ''}.`;
    }
    if (accion === 'sim-iniciar') { setEstado(r, 'En curso'); return 'El prestador llegó'; }
    if (accion === 'sim-codigo') { confirmarLocal(r); return 'Servicio confirmado. Se liberó el pago al prestador.'; }
    if (accion === 'sim-fin') { setEstado(r, 'Cerrado', 'Sin reclamos: la garantía retenida se pagó al prestador.'); return 'Terminó la garantía sin reclamos'; }
  },

  // Las invitaciones necesitan cuentas de verdad: en este modo no hay.
  async usarCodigo() { throw new Error('Las invitaciones funcionan con la app conectada a Supabase'); },

  // Recargas del saldo. En este modo no hay banco ni Transbank: la transferencia espera la confirmación del
  // administrador (que en el prototipo eres tú) y Webpay se simula aprobado.
  async avisarTransferencia(monto, referencia) {
    if (!REGLAS.recargaValida(monto)) throw new Error(`La recarga debe ser de ${clp.format(REGLAS.RECARGA_MIN)} a ${clp.format(REGLAS.RECARGA_MAX)}`);
    if (!String(referencia || '').trim()) throw new Error('Escribe el nombre del titular de la cuenta desde la que transfieres, para identificar tu transferencia');
    const uid = SESION.usuario.id;
    if (S.recargas.filter(x => x.usuarioId === uid && x.medio === 'transferencia' && x.estado === 'pendiente').length >= REGLAS.RECARGAS_PENDIENTES_MAX) {
      throw new Error('Ya tienes 3 transferencias por confirmar. Espera a que las revisemos antes de avisar otra');
    }
    S.recargas.push({ id: 'RC-' + (S.seq++), usuarioId: uid, medio: 'transferencia', monto, estado: 'pendiente',
      referencia: String(referencia).trim().slice(0, 200), fecha: new Date().toISOString(), detalle: null });
  },
  async revisarRecarga(id, aprobar, nota) {
    const x = S.recargas.find(y => y.id === id);
    if (!x || x.medio !== 'transferencia') throw new Error('No encontramos esa transferencia');
    if (x.estado !== 'pendiente') throw new Error('Esta transferencia ya fue revisada');
    x.estado = aprobar ? 'aprobada' : 'rechazada';
    x.detalle = (nota || '').trim() || null;
    if (aprobar) moverSaldoLocal(x.usuarioId, 'recarga', x.monto, { recargaId: x.id, nota: 'Recarga por transferencia' });
  },
  async recargarWebpay(monto) {
    if (!REGLAS.recargaValida(monto)) throw new Error(`La recarga debe ser de ${clp.format(REGLAS.RECARGA_MIN)} a ${clp.format(REGLAS.RECARGA_MAX)}`);
    const id = 'RC-' + (S.seq++);
    S.recargas.push({ id, usuarioId: SESION.usuario.id, medio: 'webpay', monto, estado: 'aprobada', referencia: null,
      fecha: new Date().toISOString(), detalle: 'Pago simulado: en este modo no se abre Webpay.' });
    moverSaldoLocal(SESION.usuario.id, 'recarga', monto, { recargaId: id, nota: 'Recarga con Webpay (simulada)' });
    return { simulado: true };
  },
};

// En modo local las horas son de Chile continental (UTC-3), igual que en la base.
const inicioReserva = r => r.inicio ? new Date(r.inicio).getTime() : new Date(`${r.fecha}T${r.hora}:00-03:00`).getTime();

/* ---------- modo Supabase ---------- */
const uno = x => Array.isArray(x) ? (x[0] ?? null) : (x ?? null);
const porN = (a, b) => a.n - b.n;

const Nube = {
  sb: null,
  nombres: {},

  async iniciar() {
    const { supabaseUrl, supabaseAnonKey } = window.WALVO_CONFIG;
    this.sb = window.supabase.createClient(supabaseUrl, supabaseAnonKey);
    SESION.modo = 'supabase';
    S.rol = localStorage.getItem(claveRol());   // sin rol guardado, la vista de la forma con que entró
    const { data, error } = await this.sb.auth.getSession();
    if (error) throw error;
    await this.cargarSesion(data.session);
    await this.recargar();
    this.sb.auth.onAuthStateChange(evento => {
      // Otra pestaña cerró la sesión o venció: se recarga fuera del callback, como recomienda supabase-js.
      if (evento === 'SIGNED_OUT' && SESION.usuario) setTimeout(async () => { await this.cargarSesion(null); await this.recargar(); Datos.alCambiar?.(); });
    });
  },

  async q(promesa) {
    const { data, error } = await promesa;
    if (error) throw new Error(error.message);
    return data;
  },
  rpc(nombre, args) { return this.q(this.sb.rpc(nombre, args)); },
  // Lee con las columnas de urgencias (migración 20261214040000). Si la base todavía no las tiene, lee sin ellas.
  async conRespaldo(consulta, respaldo) {
    try { return await this.q(consulta()); } catch (e) {
      console.warn('Lectura sin las columnas nuevas (urgencias o mapa)', e);
      return this.q(respaldo());
    }
  },

  // Como cliente se ve lo de cliente (y el administrador suma su panel). Como prestador solo ven su panel las cuentas
  // aprobadas por Walvo. Sin sesión, la próxima vez se entra de nuevo eligiendo cómo.
  async cargarSesion(session) {
    if (!session) fijarEntrada('cliente');
    Object.assign(SESION, { usuario: null, perfil: PORTAL, esAdmin: false, prestadorId: null, tecnicoDe: null, accesoPrestador: false,
      documentos: [], roles: [PORTAL] });
    if (session) {
      const yo = await this.q(this.sb.from('usuarios').select('id, nombre, correo, es_admin').eq('id', session.user.id).maybeSingle());
      SESION.usuario = yo ? { id: yo.id, nombre: yo.nombre, correo: yo.correo } : { id: session.user.id, nombre: session.user.email };
      SESION.esAdmin = !!yo?.es_admin;
      // Se lee siempre: como cliente sirve para no ofrecerle contratar sus propios servicios.
      const mios = await this.rpc('mis_prestadores');
      SESION.prestadorId = (mios || [])[0] ?? null;
      let tecnicoDe = null;
      if (!SESION.prestadorId) {
        const trabajo = await this.q(this.sb.from('empresa_miembros').select('empresa_id')
          .eq('usuario_id', SESION.usuario.id).eq('rol', 'tecnico').eq('activo', true).limit(1));
        tecnicoDe = trabajo[0]?.empresa_id ?? null;
      }
      if (PORTAL === 'prestador') SESION.tecnicoDe = tecnicoDe;
      // Como prestador solo entra uno que Walvo aprobó (o que está suspendido, para que vea su estado).
      let aprobado = false;
      if (SESION.prestadorId) {
        const yoPrestador = await this.q(this.sb.from('prestadores').select('estado_verificacion').eq('id', SESION.prestadorId).maybeSingle());
        aprobado = ['aprobado', 'suspendido'].includes(yoPrestador?.estado_verificacion);
      }
      SESION.accesoPrestador = aprobado || !!tecnicoDe;
      SESION.roles = PORTAL === 'cliente' && SESION.esAdmin ? ['admin', 'cliente'] : [PORTAL];
    }
    if (!SESION.roles.includes(S.rol)) S.rol = SESION.roles[0];
  },

  async recargar() {
    const sb = this.sb;
    const hoy = hoySantiago();
    const [cats, coms, prest, serv, res, hor, ocup] = await Promise.all([
      this.conRespaldo(() => sb.from('categorias').select('id, nombre, slug, descripcion, permite_urgencia').eq('activa', true).order('id'),
        () => sb.from('categorias').select('id, nombre, slug, descripcion').eq('activa', true).order('id')),
      this.q(sb.from('comunas').select('id, nombre').order('id')),
      this.q(sb.from('prestadores_publicos').select('*')),
      this.conRespaldo(() => sb.from('servicios').select('id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo, urgencia'),
        () => sb.from('servicios').select('id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo')),
      this.q(sb.from('resenas_publicas').select('*').order('creado_en', { ascending: false })),
      this.q(sb.from('servicio_horarios').select('servicio_id, fecha, desde, hasta').gte('fecha', hoy).order('fecha').order('desde').limit(10000)),
      this.q(sb.from('horas_ocupadas').select('servicio_id, inicio, fin').limit(10000)),
    ]);
    await this.cargarConfiguracion();
    vaciar(HORARIOS); vaciar(OCUPADAS);
    for (const h of hor) ((HORARIOS[h.servicio_id] ??= {})[h.fecha] ??= []).push([h.desde.slice(0, 5), h.hasta.slice(0, 5)]);
    for (const o of ocup) marcarOcupada(o.servicio_id, o.inicio, o.fin);
    const slugDe = Object.fromEntries(cats.map(c => [c.id, c.slug]));
    const comunaDe = Object.fromEntries(coms.map(c => [c.id, c.nombre]));
    reemplazar(CATEGORIAS, cats.map(c => ({ id: c.slug, dbId: c.id, nombre: c.nombre, desc: c.descripcion || '', urgencia: !!c.permite_urgencia })));
    reemplazar(COMUNAS, coms.map(c => c.nombre));
    coms.forEach(c => { COMUNA_ID[c.nombre] = c.id; });
    reemplazar(PRESTADORES, prest.map(p => ({
      id: p.id, nombre: p.nombre_visible, tipo: p.tipo, rut: p.rut, rating: Number(p.calificacion_prom), resenas: p.n_resenas,
      desde: p.desde, comunas: p.comunas.map(id => comunaDe[id]).filter(Boolean), color: colorDe(p.id, p.nombre_visible),
      bio: p.descripcion || '', estado: p.estado_verificacion, nTecnicos: p.n_tecnicos, creadoEn: p.creado_en,
      categorias: p.categorias.map(id => slugDe[id]).filter(Boolean), equipo: [], tecnicos: [],
    })));
    reemplazar(SERVICIOS, serv.map(s => ({
      id: s.id, prestadorId: s.prestador_id, cat: slugDe[s.categoria_id], nombre: s.nombre, precio: s.precio_clp, unidad: s.unidad,
      duracionMin: s.duracion_min, incluye: (s.incluye || '').split('\n').filter(Boolean), activo: s.activo, urgencia: !!s.urgencia,
    })));
    const enlace = await this.enlacesFotos(res.flatMap(r => r.fotos || []));
    S.resenas = res.map(r => ({ prestadorId: r.prestador_id, autor: r.autor, puntaje: r.puntaje, comentario: r.comentario, fecha: r.creado_en,
      fotos: (r.fotos || []).map(f => enlace[f]).filter(Boolean) }));
    S.reservas = []; S.postulaciones = [];
    Object.assign(BILLETERA, { saldo: 0 }); reemplazar(BILLETERA.movimientos, []); reemplazar(BILLETERA.recargas, []);
    reemplazar(RECARGAS_POR_REVISAR, []);
    if (!SESION.usuario) return;

    const [sols, nombres, equipo, docs] = await Promise.all([
      this.conRespaldo(() => sb.from('solicitudes').select(COLUMNAS_SOLICITUD('latitud, longitud,')).order('creado_en', { ascending: false }),
        () => sb.from('solicitudes').select(COLUMNAS_SOLICITUD('')).order('creado_en', { ascending: false })),
      this.q(sb.from('contrapartes').select('id, nombre')),
      SESION.prestadorId || SESION.esAdmin ? this.q(sb.from('mi_equipo').select('*').eq('activo', true)) : [],
      SESION.esAdmin || SESION.prestadorId ? this.q(sb.from('documentos').select('prestador_id, tipo, archivo_path')) : [],
    ]);
    this.nombres = Object.fromEntries(nombres.map(n => [n.id, n.nombre]));
    SESION.documentos = docs.filter(d => d.prestador_id === SESION.prestadorId).map(d => d.tipo);

    for (const p of PRESTADORES) {
      if (p.tipo === 'independiente') { p.equipo = [{ id: null, nombre: p.nombre }]; }
      else {
        const miembros = equipo.filter(m => m.empresa_id === p.id);
        const tecnicos = miembros.filter(m => m.rol === 'tecnico');
        p.equipo = (tecnicos.length ? tecnicos : miembros).map(m => ({ id: m.usuario_id, nombre: m.nombre }));
      }
      p.tecnicos = p.equipo.map(t => t.nombre);
    }

    S.reservas = sols.map(s => this.aReserva(s, comunaDe));
    await this.cargarPuntoPartida();
    await this.cargarViaje(comunaDe);
    await this.cargarBilletera();
    if (SESION.esAdmin) {
      // Postulaciones que llegaron por el formulario (las nuevas) y prestadores que postularon antes desde su cuenta.
      const forms = await this.q(sb.from('postulaciones').select('*').order('creado_en', { ascending: false }).limit(100));
      const archivos = await Promise.all(forms.map(p => p.estado === 'pendiente'
        ? sb.storage.from('postulaciones').list(p.id).then(r => r.data || [], () => []) : []));
      S.postulaciones = [
        ...forms.map((p, i) => ({
          id: p.id, origen: 'formulario', tipo: p.tipo, nombre: p.nombre, rut: p.rut, contacto: p.contacto, correo: p.correo,
          telefono: p.telefono, categorias: p.categorias.map(id => slugDe[id]).filter(Boolean),
          comunas: p.comunas.map(id => comunaDe[id]).filter(Boolean), descripcion: p.descripcion || '', servicioDetalle: p.servicio_detalle || '',
          documentos: archivos[i].map(a => ({ nombre: ETIQUETA_DOC[a.name.split('-')[0]] || a.name, ruta: `${p.id}/${a.name}`, bucket: 'postulaciones' })),
          fecha: p.creado_en, estado: { pendiente: 'Pendiente', aprobada: 'Aprobado', rechazada: 'Rechazado' }[p.estado], motivo: p.motivo_rechazo,
        })),
        ...PRESTADORES
          .filter(p => p.estado !== 'aprobado' || docs.some(d => d.prestador_id === p.id))
          .filter(p => !forms.some(f => f.prestador_id === p.id))
          .map(p => ({
            id: p.id, origen: 'cuenta', tipo: p.tipo, nombre: p.nombre, rut: p.rut, categorias: p.categorias, comunas: p.comunas, descripcion: p.bio,
            documentos: docs.filter(d => d.prestador_id === p.id).map(d => ({ nombre: ETIQUETA_DOC[d.tipo] || d.tipo, ruta: d.archivo_path })),
            fecha: p.creadoEn, estado: { pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado', suspendido: 'Suspendido' }[p.estado],
          })),
      ];
    }
  },

  // Punto de partida del prestador que entró. Si la tabla todavía no existe (migración sin aplicar), queda sin punto.
  async cargarPuntoPartida() {
    this.punto = null;
    if (!SESION.prestadorId) return;
    const { data, error } = await this.sb.from('prestador_ubicaciones')
      .select('latitud, longitud, referencia, rendimiento_km_l').eq('prestador_id', SESION.prestadorId).maybeSingle();
    if (error) { console.warn('No se pudo leer el punto de partida', error); return; }
    if (data) this.punto = { lat: Number(data.latitud), lng: Number(data.longitud), referencia: data.referencia || '',
      rendimientoKmL: data.rendimiento_km_l === null ? null : Number(data.rendimiento_km_l) };
  },
  puntoPartida() { return this.punto || null; },
  // Valores del estimado (config_viaje) y precio vigente de la bencina en cada comuna (precios_bencina_vigentes).
  // Solo hacen falta para el prestador. Si la migración no está aplicada, se usan los valores de respaldo.
  async cargarViaje(comunaDe) {
    this.valoresViaje = viajePorDefecto();
    if (!SESION.prestadorId) return;
    const [cfg, precios] = await Promise.all([
      this.sb.from('config_viaje').select('rendimiento_km_l, factor_vial, precio_respaldo_clp, fuente_respaldo').maybeSingle(),
      this.sb.rpc('precios_bencina_vigentes'),
    ]);
    if (cfg.error || precios.error) { console.warn('Sin precio del día de la bencina; se usa el de respaldo', cfg.error || precios.error); }
    if (cfg.data) Object.assign(this.valoresViaje, { rendimientoKmL: Number(cfg.data.rendimiento_km_l),
      factorVial: Number(cfg.data.factor_vial), respaldo: { precio: cfg.data.precio_respaldo_clp, fuente: cfg.data.fuente_respaldo } });
    for (const p of precios.data || []) {
      if (!comunaDe[p.comuna_id]) continue;
      this.valoresViaje.precios[comunaDe[p.comuna_id]] = { precio: p.precio_clp, alcance: p.alcance, fecha: p.fecha,
        estaciones: p.estaciones, desactualizado: !!p.desactualizado };
    }
  },
  viaje() { return this.valoresViaje || viajePorDefecto(); },
  async guardarPuntoPartida(v) {
    if (!SESION.prestadorId) throw new Error('Solo el prestador puede guardar su punto de partida');
    const tabla = this.sb.from('prestador_ubicaciones');
    if (!v) { await this.q(tabla.delete().eq('prestador_id', SESION.prestadorId)); this.punto = null; return; }
    if (!REGLAS.coordenadasValidas(v.lat, v.lng)) throw new Error('El punto de partida tiene que estar en Chile');
    await this.q(tabla.upsert({ prestador_id: SESION.prestadorId, latitud: v.lat, longitud: v.lng,
      referencia: (v.referencia || '').trim().slice(0, 200) || null, rendimiento_km_l: v.rendimientoKmL || null },
      { onConflict: 'prestador_id' }));
  },

  async cargarConfiguracion() {
    const { data, error } = await this.sb.from('configuracion').select('*').maybeSingle();
    if (error || !data) {
      console.warn('No se pudo leer la configuración; sin cargo de servicio ni invitaciones', error);
      Object.assign(CONFIG, { cargoServicio: 0, referidosActivos: false });
      return;
    }
    Object.assign(CONFIG, { cargoServicio: data.cargo_servicio_clp, referidosActivos: data.referidos_activos,
      bonoReferente: data.bono_referente_clp, bonoReferido: data.bono_referido_clp, pedidoMinimo: data.referido_pedido_minimo_clp,
      maxMes: data.referidos_max_mes, diasVigencia: data.referido_dias_vigencia, diasParaIngresar: data.referido_dias_para_ingresar });
  },

  // Saldo, movimientos y recargas de la persona que entró. El administrador ve además las transferencias por confirmar.
  async cargarBilletera() {
    if (PORTAL !== 'cliente') return;
    const uid = SESION.usuario.id, sb = this.sb;
    const [movs, recs, pendientes] = await Promise.all([
      this.q(sb.from('movimientos_saldo').select('id, tipo, monto_clp, saldo_despues, solicitud_id, nota, creado_en')
        .eq('usuario_id', uid).order('id', { ascending: false }).limit(100)),
      this.q(sb.from('recargas').select('id, medio, monto_clp, estado, referencia, detalle, creado_en')
        .eq('usuario_id', uid).order('creado_en', { ascending: false }).limit(50)),
      SESION.esAdmin ? this.q(sb.from('recargas').select('id, usuario_id, monto_clp, referencia, creado_en')
        .eq('medio', 'transferencia').eq('estado', 'pendiente').order('creado_en')) : [],
    ]);
    BILLETERA.saldo = movs[0]?.saldo_despues ?? 0;
    reemplazar(BILLETERA.movimientos, movs.map(m => ({ id: m.id, tipo: m.tipo, monto: m.monto_clp, saldoDespues: m.saldo_despues,
      solicitudId: m.solicitud_id, nota: m.nota, fecha: m.creado_en })));
    reemplazar(BILLETERA.recargas, recs.map(x => ({ id: x.id, medio: x.medio, monto: x.monto_clp, estado: x.estado,
      referencia: x.referencia, detalle: x.detalle, fecha: x.creado_en })));
    reemplazar(RECARGAS_POR_REVISAR, pendientes.map(x => ({ id: x.id, usuarioId: x.usuario_id, usuarioNombre: this.nombres[x.usuario_id] || 'Cliente',
      monto: x.monto_clp, referencia: x.referencia, fecha: x.creado_en })));
    await this.cargarInvitaciones();
  },

  async cargarInvitaciones() {
    Object.assign(INVITACIONES, { disponible: false, codigo: null, invitados: [], invitadoPor: null, puedeIngresar: false });
    const { data, error } = await this.sb.rpc('mis_referidos');
    if (error || !data) { if (error) console.warn('No se pudieron leer las invitaciones', error); return; }
    Object.assign(INVITACIONES, { disponible: true, codigo: data.codigo, puedeIngresar: !!data.puede_ingresar,
      invitadoPor: data.invitado_por ? { nombre: data.invitado_por.nombre, estado: data.invitado_por.estado,
        vence: data.invitado_por.vence_en, bono: data.invitado_por.bono } : null,
      invitados: (data.invitados || []).map(x => ({ nombre: x.nombre, estado: x.estado, fecha: x.creado_en, vence: x.vence_en,
        premiado: x.premiado_en, bono: x.bono, detalle: x.detalle })) });
  },
  async usarCodigo(codigo) {
    await this.rpc('usar_codigo_referido', { p_codigo: REGLAS.normalizarCodigo(codigo) });
    localStorage.removeItem(CLAVE_INVITACION);
  },

  aReserva(s, comunaDe) {
    const pago = uno(s.pagos), gar = uno(s.garantias);
    const reclamo = (s.reportes || []).filter(x => x.tipo === 'reclamo_garantia').sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0];
    const { fecha, hora } = partesSantiago(s.inicio_programado);
    return {
      id: s.id, numero: 'R-' + s.numero, clienteId: s.cliente_id, clienteNombre: this.nombres[s.cliente_id] || 'Cliente',
      servicioId: s.servicio_id, prestadorId: s.prestador_id, tecnicoId: s.tecnico_id, tecnico: s.tecnico_id ? (this.nombres[s.tecnico_id] || 'Técnico asignado') : null,
      comuna: comunaDe[s.comuna_id] || '', direccion: s.direccion, nota: s.indicaciones, fecha, hora, inicio: s.inicio_programado,
      lat: s.latitud == null ? null : Number(s.latitud), lng: s.longitud == null ? null : Number(s.longitud),
      monto: s.precio_clp, metodo: pago?.medio || 'Pago simulado', comision: pago?.comision_clp, retencion: pago?.retencion_clp,
      pagoConSaldo: pago?.proveedor === 'saldo_walvo', cargoServicio: pago?.cargo_servicio_clp || 0,
      estado: REGLAS.ESTADOS[s.estado], codigo: uno(s.codigos_confirmacion)?.codigo || null, calificado: !!uno(s.resenas),
      garantiaVence: gar ? partesSantiago(gar.vence_en).fecha : null,
      historial: (s.solicitud_eventos || []).sort(porN).map(e => ({ estado: REGLAS.ESTADOS[e.a_estado], fecha: e.creado_en, ...(e.nota ? { nota: e.nota } : {}) })),
      mensajes: (s.mensajes || []).sort(porN).flatMap(m => [
        { autor: m.emisor_id === s.cliente_id ? 'cliente' : 'prestador', texto: m.texto, fecha: m.creado_en, marcado: m.contiene_contacto },
        ...(m.contiene_contacto ? [{ autor: 'sistema', texto: AVISO_CONTACTO, fecha: m.creado_en }] : []),
      ]),
      reclamo: reclamo ? { motivo: reclamo.motivo_garantia, texto: reclamo.motivo, fecha: reclamo.creado_en } : null,
      resolucion: reclamo?.resolucion || gar?.resolucion || null,
      reembolso: gar?.estado === 'ejecutada' && s.estado === 'cerrado' ? gar.monto_retenido : null,
      cargoCancelacion: s.cargo_cancelacion_clp, intentosCodigo: s.intentos_codigo,
      aceptaAntesDe: s.acepta_antes_de, creadoEn: s.creado_en,
    };
  },

  async contratar({ servicioId, comuna, direccion, fecha, hora, nota, metodo, latitud, longitud }) {
    const args = { p_servicio: servicioId, p_comuna: COMUNA_ID[comuna], p_direccion: direccion, p_fecha: fecha,
      p_hora: hora, p_indicaciones: nota || null, p_medio: metodo || REGLAS.PAGO_CON_SALDO };
    // El punto del mapa va solo si es válido: así la llamada también sirve con la versión anterior de contratar().
    if (REGLAS.coordenadasValidas(latitud, longitud)) Object.assign(args, { p_latitud: Number(latitud), p_longitud: Number(longitud) });
    return this.rpc('contratar', args);
  },
  aceptar(r, tecnicoId) { return this.rpc('aceptar_solicitud', { p_id: r.id, p_tecnico: tecnicoId || null }); },
  rechazar(r) { return this.rpc('rechazar_solicitud', { p_id: r.id }); },
  cancelar(r) { return this.rpc('cancelar_solicitud', { p_id: r.id }); },
  llegada(r) { return this.rpc('marcar_llegada', { p_id: r.id }); },
  confirmarCodigo(r, codigo) { return this.rpc('confirmar_codigo', { p_id: r.id, p_codigo: codigo }); },
  reiniciarIntentos(r) { return this.rpc('reiniciar_intentos_codigo', { p_id: r.id }); },
  reclamar(r, motivo, texto) { return this.rpc('reclamar_garantia', { p_id: r.id, p_motivo: motivo, p_texto: texto }); },
  resolver(r, res) { return this.rpc('resolver_reclamo', { p_id: r.id, p_resultado: res }); },
  mensaje(r, texto) { return this.rpc('enviar_mensaje', { p_id: r.id, p_texto: texto }); },
  // Las fotos se suben primero al bucket "resenas" (carpeta de la solicitud) y la reseña lleva sus rutas.
  // Si la reseña no se publica, se borran las fotos que alcanzaron a subir.
  async calificar(r, puntaje, comentario, archivos = []) {
    const fotos = [];
    try {
      for (const a of archivos) {
        const blob = await FOTOS_RESENA.preparar(a);
        const ruta = `${r.id}/${crypto.randomUUID()}.jpg`;
        await this.q(this.sb.storage.from('resenas').upload(ruta, blob, { contentType: FOTOS_RESENA.TIPO }));
        fotos.push(ruta);
      }
      const resena = { solicitud_id: r.id, autor_id: SESION.usuario.id, puntaje, comentario };
      if (fotos.length) resena.fotos = fotos;   // sin fotos, la reseña funciona igual con una base sin la migración
      await this.q(this.sb.from('resenas').insert(resena));
    } catch (e) {
      if (fotos.length) await this.sb.storage.from('resenas').remove(fotos).catch(() => {});
      throw e;
    }
  },
  // Enlaces firmados para las fotos de las reseñas visibles (el bucket es privado). Si falla, las reseñas se muestran sin fotos.
  async enlacesFotos(rutas) {
    if (!rutas.length) return {};
    try {
      const data = await this.q(this.sb.storage.from('resenas').createSignedUrls(rutas, 6 * 3600));
      return Object.fromEntries(data.filter(d => d.signedUrl && !d.error).map(d => [d.path, d.signedUrl]));
    } catch (e) { console.warn('No se pudieron cargar las fotos de las reseñas', e); return {}; }
  },
  // Formulario público para ofrecer servicios: no crea cuenta. La postulación queda pendiente, los documentos van al
  // bucket privado "postulaciones" y se le avisa por correo al administrador (Edge Function avisar-postulacion).
  async enviarPostulacion(f, d) {
    const fd = new FormData(f);
    const catId = Object.fromEntries(CATEGORIAS.map(c => [c.id, c.dbId]));
    const id = await this.rpc('enviar_postulacion', { p_tipo: d.tipo, p_nombre: d.nombre, p_rut: d.rut, p_contacto: d.contacto,
      p_correo: d.correo, p_telefono: d.telefono || null, p_descripcion: d.descripcion,
      p_categorias: fd.getAll('categorias').map(c => catId[c]), p_comunas: fd.getAll('comunas').map(c => COMUNA_ID[c]),
      p_servicio_detalle: d.servicioDetalle });
    const documentosFallidos = [];
    for (const [tipo, campo] of DOCUMENTOS) {
      const archivo = fd.get(campo);
      if (!archivo || !archivo.name) continue;
      const ext = (archivo.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
      const { error } = await this.sb.storage.from('postulaciones')
        .upload(`${id}/${tipo}-${Date.now()}.${ext}`, archivo, { contentType: archivo.type || undefined });
      if (error) { console.error(error); documentosFallidos.push(ETIQUETA_DOC[tipo]); }
    }
    // El aviso no bloquea: si el correo no está configurado o falla, la postulación igual queda en el panel.
    let avisoEnviado = false;
    try {
      const { data, error } = await this.sb.functions.invoke('avisar-postulacion', { body: { id } });
      if (error) throw error;
      avisoEnviado = !!data?.enviado;
    } catch (e) { console.warn('No se pudo avisar por correo', e); }
    return { avisoEnviado, documentosFallidos };
  },
  // Llama a una Edge Function y devuelve su respuesta, con el mensaje de error que ella misma da.
  async funcion(nombre, body) {
    const { data, error } = await this.sb.functions.invoke(nombre, { body });
    if (error) {
      const detalle = await error.context?.json?.().then(j => j?.error, () => null);
      throw new Error(detalle || error.message);
    }
    return data;
  },
  // Aprobar crea la cuenta del prestador (si no existe) y su perfil aprobado; ver supabase/functions/aprobar-postulacion.
  aprobarPostulacion(id) { return this.funcion('aprobar-postulacion', { id, portal: urlDelSitio() }); },
  nuevoEnlace(id) { return this.funcion('aprobar-postulacion', { id, portal: urlDelSitio(), nuevoEnlace: true }); },
  rechazarPostulacion(id, motivo) { return this.rpc('rechazar_postulacion', { p_id: id, p_motivo: motivo || null }); },
  // Mientras la postulación está pendiente, el prestador puede subir los documentos que le falten.
  async subirDocumento(prestadorId, tipo, archivo) {
    const ext = (archivo.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ruta = `${prestadorId}/${tipo}-${Date.now()}.${ext}`;
    await this.q(this.sb.storage.from('documentos').upload(ruta, archivo, { contentType: archivo.type || undefined }));
    await this.q(this.sb.from('documentos').insert({ prestador_id: prestadorId, tipo, archivo_path: ruta }));
  },
  // La base solo acepta servicios de un prestador aprobado, en las categorías que declaró al postular.
  // Se crea pausado, se guardan sus horarios y recién entonces se publica: nunca queda visible sin calendario.
  async crearServicio(d, horarios) {
    const catId = CATEGORIAS.find(c => c.id === d.cat)?.dbId;
    const nuevo = await this.q(this.sb.from('servicios').insert({ prestador_id: SESION.prestadorId, categoria_id: catId, nombre: d.nombre,
      incluye: d.incluye.join('\n') || null, precio_clp: d.precio, unidad: d.unidad, duracion_min: d.duracionMin, activo: false,
      ...(d.urgencia ? { urgencia: true } : {}) })
      .select('id').single());
    await this.guardarHorarios(nuevo.id, horarios);
    await this.cambiarServicio(nuevo.id, true);
  },
  guardarHorarios(servicioId, horarios) {
    const lista = Object.entries(horarios).flatMap(([fecha, rangos]) => REGLAS.unirRangos(rangos).map(([desde, hasta]) => ({ fecha, desde, hasta })));
    return this.rpc('guardar_horarios', { p_servicio: servicioId, p_horarios: lista });
  },
  // Solo cambian las columnas que la base deja escribir (migración 20261214080000). La política servicios_edicion
  // deja editar solo al prestador aprobado dueño del servicio; si no es suyo, la base no actualiza ninguna fila.
  async editarServicio(id, d) {
    const v = REGLAS.datosServicio(d);
    const filas = await this.q(this.sb.from('servicios').update({ nombre: v.nombre, incluye: v.incluye.join('\n'),
      precio_clp: v.precio, unidad: v.unidad, duracion_min: v.duracionMin }).eq('id', id).select('id'));
    if (!filas?.length) throw new Error('No pudimos guardar: solo un prestador aprobado edita sus propios servicios, en sus categorías');
  },
  cambiarServicio(id, activo) { return this.q(this.sb.from('servicios').update({ activo }).eq('id', id)); },
  cambiarUrgencia(id, urgencia) { return this.q(this.sb.from('servicios').update({ urgencia: !!urgencia }).eq('id', id)); },
  async verificar(id, ok) {
    await this.rpc('verificar_prestador', { p_id: id, p_aprobar: ok });
    return PRESTADORES.find(p => p.id === id)?.nombre || 'El prestador';
  },
  vencimientos() { return this.rpc('procesar_vencimientos'); },
  // Recargas del saldo: la transferencia la confirma un administrador; Webpay la confirma Transbank
  // (Edge Function recarga-webpay, que devuelve la dirección de Webpay a la que se envía a la persona).
  avisarTransferencia(monto, referencia) { return this.rpc('solicitar_recarga_transferencia', { p_monto: monto, p_referencia: referencia }); },
  revisarRecarga(id, aprobar, nota) { return this.rpc('revisar_recarga', { p_id: id, p_aprobar: aprobar, p_nota: nota || null }); },
  recargarWebpay(monto) { return this.funcion('recarga-webpay', { monto, volver: location.origin + location.pathname }); },
  async enlaceDocumento(ruta, bucket = 'documentos') {
    const data = await this.q(this.sb.storage.from(bucket).createSignedUrl(ruta, 60));
    return data.signedUrl;
  },

  // perfil es la opción que se eligió al entrar. Como prestador, una cuenta sin aprobar no pasa: se le cierra la sesión.
  async entrar(correo, clave, perfil = 'cliente') {
    const data = await this.q(this.sb.auth.signInWithPassword({ email: correo, password: clave }));
    fijarEntrada(perfil);
    S.rol = PORTAL;
    await this.cargarSesion(data.session);
    if (PORTAL === 'prestador' && !SESION.accesoPrestador) {
      await this.salir();
      throw new Error('SIN_ACCESO_PRESTADOR');
    }
    localStorage.setItem(claveRol(), S.rol);
  },
  // Solo en el link principal: las cuentas nuevas son de cliente.
  // codigo: el de la persona que la invitó, si trae uno. La base lo revisa al crear la cuenta; uno malo no la impide.
  async registrar(nombre, correo, clave, codigo = '') {
    const invita = REGLAS.normalizarCodigo(codigo);
    const data = await this.q(this.sb.auth.signUp({ email: correo, password: clave,
      options: { data: { nombre, ...(invita ? { codigo_referido: invita } : {}) }, emailRedirectTo: location.origin + location.pathname } }));
    localStorage.removeItem(CLAVE_INVITACION);
    fijarEntrada('cliente');
    S.rol = 'cliente';
    if (data.session) { await this.cargarSesion(data.session); localStorage.setItem(claveRol(), S.rol); }
    return !!data.session;   // false: Supabase pide confirmar el correo antes de entrar
  },
  // Con el enlace del correo (o el que le pasó el administrador) la persona elige su clave. Si es un prestador
  // aprobado (el enlace de aprobación llega aquí), queda dentro como prestador; si no, como cliente.
  async crearClave(clave) {
    await this.q(this.sb.auth.updateUser({ password: clave }));
    ENLACE_CLAVE = false;
    if (PORTAL === 'cliente' && SESION.accesoPrestador) {
      fijarEntrada('prestador');
      S.rol = 'prestador';
      const { data } = await this.sb.auth.getSession();
      await this.cargarSesion(data.session);
      localStorage.setItem(claveRol(), S.rol);
    }
  },
  // Manda un enlace para cambiar la clave. Llega con el correo de Supabase Auth (ver README: correo propio).
  olvideClave(correo) {
    return this.q(this.sb.auth.resetPasswordForEmail(correo, { redirectTo: location.origin + location.pathname }));
  },
  async salir() {
    await this.q(this.sb.auth.signOut());
    localStorage.removeItem(claveRol());
    await this.cargarSesion(null);
  },
};

// Dirección de la página, sin la parte después de # (en GitHub Pages: .../walvo-prototipo/). Ahí llega el enlace
// para crear la clave y ahí entra el prestador.
const urlDelSitio = () => location.origin + location.pathname;

/* ---------- elección del modo ---------- */
const configurado = () => {
  const c = window.WALVO_CONFIG;
  return !!(c && c.supabaseUrl && c.supabaseAnonKey && !/TU-PROYECTO|TU_CLAVE/.test(c.supabaseUrl + c.supabaseAnonKey));
};
const Datos = (configurado() && window.supabase?.createClient) ? Nube : Local;
