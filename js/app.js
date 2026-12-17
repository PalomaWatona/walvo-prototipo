// Walvo · prototipo web (HTML, CSS y JavaScript, sin paso de compilación).
// Los datos vienen de js/datos.js: Supabase si hay configuración, o el navegador (localStorage) si no.

const { COMISION, RETENCION, DIAS_GARANTIA, HORAS_PARA_ACEPTAR, DETALLE_SERVICIO, faltaEnPostulacion } = REGLAS;
const FLUJO = ['Pagado', 'Aceptado', 'En curso', 'Confirmado', 'Garantía vigente', 'Cerrado'];

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const fmt = n => clp.format(Math.round(n));
const dec = n => n.toFixed(1).replace('.', ',');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fFecha = iso => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fMomento = iso => { const d = new Date(iso); return `${fFecha(d.toISOString())}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
// Hasta qué hora puede aceptar el prestador, en hora de Chile ("14:35", o "14:35 del 15/12" si es otro día).
const fHoraPlazo = r => { const pl = partesSantiago(new Date(plazoParaAceptar(r)).toISOString()), hoy = hoySantiago();
  return pl.fecha === hoy ? pl.hora : `${pl.hora} del ${fFecha(pl.fecha).slice(0, 5)}`; };
const iniciales = n => n.replace(/(SpA|Ltda\.?|Dra?\.)/g, '').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const estrellas = r => '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r));

const buscarPrestador = id => PRESTADORES.find(p => p.id === id);
const buscarServicio = id => SERVICIOS.find(s => s.id === id);
// Motivo (de la lista cerrada) y relato del reclamo de garantía, listos para mostrar.
const textoReclamo = r => {
  const motivo = REGLAS.textoMotivo(r.reclamo?.motivo);
  return `${motivo ? `<strong>Motivo:</strong> ${esc(motivo)}<br>` : ''}“${esc(r.reclamo?.texto || '')}”`;
};
const prestador = id => buscarPrestador(id) || { id, nombre: 'Prestador no disponible', tipo: 'independiente', rut: '—', rating: 0,
  resenas: 0, desde: '', comunas: [], color: '#64748B', bio: '', equipo: [], tecnicos: [], nTecnicos: 0, estado: 'suspendido' };
const servicio = id => buscarServicio(id) || { id, prestadorId: null, cat: CATEGORIAS[0]?.id, nombre: 'Servicio no disponible',
  precio: 0, unidad: 'servicio', duracionMin: null, incluye: [] };
const categoria = id => CATEGORIAS.find(c => c.id === id) || { id: 'aseo', nombre: 'Servicio', desc: '' };
// Catálogo público: servicios activos de prestadores verificados.
const catalogo = () => SERVICIOS.filter(s => s.activo !== false && (buscarPrestador(s.prestadorId)?.estado ?? 'aprobado') === 'aprobado');
const desgloseDe = r => REGLAS.desglose(r.monto, r.comision, r.retencion);
const unidadTexto = s => REGLAS.UNIDADES[s.unidad] || s.unidad;
const duracionTexto = min => !min ? 'Variable' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
const numeroPedido = r => parseInt(String(r.numero).replace(/\D/g, ''), 10) || 0;
const inicioDe = r => r.inicio ? new Date(r.inicio) : new Date(`${r.fecha}T${r.hora}:00`);
const horasHasta = r => (inicioDe(r).getTime() - Date.now()) / 3600e3;
const enNube = () => SESION.modo === 'supabase';

// Datos de la cuenta bancaria de Walvo para recargar el saldo por transferencia.
// Faltan los reales: reemplaza cada texto entre corchetes antes de recibir dinero de verdad.
const CUENTA_WALVO = [
  ['Banco', '[Banco]'], ['Tipo de cuenta', '[Tipo de cuenta]'], ['Número de cuenta', '[Número de cuenta]'],
  ['Titular', '[Razón social de Walvo]'], ['RUT', '[RUT de Walvo]'], ['Correo para el comprobante', '[Correo de Walvo]'],
];
const ESTADO_RECARGA = { pendiente: ['warn', 'Por confirmar'], aprobada: ['ok', 'Aprobada'], rechazada: ['bad', 'Rechazada'], anulada: ['', 'Anulada'] };
const TIPO_MOVIMIENTO = { recarga: 'Recarga', pago_servicio: 'Pago de un servicio', devolucion: 'Devolución', abono_garantia: 'Garantía Walvo',
  bono_referido: 'Bono por invitar', bono_bienvenida: 'Bono de bienvenida' };

/* ---------- íconos (trazos propios, 24 × 24) ---------- */
const ICO = {
  aseo: '<path d="M9 8.5h6v2.5l2 3V21H7v-7l2-3z"/><path d="M9 8.5V5h5l3 2"/><path d="M19.5 4h.01M21 6.5h.01M19.5 9h.01"/>',
  mascotas: '<circle cx="6.5" cy="10" r="1.7"/><circle cx="10" cy="6.3" r="1.7"/><circle cx="14.5" cy="6.3" r="1.7"/><circle cx="18" cy="10" r="1.7"/><path d="M8 17.2c0-3 2-5.2 4.3-5.2s4.3 2.2 4.3 5.2c0 1.9-1.3 2.8-2.7 2.8-1 0-1.1-.6-1.6-.6s-.6.6-1.6.6C9.3 20 8 19.1 8 17.2z"/>',
  belleza: '<circle cx="6.5" cy="7" r="2.7"/><circle cx="6.5" cy="17" r="2.7"/><path d="M8.8 8.6L20 18.5M8.8 15.4L20 5.5"/>',
  auto: '<path d="M3.5 16.5v-4l2.2-5h12.6l2.2 5v4z"/><path d="M3.5 12.5h17"/><circle cx="7.5" cy="16.5" r="1.9"/><circle cx="16.5" cy="16.5" r="1.9"/>',
  eventos: '<path d="M4.5 9h12v4.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.3a2.4 2.4 0 0 1 0 4.8h-1.6"/><path d="M8.5 3.5v3M12.5 3.5v3"/>',
  reparaciones: '<path d="M15.5 3.8a4.6 4.6 0 0 0-4.6 6.3l-6.4 6.4a2 2 0 0 0 2.8 2.8l6.4-6.4a4.6 4.6 0 0 0 6.3-4.6l-2.9 2.1-2.6-.7-.7-2.6z"/>',
  armado: '<path d="M4.5 3.5h15v17h-15z"/><path d="M4.5 9.5h15M4.5 15h15"/><path d="M10.5 6.5h3M10.5 12.2h3M10.5 17.8h3"/>',
  fletes: '<path d="M2.5 6.5h11v10h-11z"/><path d="M13.5 9.5h4l3 3.5v3.5h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
  veterinaria: '<path d="M5 3.5H4v5a4.5 4.5 0 0 0 9 0v-5h-1"/><path d="M8.5 13v2.5a4.5 4.5 0 0 0 9 0V13"/><circle cx="17.5" cy="10.5" r="2.4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  shield: '<path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/><path d="M8.8 12l2.2 2.2 4.2-4.4"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/>',
  cal: '<rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  user: '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5"/>',
  team: '<circle cx="9" cy="8.5" r="3.3"/><path d="M2.8 19.5c1-3.3 3.4-4.8 6.2-4.8s5.2 1.5 6.2 4.8"/><path d="M15.5 5.6a3.3 3.3 0 0 1 0 6.2M17.5 14.9c1.8.5 3 1.9 3.7 4.6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  inbox: '<path d="M4 13.5l2.5-8h11l2.5 8v5.5H4z"/><path d="M4 13.5h5l1 2.5h4l1-2.5h5"/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  chat: '<path d="M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  saldo: '<rect x="3.5" y="6.5" width="17" height="12.5" rx="2"/><path d="M3.5 10.5h17"/><path d="M15 15h2.5"/><path d="M6.5 6.5l8-3 1.5 3"/>',
};
const ico = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[n]}</svg>`;
const tinte = cat => `style="--tint:var(--t-${cat})"`;

/* ---------- piezas comunes ---------- */
function toast(texto, malo = false) {
  const t = $('#toast');
  t.textContent = texto;
  t.className = 'show' + (malo ? ' bad' : '');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.className = ''), 3200);
}
const ir = hash => { if (location.hash === hash) render(); else location.hash = hash; };

const BADGE_ESTADO = {
  'Pagado': 'info', 'Aceptado': 'info', 'En curso': 'warn', 'Confirmado': 'ok', 'Garantía vigente': 'ok',
  'Cerrado': '', 'Rechazado': 'bad', 'Vencido': 'bad', 'Cancelado': 'bad', 'Reembolsado': 'bad', 'En disputa': 'bad',
};
const badgeEstado = e => `<span class="badge ${BADGE_ESTADO[e] ?? ''}">${esc(e)}</span>`;
// Servicio de urgencia: se contrata desde 30 minutos antes y el prestador tiene 15 minutos para aceptar
// (el plazo de cualquier solicitud termina 30 minutos antes del servicio).
const U = REGLAS.URGENCIA;
const badgeUrgencia = s => s.urgencia ? `<span class="badge warn">${ico('bolt')} Urgencias</span>` : '';
const textoUrgencia = `Atiende urgencias: puedes pedirlo desde ${U.anticipacionMin} minutos antes. Si es para las próximas ${U.ventanaHoras} horas, el prestador tiene ${U.minutosParaAceptar} minutos para aceptar o te devolvemos todo a tu saldo.`;

function avatar(p, lg = false) {
  return `<span class="avatar${lg ? ' lg' : ''}" style="background:${p.color}" aria-hidden="true">${esc(iniciales(p.nombre))}</span>`;
}
function selloPrestador(p) {
  return `<span class="badge ver">${ico('shield')} Verificado</span><span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>`;
}
const notaRating = p => p.resenas
  ? `<span class="rating"><span class="star">★</span> ${dec(p.rating)} <span>(${p.resenas} reseña${p.resenas === 1 ? '' : 's'})</span></span>`
  : '<span class="rating"><span>Nuevo en Walvo</span></span>';

// Con «panel», la tarjeta es de la vista del prestador: al tocarla se elige el servicio para editarlo, en vez de abrir la ficha.
// (Se revisa que sea un objeto porque .map(tarjetaServicio) pasa el índice como segundo argumento.)
function tarjetaServicio(s, panel) {
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  const enPanel = !!panel && typeof panel === 'object';
  const abrir = enPanel
    ? `<a class="card svc${panel.elegido ? ' elegido' : ''}" href="#/panel/servicios" data-action="elegir-servicio" data-servicio="${esc(s.id)}" aria-pressed="${!!panel.elegido}" title="Editar este servicio">`
    : `<a class="card svc" href="#/servicio/${s.id}">`;
  return `${abrir}
    <span class="svc-cat" ${tinte(c.id)}>${ico(c.id)} ${esc(c.nombre)}</span>
    <span class="svc-body">
      <span class="title">${esc(s.nombre)}</span>
      <span class="svc-price"><span class="price">${fmt(s.precio)}</span><span class="muted small">${esc(unidadTexto(s))}</span></span>
      <span class="tags">${badgeUrgencia(s)}${selloPrestador(p)}<span class="badge">${ico('clock')} ${esc(duracionTexto(s.duracionMin))}</span></span>
    </span>
    <span class="svc-foot"><span class="prov">${avatar(p)}<span><span class="prov-name">${esc(p.nombre)}</span>${notaRating(p)}</span></span></span>
  </a>`;
}
const vacio = (icono, texto, extra = '') => `<div class="card empty">${ico(icono)}<p>${texto}</p>${extra}</div>`;

// Quien entra como cliente y quien entra como profesional ven pantallas distintas.
// Un profesional pasa por la postulación y solo ve su panel completo cuando Walvo lo aprueba.
const miPrestadorId = () => SESION.prestadorId || SESION.tecnicoDe;
function etapaPrestador() {
  if (SESION.prestadorId) return buscarPrestador(SESION.prestadorId)?.estado || 'pendiente';   // pendiente, aprobado, rechazado, suspendido
  if (SESION.tecnicoDe) return 'tecnico';
  return 'sin-perfil';
}
const TABS_PRESTADOR = {
  aprobado: [['solicitudes', 'Solicitudes'], ['cobros', 'Cobros'], ['equipo', 'Equipo'], ['servicios', 'Mis servicios'], ['ubicacion', 'Punto de partida']],
  tecnico: [['solicitudes', 'Mis trabajos']],
  otro: [['postulacion', 'Mi postulación']],
};
const tabsPrestador = () => TABS_PRESTADOR[etapaPrestador()] || TABS_PRESTADOR.otro;
function navDe(rol) {
  if (rol === 'prestador') return tabsPrestador().map(([t, n]) => ['#/panel/' + t, n]);
  if (rol === 'admin') return [['#/admin/resumen', 'Resumen'], ['#/admin/verificaciones', 'Verificaciones'], ['#/admin/disputas', 'Disputas'],
    ['#/admin/recargas', 'Recargas'], ['#/admin/chat', 'Chat marcado']];
  const base = [['#/', 'Inicio'], ['#/servicios', 'Servicios']];
  return enNube() && !SESION.usuario ? [...base, ['#/ofrecer', 'Para profesionales']] : [...base, ['#/mis-servicios', 'Mis servicios'], ['#/saldo', 'Mi saldo']];
}
const inicioRol = rol => rol === 'admin' ? '#/admin/resumen' : rol === 'prestador' ? '#/panel/' + tabsPrestador()[0][0] : '#/';

function pintarNav(ruta) {
  $('#nav').innerHTML = navDe(S.rol).map(([h, t]) => {
    const activo = h === '#/' ? ruta === '/' : ('#' + ruta).startsWith(h);
    return `<a href="${h}"${activo ? ' class="active" aria-current="page"' : ''}>${t}</a>`;
  }).join('');
  const nombreRol = { cliente: 'Cliente', admin: 'Administrador',
    prestador: !miPrestadorId() ? 'Profesional' : prestador(miPrestadorId()).tipo === 'independiente' ? 'Prestador' : 'Empresa prestadora' };
  $('#rol').innerHTML = SESION.roles.map(r => `<option value="${r}">${nombreRol[r]}</option>`).join('');
  $('#rol').value = S.rol;
  $('.role-switch').hidden = SESION.roles.length < 2;
}

// Cabecera: modo de datos y sesión de Supabase.
function pintarCuenta() {
  const nube = enNube();
  $('#modo-datos').textContent = nube
    ? 'Prototipo conectado a Supabase. Los servicios se pagan con el saldo en Walvo, y la recarga con Webpay usa el ambiente de prueba de Transbank mientras no tenga llaves reales.'
    : 'Prototipo de demostración con datos ficticios guardados en este navegador. No se hacen pagos reales.';
  $('[data-action="reiniciar"]').hidden = nube;
  $('#cuenta').innerHTML = !nube ? ''
    : SESION.usuario
      ? `<span class="cuenta-nombre" title="${esc(SESION.usuario.correo || '')}">${ico('user')} ${esc(SESION.usuario.nombre.split(' ')[0])} <span class="badge">${PORTAL === 'prestador' ? 'Prestador' : 'Cliente'}</span></span>
        <button class="btn sm" data-action="salir">Salir</button>`
      : '<button class="btn sm primary" data-action="entrar">Entrar</button>';
}
const pedirSesion = texto => `<div class="card empty">${ico('lock')}<p>${texto}</p><button class="btn primary" data-action="entrar">Entrar o crear cuenta</button></div>`;

