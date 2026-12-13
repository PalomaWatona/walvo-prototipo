// Capa de datos del prototipo de Walvo.
// - Con js/config.js (URL y clave pública de Supabase) lee y escribe en Supabase, con login de Supabase Auth.
// - Sin configuración, funciona como antes: datos ficticios guardados solo en el navegador (localStorage).
// La interfaz (app.js) usa siempre los mismos arreglos: CATEGORIAS, COMUNAS, PRESTADORES, SERVICIOS y el estado S.

const STORE = 'walvo-prototipo-v1';
const AVISO_CONTACTO = 'Por tu seguridad, no se comparten datos de contacto antes del primer servicio. Los pagos fuera de Walvo no tienen garantía.';

// Dos entradas al mismo sitio:
// - index.html es el link principal, solo para clientes. Ahí se postula como prestador con un formulario.
// - prestadores.html (window.WALVO_PORTAL = 'prestador') es el acceso de prestadores. Solo entra una cuenta que un
//   administrador aprobó (o un técnico de una empresa aprobada). Cada entrada guarda su propia sesión.
const PORTAL = window.WALVO_PORTAL === 'prestador' ? 'prestador' : 'cliente';
// Al abrir el enlace para crear o recuperar la clave, Supabase pone "type=recovery" en la dirección.
// Se lee antes de que supabase-js la limpie, para mostrar la pantalla de "Crea tu clave".
let ENLACE_CLAVE = /[#&?]type=(recovery|invite)\b/.test(location.href);
// Cada entrada recuerda su propia vista.
const CLAVE_ROL = PORTAL === 'prestador' ? 'walvo-rol-prestador' : 'walvo-rol';
// En SESION, con Supabase: perfil es la entrada que se abrió ('cliente' o 'prestador') y accesoPrestador dice si la
// cuenta es de un prestador aprobado por Walvo (o de uno de sus técnicos).

// Quién está usando el prototipo y qué vistas puede abrir.
// perfil: con Supabase, cómo entró la persona: 'cliente' (contratar) o 'prestador' (ofrecer).
// Es el mismo correo para los dos; se elige al iniciar sesión. null en modo local.
// prestadorId: el prestador que administra (independiente o empresa). tecnicoDe: la empresa donde trabaja como técnico.
const SESION = { modo: 'local', usuario: null, perfil: null, esAdmin: false, prestadorId: null, tecnicoDe: null, documentos: [], roles: ['cliente'] };
let S = { rol: 'cliente', reservas: [], postulaciones: [], resenas: [], seq: 1006, serviciosNuevos: [], pausados: [] };

const COMUNA_ID = {};       // nombre → código CUT (solo con Supabase)
const COLOR_POR_NOMBRE = Object.fromEntries(PRESTADORES.map(p => [p.nombre, p.color]));
const SERVICIOS_BASE = SERVICIOS.map(s => ({ ...s }));   // catálogo de data.js, para reiniciar el modo local
const DOCUMENTOS = [['cedula', 'doc_cedula'], ['selfie', 'doc_selfie'], ['antecedentes', 'doc_antecedentes'], ['empresa', 'doc_empresa']];
const PALETA = ['#1F4FD8', '#C2410C', '#0F766E', '#7C3AED', '#15803D', '#DB2777', '#0369A1', '#B45309', '#4338CA'];
const ETIQUETA_DOC = { cedula: 'Cédula', selfie: 'Selfie', antecedentes: 'Antecedentes', empresa: 'RUT e inicio de actividades',
  rut: 'RUT de la empresa', inicio: 'Inicio de actividades' };

function partesSantiago(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}
const colorDe = (id, nombre) => COLOR_POR_NOMBRE[nombre]
  || PALETA[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETA.length];
const reemplazar = (arr, nuevos) => arr.splice(0, arr.length, ...nuevos);

/* ---------- modo local (navegador) ---------- */
function setEstado(r, estado, nota) {
  r.estado = estado;
  r.historial.push({ estado, fecha: new Date().toISOString(), ...(nota ? { nota } : {}) });
}
function estadoInicialLocal() {
  return { rol: 'cliente', reservas: reservasSeed(), postulaciones: postulacionesSeed(), resenas: RESENAS_SEED.slice(), seq: 1006,
    serviciosNuevos: [], pausados: [] };
}
// Catálogo local: el de data.js más los servicios que se agregaron en el prototipo, con los pausados marcados.
function armarCatalogoLocal() {
  S.serviciosNuevos ??= []; S.pausados ??= [];
  reemplazar(SERVICIOS, [...SERVICIOS_BASE, ...S.serviciosNuevos].map(x => ({ ...x, activo: !S.pausados.includes(x.id) })));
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

const Local = {
  async iniciar() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE));
      S = s && Array.isArray(s.reservas) ? s : estadoInicialLocal();
    } catch (e) { S = estadoInicialLocal(); }
    Object.assign(SESION, { modo: 'local', usuario: { id: CLIENTE_ACTUAL.id, nombre: CLIENTE_ACTUAL.nombre }, esAdmin: true,
      prestadorId: PRESTADOR_ACTUAL, accesoPrestador: true, roles: ['cliente', 'prestador', 'admin'] });
    if (PORTAL === 'prestador' && S.rol === 'cliente') S.rol = 'prestador';
    for (const p of PRESTADORES) {
      p.ratingBase ??= p.rating; p.resenasBase ??= p.resenas;
      p.estado = 'aprobado';
      p.nTecnicos = p.tecnicos?.length || 0;
      p.equipo = (p.tecnicos || [p.nombre]).map(n => ({ id: n, nombre: n }));
    }
    for (const r of S.reservas) r.numero ??= r.id;
    armarCatalogoLocal();
    recalcularLocal();
  },
  async recargar() { recalcularLocal(); guardar(); },
  async reiniciar() {
    const rol = S.rol; S = estadoInicialLocal(); S.rol = rol;
    for (const r of S.reservas) r.numero = r.id;
    armarCatalogoLocal();
    await this.recargar();
  },
  async crearServicio(d) {
    S.serviciosNuevos.push({ id: 's-' + (S.seq++), prestadorId: SESION.prestadorId, cat: d.cat, nombre: d.nombre, precio: d.precio,
      unidad: d.unidad, duracionMin: d.duracionMin, incluye: d.incluye });
    armarCatalogoLocal();
  },
  async cambiarServicio(id, activo) {
    S.pausados = activo ? S.pausados.filter(x => x !== id) : [...new Set([...S.pausados, id])];
    armarCatalogoLocal();
  },

  async contratar({ servicioId, comuna, direccion, fecha, hora, nota, metodo }) {
    const s = SERVICIOS.find(x => x.id === servicioId);
    const id = 'R-' + (S.seq++);
    const r = {
      id, numero: id, clienteId: SESION.usuario.id, clienteNombre: SESION.usuario.nombre, servicioId, prestadorId: s.prestadorId,
      tecnico: null, comuna, direccion, fecha, hora, nota, monto: s.precio, metodo, estado: 'Pagado',
      codigo: String(Math.floor(1000 + Math.random() * 9000)), calificado: false, historial: [], mensajes: [],
    };
    setEstado(r, 'Pagado', `Pago de ${clp.format(s.precio)} guardado en custodia.`);
    S.reservas.push(r);
    return id;
  },
  async aceptar(r, tecnico) { r.tecnico = tecnico; setEstado(r, 'Aceptado', `Técnico asignado: ${tecnico}.`); },
  async rechazar(r) { setEstado(r, 'Rechazado', 'Se devolvió el pago completo al cliente.'); },
  async cancelar(r) { setEstado(r, 'Cancelado', 'Se devolvió el pago completo al cliente.'); },
  async llegada(r) { setEstado(r, 'En curso'); },
  async confirmarCodigo(r, codigo) { if (codigo !== r.codigo) return false; confirmarLocal(r); return true; },
  async reclamar(r, texto) {
    r.reclamo = { texto, fecha: new Date().toISOString() };
    setEstado(r, 'En disputa', 'Reclamo de garantía del cliente.');
  },
  async resolver(r, res) {
    const d = REGLAS.desglose(r.monto);
    if (res === 'repetir') {
      r.resolucion = 'El mismo prestador repite el servicio sin cobrar mano de obra.';
      setEstado(r, 'Garantía vigente', r.resolucion);
    } else if (res === 'parcial') {
      r.resolucion = `Se devolvió la garantía retenida (${clp.format(d.retencion)}) al cliente.`;
      r.reembolso = d.retencion;
      setEstado(r, 'Cerrado', r.resolucion);
    } else {
      r.resolucion = 'Se devolvió todo al cliente y se descuenta al prestador.';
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
  async calificar(r, puntaje, comentario) {
    r.calificado = true;
    S.resenas.push({ prestadorId: r.prestadorId, autor: 'Camila R.', puntaje, comentario, fecha: new Date().toISOString(), nueva: true });
  },
  async enviarPostulacion(f, d) {
    const fd = new FormData(f);
    const docs = [['doc_cedula', 'Cédula'], ['doc_selfie', 'Selfie'], ['doc_antecedentes', 'Antecedentes'], ['doc_empresa', 'RUT e inicio de actividades']]
      .filter(([k]) => fd.get(k) && fd.get(k).name).map(([, t]) => ({ nombre: t }));
    S.postulaciones.push({
      id: 'PO-' + (S.seq++), tipo: d.tipo, nombre: d.nombre, rut: d.rut, contacto: d.contacto, correo: d.correo, telefono: d.telefono,
      categorias: fd.getAll('categorias'), comunas: fd.getAll('comunas'),
      descripcion: d.descripcion, documentos: docs, fecha: new Date().toISOString(), estado: 'Pendiente',
    });
    return { avisoEnviado: false, documentosFallidos: [] };
  },
  async verificar(id, ok) {
    const p = S.postulaciones.find(x => x.id === id);
    p.estado = ok ? 'Aprobado' : 'Rechazado';
    return p.nombre;
  },
  // Solicitudes sin respuesta en 24 horas y garantías cumplidas (en Supabase lo hace procesar_vencimientos()).
  async vencimientos() {
    let vencidas = 0, cerradas = 0;
    const ahora = Date.now();
    for (const r of S.reservas) {
      if (r.estado === 'Pagado' && ahora - new Date(r.historial[0].fecha).getTime() > REGLAS.HORAS_PARA_ACEPTAR * 3600e3) {
        setEstado(r, 'Vencido', 'Nadie aceptó en 24 horas: se devolvió el pago completo al cliente.'); vencidas++;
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
    if (accion === 'sim-vencer') { setEstado(r, 'Vencido', 'Nadie aceptó en 24 horas: se devolvió el pago completo al cliente.'); return 'Pasaron 24 horas sin respuesta. Te devolvimos el pago completo.'; }
    if (accion === 'sim-iniciar') { setEstado(r, 'En curso'); return 'El prestador llegó'; }
    if (accion === 'sim-codigo') { confirmarLocal(r); return 'Servicio confirmado. Se liberó el pago al prestador.'; }
    if (accion === 'sim-fin') { setEstado(r, 'Cerrado', 'Sin reclamos: la garantía retenida se pagó al prestador.'); return 'Terminó la garantía sin reclamos'; }
  },
};

/* ---------- modo Supabase ---------- */
const uno = x => Array.isArray(x) ? (x[0] ?? null) : (x ?? null);
const porN = (a, b) => a.n - b.n;

const Nube = {
  sb: null,
  nombres: {},

  async iniciar() {
    const { supabaseUrl, supabaseAnonKey } = window.WALVO_CONFIG;
    // El acceso de prestadores guarda su sesión aparte: entrar como cliente en el link principal no abre el panel de prestador.
    this.sb = window.supabase.createClient(supabaseUrl, supabaseAnonKey,
      PORTAL === 'prestador' ? { auth: { storageKey: 'walvo-prestadores-auth' } } : {});
    SESION.modo = 'supabase';
    S.rol = localStorage.getItem(CLAVE_ROL);   // sin rol guardado, la vista de la entrada que se abrió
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

  // En el link principal todos entran como clientes. En el acceso de prestadores solo ven su panel las cuentas
  // aprobadas por Walvo. El administrador suma su panel en el link principal.
  async cargarSesion(session) {
    Object.assign(SESION, { usuario: null, perfil: PORTAL, esAdmin: false, prestadorId: null, tecnicoDe: null, accesoPrestador: false,
      documentos: [], roles: [PORTAL] });
    if (session) {
      const yo = await this.q(this.sb.from('usuarios').select('id, nombre, correo, es_admin').eq('id', session.user.id).maybeSingle());
      SESION.usuario = yo ? { id: yo.id, nombre: yo.nombre, correo: yo.correo } : { id: session.user.id, nombre: session.user.email };
      SESION.esAdmin = !!yo?.es_admin;
      // Se lee siempre: como cliente sirve para no ofrecerle contratar sus propios servicios.
      const mios = await this.rpc('mis_prestadores');
      SESION.prestadorId = (mios || [])[0] ?? null;
      if (!SESION.prestadorId && PORTAL === 'prestador') {
        const trabajo = await this.q(this.sb.from('empresa_miembros').select('empresa_id')
          .eq('usuario_id', SESION.usuario.id).eq('rol', 'tecnico').eq('activo', true).limit(1));
        SESION.tecnicoDe = trabajo[0]?.empresa_id ?? null;
      }
      // Al acceso de prestadores solo entra un prestador que Walvo aprobó (o que está suspendido, para que vea su estado).
      let aprobado = false;
      if (SESION.prestadorId && PORTAL === 'prestador') {
        const yoPrestador = await this.q(this.sb.from('prestadores').select('estado_verificacion').eq('id', SESION.prestadorId).maybeSingle());
        aprobado = ['aprobado', 'suspendido'].includes(yoPrestador?.estado_verificacion);
      }
      SESION.accesoPrestador = aprobado || !!SESION.tecnicoDe;
      SESION.roles = PORTAL === 'cliente' && SESION.esAdmin ? ['admin', 'cliente'] : [PORTAL];
    }
    if (!SESION.roles.includes(S.rol)) S.rol = SESION.roles[0];
  },

  async recargar() {
    const sb = this.sb;
    const [cats, coms, prest, serv, res] = await Promise.all([
      this.q(sb.from('categorias').select('id, nombre, slug, descripcion').eq('activa', true).order('id')),
      this.q(sb.from('comunas').select('id, nombre').order('id')),
      this.q(sb.from('prestadores_publicos').select('*')),
      this.q(sb.from('servicios').select('id, prestador_id, categoria_id, nombre, incluye, precio_clp, unidad, duracion_min, activo')),
      this.q(sb.from('resenas_publicas').select('*').order('creado_en', { ascending: false })),
    ]);
    const slugDe = Object.fromEntries(cats.map(c => [c.id, c.slug]));
    const comunaDe = Object.fromEntries(coms.map(c => [c.id, c.nombre]));
    reemplazar(CATEGORIAS, cats.map(c => ({ id: c.slug, dbId: c.id, nombre: c.nombre, desc: c.descripcion || '' })));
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
      duracionMin: s.duracion_min, incluye: (s.incluye || '').split('\n').filter(Boolean), activo: s.activo,
    })));
    S.resenas = res.map(r => ({ prestadorId: r.prestador_id, autor: r.autor, puntaje: r.puntaje, comentario: r.comentario, fecha: r.creado_en }));
    S.reservas = []; S.postulaciones = [];
    if (!SESION.usuario) return;

    const [sols, nombres, equipo, docs] = await Promise.all([
      this.q(sb.from('solicitudes').select(`id, numero, cliente_id, servicio_id, prestador_id, tecnico_id, comuna_id, direccion,
        indicaciones, inicio_programado, estado, precio_clp, acepta_antes_de, creado_en,
        pagos (medio, estado, comision_clp, retencion_clp),
        garantias (vence_en, estado, resolucion, monto_retenido),
        solicitud_eventos (n, a_estado, nota, creado_en),
        mensajes (n, emisor_id, texto, contiene_contacto, creado_en),
        reportes (tipo, motivo, resolucion, creado_en),
        resenas (solicitud_id),
        codigos_confirmacion (codigo)`).order('creado_en', { ascending: false })),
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
    if (SESION.esAdmin) {
      // Postulaciones que llegaron por el formulario (las nuevas) y prestadores que postularon antes desde su cuenta.
      const forms = await this.q(sb.from('postulaciones').select('*').order('creado_en', { ascending: false }).limit(100));
      const archivos = await Promise.all(forms.map(p => p.estado === 'pendiente'
        ? sb.storage.from('postulaciones').list(p.id).then(r => r.data || [], () => []) : []));
      S.postulaciones = [
        ...forms.map((p, i) => ({
          id: p.id, origen: 'formulario', tipo: p.tipo, nombre: p.nombre, rut: p.rut, contacto: p.contacto, correo: p.correo,
          telefono: p.telefono, categorias: p.categorias.map(id => slugDe[id]).filter(Boolean),
          comunas: p.comunas.map(id => comunaDe[id]).filter(Boolean), descripcion: p.descripcion || '',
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

  aReserva(s, comunaDe) {
    const pago = uno(s.pagos), gar = uno(s.garantias);
    const reclamo = (s.reportes || []).filter(x => x.tipo === 'reclamo_garantia').sort((a, b) => b.creado_en.localeCompare(a.creado_en))[0];
    const { fecha, hora } = partesSantiago(s.inicio_programado);
    return {
      id: s.id, numero: 'R-' + s.numero, clienteId: s.cliente_id, clienteNombre: this.nombres[s.cliente_id] || 'Cliente',
      servicioId: s.servicio_id, prestadorId: s.prestador_id, tecnicoId: s.tecnico_id, tecnico: s.tecnico_id ? (this.nombres[s.tecnico_id] || 'Técnico asignado') : null,
      comuna: comunaDe[s.comuna_id] || '', direccion: s.direccion, nota: s.indicaciones, fecha, hora, inicio: s.inicio_programado,
      monto: s.precio_clp, metodo: pago?.medio || 'Pago simulado', comision: pago?.comision_clp, retencion: pago?.retencion_clp,
      estado: REGLAS.ESTADOS[s.estado], codigo: uno(s.codigos_confirmacion)?.codigo || null, calificado: !!uno(s.resenas),
      garantiaVence: gar ? partesSantiago(gar.vence_en).fecha : null,
      historial: (s.solicitud_eventos || []).sort(porN).map(e => ({ estado: REGLAS.ESTADOS[e.a_estado], fecha: e.creado_en, ...(e.nota ? { nota: e.nota } : {}) })),
      mensajes: (s.mensajes || []).sort(porN).flatMap(m => [
        { autor: m.emisor_id === s.cliente_id ? 'cliente' : 'prestador', texto: m.texto, fecha: m.creado_en, marcado: m.contiene_contacto },
        ...(m.contiene_contacto ? [{ autor: 'sistema', texto: AVISO_CONTACTO, fecha: m.creado_en }] : []),
      ]),
      reclamo: reclamo ? { texto: reclamo.motivo, fecha: reclamo.creado_en } : null,
      resolucion: reclamo?.resolucion || gar?.resolucion || null,
      reembolso: gar?.estado === 'ejecutada' && s.estado === 'cerrado' ? gar.monto_retenido : null,
    };
  },

  async contratar({ servicioId, comuna, direccion, fecha, hora, nota, metodo }) {
    return this.rpc('contratar', { p_servicio: servicioId, p_comuna: COMUNA_ID[comuna], p_direccion: direccion, p_fecha: fecha,
      p_hora: hora, p_indicaciones: nota || null, p_medio: metodo });
  },
  aceptar(r, tecnicoId) { return this.rpc('aceptar_solicitud', { p_id: r.id, p_tecnico: tecnicoId || null }); },
  rechazar(r) { return this.rpc('rechazar_solicitud', { p_id: r.id }); },
  cancelar(r) { return this.rpc('cancelar_solicitud', { p_id: r.id }); },
  llegada(r) { return this.rpc('marcar_llegada', { p_id: r.id }); },
  confirmarCodigo(r, codigo) { return this.rpc('confirmar_codigo', { p_id: r.id, p_codigo: codigo }); },
  reclamar(r, texto) { return this.rpc('reclamar_garantia', { p_id: r.id, p_texto: texto }); },
  resolver(r, res) { return this.rpc('resolver_reclamo', { p_id: r.id, p_resultado: res }); },
  mensaje(r, texto) { return this.rpc('enviar_mensaje', { p_id: r.id, p_texto: texto }); },
  calificar(r, puntaje, comentario) {
    return this.q(this.sb.from('resenas').insert({ solicitud_id: r.id, autor_id: SESION.usuario.id, puntaje, comentario }));
  },
  // Formulario público para ofrecer servicios: no crea cuenta. La postulación queda pendiente, los documentos van al
  // bucket privado "postulaciones" y se le avisa por correo al administrador (Edge Function avisar-postulacion).
  async enviarPostulacion(f, d) {
    const fd = new FormData(f);
    const catId = Object.fromEntries(CATEGORIAS.map(c => [c.id, c.dbId]));
    const id = await this.rpc('enviar_postulacion', { p_tipo: d.tipo, p_nombre: d.nombre, p_rut: d.rut, p_contacto: d.contacto,
      p_correo: d.correo, p_telefono: d.telefono || null, p_descripcion: d.descripcion,
      p_categorias: fd.getAll('categorias').map(c => catId[c]), p_comunas: fd.getAll('comunas').map(c => COMUNA_ID[c]) });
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
      const { data, error } = await this.sb.functions.invoke('avisar-postulacion', { body: { id, sitio: location.href } });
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
  aprobarPostulacion(id) { return this.funcion('aprobar-postulacion', { id, portal: urlPortalPrestadores() }); },
  nuevoEnlace(id) { return this.funcion('aprobar-postulacion', { id, portal: urlPortalPrestadores(), nuevoEnlace: true }); },
  rechazarPostulacion(id, motivo) { return this.rpc('rechazar_postulacion', { p_id: id, p_motivo: motivo || null }); },
  // Mientras la postulación está pendiente, el prestador puede subir los documentos que le falten.
  async subirDocumento(prestadorId, tipo, archivo) {
    const ext = (archivo.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ruta = `${prestadorId}/${tipo}-${Date.now()}.${ext}`;
    await this.q(this.sb.storage.from('documentos').upload(ruta, archivo, { contentType: archivo.type || undefined }));
    await this.q(this.sb.from('documentos').insert({ prestador_id: prestadorId, tipo, archivo_path: ruta }));
  },
  // La base solo acepta servicios de un prestador aprobado, en las categorías que declaró al postular.
  crearServicio(d) {
    const catId = CATEGORIAS.find(c => c.id === d.cat)?.dbId;
    return this.q(this.sb.from('servicios').insert({ prestador_id: SESION.prestadorId, categoria_id: catId, nombre: d.nombre,
      incluye: d.incluye.join('\n') || null, precio_clp: d.precio, unidad: d.unidad, duracion_min: d.duracionMin }));
  },
  cambiarServicio(id, activo) { return this.q(this.sb.from('servicios').update({ activo }).eq('id', id)); },
  async verificar(id, ok) {
    await this.rpc('verificar_prestador', { p_id: id, p_aprobar: ok });
    return PRESTADORES.find(p => p.id === id)?.nombre || 'El prestador';
  },
  vencimientos() { return this.rpc('procesar_vencimientos'); },
  async enlaceDocumento(ruta, bucket = 'documentos') {
    const data = await this.q(this.sb.storage.from(bucket).createSignedUrl(ruta, 60));
    return data.signedUrl;
  },

  // Cada entrada tiene su propio inicio de sesión. En el acceso de prestadores, una cuenta sin aprobar no pasa.
  async entrar(correo, clave) {
    const data = await this.q(this.sb.auth.signInWithPassword({ email: correo, password: clave }));
    S.rol = PORTAL;
    await this.cargarSesion(data.session);
    if (PORTAL === 'prestador' && !SESION.accesoPrestador) {
      await this.salir();
      throw new Error('SIN_ACCESO_PRESTADOR');
    }
    localStorage.setItem(CLAVE_ROL, S.rol);
  },
  // Solo en el link principal: las cuentas nuevas son de cliente.
  async registrar(nombre, correo, clave) {
    const data = await this.q(this.sb.auth.signUp({ email: correo, password: clave,
      options: { data: { nombre }, emailRedirectTo: location.origin + location.pathname } }));
    S.rol = 'cliente';
    if (data.session) { await this.cargarSesion(data.session); localStorage.setItem(CLAVE_ROL, S.rol); }
    return !!data.session;   // false: Supabase pide confirmar el correo antes de entrar
  },
  // Con el enlace del correo (o el que le pasó el administrador) la persona elige su clave.
  async crearClave(clave) {
    await this.q(this.sb.auth.updateUser({ password: clave }));
    ENLACE_CLAVE = false;
  },
  // Manda un enlace para cambiar la clave. Llega con el correo de Supabase Auth (ver README: correo propio).
  olvideClave(correo) {
    return this.q(this.sb.auth.resetPasswordForEmail(correo, { redirectTo: location.origin + location.pathname }));
  },
  async salir() {
    await this.q(this.sb.auth.signOut());
    localStorage.removeItem(CLAVE_ROL);
    await this.cargarSesion(null);
  },
};

// Dirección del acceso de prestadores, junto al link principal (en GitHub Pages: .../walvo-prototipo/prestadores.html).
const urlPortalPrestadores = () => new URL('prestadores.html', location.href).href;

/* ---------- elección del modo ---------- */
const configurado = () => {
  const c = window.WALVO_CONFIG;
  return !!(c && c.supabaseUrl && c.supabaseAnonKey && !/TU-PROYECTO|TU_CLAVE/.test(c.supabaseUrl + c.supabaseAnonKey));
};
const Datos = (configurado() && window.supabase?.createClient) ? Nube : Local;