/* ---------- vistas: cliente ---------- */
function vistaInicio() {
  const destacados = catalogo().sort((a, b) => prestador(b.prestadorId).rating - prestador(a.prestadorId).rating).slice(0, 6);
  return `
  <section class="hero">
    <div>
      <h1>Servicios para tu casa, tu mascota y tu auto, con precio fijo.</h1>
      <p class="lead">Eliges, pagas en la app y el dinero queda guardado. Quien te atiende recibe su pago solo cuando confirmas que el trabajo está listo.</p>
      <form class="search" data-form="buscar" role="search">
        <input name="q" placeholder="Qué necesitas, por ejemplo aseo o peluquería canina" aria-label="Qué necesitas">
        <select name="comuna" aria-label="Comuna"><option value="">Todas las comunas</option>${COMUNAS.map(c => `<option>${c}</option>`).join('')}</select>
        <button class="btn primary">Buscar</button>
      </form>
      <div class="hero-trust">
        <span>${ico('shield')} Identidad de cada prestador verificada</span>
        <span>${ico('lock')} Pago protegido hasta que confirmas</span>
        <span>${ico('check')} Garantía de ${DIAS_GARANTIA} días</span>
      </div>
    </div>
    <div class="ticket hero-ticket" aria-hidden="true">
      <div class="ticket-top">
        <span class="ticket-cat">${ico('aseo')} Hogar y limpieza</span>
        <span class="ticket-title">Aseo residencial, bloque de 4 horas</span>
        <span class="muted small">Brillo Hogar SpA</span>
        <div style="margin-top:14px">
          <div class="ticket-row"><span class="muted">Fecha</span><span>Sábado, 10:00</span></div>
          <div class="ticket-row"><span class="muted">Tu pago</span><span class="badge info">${ico('lock')} Guardado en custodia</span></div>
          <div class="ticket-row total"><span>Total</span><strong>${fmt(32000)}</strong></div>
        </div>
      </div>
      <div class="ticket-cut"></div>
      <div class="ticket-bottom ticket-code">
        <span><strong>Tu código</strong><br><span class="small muted">Se entrega al terminar</span></span>
        <span class="digits"><span>7</span><span>3</span><span>9</span><span>0</span></span>
      </div>
      <div class="stamp" style="top:-14px;right:-8px">Pagado al confirmar</div>
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2>Elige una categoría</h2><a href="#/servicios">Ver todos los servicios</a></div>
    <div class="cats">${CATEGORIAS.map(c => `<a class="cat" ${tinte(c.id)} href="#/servicios?cat=${c.id}"><span class="cat-ico">${ico(c.id)}</span><strong>${c.nombre}</strong><span class="muted">${c.desc}</span></a>`).join('')}</div>
  </section>

  <section class="section">
    <div class="section-head"><h2>Cómo funciona</h2></div>
    <ol class="steps">
      <li><span class="n">1</span><h3>Elige con el precio a la vista</h3><p>Ves cuánto pagarás y quién te atiende antes de contratar. Al contratar, ves también su RUT.</p></li>
      <li><span class="n">2</span><h3>Paga en la app</h3><p>Tu dinero queda en custodia. Si nadie acepta a tiempo, te lo devolvemos completo.</p></li>
      <li><span class="n">3</span><h3>Confirma con tu código</h3><p>Al terminar el trabajo entregas tu código de 4 dígitos y recién ahí se libera el pago.</p></li>
      <li><span class="n">4</span><h3>Quedas con garantía</h3><p>Durante ${DIAS_GARANTIA} días, si algo quedó mal, reclamas desde la app y se repite sin costo de mano de obra.</p></li>
    </ol>
  </section>

  <section class="section">
    <div class="section-head"><h2>Mejor evaluados por clientes</h2></div>
    <div class="grid cols-3">${destacados.map(tarjetaServicio).join('')}</div>
  </section>

  <section class="section cta-band">
    <div><h2>¿Tienes una empresa o trabajas por tu cuenta?</h2><p>Recibe clientes sin pagar por publicidad. Solo pagas una comisión cuando el servicio ya está pagado, y el dinero llega a tu cuenta sin que tengas que cobrar.</p></div>
    <a class="btn accent" href="#/ofrecer">Ofrecer mis servicios</a>
  </section>`;
}

function vistaServicios(q) {
  const orden = q.orden || 'rating';
  let lista = catalogo().filter(s => {
    const p = prestador(s.prestadorId);
    if (q.cat && s.cat !== q.cat) return false;
    if (q.urgencia && !s.urgencia) return false;
    if (q.comuna && !p.comunas.includes(q.comuna)) return false;
    if (q.q) {
      const texto = norm([s.nombre, s.incluye.join(' '), p.nombre, categoria(s.cat).nombre].join(' '));
      if (!norm(q.q).split(/\s+/).every(w => texto.includes(w))) return false;
    }
    return true;
  });
  lista.sort((a, b) => orden === 'precio-asc' ? a.precio - b.precio
    : orden === 'precio-desc' ? b.precio - a.precio
      : prestador(b.prestadorId).rating - prestador(a.prestadorId).rating);

  const enlace = cambios => '#/servicios?' + new URLSearchParams(Object.entries({ ...q, ...cambios }).filter(([, v]) => v)).toString();
  const cat = q.cat && categoria(q.cat);
  return `
  <div class="page-head">
    <h1>${cat ? esc(cat.nombre) : 'Todos los servicios'}</h1>
    <p class="muted">Todos tienen precio fijo y los presta alguien con identidad verificada.</p>
  </div>
  <div class="layout-side">
    <aside class="card filters">
      <form data-form="filtros">
        <h3>Buscar</h3>
        <input name="q" value="${esc(q.q || '')}" placeholder="Por ejemplo lavado o manicure" aria-label="Buscar servicio">
        <h3>Comuna</h3>
        <select name="comuna" aria-label="Comuna"><option value="">Todas</option>${COMUNAS.map(c => `<option${q.comuna === c ? ' selected' : ''}>${c}</option>`).join('')}</select>
        <h3>Ordenar por</h3>
        <select name="orden" aria-label="Ordenar">
          <option value="rating"${orden === 'rating' ? ' selected' : ''}>Mejor calificación</option>
          <option value="precio-asc"${orden === 'precio-asc' ? ' selected' : ''}>Menor precio</option>
          <option value="precio-desc"${orden === 'precio-desc' ? ' selected' : ''}>Mayor precio</option>
        </select>
        <label class="check" style="margin-top:14px"><input type="checkbox" name="urgencia" value="si"${q.urgencia ? ' checked' : ''}> Solo servicios de urgencia</label>
        <input type="hidden" name="cat" value="${esc(q.cat || '')}">
        <button class="btn primary block" style="margin-top:18px">Aplicar filtros</button>
      </form>
    </aside>
    <div>
      <div class="chips" style="margin-bottom:16px">
        <a class="chip${!q.cat ? ' active' : ''}" href="${enlace({ cat: '' })}">Todas</a>
        ${CATEGORIAS.map(c => `<a class="chip${q.cat === c.id ? ' active' : ''}" href="${enlace({ cat: c.id })}">${ico(c.id)} ${c.nombre}</a>`).join('')}
      </div>
      <p class="muted small">${lista.length} servicio${lista.length === 1 ? '' : 's'}${q.comuna ? ' en ' + esc(q.comuna) : ''}</p>
      ${lista.length ? `<div class="grid cols-3">${lista.map(tarjetaServicio).join('')}</div>`
      : vacio('search', 'No hay servicios con esos filtros. Prueba con otra comuna o categoría.', '<a class="btn" href="#/servicios">Quitar filtros</a>')}
    </div>
  </div>`;
}

function bloqueResenas(pid, max = 5) {
  const rs = S.resenas.filter(r => r.prestadorId === pid).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, max);
  if (!rs.length) return '<p class="muted">Todavía no tiene reseñas.</p>';
  return rs.map(r => `<div class="review"><div class="review-head"><span class="stars" aria-label="${r.puntaje} de 5">${estrellas(r.puntaje)}</span><strong>${esc(r.autor)}</strong><span class="muted small">${fFecha(r.fecha)}</span></div>${esc(r.comentario)}${fotosResena(r)}</div>`).join('');
}
// Fotos del trabajo terminado que subió el cliente: miniaturas que se abren en grande.
function fotosResena(r) {
  const fotos = (r.fotos || []).filter(u => /^(https:|data:image\/jpeg;base64,)/.test(u));
  if (!fotos.length) return '';
  return `<div class="review-fotos">${fotos.map((u, i) => `<button type="button" class="review-foto" data-action="ver-foto" data-src="${esc(u)}" data-autor="${esc(r.autor)}" aria-label="Ver foto ${i + 1} de ${fotos.length} del trabajo terminado"><img src="${esc(u)}" alt="" loading="lazy"></button>`).join('')}</div>`;
}

/* ---------- mapa: dónde se hace el servicio y cuánto cuesta llegar ---------- */
// Bloque del formulario con el mapa para marcar un punto (mapa.js lo activa después de pintar la vista).
function campoMapa(tipo, campoTexto, campoComuna = '', lat = '', lng = '') {
  if (!MAPA.disponible()) return `<p class="muted small">No se pudo cargar el mapa. Escribe la dirección completa, con número y referencias.</p>`;
  const cliente = tipo === 'elegir';
  return `<div class="field"><span class="field-label">${cliente ? 'Marca el lugar en el mapa' : 'Tu punto de partida en el mapa'}</span>
    ${MAPA.buscadorActivo() ? `<button type="button" class="btn sm" data-mapa-buscar style="margin-bottom:8px">${ico('search')} ${cliente ? 'Buscar la dirección en el mapa' : 'Buscar en el mapa'}</button>` : ''}
    <div class="mapa" data-mapa="${tipo}" data-texto="${campoTexto}"${campoComuna ? ` data-comuna="${campoComuna}"` : ''} role="application"
      aria-label="${cliente ? 'Mapa para marcar dónde se hará el servicio' : 'Mapa para marcar tu punto de partida'}"></div>
    <input type="hidden" name="latitud" value="${lat}"><input type="hidden" name="longitud" value="${lng}">
    <p class="muted small" data-mapa-estado style="margin:6px 0 0">${lat ? 'Punto marcado. Puedes arrastrarlo para ajustarlo.'
      : cliente ? 'Toca el mapa donde se hará el servicio, o escribe la dirección y búscala. Puedes arrastrar el marcador para ajustarlo.'
      : 'Toca el mapa en el lugar desde donde sales a atender, o escribe una dirección y búscala.'}</p>
    ${cliente ? '<p class="muted small" style="margin:4px 0 0">El punto exacto solo lo ven tú, quien te atiende y Walvo.</p>' : ''}</div>`;
}
const tieneMapa = r => REGLAS.coordenadasValidas(r?.lat, r?.lng);
const miPunto = () => (S.rol === 'prestador' && SESION.prestadorId ? Datos.puntoPartida() : null);
// Precio del litro de bencina 93 que se usa en una comuna: el del día de la CNE o, si no hay, el de respaldo.
function precioBencina(comuna) {
  const v = Datos.viaje();
  return v.precios[comuna] || { precio: v.respaldo.precio, alcance: 'respaldo', fecha: null, estaciones: null, desactualizado: true };
}
// Estimado del viaje desde el punto de partida del prestador hasta el lugar de la reserva, o null.
function viajeDe(r) {
  const base = miPunto();
  if (!base || !tieneMapa(r) || r.prestadorId !== SESION.prestadorId) return null;
  const v = Datos.viaje();
  return REGLAS.costoViaje(base, { lat: r.lat, lng: r.lng }, { rendimientoKmL: base.rendimientoKmL || v.rendimientoKmL,
    precioLitroClp: precioBencina(r.comuna).precio, factorVial: v.factorVial, recibe: desgloseDe(r).neto });
}
// De dónde sale el precio de la bencina del estimado, en una frase.
function textoPrecioBencina(comuna) {
  const p = precioBencina(comuna);
  if (p.alcance === 'respaldo') return `bencina 93 a ${fmt(p.precio)} el litro, un precio de referencia (${Datos.viaje().respaldo.fuente})`;
  const donde = p.alcance === 'comuna'
    ? `el promedio de ${p.estaciones === 1 ? 'la estación' : `${p.estaciones} estaciones`} de ${comuna}`
    : `el promedio del país, porque ${comuna} no tiene estaciones informadas`;
  return `bencina 93 a ${fmt(p.precio)} el litro, ${donde} en Bencina en Línea (CNE) del ${fFecha(p.fecha)}`
    + (p.desactualizado ? '. No se pudo actualizar hoy, así que es el último precio guardado' : '');
}
function bloqueUbicacion(r) {
  if (!tieneMapa(r)) return S.rol === 'cliente' ? '' : `<p class="muted small" style="margin-top:16px">Esta reserva se hizo sin marcar el lugar en el mapa.</p>`;
  const base = miPunto(), v = viajeDe(r);
  const verMapa = MAPA.disponible()
    ? `<div class="mapa sm" data-mapa="ver" data-lat="${r.lat}" data-lng="${r.lng}"${v ? ` data-base-lat="${base.lat}" data-base-lng="${base.lng}"` : ''}
        role="img" aria-label="Mapa con el lugar del servicio${v ? ' y tu punto de partida' : ''}"></div>` : '';
  const enlaces = S.rol === 'prestador'
    ? `<p class="small" style="margin:8px 0 0"><a href="${MAPA.enlaceRuta(r.lat, r.lng)}" target="_blank" rel="noopener">Cómo llegar en Google Maps</a> · <a href="${MAPA.enlaceOSM(r.lat, r.lng)}" target="_blank" rel="noopener">Ver en OpenStreetMap</a></p>` : '';
  let viaje = '';
  if (S.rol === 'prestador' && SESION.prestadorId === r.prestadorId) {
    viaje = v ? `<dl class="facts viaje" style="margin-top:14px">
        <div><dt>Distancia aproximada</dt><dd>${REGLAS.textoKm(v.kmIda)} por calle</dd></div>
        <div><dt>Ida y vuelta</dt><dd>${REGLAS.textoKm(v.kmIdaVuelta)}, ${String(v.litros).replace('.', ',')} litros</dd></div>
        <div><dt>Combustible aproximado</dt><dd>${fmt(v.costo)}${v.pctDeLoQueRecibe !== null ? ` <span class="muted small">(${v.pctDeLoQueRecibe} % de lo que recibes)</span>` : ''}</dd></div>
      </dl>
      <p class="muted small" style="margin:6px 0 0">Es solo una referencia: son ${REGLAS.textoKm(v.lineaRectaKm)} en línea recta, que por calle estimamos en ${String(v.factorVial).replace('.', ',')} veces más, con ${base.rendimientoKmL ? 'el rendimiento que indicaste' : 'un rendimiento estimado'} de ${String(v.rendimientoKmL).replace('.', ',')} km por litro y ${textoPrecioBencina(r.comuna)}. No incluye peajes, estacionamiento ni el tiempo de viaje. <a href="#/panel/ubicacion">${base.rendimientoKmL ? 'Cambiar el rendimiento' : 'Poner el rendimiento de tu vehículo'}</a></p>`
      : `<div class="note" style="margin-top:14px">Marca tu <a href="#/panel/ubicacion">punto de partida</a> para ver aquí a qué distancia queda y cuánto costaría el combustible del viaje.</div>`;
  }
  return `<h3 style="margin-top:22px">Lugar del servicio</h3>${verMapa}${enlaces}${viaje}`;
}

// Pestaña del prestador: desde dónde sale a atender y los datos de su vehículo para el estimado del viaje.
function panelUbicacion() {
  const b = Datos.puntoPartida() || {};
  return `<form class="card" data-form="punto-partida" style="max-width:780px">
    <h2>Punto de partida</h2>
    <p class="muted small">Es el lugar desde donde sales a atender: tu casa, taller o bodega. Con él, cada solicitud te muestra a qué distancia queda el cliente y cuánto costaría aproximadamente la bencina del viaje de ida y vuelta, antes de aceptar. Solo lo ven tú y Walvo; los clientes no lo ven.</p>
    <label class="field"><span>Dirección o referencia (opcional)</span><input name="referencia" maxlength="200" value="${esc(b.referencia || '')}" placeholder="Por ejemplo: Av. Brasil 1000, Rancagua"></label>
    ${campoMapa('base', 'referencia', '', b.lat ?? '', b.lng ?? '')}
    <label class="field" style="max-width:320px"><span>Rendimiento de tu vehículo en km por litro (opcional)</span><input name="rendimiento" type="number" min="2" max="50" step="0.1" inputmode="decimal" value="${b.rendimientoKmL ?? ''}" placeholder="${String(Datos.viaje().rendimientoKmL).replace('.', ',')}"></label>
    <p class="muted small" style="margin-top:0">Si no lo sabes, déjalo vacío y usamos ${String(Datos.viaje().rendimientoKmL).replace('.', ',')} km por litro, un valor común para autos y camionetas en ciudad. El precio de la bencina se actualiza solo cada día con los datos de Bencina en Línea, de la Comisión Nacional de Energía.</p>
    <div class="btn-row"><button class="btn primary">Guardar punto de partida</button>
    ${b.lat ? '<button type="button" class="btn" data-action="quitar-punto">Quitar punto de partida</button>' : ''}</div>
  </form>`;
}

function vistaServicio(id) {
  const s = buscarServicio(id);
  if (!s) return vacio('search', 'Este servicio ya no está disponible.', '<a class="btn" href="#/servicios">Ver servicios</a>');
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  const otros = catalogo().filter(x => x.prestadorId === p.id && x.id !== s.id);
  const formulario = enNube() && SESION.prestadorId && p.id === SESION.prestadorId
    ? `<div class="note">Este servicio es tuyo, así que no lo puedes contratar.</div>`
    : S.rol !== 'cliente'
    ? `<div class="note warn">Para contratar, cambia arriba a la vista <strong>Cliente</strong>.</div>`
    : enNube() && !SESION.usuario
      ? `<p class="muted small">Para contratar necesitas una cuenta de Walvo.</p><button class="btn primary block" data-action="entrar">Entrar o crear cuenta</button>`
      : `<form data-form="contratar" data-id="${s.id}">
        <label class="field"><span>Comuna</span><select name="comuna" required>${p.comunas.map(x => `<option>${x}</option>`).join('')}</select></label>
        <label class="field"><span>Dirección</span><input name="direccion" required placeholder="Calle, número y depto." autocomplete="street-address"></label>
        ${campoMapa('elegir', 'direccion', 'comuna')}
        <div class="field"><span class="field-label">Día y hora</span>${selectorFecha(s.id)}</div>
        <label class="field"><span>Indicaciones (opcional)</span><textarea name="nota" placeholder="Por ejemplo: hay un perro en el patio"></textarea></label>
        <button class="btn primary block">Continuar al pago</button>
      </form>`;
  return `
  <nav class="crumbs" aria-label="Ruta"><a href="#/servicios">Servicios</a><span class="sep">/</span><a href="#/servicios?cat=${c.id}">${c.nombre}</a></nav>
  <div class="layout-2">
    <div>
      <div class="card">
        <span class="ticket-cat">${ico(c.id)} ${c.nombre}</span>
        <h1 style="font-size:clamp(1.8rem,3.4vw,2.5rem);margin-top:10px">${esc(s.nombre)}</h1>
        <dl class="facts">
          <div><dt>Unidad de cobro</dt><dd>${esc(unidadTexto(s))}</dd></div>
          <div><dt>Duración aproximada</dt><dd>${esc(duracionTexto(s.duracionMin))}</dd></div>
          <div><dt>Garantía</dt><dd>${DIAS_GARANTIA} días</dd></div>
        </dl>
        ${s.urgencia ? `<div class="note warn" style="margin-bottom:16px">${ico('bolt')} ${textoUrgencia}${s.cat === 'veterinaria' ? ' Si tu mascota está en riesgo vital, llévala de inmediato a una clínica veterinaria.' : ''}</div>` : ''}
        <h3>Qué incluye</h3>
        <ul class="list-plain">${s.incluye.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
      </div>
      <div class="card">
        <h2>Quién te atiende</h2>
        <div class="prov-card">${avatar(p, true)}<div>
          <a href="#/prestador/${p.id}"><strong style="font-size:1.15rem">${esc(p.nombre)}</strong></a>
          <div class="muted small">En Walvo desde ${p.desde}</div>
          <div class="tags" style="margin-top:8px">${selloPrestador(p)}</div></div></div>
        <p style="margin-top:16px">${esc(p.bio)}</p>
        <p class="muted small" style="margin:0">Atiende en ${p.comunas.join(', ')}.</p>
      </div>
      <div class="card">
        <div class="section-head" style="margin-bottom:8px"><h2>Reseñas</h2>${notaRating(p)}</div>
        ${bloqueResenas(p.id)}
      </div>
      ${otros.length ? `<div class="section"><div class="section-head"><h2>Más de ${esc(p.nombre)}</h2></div><div class="grid cols-3">${otros.map(tarjetaServicio).join('')}</div></div>` : ''}
    </div>
    <aside class="ticket sticky">
      <div class="ticket-top">
        <span class="muted small">Precio fijo, ${esc(unidadTexto(s))}</span>
        <div class="price-big" style="margin:6px 0 ${CONFIG.cargoServicio ? 4 : 20}px">${fmt(s.precio)}</div>
        ${CONFIG.cargoServicio ? `<p class="muted small" style="margin:0 0 20px">Más ${fmt(CONFIG.cargoServicio)} de cargo de servicio de Walvo al pagar. Total: ${fmt(REGLAS.totalAPagar(s.precio, CONFIG.cargoServicio))}.</p>` : ''}
        ${formulario}
      </div>
      <div class="ticket-cut"></div>
      <div class="ticket-bottom small muted" style="display:flex;gap:10px">${ico('lock')}<span>Tu pago queda guardado hasta que confirmes con tu código. Si nadie acepta en ${s.urgencia ? `${U.minutosParaAceptar} minutos (si es para las próximas ${U.ventanaHoras} horas) o 24 horas (si es más adelante)` : '24 horas'}, o a más tardar ${REGLAS.MINUTOS_ANTES_DEL_INICIO} minutos antes del servicio, te devolvemos todo.</span></div>
    </aside>
  </div>`;
}

function vistaPrestador(id) {
  const p = buscarPrestador(id);
  if (!p) return vacio('search', 'No encontramos a este prestador.');
  return `
  <div class="card">
    <div class="prov-card">${avatar(p, true)}<div>
      <h1 style="font-size:2rem;margin:0 0 4px">${esc(p.nombre)}</h1>
      <div class="muted">En Walvo desde ${p.desde}</div>
      <div class="tags" style="margin-top:10px">${selloPrestador(p)}${notaRating(p)}</div></div></div>
    <p style="margin:18px 0 12px;max-width:65ch">${esc(p.bio)}</p>
    <dl class="kv"><dt>Comunas</dt><dd>${p.comunas.join(', ')}</dd>
    ${p.tipo === 'empresa' && p.nTecnicos ? `<dt>Equipo</dt><dd>${p.nTecnicos} técnicos verificados</dd>` : ''}</dl>
  </div>
  <div class="section"><div class="section-head"><h2>Servicios</h2></div><div class="grid cols-3">${catalogo().filter(s => s.prestadorId === id).map(tarjetaServicio).join('') || '<p class="muted">Todavía no publica servicios.</p>'}</div></div>
  <div class="section card"><h2>Reseñas</h2>${bloqueResenas(id, 10)}</div>`;
}

function tarjetaReserva(r, quien) {
  const s = servicio(r.servicioId), p = prestador(r.prestadorId), c = categoria(s.cat);
  return `<a class="card svc" href="#/reserva/${r.id}">
    <span class="svc-cat" ${tinte(c.id)}>${ico(c.id)} ${esc(c.nombre)}<span style="margin-left:auto">${badgeEstado(r.estado)}</span></span>
    <span class="svc-body">
      <span class="title">${esc(s.nombre)}</span>
      <span class="meta"><span>${ico('cal')} ${fFecha(r.fecha)}, ${r.hora}</span>
      <span>${ico(quien === 'cliente' ? 'user' : 'pin')} ${quien === 'cliente' ? esc(p.nombre) : esc(r.clienteNombre) + ', ' + esc(r.comuna)}</span></span>
    </span>
    <span class="svc-foot"><span class="muted small">Pedido ${esc(r.numero)}</span><strong class="num">${fmt(r.monto)}</strong></span>
  </a>`;
}

function vistaMisServicios() {
  if (!SESION.usuario) return pedirSesion('Entra para ver tus servicios y dónde está tu dinero.');
  const mias = S.reservas.filter(r => r.clienteId === SESION.usuario.id).sort((a, b) => numeroPedido(b) - numeroPedido(a));
  const activas = mias.filter(r => ['Pagado', 'Aceptado', 'En curso', 'En disputa'].includes(r.estado));
  const resto = mias.filter(r => !activas.includes(r));
  return `
  <div class="page-head">
    <h1>Mis servicios</h1>
    <p class="muted">Hola, ${esc(SESION.usuario.nombre.split(' ')[0])}. Aquí ves en qué va cada servicio y dónde está tu dinero.</p>
  </div>
  <a class="card saldo-mini" href="#/saldo">${ico('saldo')}<span>Tu saldo en Walvo</span><strong class="num">${fmt(BILLETERA.saldo)}</strong><span class="muted small">Ver movimientos y recargar</span></a>
  <h2 class="group-title">Por realizar</h2>
  ${activas.length ? `<div class="grid cols-3">${activas.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>`
    : vacio('inbox', 'No tienes servicios pendientes.', '<a class="btn primary" href="#/servicios">Buscar un servicio</a>')}
  <h2 class="group-title">Anteriores</h2>
  ${resto.length ? `<div class="grid cols-3">${resto.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>` : '<p class="muted">Aquí aparecerán tus servicios terminados.</p>'}`;
}

/* ---------- saldo en Walvo (cliente) ---------- */
const AVISO_RECARGA = {
  aprobada: ['ok', 'Listo, la recarga con Webpay quedó aprobada y ya está en tu saldo.'],
  rechazada: ['bad', 'Webpay rechazó el pago o no lo pudimos confirmar. No se abonó nada a tu saldo.'],
  anulada: ['warn', 'La recarga con Webpay se anuló: la cancelaste o se acabó el tiempo para pagar. No se abonó nada.'],
  error: ['bad', 'No pudimos saber cómo terminó la recarga con Webpay. Revisa tus recargas abajo; si ves un cobro sin abono, escríbenos.'],
  pendiente: ['info', 'Tu recarga con Webpay todavía no se confirma. Revisa en un momento.'],
};
function vistaSaldo(q) {
  if (!SESION.usuario) return pedirSesion('Entra para ver tu saldo en Walvo y recargarlo.');
  const aviso = AVISO_RECARGA[q.recarga];
  const pedidoDe = id => S.reservas.find(r => r.id === id);
  const minMax = `min="${REGLAS.RECARGA_MIN}" max="${REGLAS.RECARGA_MAX}" step="1"`;
  return `
  <div class="page-head"><h1>Mi saldo en Walvo</h1>
    <p class="muted">Paga tus servicios con tu saldo. Si el prestador no soluciona un reclamo de garantía, la retención también se abona aquí.</p></div>
  ${aviso ? `<div class="note ${aviso[0]}" style="margin-bottom:16px">${aviso[1]}</div>` : ''}
  <div class="kpis"><div class="kpi hi"><div class="v">${fmt(BILLETERA.saldo)}</div><div class="l">Saldo disponible</div></div></div>
  <div class="grid cols-2">
    <div class="card"><h2>Recargar con Webpay</h2>
      <p class="muted small">Pagas con tarjeta de débito, crédito o prepago en Webpay de Transbank y el saldo se abona apenas Transbank aprueba el pago.${enNube() ? '' : ' En este modo de demostración el pago se simula y se abona al instante.'}</p>
      <form data-form="recarga-webpay"><label class="field"><span>Monto</span><input name="monto" type="number" inputmode="numeric" ${minMax} required placeholder="Ej: 20000"></label>
      <button class="btn primary">Ir a Webpay</button></form></div>
    <div class="card"><h2>Recargar por transferencia</h2>
      <p class="muted small">Transfiere a esta cuenta y avísanos. Abonamos el saldo cuando veamos el dinero en la cuenta de Walvo.</p>
      <dl class="kv" style="margin-bottom:14px">${CUENTA_WALVO.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <form data-form="recarga-transferencia">
        <label class="field"><span>Monto que transferiste</span><input name="monto" type="number" inputmode="numeric" ${minMax} required></label>
        <label class="field"><span>Titular de la cuenta desde la que transferiste</span><input name="referencia" required maxlength="200" value="${esc(SESION.usuario.nombre)}"></label>
        <button class="btn">Ya transferí, avisar a Walvo</button></form></div>
  </div>
  ${bloqueInvitaciones()}
  <h2 class="group-title">Movimientos</h2>
  ${BILLETERA.movimientos.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>Fecha</th><th>Movimiento</th><th>Detalle</th><th class="r">Monto</th><th class="r">Saldo</th></tr></thead><tbody>
    ${BILLETERA.movimientos.map(m => { const r = m.solicitudId && pedidoDe(m.solicitudId);
      return `<tr><td>${fMomento(m.fecha)}</td><td>${TIPO_MOVIMIENTO[m.tipo] || esc(m.tipo)}</td><td>${r ? `<a href="#/reserva/${r.id}">Pedido ${esc(r.numero)}</a>` : esc(m.nota || '')}</td>
        <td class="r num">${m.monto > 0 ? '+' : '−'}${fmt(Math.abs(m.monto))}</td><td class="r num">${fmt(m.saldoDespues)}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<p class="muted">Todavía no tienes movimientos.</p>'}
  <h2 class="group-title">Recargas</h2>
  ${BILLETERA.recargas.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>Fecha</th><th>Medio</th><th>Estado</th><th class="r">Monto</th></tr></thead><tbody>
    ${BILLETERA.recargas.map(x => { const [cls, txt] = ESTADO_RECARGA[x.estado] || ['', x.estado];
      return `<tr><td>${fMomento(x.fecha)}</td><td>${x.medio === 'webpay' ? 'Webpay' : 'Transferencia'}${x.detalle ? `<br><span class="muted small">${esc(x.detalle)}</span>` : ''}</td>
        <td><span class="badge ${cls}">${txt}</span></td><td class="r num">${fmt(x.monto)}</td></tr>`; }).join('')}
    </tbody></table></div>` : '<p class="muted">Todavía no has recargado.</p>'}
  <p class="muted small" style="margin-top:16px">El saldo no genera intereses y no se transfiere a otras personas. Solo se usa para pagar servicios en Walvo (términos, sección 16).</p>`;
}

/* ---------- invita y gana (dentro de Mi saldo) ---------- */
const ESTADO_INVITADO = { pendiente: ['info', 'Falta su primer servicio'], premiado: ['ok', 'Bono abonado'], anulado: ['bad', 'Sin bono'], vencido: ['', 'Se venció el plazo'] };
const fechaCorta = f => f ? new Date(f).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
function bloqueInvitaciones() {
  // Solo con Supabase: el programa necesita cuentas de verdad para evitar invitaciones a uno mismo.
  if (!enNube() || !CONFIG.referidosActivos || !INVITACIONES.disponible || S.rol !== 'cliente') return '';
  const I = INVITACIONES, C = CONFIG;
  const enlace = urlDelSitio() + '?invita=' + encodeURIComponent(I.codigo);
  const yo = I.invitadoPor;
  const deQuien = yo ? `<div class="note ${ESTADO_INVITADO[yo.estado]?.[0] || ''}" style="margin-top:14px">Te invitó ${esc(yo.nombre)}. ${
      yo.estado === 'premiado' ? `Ya recibiste tus ${fmt(yo.bono)} de bienvenida.`
      : yo.estado === 'pendiente' ? `Recibes ${fmt(C.bonoReferido)} de saldo cuando termine tu primer servicio de ${fmt(C.pedidoMinimo)} o más, si lo contratas antes del ${fechaCorta(yo.vence)}.`
      : yo.estado === 'vencido' ? 'El plazo para tu primer servicio con bono ya pasó.' : 'Esta invitación no dio bono.'}</div>`
    : I.puedeIngresar ? `<form data-form="usar-codigo" style="margin-top:14px;display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
        <label class="field" style="margin:0;flex:1;min-width:160px"><span>¿Te invitó alguien? Escribe su código</span>
          <input name="codigo" required maxlength="6" autocomplete="off" style="text-transform:uppercase" value="${esc(codigoGuardado())}"></label>
        <button class="btn">Usar código</button></form>` : '';
  const lista = I.invitados.length ? `<div class="table-wrap" style="margin-top:14px"><table class="data"><thead><tr><th>Invitado</th><th>Desde</th><th>Estado</th></tr></thead><tbody>
      ${I.invitados.map(x => { const [cls, txt] = ESTADO_INVITADO[x.estado] || ['', x.estado];
        return `<tr><td>${esc(x.nombre)}</td><td>${fechaCorta(x.fecha)}</td><td><span class="badge ${cls}">${txt}${x.estado === 'premiado' && x.bono ? `: ${fmt(x.bono)}` : ''}</span>${x.detalle ? `<br><span class="muted small">${esc(x.detalle)}</span>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>` : '';
  return `<div class="card" style="margin-top:16px"><h2>Invita y gana</h2>
    <p class="muted small">Comparte tu código. Cuando la persona que invitas termina su primer servicio de ${fmt(C.pedidoMinimo)} o más, pagado con saldo, tú recibes ${fmt(C.bonoReferente)} y ella ${fmt(C.bonoReferido)} de saldo en Walvo. Tiene ${C.diasVigencia} días para hacerlo. El bono solo sirve para pagar servicios y no se puede retirar.</p>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><span class="muted small">Tu código</span><strong class="num" style="font-size:1.4rem;letter-spacing:.15em">${esc(I.codigo)}</strong></div>
    <label class="field" style="margin-top:10px"><span>Tu enlace para invitar</span><input readonly id="enlace-invitacion" value="${esc(enlace)}" onclick="this.select()"></label>
    <button type="button" class="btn sm" data-action="copiar-invitacion">Copiar enlace</button>
    ${deQuien}${lista}</div>`;
}

/* ---------- detalle de una reserva (los tres roles) ---------- */
function estadoDinero(r) {
  const d = desgloseDe(r);
  switch (r.estado) {
    case 'Pagado': case 'Aceptado': case 'En curso':
      return ['info', `${fmt(r.monto)} guardados en custodia. Se liberan cuando el cliente entrega su código.`];
    case 'Garantía vigente':
      return ['ok', `Se pagaron ${fmt(d.neto)} al prestador. ${fmt(d.retencion)} quedan retenidos como garantía hasta el ${fFecha(r.garantiaVence)}.`];
    case 'Cerrado':
      return r.reembolso
        ? ['ok', `Caso cerrado. El prestador no solucionó el problema y se abonaron ${fmt(r.reembolso)} de la garantía al saldo en Walvo del cliente.`]
        : ['ok', `Caso cerrado. El prestador recibió ${fmt(d.monto - d.comision)} en total, incluida la retención.`];
    case 'En disputa':
      return ['warn', `${fmt(r.historial.some(h => h.estado === 'Confirmado') ? d.retencion : r.monto)} retenidos mientras Walvo revisa el reclamo.`];
    default:
      return r.cargoCancelacion
        ? ['warn', `Cancelado con menos de 24 horas de anticipación: se devolvieron ${fmt(r.monto - r.cargoCancelacion)} ${r.pagoConSaldo ? 'al saldo en Walvo del cliente' : 'al cliente'} y se cobraron ${fmt(r.cargoCancelacion)} por cancelación tardía, que van al prestador descontada la comisión.${r.cargoServicio ? ` El cargo de servicio de ${fmt(r.cargoServicio)} no se devuelve.` : ''}`]
        : ['bad', `Se devolvieron ${fmt(r.monto + (r.cargoServicio || 0))} ${r.pagoConSaldo ? 'al saldo en Walvo del cliente' : 'al medio de pago del cliente'}${r.cargoServicio ? ', incluido el cargo de servicio' : ''}.`];
  }
}

function stepper(r) {
  const hechos = new Set(r.historial.map(h => h.estado));
  const enFlujo = FLUJO.includes(r.estado);
  return `<div class="stepper" aria-label="Avance del servicio">${FLUJO.map(e => {
    const cls = enFlujo && e === r.estado ? 'now' : hechos.has(e) ? 'done' : '';
    return `<div class="${cls}">${e}</div>`;
  }).join('')}</div>`;
}

function bloqueChat(r) {
  const yo = S.rol === 'cliente' ? 'cliente' : S.rol === 'prestador' ? 'prestador' : null;
  const otro = S.rol === 'cliente' ? prestador(r.prestadorId).nombre : r.clienteNombre;
  const msgs = r.mensajes.map(m => {
    if (m.autor === 'sistema') return `<div class="msg sys">${esc(m.texto)}</div>`;
    const quien = m.autor === 'cliente' ? r.clienteNombre : prestador(r.prestadorId).nombre;
    return `<div class="msg${m.autor === yo ? ' mine' : ''}${m.marcado && S.rol === 'admin' ? ' flag' : ''}">
      ${S.rol === 'admin' || m.autor !== yo ? `<span class="msg-author">${esc(quien)}</span>` : ''}${esc(m.texto)}<time>${fMomento(m.fecha)}</time></div>`;
  }).join('');
  const cerrado = ['Cerrado', 'Rechazado', 'Vencido', 'Cancelado', 'Reembolsado'].includes(r.estado);
  return `<div class="card">
    <h2>${yo ? 'Mensajes con ' + esc(otro) : 'Mensajes'}</h2>
    <div class="chat" id="chat">${msgs || '<p class="muted small">Todavía no hay mensajes.</p>'}</div>
    ${yo && !cerrado ? `<form class="chat-form" data-form="mensaje" data-id="${r.id}">
      <input name="texto" placeholder="Escribe un mensaje" autocomplete="off" required aria-label="Mensaje">
      <button class="btn primary">Enviar</button></form>
      <p class="muted small" style="margin:10px 0 0">Hasta el primer servicio se ocultan teléfonos, correos y datos bancarios. Pruébalo escribiendo un número de celular.</p>`
      : S.rol === 'admin' ? '<p class="muted small" style="margin:0">Vista de solo lectura para revisar reclamos.</p>' : ''}
  </div>`;
}

function accionesCliente(r) {
  let html = '';
  if (r.estado === 'Pagado') {
    html += `<div class="card"><div class="note">${esc(prestador(r.prestadorId).nombre)} tiene ${textoPlazo(r)} para aceptar, hasta las ${fHoraPlazo(r)}. Si no responde, te devolvemos el pago completo.</div></div>`;
  }
  if (r.estado === 'Pagado' || (r.estado === 'Aceptado' && horasHasta(r) >= 24)) {
    html += `<div class="card"><h3>¿Cambiaste de planes?</h3><p class="muted small">Puedes cancelar sin costo hasta 24 horas antes del servicio.</p>
      <button class="btn danger" data-action="cancelar" data-id="${r.id}">Cancelar servicio</button></div>`;
  } else if (r.estado === 'Aceptado' && horasHasta(r) > 0) {
    const cargo = REGLAS.cargoCancelacion(r.monto, true, horasHasta(r));
    html += `<div class="card"><h3>¿Cambiaste de planes?</h3><p class="muted small">Faltan menos de 24 horas para el servicio. Si cancelas ahora, te devolvemos ${fmt(r.monto - cargo)} y se cobra la mitad (${fmt(cargo)}) por cancelación tardía, que va al prestador.</p>
      <button class="btn danger" data-action="cancelar" data-id="${r.id}" data-cargo="${cargo}">Cancelar y pagar ${fmt(cargo)}</button></div>`;
  }
  if (['Garantía vigente', 'Cerrado'].includes(r.estado) && !r.calificado) {
    html += `<div class="card"><h2>¿Cómo te fue?</h2>
      <form data-form="calificar" data-id="${r.id}">
        <div class="rate" role="radiogroup" aria-label="Puntaje">${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="st${n}" name="puntaje" value="${n}"${n === 5 ? ' checked' : ''}><label for="st${n}" title="${n} de 5">★</label>`).join('')}</div>
        <label class="field"><span>Comentario</span><textarea name="comentario" required placeholder="Cuéntale a otros clientes cómo fue el servicio"></textarea></label>
        <label class="field"><span>Fotos del trabajo terminado (opcional, hasta ${FOTOS_RESENA.MAX})</span><input type="file" name="fotos" accept="image/*" multiple data-previa="fotos-resena-${esc(r.id)}"></label>
        <div class="fotos-previa" id="fotos-resena-${esc(r.id)}"></div>
        <p class="muted small">Las fotos se publican junto a tu reseña. Evita que se vean caras, documentos o tu dirección.</p>
        <button class="btn primary">Publicar reseña</button></form></div>`;
  }
  if (r.estado === 'Garantía vigente') {
    const motivos = REGLAS.motivosDe(servicio(r.servicioId).cat);
    html += `<div class="card"><h3>¿Algo quedó mal?</h3><p class="muted small">Tu garantía vence el ${fFecha(r.garantiaVence)}. Primero le pedimos al mismo prestador que lo corrija sin cobrar mano de obra. Si no lo soluciona, te abonamos la retención (${fmt(desgloseDe(r).retencion)}) a tu saldo en Walvo.</p>
      <form data-form="reclamar" data-id="${r.id}"><fieldset class="field motivos"><legend>Motivo del reclamo</legend>
        ${motivos.map(m => `<label class="check"><input type="radio" name="motivo" value="${m.codigo}" required> ${esc(m.texto)}</label>`).join('')}</fieldset>
      <label class="field"><span>Qué pasó</span><textarea name="texto" required maxlength="2000" placeholder="Cuéntanos con detalle qué quedó mal"></textarea></label>
      <label class="field"><span>Fotos (opcional)</span><input type="file" accept="image/*" multiple></label>
      <button class="btn danger">Enviar reclamo</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    html += `<div class="card"><div class="note warn"><strong>Estamos revisando tu reclamo.</strong><br>${textoReclamo(r)}<br>Revisaremos los mensajes y las fotos y te contactaremos.</div></div>`;
  }
  const demo = [];
  if (enNube()) return html;   // con Supabase, la otra parte entra con su propia cuenta
  if (r.estado === 'Pagado') demo.push(['sim-aceptar', 'El prestador acepta'], ['sim-vencer', `Pasan ${textoPlazo(r)} sin respuesta`]);
  if (r.estado === 'Aceptado') demo.push(['sim-iniciar', 'El prestador llega']);
  if (r.estado === 'En curso') demo.push(['sim-codigo', 'El prestador ingresa tu código']);
  if (r.estado === 'Garantía vigente') demo.push(['sim-fin', `Pasan los ${DIAS_GARANTIA} días de garantía`]);
  if (demo.length) {
    html += `<div class="demo-box"><h3>${ico('bolt')} Controles de demostración</h3>
      <p class="small">Simulan lo que haría la otra parte.${r.prestadorId === SESION.prestadorId ? ' También puedes cambiar arriba a «Empresa prestadora».' : ''}</p>
      <div class="btn-row">${demo.map(([a, t]) => `<button class="btn sm" data-action="${a}" data-id="${r.id}">${t}</button>`).join('')}</div></div>`;
  }
  return html;
}

function accionesPrestador(r) {
  const p = prestador(r.prestadorId);
  if (r.estado === 'Pagado') {
    return `<div class="card"><h2>Nueva solicitud</h2><p>El cliente ya pagó ${fmt(r.monto)} y el dinero está en custodia. Tienes hasta las ${fHoraPlazo(r)} para aceptar; si no, se le devuelve el pago.</p>
      ${p.tipo === 'empresa' ? `<label class="field"><span>Técnico asignado</span><select id="tecnico">${p.equipo.map(t => `<option value="${esc(t.id)}">${esc(t.nombre)}</option>`).join('')}</select></label>` : ''}
      <div class="btn-row"><button class="btn primary" data-action="aceptar" data-id="${r.id}">Aceptar solicitud</button>
      <button class="btn danger" data-action="rechazar" data-id="${r.id}">Rechazar</button></div></div>`;
  }
  if (r.estado === 'Aceptado') {
    return `<div class="card"><h2>Servicio agendado</h2><p>${fFecha(r.fecha)} a las ${r.hora}, con <strong>${esc(r.tecnico)}</strong>.</p>
      <button class="btn primary" data-action="iniciar" data-id="${r.id}">Marcar llegada</button></div>`;
  }
  if (r.estado === 'En curso') {
    return `<div class="card"><h2>Terminar y cobrar</h2><p class="muted small">Al terminar, pide al cliente su código de 4 dígitos.${!enNube() ? ` En este prototipo el código es <strong>${r.codigo}</strong>.` : ''}</p>
      <form data-form="codigo" data-id="${r.id}" class="chat-form"><input name="codigo" inputmode="numeric" maxlength="4" pattern="\\d{4}" required placeholder="Código del cliente" aria-label="Código de confirmación">
      <button class="btn primary">Confirmar y cobrar</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    return `<div class="card"><div class="note warn"><strong>El cliente hizo un reclamo.</strong><br>${textoReclamo(r)}<br>Walvo te contactará para coordinar la corrección.</div></div>`;
  }
  return '';
}

// Intentos del código de confirmación: con INTENTOS_CODIGO errores el prestador ya no puede confirmar.
const codigoBloqueado = r => r.estado === 'En curso' && (r.intentosCodigo || 0) >= REGLAS.INTENTOS_CODIGO;

function accionesAdmin(r) {
  if (r.estado === 'En curso' && r.intentosCodigo > 0) {
    const n = r.intentosCodigo, bloqueado = codigoBloqueado(r);
    return `<div class="card"><h2>Código de confirmación</h2>
      <div class="note ${bloqueado ? 'bad' : 'warn'}" style="margin-bottom:14px">${bloqueado
        ? `El prestador ingresó ${n} códigos equivocados y ya no puede confirmar este servicio.`
        : `El prestador lleva ${n} código${n === 1 ? '' : 's'} equivocado${n === 1 ? '' : 's'} de ${REGLAS.INTENTOS_CODIGO}.`}
      Antes de reiniciar, confirma con el cliente que el trabajo está terminado. El código no cambia: el cliente lo sigue viendo en su pedido.</div>
      <button class="btn ${bloqueado ? 'primary' : ''}" data-action="reiniciar-codigo" data-id="${r.id}">Reiniciar los intentos del código</button></div>`;
  }
  if (r.estado !== 'En disputa') return '';
  return `<div class="card"><h2>Resolver reclamo</h2><div class="note warn" style="margin-bottom:14px">${textoReclamo(r)}</div>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      <button class="btn" data-action="resolver" data-res="repetir" data-id="${r.id}">Repetir el servicio con el mismo prestador</button>
      <button class="btn" data-action="resolver" data-res="parcial" data-id="${r.id}">El prestador no lo solucionó: abonar la retención al saldo del cliente (${fmt(desgloseDe(r).retencion)})</button>
      <button class="btn danger" data-action="resolver" data-res="total" data-id="${r.id}">Devolver todo al cliente${r.pagoConSaldo ? ', a su saldo en Walvo' : ''} (${fmt(r.monto)})</button>
    </div></div>`;
}

function vistaReserva(id) {
  const r = S.reservas.find(x => x.id === id);
  const yo = SESION.usuario?.id;
  const permitido = r && ((S.rol === 'admin' && SESION.esAdmin) || (S.rol === 'cliente' && r.clienteId === yo)
    || (S.rol === 'prestador' && (r.prestadorId === SESION.prestadorId || (yo && r.tecnicoId === yo))));
  if (!permitido) return vacio('lock', 'Este servicio no está disponible con el rol que elegiste.', `<a class="btn" href="${inicioRol(S.rol)}">Volver al inicio</a>`);
  const s = servicio(r.servicioId), p = prestador(r.prestadorId), d = desgloseDe(r), c = categoria(s.cat);
  const [tipo, textoDinero] = estadoDinero(r);
  const volver = S.rol === 'cliente' ? ['#/mis-servicios', 'Mis servicios'] : S.rol === 'prestador' ? ['#/panel/solicitudes', 'Solicitudes'] : ['#/admin/resumen', 'Resumen'];
  const acciones = S.rol === 'cliente' ? accionesCliente(r) : S.rol === 'prestador' ? accionesPrestador(r) : accionesAdmin(r);
  const muestraCodigo = S.rol === 'cliente' && !!r.codigo && ['Aceptado', 'En curso'].includes(r.estado);
  const historial = `<ul class="history">${r.historial.map(h => `<li><strong>${esc(h.estado)}</strong> <span class="muted small">${fMomento(h.fecha)}</span>${h.nota ? `<br><span class="small">${esc(h.nota)}</span>` : ''}</li>`).join('')}</ul>`;
  return `
  <nav class="crumbs" aria-label="Ruta"><a href="${volver[0]}">${volver[1]}</a><span class="sep">/</span><span>Pedido ${esc(r.numero)}</span></nav>
  <div class="layout-2 res-layout">
    <div>
      <div class="card">
        <div class="res-head"><span class="ticket-cat">${ico(c.id)} ${c.nombre}</span>${badgeEstado(r.estado)}</div>
        <h1 style="font-size:clamp(1.6rem,3vw,2.2rem);margin-top:10px">${esc(s.nombre)}</h1>
        ${stepper(r)}
        <dl class="kv" style="margin-top:20px">
          <dt>Prestador</dt><dd>${esc(p.nombre)}${p.rut ? `, RUT ${esc(p.rut)}` : ''}</dd>
          ${r.tecnico ? `<dt>Técnico</dt><dd>${esc(r.tecnico)}</dd>` : ''}
          <dt>Cliente</dt><dd>${esc(r.clienteNombre)}</dd>
          <dt>Fecha</dt><dd>${fFecha(r.fecha)} a las ${r.hora}</dd>
          <dt>Dirección</dt><dd>${esc(r.direccion)}, ${esc(r.comuna)}</dd>
          ${r.nota ? `<dt>Indicaciones</dt><dd>${esc(r.nota)}</dd>` : ''}
        </dl>
        ${bloqueUbicacion(r)}
      </div>
      ${acciones}
      ${bloqueChat(r)}
    </div>
    <aside class="sticky">
      <div class="ticket">
        <div class="ticket-top">
          <span class="muted small">Comprobante del pedido ${esc(r.numero)}</span>
          <h2 style="margin:4px 0 14px">Tu dinero</h2>
          <div class="note ${tipo}" style="margin-bottom:12px">${textoDinero}</div>
          ${r.cargoServicio && S.rol !== 'prestador' ? `<div class="ticket-row"><span class="muted">Cargo de servicio Walvo, pagado aparte por el cliente</span><span class="num">${fmt(r.cargoServicio)}</span></div>` : ''}
          <div class="ticket-row"><span>${r.cargoServicio && S.rol !== 'prestador' ? 'Precio del servicio, pagado' : 'Pagado'} con ${esc(r.metodo.toLowerCase())}</span><strong>${fmt(d.monto)}</strong></div>
          <div class="ticket-row"><span class="muted">Comisión Walvo (${COMISION * 100} %)</span><span class="num">−${fmt(d.comision)}</span></div>
          <div class="ticket-row"><span class="muted">Garantía retenida (${RETENCION * 100} %)</span><span class="num">−${fmt(d.retencion)}</span></div>
          <div class="ticket-row total"><span>Para el prestador</span><strong>${fmt(d.neto)}</strong></div>
        </div>
        <div class="ticket-cut"></div>
        <div class="ticket-bottom">
          ${muestraCodigo ? `<strong>Tu código de confirmación</strong>
            <div class="digits lg" style="margin:12px 0" aria-label="Código ${r.codigo.split('').join(' ')}">${r.codigo.split('').map(n => `<span>${n}</span>`).join('')}</div>
            <p class="small muted" style="margin:0">Entrégalo solo cuando el trabajo esté terminado. Con él se libera el pago.</p>`
          : `<strong style="display:block;margin-bottom:6px">Historial</strong>${historial}`}
        </div>
      </div>
      ${muestraCodigo ? `<div class="card" style="margin-top:16px"><h3>Historial</h3>${historial}</div>` : ''}
    </aside>
  </div>`;
}

/* ---------- profesionales: página informativa, postulación y estado ---------- */
const REQUISITOS = `<ul class="list-plain">
  <li>${ico('check')} Cédula de identidad por ambos lados y una selfie para comparar.</li>
  <li>${ico('check')} Certificado de antecedentes vigente.</li>
  <li>${ico('check')} Si eres empresa: RUT e inicio de actividades.</li>
  <li>${ico('check')} Un administrador de Walvo revisa todo antes de que puedas publicar servicios.</li></ul>`;

// Formulario público para postular como prestador. No crea una cuenta: la postulación queda pendiente y le llega un
// aviso al administrador. Recién cuando la aprueba se crea la cuenta del prestador, que entra eligiendo
// «Prestador de servicios» en el cuadro para entrar.
function vistaOfrecer(q) {
  if (q.ok) {
    const r = vistaOfrecer.resultado || {};
    return `<div class="card empty" style="max-width:620px;margin:40px auto">${ico('check')}
      <h1 style="font-size:1.8rem;color:var(--tinta)">Recibimos tu postulación</h1>
      <p>Vamos a revisar tus datos y tus documentos. Si la aprobamos, te llegará un correo con el enlace para crear tu clave y entrar como prestador.</p>
      ${r.documentosFallidos?.length ? `<p class="note warn small">No pudimos subir: ${esc(r.documentosFallidos.join(', '))}. Te los pediremos al revisar tu postulación.</p>` : ''}
      ${enNube() ? '' : '<p class="small">En este prototipo puedes aprobarla tú: cambia arriba a <strong>Administrador</strong> y entra a Verificaciones.</p>'}
      <a class="btn" href="#/">Volver al inicio</a></div>`;
  }
  const intro = `<div class="page-head">
      <h1>Ofrece tus servicios en Walvo</h1>
      <p class="muted">Walvo es solo para trabajos profesionales: cada prestador pasa por una verificación de identidad y documentos antes de publicar. No pagas por aparecer, solo una comisión de ${COMISION * 100} % cuando un servicio ya está pagado.</p>
    </div>`;
  return `<div style="max-width:780px;margin:0 auto">${intro}
    <div class="card"><h2>Cómo funciona</h2>${REQUISITOS}
      <p class="muted small" style="margin:8px 0 0">Envías este formulario y queda pendiente. Si te aprobamos, te mandamos a tu correo el enlace para crear tu clave y entrar como prestador.
      ${!enNube() ? '' : SESION.usuario ? '¿Ya te aprobaron? Sal de tu cuenta de cliente y entra eligiendo «Prestador de servicios».'
        : '¿Ya te aprobaron? <button type="button" class="link-btn" data-action="entrar" data-perfil="prestador">Entra como prestador</button>.'}</p></div>
    ${formularioPostulacion()}</div>`;
}

function formularioPostulacion() {
  return `<form class="card" data-form="postular">
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Tipo de cuenta</legend>
        <div class="check-grid">
          <label class="pay-opt"><input type="radio" name="tipo" value="independiente" checked> Trabajo por mi cuenta</label>
          <label class="pay-opt"><input type="radio" name="tipo" value="empresa"> Empresa con técnicos</label>
        </div></fieldset>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
        <label class="field"><span>Nombre o razón social</span><input name="nombre" required maxlength="120"></label>
        <label class="field"><span>RUT</span><input name="rut" required placeholder="12.345.678-9" pattern="[0-9.]{7,10}-[0-9kK]" title="Formato 12.345.678-9"></label>
        <label class="field"><span>Nombre de contacto</span><input name="contacto" required maxlength="120" autocomplete="name"
          value="${esc(SESION.usuario?.nombre || '')}"></label>
        <label class="field"><span>Correo</span><input name="correo" type="email" required autocomplete="email"
          value="${esc(SESION.usuario?.correo || '')}"></label>
        <label class="field"><span>Teléfono (opcional)</span><input name="telefono" type="tel" maxlength="20" autocomplete="tel" placeholder="+56 9 1234 5678"></label>
      </div>
      <p class="muted small" style="margin:-4px 0 14px">Si te aprobamos, este correo será tu usuario para entrar como prestador.</p>
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Tipo de servicio que vas a prestar</legend>
        <p class="muted small" style="margin:0 0 8px">Marca al menos una categoría. Solo podrás publicar servicios en las categorías que marques aquí y que Walvo apruebe.</p>
        <div class="check-grid">${CATEGORIAS.map(c => `<label class="check"><input type="checkbox" name="categorias" value="${c.id}"> ${ico(c.id)} ${c.nombre}</label>`).join('')}</div></fieldset>
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Dónde atiendes</legend>
        <div class="check-grid">${COMUNAS.map(c => `<label class="check"><input type="checkbox" name="comunas" value="${c}"> ${c}</label>`).join('')}</div></fieldset>
      <label class="field"><span>Detalla el servicio que vas a prestar</span><textarea name="servicio_detalle" required minlength="${DETALLE_SERVICIO.min}" maxlength="${DETALLE_SERVICIO.max}"
        placeholder="Por ejemplo: instalación y mantención de aire acondicionado split, carga de gas y limpieza de equipos"></textarea></label>
      <label class="field"><span>Tu experiencia</span><textarea name="descripcion" required maxlength="2000" placeholder="Por ejemplo: técnico en climatización certificado, 8 años de experiencia"></textarea></label>
      <h3 style="margin-top:8px">Documentos para verificar tu identidad</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
        <label class="field"><span>Cédula por ambos lados</span><input type="file" name="doc_cedula" accept="image/*,.pdf"></label>
        <label class="field"><span>Selfie</span><input type="file" name="doc_selfie" accept="image/*"></label>
        <label class="field"><span>Certificado de antecedentes</span><input type="file" name="doc_antecedentes" accept="image/*,.pdf"></label>
        <label class="field"><span>Si eres empresa: RUT e inicio de actividades</span><input type="file" name="doc_empresa" accept="image/*,.pdf"></label>
        <label class="field"><span>Si ofreces Veterinaria a domicilio: tu título de médico veterinario</span><input type="file" name="doc_titulo" accept="image/*,.pdf"></label>
      </div>
      <p class="muted small">${enNube() ? 'Tus documentos quedan en un archivo privado que solo ve el equipo de Walvo. Cada archivo puede pesar hasta 10 MB.' : 'En este prototipo los archivos no se envían a ningún lado.'}</p>
      <label class="check plain" style="margin-bottom:20px"><input type="checkbox" required> Acepto los términos y entiendo que presto servicios de forma independiente.</label>
      <button class="btn primary">Enviar postulación</button>
    </form>`;
}

// Cuenta profesional que todavía no está aprobada: postula, ve en qué va y sube lo que falte.
function vistaPostulacion() {
  const etapa = etapaPrestador();
  if (etapa === 'sin-perfil') {
    return enNube() ? vistaSinAcceso() : `<div style="max-width:780px;margin:0 auto"><div class="page-head"><h1>Completa tu postulación</h1>
      <p class="muted">Para publicar servicios, Walvo necesita verificar tu identidad y tus documentos.</p></div>
      ${formularioPostulacion()}</div>`;
  }
  const p = prestador(SESION.prestadorId);
  const etiquetas = { cedula: 'Cédula', selfie: 'Selfie', antecedentes: 'Certificado de antecedentes', empresa: 'RUT e inicio de actividades',
    titulo: 'Título de médico veterinario' };
  const tipos = [...(p.tipo === 'empresa' ? ['cedula', 'selfie', 'antecedentes', 'empresa'] : ['cedula', 'selfie', 'antecedentes']),
    ...(p.categorias.includes('veterinaria') ? ['titulo'] : [])];
  const docs = tipos.map(t => SESION.documentos.includes(t)
    ? `<li>${ico('check')} ${etiquetas[t]}: enviado</li>`
    : `<li><form data-form="subir-doc" class="chat-form" style="align-items:center"><input type="hidden" name="tipo" value="${t}">
        <span style="min-width:12ch">${etiquetas[t]}</span><input type="file" name="archivo" required accept="image/*,.pdf" aria-label="${etiquetas[t]}">
        <button class="btn sm">Subir</button></form></li>`).join('');
  const estado = {
    pendiente: ['warn', 'Tu postulación está en revisión', 'Un administrador de Walvo está revisando tus documentos. Cuando te aprobemos, aquí verás tus solicitudes, cobros y servicios.'],
    rechazado: ['bad', 'No pudimos aprobar tu postulación', 'Revisamos tus documentos y no cumplen lo que pedimos. Escríbenos a soporte si crees que es un error.'],
    suspendido: ['bad', 'Tu cuenta de prestador está suspendida', 'Mientras esté suspendida no recibes solicitudes ni puedes publicar servicios.'],
    aprobado: ['ok', 'Tu cuenta está verificada', 'Ya puedes publicar servicios.'],
  }[etapa] || ['warn', 'Tu postulación está en revisión', ''];
  return `<div style="max-width:780px;margin:0 auto">
    <div class="prov-card page-head" style="align-items:center">${avatar(p, true)}<div>
      <h1 style="font-size:2rem;margin:0 0 6px">${esc(p.nombre)}</h1>
      <div class="tags"><span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>${p.rut ? `<span class="badge">RUT ${esc(p.rut)}</span>` : ''}</div></div></div>
    <div class="card"><div class="note ${estado[0]}"><strong>${estado[1]}.</strong> ${estado[2]}</div>
      <dl class="kv" style="margin-top:16px"><dt>Categorías</dt><dd>${p.categorias.map(c => categoria(c).nombre).join(', ') || 'Sin categorías'}</dd>
      <dt>Comunas</dt><dd>${p.comunas.join(', ') || 'Sin comunas'}</dd></dl></div>
    ${etapa === 'pendiente' ? `<div class="card"><h2>Documentos</h2><ul class="list-plain">${docs}</ul></div>` : ''}
    ${etapa === 'aprobado' ? `<a class="btn primary" href="#/panel/solicitudes">Ir a mi panel</a>` : ''}
  </div>`;
}

/* ---------- entrada como prestador ---------- */
// Cuenta que entró como prestador y ya no tiene un perfil aprobado (por ejemplo, la rechazaron después): no ve nada del panel.
function vistaSinAcceso() {
  return `<div class="card empty" style="max-width:620px;margin:40px auto">${ico('lock')}
    <h1 style="font-size:1.6rem;color:var(--tinta)">Esta cuenta no tiene acceso de prestador</h1>
    <p>Como prestador solo entran cuentas que Walvo aprobó. Si ya enviaste tu postulación, te avisaremos por correo cuando esté revisada.</p>
    <div class="btn-row" style="justify-content:center"><button class="btn" data-action="salir">Salir</button></div></div>`;
}
// Se abre con el enlace del correo (aprobación o "olvidé mi clave"): la persona elige su clave.
function vistaCrearClave() {
  return `<div style="max-width:460px;margin:40px auto">
    <div class="page-head"><h1>Crea tu clave</h1>
      <p class="muted">Tu usuario es ${esc(SESION.usuario?.correo || 'tu correo')}. Elige una clave de al menos 8 caracteres.</p></div>
    <form class="card" data-form="crear-clave">
      <label class="field"><span>Clave nueva</span><input name="clave" type="password" required minlength="8" autocomplete="new-password"></label>
      <label class="field"><span>Repite la clave</span><input name="repetida" type="password" required minlength="8" autocomplete="new-password"></label>
      <button class="btn primary block">Guardar clave</button>
    </form></div>`;
}

/* ---------- empresa prestadora ---------- */
function vistaPanel(tab) {
  if (tab === 'postulacion') return vistaPostulacion();
  const p = prestador(miPrestadorId());
  const esTecnico = etapaPrestador() === 'tecnico';
  const mias = S.reservas.filter(r => r.prestadorId === p.id).sort((a, b) => numeroPedido(b) - numeroPedido(a));
  const cab = `<div class="prov-card page-head" style="align-items:center">${avatar(p, true)}<div>
    <h1 style="font-size:2rem;margin:0 0 6px">${esc(p.nombre)}</h1>
    <div class="tags">${selloPrestador(p)}${esTecnico ? `<span class="badge">${ico('user')} Técnico: ${esc(SESION.usuario.nombre)}</span>` : p.tipo === 'empresa' ? `<span class="badge">${ico('team')} ${p.equipo.length} técnicos</span>` : ''}${p.estado !== 'aprobado' ? '<span class="badge warn">Verificación pendiente</span>' : ''}${p.rut ? `<span class="badge">RUT ${esc(p.rut)}</span>` : ''}</div></div></div>`;
  let cuerpo = '';
  if (tab === 'solicitudes') {
    const grupos = [
      ['Nuevas, esperan tu respuesta', mias.filter(r => r.estado === 'Pagado')],
      ['Agendadas y en curso', mias.filter(r => ['Aceptado', 'En curso', 'En disputa'].includes(r.estado))],
      ['Terminadas', mias.filter(r => ['Garantía vigente', 'Cerrado'].includes(r.estado))],
      ['Rechazadas o canceladas', mias.filter(r => ['Rechazado', 'Vencido', 'Cancelado', 'Reembolsado'].includes(r.estado))],
    ];
    if (esTecnico) grupos.splice(0, 1);   // las solicitudes nuevas las responde la empresa
    cuerpo = grupos.map(([t, l]) => `<h2 class="group-title">${t} <span class="count">${l.length}</span></h2>` +
      (l.length ? l.map(r => {
        const s = servicio(r.servicioId);
        return `<div class="card req"><div>
          <div class="req-title">${esc(s.nombre)} ${badgeEstado(r.estado)}</div>
          <div class="meta"><span>${ico('user')} ${esc(r.clienteNombre)}</span><span>${ico('pin')} ${esc(r.comuna)}${viajeDe(r) ? `, a ${REGLAS.textoKm(viajeDe(r).kmIda)} (combustible ≈ ${fmt(viajeDe(r).costo)})` : ''}</span><span>${ico('cal')} ${fFecha(r.fecha)}, ${r.hora}</span>${r.tecnico ? `<span>${ico('team')} ${esc(r.tecnico)}</span>` : ''}</div></div>
          <div class="btn-row" style="align-items:center"><strong class="num">${fmt(r.monto)}</strong><a class="btn ${r.estado === 'Pagado' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'Pagado' ? 'Responder' : 'Abrir'}</a></div></div>`;
      }).join('') : '<p class="muted">No hay solicitudes en este grupo.</p>')).join('');
  } else if (tab === 'cobros') {
    let recibido = 0, retenido = 0, custodia = 0, comisiones = 0;
    const filas = mias.map(r => {
      const d = desgloseDe(r);
      let rec = 0, ret = 0, cus = 0, com = 0;
      if (['Pagado', 'Aceptado', 'En curso'].includes(r.estado)) cus = r.monto;
      else if (r.estado === 'Garantía vigente' || r.estado === 'En disputa') { rec = d.neto; ret = d.retencion; com = d.comision; }
      else if (r.estado === 'Cerrado') { rec = d.neto + (r.reembolso ? 0 : d.retencion); com = d.comision; }
      recibido += rec; retenido += ret; custodia += cus; comisiones += com;
      return `<tr><td><a href="#/reserva/${r.id}">${esc(r.numero)}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${badgeEstado(r.estado)}</td>
        <td class="r">${fmt(r.monto)}</td><td class="r">${com ? '−' + fmt(com) : '—'}</td><td class="r">${ret ? fmt(ret) : '—'}</td><td class="r">${rec ? fmt(rec) : '—'}</td></tr>`;
    }).join('');
    cuerpo = `<div class="kpis">
      <div class="kpi hi"><div class="v">${fmt(recibido)}</div><div class="l">Pagado a tu cuenta</div></div>
      <div class="kpi"><div class="v">${fmt(retenido)}</div><div class="l">Retenido como garantía</div></div>
      <div class="kpi"><div class="v">${fmt(custodia)}</div><div class="l">En custodia, falta confirmar</div></div>
      <div class="kpi"><div class="v">${fmt(comisiones)}</div><div class="l">Comisiones de Walvo, con factura</div></div></div>
      <div class="card table-wrap"><table class="data"><thead><tr><th>Pedido</th><th>Servicio</th><th>Estado</th><th class="r">Total</th><th class="r">Comisión</th><th class="r">Retenido</th><th class="r">Pagado</th></tr></thead>
      <tbody>${filas}</tbody></table></div>
      <p class="muted small" style="margin-top:12px;max-width:70ch">Walvo te emite una factura con IVA por la comisión. Tú emites la boleta o factura al cliente por el valor del servicio.</p>`;
  } else if (tab === 'equipo') {
    cuerpo = `<div class="grid cols-3">${p.tecnicos.map(t => {
      const asig = mias.filter(r => r.tecnico === t);
      return `<div class="card"><div class="prov"><span class="avatar" style="background:var(--cobalto)">${esc(iniciales(t))}</span><div><span class="prov-name">${esc(t)}</span><span class="badge ver">${ico('shield')} Verificado</span></div></div>
        <dl class="kv" style="margin-top:16px"><dt>Trabajos asignados</dt><dd>${asig.length}</dd><dt>Activos ahora</dt><dd>${asig.filter(r => ['Aceptado', 'En curso'].includes(r.estado)).length}</dd></dl></div>`;
    }).join('')}</div>
    <button class="btn" style="margin-top:18px" data-action="aviso" data-texto="En la versión final el técnico recibe una invitación por correo y verifica su identidad.">Invitar técnico</button>`;
  } else if (tab === 'ubicacion') {
    cuerpo = panelUbicacion();
  } else {
    cuerpo = panelServicios(p);
  }
  return cab + cuerpo;
}

// Servicios del prestador aprobado: los publica, los pausa y los vuelve a activar.
function panelServicios(p) {
  const propios = SERVICIOS.filter(s => s.prestadorId === p.id);
  const cats = CATEGORIAS.filter(c => p.categorias.includes(c.id));
  const catsUrgencia = cats.filter(c => c.urgencia);
  const diasCon = id => Object.keys(HORARIOS[id] || {}).length;
  const lista = propios.length ? `<p class="muted small" style="margin:0 0 14px">Elige un servicio para editar su nombre, precio, unidad de cobro, duración o lo que incluye.</p>
    <div class="grid cols-3">${propios.map(s => `<div>${tarjetaServicio(s, { elegido: panelServicios.elegido === s.id })}
    <div class="btn-row" style="margin-top:8px;align-items:center">${s.activo === false ? '<span class="badge warn">Pausado</span>' : '<span class="badge ok">Publicado</span>'}
    <button class="btn sm" data-action="elegir-servicio" data-servicio="${s.id}" aria-expanded="${panelServicios.elegido === s.id}">Editar</button>
    <button class="btn sm" data-action="servicio-activo" data-servicio="${s.id}" data-activo="${s.activo === false ? '1' : '0'}">${s.activo === false ? 'Volver a publicar' : 'Pausar'}</button>
    <button class="btn sm" data-action="editar-horarios" data-servicio="${s.id}" aria-expanded="${panelServicios.editando === s.id}">${ico('cal')} Horarios</button></div>
    ${permiteUrgencia(s.cat) || s.urgencia ? `<label class="check plain small" style="margin-top:8px"><input type="checkbox" data-action="servicio-urgencia" data-servicio="${s.id}" data-urgencia="${s.urgencia ? '0' : '1'}"${s.urgencia ? ' checked' : ''}> Es un servicio de urgencia</label>` : ''}
    <p class="small ${diasCon(s.id) ? 'muted' : 'warn-text'}" style="margin:6px 0 0">${diasCon(s.id) ? `Atiende ${diasCon(s.id)} día${diasCon(s.id) === 1 ? '' : 's'} desde hoy` : 'Sin horarios: los clientes no lo pueden contratar'}</p></div>`).join('')}</div>`
    : '<p class="muted">Todavía no tienes servicios publicados.</p>';
  const elegido = propios.find(s => s.id === panelServicios.elegido);
  const datosServicio = elegido ? `<form class="card" data-form="editar-servicio" data-servicio="${elegido.id}" style="margin-top:24px;max-width:780px">
    <h2>Editar ${esc(elegido.nombre)}</h2>
    <p class="muted small">Categoría: <strong>${esc(categoria(elegido.cat).nombre)}</strong>. La categoría no se cambia; para ofrecer algo en otra categoría, agrega un servicio nuevo. Los pedidos que ya están pagados mantienen el precio con que se contrataron.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
      <label class="field"><span>Nombre del servicio</span><input name="nombre" required minlength="3" maxlength="120" value="${esc(elegido.nombre)}"></label>
      <label class="field"><span>Precio fijo (CLP)</span><input name="precio" type="number" required min="${REGLAS.PRECIO_MIN}" step="1" inputmode="numeric" value="${elegido.precio}"></label>
      <label class="field"><span>Unidad de cobro</span><select name="unidad">${Object.entries(REGLAS.UNIDADES).map(([k, v]) => `<option value="${k}"${k === elegido.unidad ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="field"><span>Duración aproximada (minutos)</span><input name="duracion" type="number" min="15" max="1440" step="15" inputmode="numeric" value="${elegido.duracionMin ?? ''}"></label>
    </div>
    <p class="muted small" style="margin:-4px 0 12px">Si cambias la duración, tus reservas que vienen ocupan tu calendario con la duración nueva.</p>
    <label class="field"><span>Qué incluye, una línea por ítem</span><textarea name="incluye" required>${esc((elegido.incluye || []).join('\n'))}</textarea></label>
    <div class="btn-row" style="margin-top:16px"><button class="btn primary">Guardar cambios</button>
    <button type="button" class="btn" data-action="elegir-servicio" data-servicio="${elegido.id}">Cerrar sin guardar</button></div></form>` : '';
  const editado = propios.find(s => s.id === panelServicios.editando);
  const edicion = editado ? `<form class="card" data-form="horarios" data-servicio="${editado.id}" style="margin-top:24px;max-width:780px">
    <h2>Horarios de ${esc(editado.nombre)}</h2>
    <p class="muted small">Marca los días y las horas en que atiendes este servicio. Las horas que ya tienen una reserva siguen tomadas aunque cambies el horario.</p>
    ${editorAgenda(editado.id, editado.id)}
    <div class="btn-row" style="margin-top:16px"><button class="btn primary">Guardar horarios</button>
    <button type="button" class="btn" data-action="editar-horarios" data-servicio="${editado.id}">Cerrar sin guardar</button></div></form>` : '';
  const form = cats.length ? `<form class="card" data-form="servicio" style="margin-top:24px;max-width:780px">
    <h2>Agregar servicio</h2>
    <p class="muted small">Solo puedes publicar en las categorías que Walvo aprobó para ti: ${cats.map(c => c.nombre).join(', ')}.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
      <label class="field"><span>Categoría</span><select name="cat" required>${cats.map(c => `<option value="${c.id}">${c.nombre}</option>`).join('')}</select></label>
      <label class="field"><span>Nombre del servicio</span><input name="nombre" required maxlength="120" placeholder="Por ejemplo: mantención de aire acondicionado"></label>
      <label class="field"><span>Precio fijo (CLP)</span><input name="precio" type="number" required min="1000" step="1" inputmode="numeric"></label>
      <label class="field"><span>Unidad de cobro</span><select name="unidad">${Object.entries(REGLAS.UNIDADES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="field"><span>Duración aproximada (minutos)</span><input name="duracion" type="number" min="15" step="15" inputmode="numeric"></label>
    </div>
    <label class="field"><span>Qué incluye, una línea por ítem</span><textarea name="incluye" required></textarea></label>
    ${catsUrgencia.length ? `<div class="field"><label class="check"><input type="checkbox" name="urgencia" value="si"> ${ico('bolt')} Es un servicio de urgencia</label>
      <p class="muted small" style="margin:6px 0 0">Los clientes lo pueden pedir desde ${U.anticipacionMin} minutos antes. Si lo piden para las próximas ${U.ventanaHoras} horas, tienes ${U.minutosParaAceptar} minutos para aceptar; si no, Walvo les devuelve el pago. Solo en ${catsUrgencia.map(c => c.nombre).join(', ')}.</p></div>` : ''}
    <div class="field"><span class="field-label">Días y horarios en que atiendes</span>
      <p class="muted small" style="margin:0 0 10px">Los clientes solo podrán elegir horas dentro de estos horarios. Puedes cambiarlos cuando quieras.</p>
      ${editorAgenda('nuevo')}</div>
    <button class="btn primary">Publicar servicio</button></form>`
    : '<div class="note warn" style="margin-top:18px">Tu perfil no tiene categorías aprobadas. Escríbele a Walvo para revisarlas.</div>';
  return lista + datosServicio + edicion + form;
}

/* ---------- administración ---------- */
function vistaAdmin(tab) {
  const R = S.reservas;
  const titulos = { resumen: 'Resumen', verificaciones: 'Verificación de prestadores', disputas: 'Reclamos y disputas',
    recargas: 'Transferencias por confirmar', chat: 'Mensajes con datos de contacto' };
  let cuerpo = '';
  if (tab === 'resumen') {
    const validas = R.filter(r => !['Rechazado', 'Vencido', 'Cancelado', 'Reembolsado'].includes(r.estado));
    const gmv = validas.reduce((a, r) => a + r.monto, 0);
    const comision = R.filter(r => ['Garantía vigente', 'Cerrado', 'En disputa'].includes(r.estado)).reduce((a, r) => a + desgloseDe(r).comision, 0);
    // Cargos de servicio que Walvo se queda: todo pedido pagado que no terminó en devolución completa.
    const cargos = R.filter(r => !['Rechazado', 'Vencido', 'Reembolsado'].includes(r.estado) && !(r.estado === 'Cancelado' && !r.cargoCancelacion))
      .reduce((a, r) => a + (r.cargoServicio || 0), 0);
    const marcados = R.reduce((a, r) => a + r.mensajes.filter(m => m.marcado).length, 0);
    const prom = REGLAS.promedio(S.resenas.map(r => r.puntaje));
    cuerpo = `<div class="kpis">
      <div class="kpi hi"><div class="v">${fmt(gmv)}</div><div class="l">Monto pagado en la app</div></div>
      <div class="kpi"><div class="v">${fmt(comision)}</div><div class="l">Comisiones ganadas</div></div>
      <div class="kpi"><div class="v">${fmt(cargos)}</div><div class="l">Cargos de servicio</div></div>
      <div class="kpi"><div class="v">${R.length}</div><div class="l">Servicios contratados</div></div>
      <div class="kpi"><div class="v">${PRESTADORES.filter(p => p.estado === 'aprobado').length}</div><div class="l">Prestadores verificados</div></div>
      <div class="kpi"><div class="v">${dec(prom)} ★</div><div class="l">Calificación promedio</div></div>
      <div class="kpi"><div class="v">${R.filter(r => r.estado === 'En disputa').length}</div><div class="l">Reclamos abiertos</div></div>
      <div class="kpi"><div class="v">${marcados}</div><div class="l">Datos de contacto bloqueados</div></div>
      <div class="kpi"><div class="v">${S.postulaciones.filter(p => p.estado === 'Pendiente').length}</div><div class="l">Postulaciones por revisar</div></div></div>
      ${R.some(codigoBloqueado) ? `<div class="card" style="margin-bottom:16px"><h3>Códigos bloqueados</h3>
        <p class="muted small">El prestador ingresó ${REGLAS.INTENTOS_CODIGO} códigos equivocados y no puede cobrar. Ábrelos para reiniciar los intentos.</p>
        <div class="btn-row">${R.filter(codigoBloqueado).map(r => `<a class="btn sm" href="#/reserva/${r.id}">Pedido ${esc(r.numero)}</a>`).join('')}</div></div>` : ''}
      <div class="card table-wrap"><h2>Todos los servicios</h2><table class="data"><thead><tr><th>Pedido</th><th>Servicio</th><th>Cliente</th><th>Prestador</th><th>Estado</th><th class="r">Monto</th></tr></thead><tbody>
      ${[...R].sort((a, b) => numeroPedido(b) - numeroPedido(a)).map(r => `<tr><td><a href="#/reserva/${r.id}">${esc(r.numero)}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${esc(r.clienteNombre)}</td><td>${esc(prestador(r.prestadorId).nombre)}</td><td>${badgeEstado(r.estado)}</td><td class="r">${fmt(r.monto)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="card" style="margin-top:16px"><h3>Plazos vencidos</h3><p class="muted small">Devuelve el pago de las solicitudes que nadie aceptó a tiempo (${HORAS_PARA_ACEPTAR} horas, o ${U.minutosParaAceptar} minutos en una urgencia, y siempre ${REGLAS.MINUTOS_ANTES_DEL_INICIO} minutos antes del servicio) y paga la garantía de las que terminaron sin reclamos.${enNube() ? ' Con pg_cron activo en Supabase, esto corre solo cada minuto.' : ''}</p>
      <button class="btn" data-action="vencimientos">Procesar plazos vencidos</button></div>`;
  } else if (tab === 'verificaciones') {
    const ps = [...S.postulaciones].sort((a, b) => b.fecha.localeCompare(a.fecha));
    cuerpo = ps.length ? ps.map(p => `<div class="card req"><div>
        <div class="req-title">${esc(p.nombre)} <span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>
        <span class="badge ${p.estado === 'Aprobado' ? 'ok' : p.estado === 'Rechazado' ? 'bad' : 'warn'}">${p.estado}</span></div>
        <div class="meta"><span>RUT ${esc(p.rut)}</span><span>${ico('pin')} ${p.comunas.join(', ') || 'Sin comunas'}</span><span>${ico('cal')} ${fMomento(p.fecha)}</span></div>
        ${p.correo ? `<div class="meta"><span>${ico('user')} ${esc(p.contacto || '')}</span><span>${esc(p.correo)}</span>${p.telefono ? `<span>${esc(p.telefono)}</span>` : ''}</div>` : ''}
        <p class="small" style="margin:8px 0 4px"><strong>Tipo de servicio:</strong> ${p.categorias.map(c => categoria(c)?.nombre).filter(Boolean).join(', ') || 'Sin categoría'}.
          ${p.servicioDetalle ? esc(p.servicioDetalle) : '<span class="muted">No detalló el servicio (postuló antes de que se pidiera).</span>'}</p>
        ${p.descripcion ? `<p class="small" style="margin:0 0 8px"><strong>Experiencia:</strong> ${esc(p.descripcion)}</p>` : ''}
        ${p.motivo ? `<p class="small muted" style="margin:0 0 8px">Motivo del rechazo: ${esc(p.motivo)}</p>` : ''}
        <div class="tags">${p.documentos.length ? p.documentos.map(d => typeof d === 'string' ? `<span class="badge">${ico('check')} ${esc(d)}</span>`
          : d.ruta ? `<button class="badge" data-action="ver-doc" data-ruta="${esc(d.ruta)}" data-bucket="${esc(d.bucket || 'documentos')}">${ico('check')} ${esc(d.nombre)}, ver</button>`
          : `<span class="badge">${ico('check')} ${esc(d.nombre)}</span>`).join('') : `<span class="badge ${p.estado === 'Pendiente' ? 'bad' : ''}">Sin documentos</span>`}</div>
        ${faltaTitulo(p) ? `<div class="note warn small" style="margin-top:8px">Postula a Veterinaria a domicilio y no adjuntó su título de médico veterinario. Revísalo antes de aprobar.</div>` : ''}</div>
        ${botonesVerificacion(p)}
      </div>`).join('') : vacio('check', 'No hay postulaciones por revisar.');
  } else if (tab === 'disputas') {
    const ds = R.filter(r => r.estado === 'En disputa' || r.reclamo);
    cuerpo = ds.length ? ds.map(r => `<div class="card req"><div>
      <div class="req-title">${esc(servicio(r.servicioId).nombre)} ${badgeEstado(r.estado)}</div>
      <div class="meta"><span>Pedido ${esc(r.numero)}</span><span>${ico('user')} ${esc(r.clienteNombre)}</span><span>${ico('team')} ${esc(prestador(r.prestadorId).nombre)}</span><span>${ico('cal')} ${fMomento(r.reclamo?.fecha || r.historial.at(-1).fecha)}</span></div>
      <p class="small" style="margin:8px 0 0">${textoReclamo(r)}${r.resolucion ? `<br><strong>Resolución:</strong> ${esc(r.resolucion)}` : ''}</p></div>
      <a class="btn ${r.estado === 'En disputa' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'En disputa' ? 'Revisar' : 'Abrir'}</a></div>`).join('')
      : vacio('check', 'No hay reclamos abiertos.');
  } else if (tab === 'recargas') {
    cuerpo = `<p class="muted">Confirma una transferencia solo cuando veas el dinero en la cuenta de Walvo, con el monto y el titular que avisó el cliente. Al confirmarla, el monto entra a su saldo.</p>
      ${RECARGAS_POR_REVISAR.length ? RECARGAS_POR_REVISAR.map(x => `<div class="card req"><div>
        <div class="req-title">${fmt(x.monto)} <span class="badge warn">Por confirmar</span></div>
        <div class="meta"><span>${ico('user')} ${esc(x.usuarioNombre)}</span><span>Titular que transfiere: ${esc(x.referencia)}</span><span>${ico('cal')} ${fMomento(x.fecha)}</span></div></div>
        <div class="btn-row"><button class="btn primary sm" data-action="revisar-recarga" data-ok="1" data-recarga="${esc(x.id)}">Llegó: abonar</button>
        <button class="btn danger sm" data-action="revisar-recarga" data-ok="0" data-recarga="${esc(x.id)}">No llegó</button></div></div>`).join('')
        : vacio('check', 'No hay transferencias por confirmar.')}`;
  } else {
    const filas = R.flatMap(r => r.mensajes.filter(m => m.marcado).map(m => ({ r, m })));
    cuerpo = filas.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>Pedido</th><th>Autor</th><th>Mensaje, con el dato oculto</th><th>Fecha</th></tr></thead><tbody>
      ${filas.map(({ r, m }) => `<tr><td><a href="#/reserva/${r.id}">${esc(r.numero)}</a></td><td>${m.autor === 'cliente' ? esc(r.clienteNombre) : esc(prestador(r.prestadorId).nombre)}</td><td>${esc(m.texto)}</td><td>${fMomento(m.fecha)}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small" style="margin-top:12px">Quien insiste en compartir datos de contacto pierde visibilidad y puede ser suspendido.</p>`
      : vacio('chat', 'Nadie ha intentado compartir datos de contacto.');
  }
  return `<div class="page-head"><h1>${titulos[tab]}</h1></div>${cuerpo}`;
}

// Las postulaciones del formulario se aprueban con la Edge Function que crea la cuenta del prestador.
// Veterinaria a domicilio pide el título profesional: se avisa si la postulación no lo trae.
const faltaTitulo = p => p.estado === 'Pendiente' && p.categorias.includes('veterinaria')
  && !p.documentos.some(d => (typeof d === 'string' ? d : d.nombre) === ETIQUETA_DOC.titulo);
function botonesVerificacion(p) {
  if (enNube() && p.origen === 'formulario') {
    if (p.estado === 'Pendiente') return `<div class="btn-row"><button class="btn primary sm" data-action="aprobar-postulacion" data-postulacion="${p.id}">Aprobar y crear cuenta</button>
      <button class="btn danger sm" data-action="rechazar-postulacion" data-postulacion="${p.id}">Rechazar</button></div>`;
    if (p.estado === 'Aprobado') return `<div class="btn-row"><button class="btn sm" data-action="nuevo-enlace" data-postulacion="${p.id}" title="Para un prestador que no recibió el correo o al que se le venció el enlace">Nuevo enlace de acceso</button></div>`;
    return '<span></span>';
  }
  return p.estado === 'Pendiente' ? `<div class="btn-row"><button class="btn primary sm" data-action="verificar" data-ok="1" data-id="${p.id}">Aprobar</button><button class="btn danger sm" data-action="verificar" data-ok="0" data-id="${p.id}">Rechazar</button></div>` : '<span></span>';
}
// Resultado de aprobar: si el correo al prestador no salió, el administrador copia el enlace y se lo manda él.
function mostrarAprobacion(r, nombre) {
  const m = $('#modal');
  const cuerpo = r.enlace
    ? `<p>${r.cuentaNueva ? 'Creamos la cuenta' : 'La cuenta ya existía'} con el correo <strong>${esc(r.correo)}</strong>, pero no pudimos enviarle el correo automático.
        Mándale este enlace tú mismo. Con él crea su clave y entra como prestador. Sirve una sola vez y vence en una hora (o lo que diga «Email OTP Expiration» en Supabase).</p>
       <label class="field"><span>Enlace para crear su clave</span><input readonly value="${esc(r.enlace)}" onclick="this.select()"></label>
       <button type="button" class="btn block" data-action="copiar-enlace">Copiar enlace</button>`
    : r.correoEnviado
    ? `<p>Le enviamos a <strong>${esc(r.correo)}</strong> el enlace para crear su clave. Después entra en Walvo eligiendo «Prestador de servicios».</p>`
    : `<p>La cuenta de <strong>${esc(r.correo)}</strong> ya tenía clave, así que puede entrar con ella en Walvo eligiendo «Prestador de servicios».</p>`;
  m.innerHTML = `<div class="modal-body">
    <div class="modal-head"><h2 style="margin:0">${esc(nombre)} quedó aprobado</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">${ico('x')}</button></div>
    ${cuerpo}
    ${r.portal ? `<p class="muted small" style="margin-top:14px">Dirección para entrar: <a href="${esc(r.portal)}" target="_blank" rel="noopener">${esc(r.portal)}</a></p>` : ''}
  </div>`;
  if (!m.open) m.showModal();
}

/* ---------- enrutador ---------- */
function render() {
  const [ruta, qs] = (location.hash.slice(1) || '/').split('?');
  const partes = ruta.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const zona = partes[0];
  if (!SESION.roles.includes(S.rol)) S.rol = SESION.roles[0];

  // Con el enlace del correo, antes de todo la persona crea su clave.
  if (enNube() && ENLACE_CLAVE && SESION.usuario) { $('#nav').innerHTML = ''; $('#app').innerHTML = vistaCrearClave(); render._ultima = location.hash; return; }
  // Entró como prestador con una cuenta que ya no está aprobada: nada del panel.
  if (enNube() && PORTAL === 'prestador' && !SESION.accesoPrestador) {
    $('#nav').innerHTML = '';
    $('#app').innerHTML = vistaSinAcceso();
    render._ultima = location.hash;
    return;
  }

  // Cada rol ve sus pantallas; las fichas públicas y el detalle de un pedido son compartidos (el detalle revisa quién lo pide).
  // Un profesional sin aprobar solo ve su postulación.
  const deCliente = [undefined, 'servicios', 'mis-servicios', 'saldo', 'ofrecer'];
  // Quien entró como prestador no contrata: el catálogo y la postulación son para quien entra como cliente.
  if (enNube() && PORTAL === 'prestador' && (deCliente.includes(zona) || zona === 'servicio')) { location.replace(inicioRol(S.rol)); return; }
  const permitida = zona === 'panel' ? S.rol === 'prestador' && tabsPrestador().some(([t]) => t === partes[1])
    : zona === 'admin' ? S.rol === 'admin' && SESION.esAdmin
    : deCliente.includes(zona) ? S.rol === 'cliente'
    : true;
  if (!permitida) { location.replace(inicioRol(S.rol)); return; }

  let html;
  switch (zona) {
    case undefined: html = vistaInicio(); break;
    case 'servicios': html = vistaServicios(q); break;
    case 'servicio': html = vistaServicio(partes[1]); break;
    case 'prestador': html = vistaPrestador(partes[1]); break;
    case 'mis-servicios': html = vistaMisServicios(); break;
    case 'saldo': html = vistaSaldo(q); break;
    case 'reserva': html = vistaReserva(partes[1]); break;
    case 'ofrecer': html = vistaOfrecer(q); break;
    case 'panel': html = vistaPanel(partes[1]); break;
    case 'admin': html = vistaAdmin(['resumen', 'verificaciones', 'disputas', 'recargas', 'chat'].includes(partes[1]) ? partes[1] : 'resumen'); break;
    default: html = vacio('pin', 'Esta página no existe.', `<a class="btn" href="${inicioRol(S.rol)}">Ir al inicio</a>`);
  }
  pintarNav('/' + partes.join('/'));
  const app = $('#app');
  const mismaPagina = render._ultima === location.hash;
  app.innerHTML = html;
  MAPA.montar(app);
  const chat = $('#chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
  if (!mismaPagina) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  render._ultima = location.hash;
}

/* ---------- pago (modal) ---------- */
function abrirPago(datos) {
  const s = servicio(datos.servicioId), p = prestador(s.prestadorId);
  const cargo = CONFIG.cargoServicio, total = REGLAS.totalAPagar(s.precio, cargo);
  const alcanza = REGLAS.saldoAlcanza(BILLETERA.saldo, total);
  const m = $('#modal');
  m.innerHTML = `<form class="modal-body" data-form="pagar" method="dialog">
    <div class="modal-head"><h2 style="margin:0">Pagar servicio</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">${ico('x')}</button></div>
    <dl class="kv" style="margin-bottom:18px"><dt>Servicio</dt><dd>${esc(s.nombre)}</dd><dt>Prestador</dt><dd>${esc(p.nombre)}</dd>
      <dt>Cuándo</dt><dd>${fFecha(datos.fecha)} a las ${datos.hora}</dd><dt>Dónde</dt><dd>${esc(datos.direccion)}, ${esc(datos.comuna)}${REGLAS.coordenadasValidas(datos.latitud, datos.longitud) ? '<br><span class="muted small">Marcado en el mapa</span>' : ''}</dd></dl>
    ${cargo ? `<div style="margin-bottom:14px"><div class="ticket-row"><span>Precio del servicio</span><span class="num">${fmt(s.precio)}</span></div>
      <div class="ticket-row"><span>Cargo de servicio Walvo</span><span class="num">${fmt(cargo)}</span></div>
      <div class="ticket-row total"><span>Total a pagar</span><strong>${fmt(total)}</strong></div>
      <p class="muted small" style="margin:6px 0 0">El cargo de servicio es de Walvo y no se descuenta al prestador. Se devuelve junto con el precio si el pedido se rechaza, vence o se cancela a tiempo.</p></div>` : ''}
    <input type="hidden" name="metodo" value="${REGLAS.PAGO_CON_SALDO}">
    <div class="saldo-mini" style="margin-bottom:12px"><span>Pagas con tu saldo en Walvo</span><strong>${fmt(BILLETERA.saldo)}</strong></div>
    ${alcanza ? '' : `<p class="small" style="margin:0 0 10px">Tu saldo no alcanza para este servicio: te faltan ${fmt(total - BILLETERA.saldo)}. <a href="#/saldo" data-action="ir-saldo">Recarga tu saldo</a> por transferencia o con Webpay.</p>`}
    <div class="note" style="margin:14px 0 18px;display:flex;gap:10px">${ico('lock')}<span>El monto se descuenta de tu saldo en Walvo y queda en custodia hasta que entregues tu código. Si el servicio se cancela o no se acepta, vuelve a tu saldo.</span></div>
    <button class="btn primary block"${alcanza ? '' : ' disabled'}>Pagar ${fmt(total)} con saldo</button>
  </form>`;
  abrirPago.datos = datos;
  m.showModal();
}

/* ---------- entrar o crear cuenta (solo con Supabase) ---------- */
// Al entrar se elige cómo: como cliente o como prestador de servicios. Como prestador solo pasa una cuenta que Walvo
// aprobó (lo revisa Datos.entrar); no se crean cuentas de prestador aquí: quien todavía no lo es envía su postulación.
function abrirLogin(modo = 'entrar', perfil = 'cliente', correo = '') {
  const comoPrestador = perfil === 'prestador';
  const nuevo = modo === 'registrar' && !comoPrestador;
  const m = $('#modal');
  const opcion = (p, texto) => `<button type="button" class="chip${perfil === p ? ' active' : ''}" data-action="${modo === 'registrar' ? 'registro' : 'entrar'}"
      data-perfil="${p}" role="radio" aria-checked="${perfil === p}">${texto}</button>`;
  m.innerHTML = `<form class="modal-body" data-form="${nuevo ? 'registrar' : 'entrar'}" method="dialog">
    <div class="modal-head"><h2 style="margin:0">${comoPrestador ? 'Entra como prestador' : nuevo ? 'Crea tu cuenta de cliente' : 'Entra como cliente'}</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">${ico('x')}</button></div>
    <div class="chips login-perfil" role="radiogroup" aria-label="Cómo quieres entrar">
      ${opcion('cliente', 'Cliente')}${opcion('prestador', 'Prestador de servicios')}</div>
    <input type="hidden" name="perfil" value="${comoPrestador ? 'prestador' : 'cliente'}">
    <p class="muted small" style="margin:14px 0">${comoPrestador
      ? 'Para prestadores aprobados por Walvo. Entra con el correo con que postulaste y la clave que creaste con el enlace que te enviamos.'
      : 'Para contratar servicios en Walvo.'}</p>
    ${nuevo ? `<label class="field"><span>Nombre y apellido</span><input name="nombre" required autocomplete="name"></label>` : ''}
    ${nuevo && CONFIG.referidosActivos ? `<label class="field"><span>Código de invitación (opcional)</span><input name="codigo" maxlength="6" autocomplete="off" style="text-transform:uppercase" value="${esc(codigoGuardado())}"></label>` : ''}
    <label class="field"><span>Correo</span><input name="correo" type="email" required autocomplete="email" value="${esc(correo)}"></label>
    <label class="field"><span>Clave</span><input name="clave" type="password" required minlength="8" autocomplete="${nuevo ? 'new-password' : 'current-password'}"></label>
    <button class="btn primary block">${nuevo ? 'Crear cuenta' : 'Entrar'}</button>
    <p class="muted small" style="margin:14px 0 0;text-align:center">${comoPrestador ? ''
      : nuevo ? '¿Ya tienes cuenta? <button type="button" class="link-btn" data-action="entrar">Entra aquí</button>'
      : '¿Primera vez en Walvo? <button type="button" class="link-btn" data-action="registro">Crea tu cuenta</button><br>'}
      ${nuevo ? '' : '<button type="button" class="link-btn" data-action="olvide-clave">Olvidé mi clave</button>'}</p>
    ${comoPrestador ? `<div class="note" style="margin-top:16px;text-align:center">¿Todavía no eres prestador de Walvo?
      <a href="#/ofrecer" data-action="ir-postular">Postula como prestador</a></div>` : ''}
  </form>`;
  if (!m.open) m.showModal();
  m.querySelector(nuevo ? 'input[name="nombre"]' : correo ? 'input[name="clave"]' : 'input[name="correo"]').focus();
}
// Qué opción se eligió en el selector de la ventana para entrar; por defecto, cliente.
const perfilDe = el => el?.dataset?.perfil === 'prestador' ? 'prestador' : 'cliente';

/* ---------- acciones ---------- */
const NADA = Symbol('sin cambios');   // la acción no cambió datos: no hace falta recargar

// Los mensajes de Supabase Auth vienen en inglés; los de la base de datos ya vienen en español.
function textoError(e) {
  const m = String(e?.message || e);
  const traducciones = [
    [/Invalid login credentials/i, 'El correo o la clave no coinciden.'],
    [/Email not confirmed/i, 'Primero confirma tu correo con el enlace que te enviamos.'],
    [/already registered/i, 'Ese correo ya tiene cuenta. Entra con tu clave.'],
    [/Password should be/i, 'La clave debe tener al menos 8 caracteres.'],
    [/rate limit/i, 'Demasiados intentos seguidos. Espera un momento y vuelve a probar.'],
    [/Failed to fetch|NetworkError|Load failed/i, 'No pudimos conectar con Supabase. Revisa tu conexión.'],
    [/JWT|token is expired/i, 'Tu sesión venció. Vuelve a entrar.'],
    [/row-level security/i, 'No tienes permiso para hacer eso. Solo un prestador aprobado publica servicios, y solo en sus categorías.'],
    [/permission denied/i, 'No tienes permiso para hacer eso.'],
    [/SIN_ACCESO_PRESTADOR/, 'Esta cuenta no tiene acceso de prestador. Solo entran prestadores aprobados por Walvo.'],
    [/should be different/i, 'La clave nueva debe ser distinta de la anterior.'],
    [/Auth session missing/i, 'El enlace venció o ya se usó. Pide uno nuevo con "Olvidé mi clave".'],
    [/Edge Function|FunctionsFetchError|FunctionsRelayError/i, 'No pudimos conectar con el servicio. Revisa que las funciones de Supabase estén publicadas.'],
  ];
  return (traducciones.find(([re]) => re.test(m)) || [null, m])[1];
}

let ocupado = false;
async function ejecutar(fn) {
  if (ocupado) return;
  ocupado = true;
  document.body.classList.add('ocupado');
  try {
    if (await fn() !== NADA) { await Datos.recargar(); pintarCuenta(); render(); }
  } catch (e) {
    console.error(e);
    toast(textoError(e), true);
    try { await Datos.recargar(); } catch (e2) { console.error(e2); }
    pintarCuenta(); render();
  } finally {
    ocupado = false;
    document.body.classList.remove('ocupado');
  }
}

const ACCIONES = {
  async reiniciar() {
    if (!confirm('¿Borrar los cambios y volver a los datos de ejemplo?')) return NADA;
    await Datos.reiniciar();
    toast('Datos de ejemplo restaurados');
  },
  tema() {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t; localStorage.setItem(STORE + '-tema', t);
    return NADA;
  },
  'cerrar-modal'() { $('#modal').close(); return NADA; },
  aviso(el) { toast(el.dataset.texto); return NADA; },
  entrar(el) { abrirLogin('entrar', perfilDe(el)); return NADA; },
  registro(el) { abrirLogin('registrar', perfilDe(el)); return NADA; },
  'ir-postular'() { if ($('#modal').open) $('#modal').close(); ir('#/ofrecer'); return NADA; },
  async 'olvide-clave'() {
    const actual = $('#modal').open ? $('#modal').querySelector('input[name="correo"]')?.value : $('#app input[name="correo"]')?.value;
    const correo = (prompt('Escribe tu correo y te mandamos un enlace para crear una clave nueva.', actual || '') || '').trim();
    if (!correo) return NADA;
    await Datos.olvideClave(correo);
    toast('Si ese correo tiene cuenta, te llegará un enlace para crear una clave nueva.');
    return NADA;
  },
  'registro-prestador'() { abrirLogin('registrar', 'prestador'); return NADA; },
  // Elegir un servicio en «Mis servicios» abre su edición; tocarlo de nuevo la cierra. Se edita uno a la vez.
  'elegir-servicio'(el) {
    const id = el.dataset.servicio;
    panelServicios.elegido = panelServicios.elegido === id ? null : id;
    if (panelServicios.elegido && panelServicios.editando) { delete AGENDAS[panelServicios.editando]; panelServicios.editando = null; }
    render();
    if (panelServicios.elegido) $(`form[data-form="editar-servicio"]`)?.scrollIntoView({ block: 'start' });
    return NADA;
  },
  'editar-horarios'(el) {
    const id = el.dataset.servicio;
    panelServicios.elegido = null;
    if (panelServicios.editando && panelServicios.editando !== id) delete AGENDAS[panelServicios.editando];
    panelServicios.editando = panelServicios.editando === id ? null : id;
    if (!panelServicios.editando) delete AGENDAS[id];
    render();
    if (panelServicios.editando) $(`form[data-form="horarios"][data-servicio="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'start' });
    return NADA;
  },
  async 'servicio-urgencia'(el) {
    const urgencia = el.dataset.urgencia === '1';
    await Datos.cambiarUrgencia(el.dataset.servicio, urgencia);
    toast(urgencia ? `Marcado como urgencia: se puede pedir desde ${U.anticipacionMin} minutos antes y tienes ${U.minutosParaAceptar} minutos para aceptar`
      : `Ya no es un servicio de urgencia: se pide con 2 horas de anticipación y tienes hasta 24 horas para aceptar, o hasta ${REGLAS.MINUTOS_ANTES_DEL_INICIO} minutos antes del servicio si es antes`);
  },
  async 'quitar-punto'() {
    if (!confirm('Sin punto de partida, tus solicitudes ya no mostrarán la distancia ni el costo del viaje. ¿Quitarlo?')) return NADA;
    await Datos.guardarPuntoPartida(null);
    toast('Quitamos tu punto de partida');
  },
  async 'servicio-activo'(el) {
    const activo = el.dataset.activo === '1';
    await Datos.cambiarServicio(el.dataset.servicio, activo);
    toast(activo ? 'Servicio publicado de nuevo' : 'Servicio pausado: ya no aparece en el catálogo');
  },
  async salir() {
    await Datos.salir();
    toast('Cerraste tu sesión');
    location.hash = '#/';
  },
  async cancelar(el, r) {
    const cargo = Number(el.dataset.cargo || 0);
    if (cargo && !confirm(`Faltan menos de 24 horas. Si cancelas, te devolvemos ${fmt(r.monto - cargo)} y se cobran ${fmt(cargo)}. ¿Cancelar igual?`)) return NADA;
    await Datos.cancelar(r);
    toast(cargo ? `Servicio cancelado. Te devolvimos ${fmt(r.monto - cargo)}.` : 'Servicio cancelado. Te devolvimos el pago completo.');
  },
  async aceptar(el, r) {
    const tecnico = $('#tecnico')?.value || (enNube() ? null : prestador(r.prestadorId).nombre);
    await Datos.aceptar(r, tecnico);
    toast('Solicitud aceptada');
  },
  async rechazar(el, r) { await Datos.rechazar(r); toast('Solicitud rechazada. Le devolvimos el pago al cliente.'); },
  async iniciar(el, r) { await Datos.llegada(r); toast('Llegada marcada'); },
  async resolver(el, r) { await Datos.resolver(r, el.dataset.res); toast('Reclamo resuelto'); },
  async 'reiniciar-codigo'(el, r) {
    if (!confirm(`¿Darle al prestador ${REGLAS.INTENTOS_CODIGO} intentos nuevos con el mismo código del pedido ${r.numero}?`)) return NADA;
    await Datos.reiniciarIntentos(r);
    toast(`Listo. El prestador tiene de nuevo ${REGLAS.INTENTOS_CODIGO} intentos.`);
  },
  async verificar(el) {
    const ok = el.dataset.ok === '1';
    const nombre = await Datos.verificar(el.dataset.id, ok);
    toast(ok ? `${nombre} quedó verificado` : `Postulación de ${nombre} rechazada`);
  },
  async vencimientos() {
    const { vencidas, cerradas } = await Datos.vencimientos();
    toast(vencidas || cerradas
      ? `Se devolvieron ${vencidas} pago${vencidas === 1 ? '' : 's'} sin aceptar y se cerraron ${cerradas} garantía${cerradas === 1 ? '' : 's'}.`
      : 'No hay plazos vencidos.');
  },
  async 'aprobar-postulacion'(el) {
    const p = S.postulaciones.find(x => x.id === el.dataset.postulacion);
    if (!confirm(`¿Aprobar a ${p.nombre}? Se crea su cuenta de prestador con el correo ${p.correo} y podrá publicar servicios en las categorías que marcó.${faltaTitulo(p) ? ' Ojo: postula a Veterinaria a domicilio y no adjuntó su título de médico veterinario.' : ''}`)) return NADA;
    const r = await Datos.aprobarPostulacion(p.id);
    await Datos.recargar(); pintarCuenta(); render();
    mostrarAprobacion(r, p.nombre);
    return NADA;
  },
  async 'rechazar-postulacion'(el) {
    const p = S.postulaciones.find(x => x.id === el.dataset.postulacion);
    const motivo = prompt(`Rechazar la postulación de ${p.nombre}. Motivo (opcional, queda solo en el panel):`, '');
    if (motivo === null) return NADA;
    await Datos.rechazarPostulacion(p.id, motivo.trim());
    toast(`Postulación de ${p.nombre} rechazada`);
  },
  async 'nuevo-enlace'(el) {
    const p = S.postulaciones.find(x => x.id === el.dataset.postulacion);
    mostrarAprobacion(await Datos.nuevoEnlace(p.id), p.nombre);
    return NADA;
  },
  'ir-saldo'() { if ($('#modal').open) $('#modal').close(); ir('#/saldo'); return NADA; },
  async 'revisar-recarga'(el) {
    const x = RECARGAS_POR_REVISAR.find(y => y.id === el.dataset.recarga);
    if (!x) return;
    const aprobar = el.dataset.ok === '1';
    let nota = null;
    if (aprobar) {
      if (!confirm(`¿Viste ${fmt(x.monto)} de ${x.referencia} en la cuenta de Walvo? Se abonan al saldo de ${x.usuarioNombre}.`)) return NADA;
    } else {
      nota = prompt('La transferencia no llegó. Motivo para el cliente (opcional):', 'No vimos la transferencia en la cuenta de Walvo.');
      if (nota === null) return NADA;
    }
    await Datos.revisarRecarga(x.id, aprobar, nota);
    toast(aprobar ? `Se abonaron ${fmt(x.monto)} al saldo de ${x.usuarioNombre}` : 'Transferencia rechazada');
  },
  async 'copiar-invitacion'() {
    const campo = $('#enlace-invitacion');
    try { await navigator.clipboard.writeText(campo.value); toast('Enlace copiado'); } catch (e) { campo.select(); }
    return NADA;
  },
  async 'copiar-enlace'() {
    const campo = $('#modal input[readonly]');
    try { await navigator.clipboard.writeText(campo.value); toast('Enlace copiado'); } catch (e) { campo.select(); }
    return NADA;
  },
  'ver-foto'(el) {
    const m = $('#modal');
    m.innerHTML = `<div class="modal-body foto-grande">
      <div class="modal-head"><h2 style="margin:0">Foto de ${esc(el.dataset.autor)}</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">${ico('x')}</button></div>
      <img src="${esc(el.dataset.src)}" alt="Foto del trabajo terminado que subió ${esc(el.dataset.autor)}">
    </div>`;
    if (!m.open) m.showModal();
    return NADA;
  },
  async 'ver-doc'(el) {
    const ventana = window.open('', '_blank');   // se abre antes de esperar, para que el navegador no la bloquee
    const url = await Datos.enlaceDocumento(el.dataset.ruta, el.dataset.bucket || 'documentos');
    if (ventana) { ventana.opener = null; ventana.location.href = url; } else location.href = url;
    return NADA;
  },
};
// Controles de demostración (solo en modo local): simulan lo que haría la otra parte.
for (const a of ['sim-aceptar', 'sim-vencer', 'sim-iniciar', 'sim-codigo', 'sim-fin']) {
  ACCIONES[a] = async (el, r) => { toast(await Datos.simular(a, r)); };
}

const FORMULARIOS = {
  buscar(f, d) { ir('#/servicios?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString()); return NADA; },
  filtros(f, d) { ir('#/servicios?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString()); return NADA; },
  contratar(f, d) {
    // Con el mapa cargado, el lugar se marca en él; si no se pudo cargar, basta la dirección escrita.
    if (MAPA.disponible() && !REGLAS.coordenadasValidas(d.latitud, d.longitud)) {
      toast('Marca en el mapa dónde se hará el servicio, o busca la dirección que escribiste', true); return NADA;
    }
    if (!d.fecha || !d.hora) { toast('Elige en el calendario un día y una hora libres', true); return NADA; }
    abrirPago({ servicioId: f.dataset.id, ...d });
    return NADA;
  },
  async pagar(f, d) {
    const id = await Datos.contratar({ ...abrirPago.datos, metodo: REGLAS.PAGO_CON_SALDO });
    $('#modal').close();
    toast('Pago recibido. Tu dinero queda en custodia.');
    await Datos.recargar();
    ir('#/reserva/' + id);
    return NADA;
  },
  async mensaje(f, d, r) {
    const texto = (d.texto || '').trim();
    if (!texto) return NADA;
    if (await Datos.mensaje(r, texto)) toast('Ocultamos un dato de contacto de tu mensaje', true);
  },
  async codigo(f, d, r) {
    if (!await Datos.confirmarCodigo(r, d.codigo)) { toast('El código no coincide. Pídelo de nuevo al cliente.', true); return; }
    toast(`Servicio confirmado. Se pagan ${fmt(desgloseDe(r).neto)} a tu cuenta.`);
  },
  async calificar(f, d, r) {
    const fotos = Array.from(f.querySelector('input[name="fotos"]')?.files || []);
    const problema = FOTOS_RESENA.revisar(fotos);
    if (problema) { toast(problema, true); return NADA; }
    await Datos.calificar(r, Number(d.puntaje), d.comentario, fotos);
    toast(fotos.length ? 'Reseña publicada con tus fotos' : 'Reseña publicada');
  },
  async 'recarga-transferencia'(f, d) {
    await Datos.avisarTransferencia(Number(d.monto), (d.referencia || '').trim());
    toast('Aviso enviado. Abonaremos tu saldo cuando veamos la transferencia.');
  },
  async 'recarga-webpay'(f, d) {
    const r = await Datos.recargarWebpay(Number(d.monto));
    if (r.simulado) { toast(`Recarga simulada: se abonaron ${fmt(Number(d.monto))} a tu saldo`); return; }
    // Webpay pide que el navegador le envíe el token con un formulario POST. Solo a una dirección de Transbank.
    const destino = new URL(r.url);
    if (destino.protocol !== 'https:' || !/(^|\.)transbank\.cl$/.test(destino.hostname)) throw new Error('La dirección de pago no es de Transbank');
    const ida = document.createElement('form');
    ida.method = 'POST'; ida.action = r.url;
    const campo = document.createElement('input');
    campo.type = 'hidden'; campo.name = 'token_ws'; campo.value = r.token;
    ida.append(campo); document.body.append(ida); ida.submit();
    return NADA;
  },
  async reclamar(f, d, r) { await Datos.reclamar(r, d.motivo, d.texto); toast('Reclamo enviado. La garantía queda retenida mientras lo revisamos.'); },
  async postular(f, d) {
    const fd = new FormData(f);
    const falta = faltaEnPostulacion({ categorias: fd.getAll('categorias'), comunas: fd.getAll('comunas'), servicioDetalle: d.servicio_detalle });
    if (falta) { toast(falta, true); return NADA; }
    vistaOfrecer.resultado = await Datos.enviarPostulacion(f, {
      tipo: d.tipo, nombre: d.nombre.trim(), rut: d.rut.trim(), contacto: d.contacto.trim(), correo: d.correo.trim(),
      telefono: (d.telefono || '').trim(), descripcion: d.descripcion.trim(), servicioDetalle: d.servicio_detalle.trim() });
    await Datos.recargar();
    ir('#/ofrecer?ok=1');
    return NADA;
  },
  async 'subir-doc'(f, d) {
    await Datos.subirDocumento(SESION.prestadorId, d.tipo, f.querySelector('input[type="file"]').files[0]);
    toast('Documento enviado');
  },
  async servicio(f, d) {
    const horarios = JSON.parse(d.horarios || '{}');
    if (!Object.keys(horarios).length) { toast('Marca en el calendario al menos un día con su horario', true); return NADA; }
    if (d.urgencia && !permiteUrgencia(d.cat)) { toast(`${categoria(d.cat).nombre} no admite servicios de urgencia. Desmarca la casilla o elige otra categoría`, true); return NADA; }
    await Datos.crearServicio({ cat: d.cat, nombre: d.nombre.trim(), precio: Number(d.precio), unidad: d.unidad,
      duracionMin: d.duracion ? Number(d.duracion) : null, incluye: d.incluye.split('\n').map(x => x.trim()).filter(Boolean),
      urgencia: !!d.urgencia }, horarios);
    delete AGENDAS.nuevo;
    toast('Servicio publicado con sus horarios');
  },
  async 'editar-servicio'(f, d) {
    await Datos.editarServicio(f.dataset.servicio, d);
    panelServicios.elegido = null;
    toast('Cambios guardados');
  },
  async horarios(f, d) {
    const id = f.dataset.servicio;
    const horarios = JSON.parse(d.horarios || '{}');
    if (!Object.keys(horarios).length && !confirm('Sin horarios, los clientes no podrán contratar este servicio. ¿Guardar igual?')) return NADA;
    await Datos.guardarHorarios(id, horarios);
    delete AGENDAS[id];
    panelServicios.editando = null;
    toast('Horarios guardados');
  },
  async entrar(f, d) {
    await Datos.entrar(d.correo.trim(), d.clave, d.perfil);
    $('#modal').close();
    toast(`Hola, ${SESION.usuario.nombre.split(' ')[0]}`);
    await Datos.recargar();
    ir(inicioRol(S.rol));
  },
  async registrar(f, d) {
    if (d.codigo && !REGLAS.codigoInvitacionValido(d.codigo)) { toast('El código de invitación tiene 6 letras o números. Revísalo o deja el campo vacío.', true); return NADA; }
    const dentro = await Datos.registrar(d.nombre.trim(), d.correo.trim(), d.clave, d.codigo || '');
    $('#modal').close();
    if (!dentro) { toast('Te enviamos un correo para confirmar tu cuenta. Ábrelo y vuelve a entrar.'); return NADA; }
    toast('Cuenta creada. Ya puedes contratar.');
    await Datos.recargar();
    ir(inicioRol(S.rol));
  },
  async 'usar-codigo'(f, d) {
    if (!REGLAS.codigoInvitacionValido(d.codigo)) { toast('El código tiene 6 letras o números. Revísalo.', true); return NADA; }
    await Datos.usarCodigo(d.codigo);
    toast(`Listo. Recibes ${fmt(CONFIG.bonoReferido)} de saldo cuando termine tu primer servicio.`);
  },
  async 'punto-partida'(f, d) {
    if (!REGLAS.coordenadasValidas(d.latitud, d.longitud)) { toast('Toca el mapa en tu punto de partida, o busca una dirección', true); return NADA; }
    await Datos.guardarPuntoPartida({ lat: Number(d.latitud), lng: Number(d.longitud), referencia: d.referencia,
      rendimientoKmL: d.rendimiento ? Number(d.rendimiento) : null });
    toast('Guardamos tu punto de partida. Tus solicitudes ya muestran la distancia.');
  },
  async 'crear-clave'(f, d) {
    if (d.clave !== d.repetida) { toast('Las dos claves no coinciden.', true); return NADA; }
    await Datos.crearClave(d.clave);
    toast('Listo, guardamos tu clave.');
    ir(inicioRol(S.rol));
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACCIONES[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  const r = el.dataset.id ? S.reservas.find(x => x.id === el.dataset.id) : null;
  ejecutar(() => fn(el, r));
});

document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = FORMULARIOS[f.dataset.form];
  if (!fn) return;
  const datos = Object.fromEntries(new FormData(f));
  const r = f.dataset.id ? S.reservas.find(x => x.id === f.dataset.id) : null;
  ejecutar(() => fn(f, datos, r));
});

$('#rol').addEventListener('change', e => {
  S.rol = e.target.value;
  if (enNube()) localStorage.setItem(claveRol(), S.rol); else guardar();
  ir(inicioRol(S.rol));
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') e.target.close(); });
// Vista previa de las fotos elegidas para una reseña.
document.addEventListener('change', e => {
  const campo = e.target.closest('input[type="file"][data-previa]');
  const previa = campo && document.getElementById(campo.dataset.previa);
  if (!previa) return;
  previa.querySelectorAll('img').forEach(i => URL.revokeObjectURL(i.src));
  const archivos = Array.from(campo.files || []);
  const problema = FOTOS_RESENA.revisar(archivos);
  if (problema) { toast(problema, true); campo.value = ''; previa.replaceChildren(); return; }
  previa.replaceChildren(...archivos.map(a => Object.assign(document.createElement('img'), { src: URL.createObjectURL(a), alt: a.name })));
});

/* ---------- inicio ---------- */
document.documentElement.dataset.theme = localStorage.getItem(STORE + '-tema')
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

let listo = false;
window.addEventListener('hashchange', () => { if (listo) render(); });

// Enlace de invitación (?invita=CODIGO): se guarda el código para la cuenta nueva y se limpia la dirección.
{
  const params = new URLSearchParams(location.search);
  const invita = params.get('invita');
  if (invita) {
    if (REGLAS.codigoInvitacionValido(invita)) localStorage.setItem(CLAVE_INVITACION, REGLAS.normalizarCodigo(invita));
    params.delete('invita');
    history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params : '') + location.hash);
  }
}

(async () => {
  const app = $('#app');
  app.innerHTML = `<div class="card empty">${ico('clock')}<p>Cargando Walvo…</p></div>`;
  if (Datos === Local && configurado()) {
    toast('No se pudo cargar la librería de Supabase. El prototipo usa los datos de ejemplo del navegador.', true);
  }
  try {
    await Datos.iniciar();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<div class="card empty" style="max-width:640px;margin:40px auto">${ico('x')}
      <h1 style="font-size:1.6rem;color:var(--tinta)">No pudimos cargar los datos de Supabase</h1>
      <p>${esc(textoError(e))}</p>
      <p class="small">Revisa que js/config.js tenga la URL y la clave pública de tu proyecto, y que cargaste las migraciones y el seed (ver README).</p>
      <button class="btn" onclick="location.reload()">Reintentar</button></div>`;
    return;
  }
  // Al volver del correo de confirmación, Supabase deja la sesión en la URL; ya la leyó, así que se limpia.
  if (/access_token=|error_description=|[?&]code=/.test(location.href)) {
    history.replaceState(null, '', location.pathname + '#/');
  }
  Datos.alCambiar = () => { pintarCuenta(); render(); };
  pintarCuenta();
  render();
  listo = true;
})();
