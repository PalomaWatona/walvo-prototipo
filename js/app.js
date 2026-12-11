// Walvo · prototipo web (HTML, CSS y JavaScript sin dependencias).
// Los datos se guardan en el navegador (localStorage) para poder probar los flujos completos.

const COMISION = 0.12;      // comisión de Walvo por servicio
const RETENCION = 0.15;     // retención de garantía
const DIAS_GARANTIA = 14;
const STORE = 'walvo-prototipo-v1';
const FLUJO = ['Pagado', 'Aceptado', 'En curso', 'Confirmado', 'Garantía vigente', 'Cerrado'];
const HORAS = ['08:00', '09:00', '10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'];

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const fmt = n => clp.format(Math.round(n));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fFecha = iso => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fMomento = iso => { const d = new Date(iso); return `${fFecha(d.toISOString())} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const iniciales = n => n.replace(/(SpA|Ltda\.?|Dra?\.)/g, '').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const estrellas = r => '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r));

const prestador = id => PRESTADORES.find(p => p.id === id);
const servicio = id => SERVICIOS.find(s => s.id === id);
const categoria = id => CATEGORIAS.find(c => c.id === id);
const desglose = monto => {
  const comision = Math.round(monto * COMISION), retencion = Math.round(monto * RETENCION);
  return { monto, comision, retencion, neto: monto - comision - retencion };
};

/* ---------- estado ---------- */
function estadoInicial() {
  return { rol: 'cliente', reservas: reservasSeed(), postulaciones: postulacionesSeed(), resenas: RESENAS_SEED.slice(), seq: 1006 };
}
function cargar() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && Array.isArray(s.reservas)) return s;
  } catch (e) { /* datos dañados: se reinicia */ }
  return estadoInicial();
}
let S = cargar();
const guardar = () => localStorage.setItem(STORE, JSON.stringify(S));

function setEstado(r, estado, nota) {
  r.estado = estado;
  r.historial.push({ estado, fecha: new Date().toISOString(), ...(nota ? { nota } : {}) });
}

/* ---------- interfaz común ---------- */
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
  'Cerrado': '', 'Rechazado': 'bad', 'Cancelado': 'bad', 'Reembolsado': 'bad', 'En disputa': 'bad',
};
const badgeEstado = e => `<span class="badge ${BADGE_ESTADO[e] ?? ''}">${esc(e)}</span>`;

function avatar(p, lg = false) {
  return `<span class="avatar${lg ? ' lg' : ''}" style="background:${p.color}" aria-hidden="true">${esc(iniciales(p.nombre))}</span>`;
}
function selloPrestador(p) {
  return `<span class="badge ver">✔ Verificado</span> <span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>`;
}
function tarjetaServicio(s) {
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  return `<a class="card svc" href="#/servicio/${s.id}">
    <span class="muted small">${c.icono} ${esc(c.nombre)}</span>
    <span class="title">${esc(s.nombre)}</span>
    <span class="prov">${avatar(p)}<span><strong>${esc(p.nombre)}</strong><br><span class="small"><span class="stars">★</span> ${p.rating.toFixed(1)} · ${p.resenas} reseñas</span></span></span>
    <span>${selloPrestador(p)}</span>
    <span class="foot"><span><span class="price">${fmt(s.precio)}</span> <span class="muted small">/ ${esc(s.unidad)}</span></span><span class="badge">${esc(s.duracion)}</span></span>
  </a>`;
}
const vacio = (ico, texto, extra = '') => `<div class="card empty"><div class="ico">${ico}</div><p>${texto}</p>${extra}</div>`;

const NAV = {
  cliente: [['#/', 'Inicio'], ['#/servicios', 'Servicios'], ['#/mis-servicios', 'Mis servicios'], ['#/ofrecer', 'Ofrece tus servicios']],
  prestador: [['#/panel/solicitudes', 'Solicitudes'], ['#/panel/cobros', 'Cobros'], ['#/panel/equipo', 'Equipo'], ['#/panel/servicios', 'Mis servicios']],
  admin: [['#/admin/resumen', 'Resumen'], ['#/admin/verificaciones', 'Verificaciones'], ['#/admin/disputas', 'Disputas'], ['#/admin/chat', 'Chat marcado']],
};
const INICIO_ROL = { cliente: '#/', prestador: '#/panel/solicitudes', admin: '#/admin/resumen' };

function pintarNav(ruta) {
  $('#nav').innerHTML = NAV[S.rol].map(([h, t]) => {
    const activo = h === '#/' ? ruta === '/' : ('#' + ruta).startsWith(h);
    return `<a href="${h}"${activo ? ' class="active" aria-current="page"' : ''}>${t}</a>`;
  }).join('');
  $('#rol').value = S.rol;
}

/* ---------- vistas: cliente ---------- */
function vistaInicio() {
  const destacados = [...SERVICIOS].sort((a, b) => prestador(b.prestadorId).rating - prestador(a.prestadorId).rating).slice(0, 6);
  return `
  <section class="hero">
    <div>
      <span class="pill">Pago protegido · Prestadores verificados</span>
      <h1>Servicios para tu hogar, tu mascota y tu auto, con precio fijo.</h1>
      <p>Contrata en minutos, paga en la app y el dinero se libera solo cuando confirmas que el trabajo está listo.</p>
      <form class="search" data-form="buscar" role="search">
        <input name="q" placeholder="¿Qué necesitas? Ej: aseo, peluquería canina" aria-label="Qué necesitas">
        <select name="comuna" aria-label="Comuna"><option value="">Todas las comunas</option>${COMUNAS.map(c => `<option>${c}</option>`).join('')}</select>
        <button class="btn accent">Buscar</button>
      </form>
    </div>
    <div class="hero-card" aria-hidden="true">
      <strong>Así se ve tu pago</strong>
      <div class="mini"><small>Aseo residencial · 4 h</small><strong>${fmt(32000)}</strong> <span class="badge info">En custodia</span></div>
      <div class="mini"><small>Código de confirmación</small><strong style="letter-spacing:.3em">7 3 9 0</strong></div>
      <div class="mini"><small>Garantía de satisfacción</small><strong>${DIAS_GARANTIA} días</strong> <span class="badge ok">Vigente</span></div>
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2>Categorías</h2><a href="#/servicios">Ver todos los servicios →</a></div>
    <div class="cats">${CATEGORIAS.map(c => `<a class="cat" href="#/servicios?cat=${c.id}"><span class="ico">${c.icono}</span><strong>${c.nombre}</strong><span class="muted">${c.desc}</span></a>`).join('')}</div>
  </section>

  <section class="section">
    <h2>Cómo funciona</h2>
    <div class="steps">
      <div class="step"><strong>Elige un servicio con precio fijo</strong><p class="muted small">Sabes cuánto pagarás antes de contratar. Ves el nombre y el RUT de quien te atiende.</p></div>
      <div class="step"><strong>Paga en la app</strong><p class="muted small">El dinero queda en custodia. Si el prestador no acepta en 24 horas, se devuelve completo.</p></div>
      <div class="step"><strong>Confirma con tu código</strong><p class="muted small">Cuando el trabajo esté listo, entregas tu código y recién ahí se libera el pago.</p></div>
      <div class="step"><strong>Garantía de ${DIAS_GARANTIA} días</strong><p class="muted small">Si algo quedó mal, reclamas desde la app y se repite el servicio sin costo de mano de obra.</p></div>
    </div>
  </section>

  <section class="section">
    <div class="section-head"><h2>Mejor evaluados</h2></div>
    <div class="grid cols-3">${destacados.map(tarjetaServicio).join('')}</div>
  </section>

  <section class="section cta-band">
    <div><h2>¿Tienes una empresa o trabajas por tu cuenta?</h2><p class="muted" style="margin:0">Recibe clientes sin costo de captación: solo pagas una comisión cuando el servicio ya está pagado.</p></div>
    <a class="btn primary" href="#/ofrecer">Ofrece tus servicios</a>
  </section>`;
}

function vistaServicios(q) {
  const orden = q.orden || 'rating';
  let lista = SERVICIOS.filter(s => {
    const p = prestador(s.prestadorId);
    if (q.cat && s.cat !== q.cat) return false;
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
  return `
  <h1>Servicios</h1>
  <div class="layout-side">
    <aside class="card filters">
      <form data-form="filtros">
        <h3>Buscar</h3>
        <input name="q" value="${esc(q.q || '')}" placeholder="Ej: lavado, manicure" aria-label="Buscar servicio">
        <h3>Comuna</h3>
        <select name="comuna" aria-label="Comuna"><option value="">Todas</option>${COMUNAS.map(c => `<option${q.comuna === c ? ' selected' : ''}>${c}</option>`).join('')}</select>
        <h3>Ordenar por</h3>
        <select name="orden" aria-label="Ordenar">
          <option value="rating"${orden === 'rating' ? ' selected' : ''}>Mejor calificación</option>
          <option value="precio-asc"${orden === 'precio-asc' ? ' selected' : ''}>Menor precio</option>
          <option value="precio-desc"${orden === 'precio-desc' ? ' selected' : ''}>Mayor precio</option>
        </select>
        <input type="hidden" name="cat" value="${esc(q.cat || '')}">
        <button class="btn primary block" style="margin-top:14px">Aplicar</button>
      </form>
    </aside>
    <div>
      <div class="chips" style="margin-bottom:14px">
        <a class="chip${!q.cat ? ' active' : ''}" href="${enlace({ cat: '' })}">Todas</a>
        ${CATEGORIAS.map(c => `<a class="chip${q.cat === c.id ? ' active' : ''}" href="${enlace({ cat: c.id })}">${c.icono} ${c.nombre}</a>`).join('')}
      </div>
      <p class="muted small">${lista.length} servicio${lista.length === 1 ? '' : 's'}${q.comuna ? ' en ' + esc(q.comuna) : ''}</p>
      ${lista.length ? `<div class="grid cols-3">${lista.map(tarjetaServicio).join('')}</div>`
      : vacio('🔍', 'No encontramos servicios con esos filtros.', '<a class="btn" href="#/servicios">Limpiar filtros</a>')}
    </div>
  </div>`;
}

function bloqueResenas(pid, max = 5) {
  const rs = S.resenas.filter(r => r.prestadorId === pid).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, max);
  if (!rs.length) return '<p class="muted">Aún no hay reseñas.</p>';
  return rs.map(r => `<div class="review"><span class="stars">${estrellas(r.puntaje)}</span> <strong>${esc(r.autor)}</strong> <span class="muted small">· ${fFecha(r.fecha)}</span><br>${esc(r.comentario)}</div>`).join('');
}

function vistaServicio(id) {
  const s = servicio(id);
  if (!s) return vacio('🤔', 'Este servicio no existe.', '<a class="btn" href="#/servicios">Ver servicios</a>');
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  const otros = SERVICIOS.filter(x => x.prestadorId === p.id && x.id !== s.id);
  const formulario = S.rol !== 'cliente'
    ? `<div class="note warn">Cambia a la vista <strong>Cliente</strong> (arriba a la derecha) para contratar.</div>`
    : `<form data-form="contratar" data-id="${s.id}">
        <label class="field"><span>Comuna</span><select name="comuna" required>${p.comunas.map(x => `<option>${x}</option>`).join('')}</select></label>
        <label class="field"><span>Dirección</span><input name="direccion" required placeholder="Calle, número, depto" autocomplete="street-address"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <label class="field"><span>Fecha</span><input type="date" name="fecha" required min="${diasDesdeHoy(1)}" value="${diasDesdeHoy(2)}"></label>
          <label class="field"><span>Hora</span><select name="hora">${HORAS.map(h => `<option${h === '10:00' ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
        </div>
        <label class="field"><span>Indicaciones (opcional)</span><textarea name="nota" placeholder="Ej: hay un perro en el patio"></textarea></label>
        <button class="btn primary block">Continuar al pago</button>
      </form>`;
  return `
  <div class="crumbs"><a href="#/servicios">Servicios</a> › <a href="#/servicios?cat=${c.id}">${c.nombre}</a> › ${esc(s.nombre)}</div>
  <div class="layout-2">
    <div>
      <div class="card">
        <span class="muted small">${c.icono} ${c.nombre}</span>
        <h1 style="font-size:1.8rem">${esc(s.nombre)}</h1>
        <dl class="kv">
          <dt>Unidad de cobro</dt><dd>${esc(s.unidad)}</dd>
          <dt>Duración estimada</dt><dd>${esc(s.duracion)}</dd>
          <dt>Garantía</dt><dd>${DIAS_GARANTIA} días de satisfacción de la mano de obra</dd>
        </dl>
        <h3 style="margin-top:18px">Qué incluye</h3>
        <ul class="list-plain">${s.incluye.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
      </div>
      <div class="card">
        <h2>Quién presta el servicio</h2>
        <div class="prov">${avatar(p, true)}<div><a href="#/prestador/${p.id}"><strong style="font-size:1.1rem">${esc(p.nombre)}</strong></a><br>
          <span class="muted small">RUT ${esc(p.rut)} · en Walvo desde ${p.desde}</span><br>${selloPrestador(p)}</div></div>
        <p style="margin-top:12px">${esc(p.bio)}</p>
        <p class="muted small" style="margin:0">Atiende en: ${p.comunas.join(', ')}</p>
      </div>
      <div class="card">
        <h2><span class="stars">★</span> ${p.rating.toFixed(1)} · ${p.resenas} reseñas</h2>
        ${bloqueResenas(p.id)}
      </div>
      ${otros.length ? `<div class="section"><h2>Otros servicios de ${esc(p.nombre)}</h2><div class="grid cols-3">${otros.map(tarjetaServicio).join('')}</div></div>` : ''}
    </div>
    <aside class="card price-box sticky">
      <div class="big num">${fmt(s.precio)}</div>
      <p class="muted">Precio fijo · ${esc(s.unidad)}</p>
      ${formulario}
      <p class="muted small" style="margin:12px 0 0">🔒 Tu pago queda en custodia hasta que confirmes el servicio con tu código.</p>
    </aside>
  </div>`;
}

function vistaPrestador(id) {
  const p = prestador(id);
  if (!p) return vacio('🤔', 'Este prestador no existe.');
  return `
  <div class="card">
    <div class="prov">${avatar(p, true)}<div><h1 style="font-size:1.7rem;margin:0">${esc(p.nombre)}</h1>
      <span class="muted">RUT ${esc(p.rut)} · en Walvo desde ${p.desde}</span><br>${selloPrestador(p)}
      <span class="badge"><span class="stars">★</span> ${p.rating.toFixed(1)} · ${p.resenas} reseñas</span></div></div>
    <p style="margin-top:14px">${esc(p.bio)}</p>
    <dl class="kv"><dt>Comunas</dt><dd>${p.comunas.join(', ')}</dd>
    ${p.tecnicos ? `<dt>Técnicos</dt><dd>${p.tecnicos.length} técnicos verificados</dd>` : ''}</dl>
  </div>
  <div class="section"><h2>Servicios</h2><div class="grid cols-3">${SERVICIOS.filter(s => s.prestadorId === id).map(tarjetaServicio).join('')}</div></div>
  <div class="section card"><h2>Reseñas</h2>${bloqueResenas(id, 10)}</div>`;
}

function tarjetaReserva(r, quien) {
  const s = servicio(r.servicioId), p = prestador(r.prestadorId);
  return `<a class="card svc" href="#/reserva/${r.id}">
    <span class="foot"><span class="muted small">${r.id}</span>${badgeEstado(r.estado)}</span>
    <span class="title">${esc(s.nombre)}</span>
    <span class="muted small">${quien === 'cliente' ? esc(p.nombre) : esc(r.clienteNombre) + ' · ' + esc(r.comuna)}</span>
    <span class="foot"><span>📅 ${fFecha(r.fecha)} · ${r.hora}</span><strong class="num">${fmt(r.monto)}</strong></span>
  </a>`;
}

function vistaMisServicios() {
  const mias = S.reservas.filter(r => r.clienteId === CLIENTE_ACTUAL.id).sort((a, b) => b.id.localeCompare(a.id));
  const activas = mias.filter(r => ['Pagado', 'Aceptado', 'En curso', 'En disputa'].includes(r.estado));
  const resto = mias.filter(r => !activas.includes(r));
  return `
  <h1>Mis servicios</h1>
  <p class="muted">Hola, ${esc(CLIENTE_ACTUAL.nombre)}. Aquí ves el estado de cada servicio y de tu dinero.</p>
  <h2>En curso</h2>
  ${activas.length ? `<div class="grid cols-3">${activas.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>`
    : vacio('📭', 'No tienes servicios en curso.', '<a class="btn primary" href="#/servicios">Buscar un servicio</a>')}
  <h2 class="section">Historial</h2>
  ${resto.length ? `<div class="grid cols-3">${resto.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>` : '<p class="muted">Sin servicios anteriores.</p>'}`;
}

/* ---------- detalle de una reserva (los tres roles) ---------- */
function estadoDinero(r) {
  const d = desglose(r.monto);
  switch (r.estado) {
    case 'Pagado': case 'Aceptado': case 'En curso':
      return ['info', `🔒 ${fmt(r.monto)} en custodia en la pasarela. Se libera cuando el cliente entrega el código de confirmación.`];
    case 'Garantía vigente':
      return ['ok', `✅ Se liquidaron ${fmt(d.neto)} al prestador. ${fmt(d.retencion)} quedan retenidos como garantía hasta el ${fFecha(r.garantiaVence)}.`];
    case 'Cerrado':
      return r.reembolso
        ? ['ok', `Caso cerrado. Se devolvieron ${fmt(r.reembolso)} al cliente desde la retención de garantía.`]
        : ['ok', `Caso cerrado. El prestador recibió ${fmt(d.monto - d.comision)} en total (incluida la retención liberada).`];
    case 'En disputa':
      return ['warn', `⚖️ ${fmt(r.historial.some(h => h.estado === 'Confirmado') ? d.retencion : r.monto)} retenidos mientras Walvo media el reclamo.`];
    default:
      return ['bad', `↩️ Reembolso total de ${fmt(r.monto)} al medio de pago del cliente.`];
  }
}

function stepper(r) {
  const hechos = new Set(r.historial.map(h => h.estado));
  const enFlujo = FLUJO.includes(r.estado);
  return `<div class="stepper">${FLUJO.map(e => {
    const cls = enFlujo && e === r.estado ? 'now' : hechos.has(e) ? 'done' : '';
    return `<div class="${cls}">${e}</div>`;
  }).join('')}</div>`;
}

function contieneContacto(t) {
  return /(\+?56[\s.-]?)?9[\s.-]?\d{4}[\s.-]?\d{4}/.test(t) || /\d{8,}/.test(t.replace(/[\s.-]/g, ''))
    || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)
    || /(whats?app|wsp|instagram|telegram|cuenta (rut|corriente|vista)|transfi[eé]reme|transferencia|por fuera)/i.test(t);
}

function bloqueChat(r) {
  const yo = S.rol === 'cliente' ? 'cliente' : S.rol === 'prestador' ? 'prestador' : null;
  const otro = S.rol === 'cliente' ? prestador(r.prestadorId).nombre : r.clienteNombre;
  const msgs = r.mensajes.map(m => {
    if (m.autor === 'sistema') return `<div class="msg sys">${esc(m.texto)}</div>`;
    const quien = m.autor === 'cliente' ? r.clienteNombre : prestador(r.prestadorId).nombre;
    return `<div class="msg${m.autor === yo ? ' mine' : ''}${m.marcado && S.rol === 'admin' ? ' flag' : ''}">
      ${S.rol === 'admin' || m.autor !== yo ? `<strong class="small">${esc(quien)}</strong><br>` : ''}${esc(m.texto)}<time>${fMomento(m.fecha)}</time></div>`;
  }).join('');
  const cerrado = ['Cerrado', 'Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado);
  return `<div class="card">
    <h2>Chat${yo ? ' con ' + esc(otro) : ''}</h2>
    <div class="chat" id="chat">${msgs || '<p class="muted small">Aún no hay mensajes.</p>'}</div>
    ${yo && !cerrado ? `<form class="chat-form" data-form="mensaje" data-id="${r.id}">
      <input name="texto" placeholder="Escribe un mensaje" autocomplete="off" required aria-label="Mensaje">
      <button class="btn primary">Enviar</button></form>
      <p class="muted small" style="margin:8px 0 0">Antes del primer servicio se bloquean teléfonos, correos y datos bancarios. Prueba escribiendo un número de celular.</p>`
      : S.rol === 'admin' ? '<p class="muted small">Vista de solo lectura para mediación.</p>' : ''}
  </div>`;
}

function accionesCliente(r) {
  const s = servicio(r.servicioId);
  let html = '';
  if (['Aceptado', 'En curso'].includes(r.estado)) {
    html += `<div class="card"><h2>Tu código de confirmación</h2>
      <div class="code" aria-label="Código ${r.codigo.split('').join(' ')}">${r.codigo}</div>
      <p class="muted small" style="margin:10px 0 0">Entrégalo al prestador <strong>solo cuando el trabajo esté terminado</strong>. Al ingresarlo se libera el pago.</p></div>`;
  }
  if (r.estado === 'Pagado') {
    html += `<div class="card"><div class="note">Esperando que ${esc(prestador(r.prestadorId).nombre)} acepte. Si no responde en 24 horas, te devolvemos el pago completo.</div></div>`;
  }
  if (['Pagado', 'Aceptado'].includes(r.estado)) {
    html += `<div class="card"><h3>¿Cambio de planes?</h3><p class="muted small">Cancelación sin costo hasta 24 horas antes del servicio.</p>
      <button class="btn danger" data-action="cancelar" data-id="${r.id}">Cancelar y pedir reembolso</button></div>`;
  }
  if (['Garantía vigente', 'Cerrado'].includes(r.estado) && !r.calificado) {
    html += `<div class="card"><h2>Califica el servicio</h2>
      <form data-form="calificar" data-id="${r.id}">
        <div class="rate" role="radiogroup" aria-label="Puntaje">${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="st${n}" name="puntaje" value="${n}"${n === 5 ? ' checked' : ''}><label for="st${n}" title="${n} estrellas">★</label>`).join('')}</div>
        <label class="field"><span>Comentario</span><textarea name="comentario" required placeholder="¿Cómo te fue?"></textarea></label>
        <button class="btn primary">Publicar reseña</button></form></div>`;
  }
  if (r.estado === 'Garantía vigente') {
    html += `<div class="card"><h3>¿Algo quedó mal?</h3><p class="muted small">Tienes garantía hasta el ${fFecha(r.garantiaVence)}. Primero se pide al mismo prestador que corrija sin costo de mano de obra.</p>
      <form data-form="reclamar" data-id="${r.id}"><label class="field"><span>Describe el problema</span><textarea name="texto" required></textarea></label>
      <label class="field"><span>Fotos (opcional)</span><input type="file" accept="image/*" multiple></label>
      <button class="btn danger">Enviar reclamo</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    html += `<div class="card"><div class="note warn"><strong>Reclamo en revisión.</strong> ${esc(r.reclamo?.texto || '')}<br>El equipo de Walvo revisará el chat y las evidencias y te contactará.</div></div>`;
  }
  // Controles de demostración para recorrer el flujo sin cambiar de rol
  const demo = [];
  if (r.estado === 'Pagado') demo.push(['sim-aceptar', 'El prestador acepta']);
  if (r.estado === 'Aceptado') demo.push(['sim-iniciar', 'El prestador inicia el servicio']);
  if (r.estado === 'En curso') demo.push(['sim-codigo', 'El prestador ingresa tu código']);
  if (r.estado === 'Garantía vigente') demo.push(['sim-fin', `Pasan los ${DIAS_GARANTIA} días de garantía`]);
  if (demo.length) {
    html += `<div class="demo-box" style="margin-top:16px"><h3>⚡ Controles de demostración</h3>
      <p class="small">Simulan lo que haría la otra parte. ${r.prestadorId === PRESTADOR_ACTUAL ? 'También puedes cambiar a «Empresa prestadora» arriba.' : ''}</p>
      <div class="btn-row">${demo.map(([a, t]) => `<button class="btn sm" data-action="${a}" data-id="${r.id}">${t}</button>`).join('')}</div></div>`;
  }
  return html;
}

function accionesPrestador(r) {
  const p = prestador(r.prestadorId);
  if (r.estado === 'Pagado') {
    return `<div class="card"><h2>Nueva solicitud</h2><p>El cliente ya pagó ${fmt(r.monto)}; el dinero está en custodia.</p>
      <label class="field"><span>Asignar técnico</span><select id="tecnico">${(p.tecnicos || [p.nombre]).map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
      <div class="btn-row"><button class="btn primary" data-action="aceptar" data-id="${r.id}">Aceptar</button>
      <button class="btn danger" data-action="rechazar" data-id="${r.id}">Rechazar</button></div></div>`;
  }
  if (r.estado === 'Aceptado') {
    return `<div class="card"><h2>Servicio agendado</h2><p>${fFecha(r.fecha)} a las ${r.hora} · técnico: <strong>${esc(r.tecnico)}</strong></p>
      <button class="btn primary" data-action="iniciar" data-id="${r.id}">Marcar llegada e iniciar</button></div>`;
  }
  if (r.estado === 'En curso') {
    return `<div class="card"><h2>Confirmar término</h2><p class="muted small">Pide al cliente su código de 4 dígitos al terminar. (En este prototipo el código es <strong>${r.codigo}</strong>.)</p>
      <form data-form="codigo" data-id="${r.id}" class="chat-form"><input name="codigo" inputmode="numeric" maxlength="4" pattern="\\d{4}" required placeholder="Código" aria-label="Código de confirmación">
      <button class="btn primary">Confirmar y cobrar</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    return `<div class="card"><div class="note warn"><strong>El cliente abrió un reclamo:</strong> ${esc(r.reclamo?.texto || '')}<br>Walvo te contactará para coordinar la corrección.</div></div>`;
  }
  return '';
}

function accionesAdmin(r) {
  if (r.estado !== 'En disputa') return '';
  return `<div class="card"><h2>Resolver disputa</h2><div class="note warn" style="margin-bottom:12px">${esc(r.reclamo?.texto || '')}</div>
    <div class="btn-row" style="flex-direction:column">
      <button class="btn" data-action="resolver" data-res="repetir" data-id="${r.id}">Repetir servicio con el mismo prestador</button>
      <button class="btn" data-action="resolver" data-res="parcial" data-id="${r.id}">Devolver la retención al cliente (${fmt(desglose(r.monto).retencion)})</button>
      <button class="btn danger" data-action="resolver" data-res="total" data-id="${r.id}">Reembolso total</button>
    </div></div>`;
}

function vistaReserva(id) {
  const r = S.reservas.find(x => x.id === id);
  const permitido = r && (S.rol === 'admin' || (S.rol === 'cliente' && r.clienteId === CLIENTE_ACTUAL.id) || (S.rol === 'prestador' && r.prestadorId === PRESTADOR_ACTUAL));
  if (!permitido) return vacio('🔒', 'No tienes acceso a este servicio con el rol actual.', `<a class="btn" href="${INICIO_ROL[S.rol]}">Volver</a>`);
  const s = servicio(r.servicioId), p = prestador(r.prestadorId), d = desglose(r.monto);
  const [tipo, textoDinero] = estadoDinero(r);
  const volver = S.rol === 'cliente' ? '#/mis-servicios' : S.rol === 'prestador' ? '#/panel/solicitudes' : '#/admin/resumen';
  const acciones = S.rol === 'cliente' ? accionesCliente(r) : S.rol === 'prestador' ? accionesPrestador(r) : accionesAdmin(r);
  return `
  <div class="crumbs"><a href="${volver}">← Volver</a></div>
  <div class="layout-2">
    <div>
      <div class="card">
        <div class="foot svc" style="flex-direction:row"><span class="muted">${r.id}</span>${badgeEstado(r.estado)}</div>
        <h1 style="font-size:1.6rem;margin-top:6px">${esc(s.nombre)}</h1>
        ${stepper(r)}
        <dl class="kv" style="margin-top:16px">
          <dt>Prestador</dt><dd>${esc(p.nombre)} · RUT ${esc(p.rut)}</dd>
          ${r.tecnico ? `<dt>Técnico</dt><dd>${esc(r.tecnico)}</dd>` : ''}
          <dt>Cliente</dt><dd>${esc(r.clienteNombre)}</dd>
          <dt>Fecha</dt><dd>${fFecha(r.fecha)} a las ${r.hora}</dd>
          <dt>Dirección</dt><dd>${esc(r.direccion)}, ${esc(r.comuna)}</dd>
          ${r.nota ? `<dt>Indicaciones</dt><dd>${esc(r.nota)}</dd>` : ''}
        </dl>
      </div>
      ${acciones}
      ${bloqueChat(r)}
    </div>
    <aside class="sticky">
      <div class="card">
        <h2>Estado del dinero</h2>
        <div class="note ${tipo}" style="margin-bottom:14px">${textoDinero}</div>
        <table class="money">
          <tr><td>Pagado por el cliente (${esc(r.metodo)})</td><td>${fmt(d.monto)}</td></tr>
          <tr><td>Comisión Walvo (${COMISION * 100} %)</td><td>−${fmt(d.comision)}</td></tr>
          <tr><td>Retención de garantía (${RETENCION * 100} %)</td><td>−${fmt(d.retencion)}</td></tr>
          <tr><td>Liquidación al prestador</td><td>${fmt(d.neto)}</td></tr>
        </table>
      </div>
      <div class="card">
        <h3>Historial</h3>
        <ul class="history">${r.historial.map(h => `<li><strong>${esc(h.estado)}</strong> <span class="muted small">${fMomento(h.fecha)}</span>${h.nota ? `<br><span class="small">${esc(h.nota)}</span>` : ''}</li>`).join('')}</ul>
      </div>
    </aside>
  </div>`;
}

/* ---------- vistas: postulación de prestadores ---------- */
function vistaOfrecer(q) {
  if (q.ok) {
    return `<div class="card empty" style="max-width:620px;margin:40px auto"><div class="ico">📨</div>
      <h1 style="font-size:1.6rem">Postulación enviada</h1>
      <p>Revisaremos tus documentos y compararemos tu selfie con tu cédula. Te avisaremos cuando tu perfil quede verificado.</p>
      <p class="muted small">En el prototipo puedes aprobarla tú: cambia a <strong>Administrador</strong> y entra a Verificaciones.</p>
      <a class="btn" href="#/">Volver al inicio</a></div>`;
  }
  return `
  <div style="max-width:760px;margin:0 auto">
    <h1>Ofrece tus servicios en Walvo</h1>
    <p class="muted">Sin costo de captación: pagas una comisión de ${COMISION * 100} % solo cuando el servicio ya está pagado. Recibes tu dinero automáticamente, sin perseguir pagos.</p>
    <form class="card" data-form="postular">
      <fieldset style="border:0;padding:0;margin:0 0 14px"><legend style="font-weight:600;margin-bottom:6px">Tipo de cuenta</legend>
        <div class="btn-row">
          <label class="pay-opt"><input type="radio" name="tipo" value="independiente" checked> Profesional independiente</label>
          <label class="pay-opt"><input type="radio" name="tipo" value="empresa"> Empresa con técnicos</label>
        </div></fieldset>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label class="field"><span>Nombre o razón social</span><input name="nombre" required></label>
        <label class="field"><span>RUT</span><input name="rut" required placeholder="12.345.678-9" pattern="[0-9.]{7,10}-[0-9kK]"></label>
      </div>
      <div class="field"><span style="font-weight:600;font-size:.9rem">Categorías</span>
        <div class="check-grid" style="margin-top:6px">${CATEGORIAS.map(c => `<label class="check"><input type="checkbox" name="categorias" value="${c.id}"> ${c.icono} ${c.nombre}</label>`).join('')}</div></div>
      <div class="field"><span style="font-weight:600;font-size:.9rem">Comunas donde atiendes</span>
        <div class="check-grid" style="margin-top:6px">${COMUNAS.map(c => `<label class="check"><input type="checkbox" name="comunas" value="${c}"> ${c}</label>`).join('')}</div></div>
      <label class="field"><span>Describe tus servicios y precios</span><textarea name="descripcion" required placeholder="Ej: aseo por bloques de 4 h a $30.000"></textarea></label>
      <h3>Documentos de verificación</h3>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <label class="field"><span>Cédula (ambos lados)</span><input type="file" name="doc_cedula" accept="image/*,.pdf"></label>
        <label class="field"><span>Selfie</span><input type="file" name="doc_selfie" accept="image/*"></label>
        <label class="field"><span>Certificado de antecedentes</span><input type="file" name="doc_antecedentes" accept="image/*,.pdf"></label>
        <label class="field"><span>Empresas: RUT e inicio de actividades</span><input type="file" name="doc_empresa" accept="image/*,.pdf"></label>
      </div>
      <p class="muted small">En este prototipo los archivos no se suben a ningún servidor.</p>
      <label class="check" style="margin-bottom:16px"><input type="checkbox" required> Acepto los términos y entiendo que presto servicios como independiente.</label>
      <button class="btn primary">Enviar postulación</button>
    </form>
  </div>`;
}

/* ---------- vistas: empresa prestadora ---------- */
function vistaPanel(tab) {
  const p = prestador(PRESTADOR_ACTUAL);
  const mias = S.reservas.filter(r => r.prestadorId === p.id).sort((a, b) => b.id.localeCompare(a.id));
  const cab = `<div class="prov" style="margin-bottom:16px">${avatar(p, true)}<div><h1 style="font-size:1.6rem;margin:0">${esc(p.nombre)}</h1>
    <span class="muted small">RUT ${esc(p.rut)} · cuenta Empresa · ${p.tecnicos.length} técnicos</span> ${selloPrestador(p)}</div></div>`;
  let cuerpo = '';
  if (tab === 'solicitudes') {
    const grupos = [
      ['Nuevas solicitudes', mias.filter(r => r.estado === 'Pagado')],
      ['Agendadas y en curso', mias.filter(r => ['Aceptado', 'En curso', 'En disputa'].includes(r.estado))],
      ['Completadas', mias.filter(r => ['Garantía vigente', 'Cerrado'].includes(r.estado))],
      ['Rechazadas o canceladas', mias.filter(r => ['Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado))],
    ];
    cuerpo = grupos.map(([t, l]) => `<h2 class="${t === 'Nuevas solicitudes' ? '' : 'section'}">${t} <span class="badge">${l.length}</span></h2>` +
      (l.length ? l.map(r => {
        const s = servicio(r.servicioId);
        return `<div class="card req"><div><strong>${esc(s.nombre)}</strong> ${badgeEstado(r.estado)}<br>
          <span class="muted small">${r.id} · ${esc(r.clienteNombre)} · ${esc(r.comuna)} · 📅 ${fFecha(r.fecha)} ${r.hora}${r.tecnico ? ' · 👷 ' + esc(r.tecnico) : ''}</span></div>
          <div class="btn-row"><strong class="num" style="align-self:center">${fmt(r.monto)}</strong><a class="btn ${r.estado === 'Pagado' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'Pagado' ? 'Responder' : 'Ver'}</a></div></div>`;
      }).join('') : '<p class="muted">Nada por aquí.</p>')).join('');
  } else if (tab === 'cobros') {
    let recibido = 0, retenido = 0, custodia = 0, comisiones = 0;
    const filas = mias.map(r => {
      const d = desglose(r.monto);
      let rec = 0, ret = 0, cus = 0, com = 0;
      if (['Pagado', 'Aceptado', 'En curso'].includes(r.estado)) cus = r.monto;
      else if (r.estado === 'Garantía vigente') { rec = d.neto; ret = d.retencion; com = d.comision; }
      else if (r.estado === 'En disputa') { rec = d.neto; ret = d.retencion; com = d.comision; }
      else if (r.estado === 'Cerrado') { rec = d.neto + (r.reembolso ? 0 : d.retencion); com = d.comision; }
      recibido += rec; retenido += ret; custodia += cus; comisiones += com;
      return `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${badgeEstado(r.estado)}</td>
        <td class="r">${fmt(r.monto)}</td><td class="r">${com ? '−' + fmt(com) : '—'}</td><td class="r">${ret ? fmt(ret) : '—'}</td><td class="r">${rec ? fmt(rec) : '—'}</td></tr>`;
    }).join('');
    cuerpo = `<div class="kpis">
      <div class="kpi"><div class="v">${fmt(recibido)}</div><div class="l">Liquidado a tu cuenta</div></div>
      <div class="kpi"><div class="v">${fmt(retenido)}</div><div class="l">En retención de garantía</div></div>
      <div class="kpi"><div class="v">${fmt(custodia)}</div><div class="l">En custodia, por confirmar</div></div>
      <div class="kpi"><div class="v">${fmt(comisiones)}</div><div class="l">Comisiones Walvo (con factura)</div></div></div>
      <div class="card table-wrap"><table class="data"><thead><tr><th>N.º</th><th>Servicio</th><th>Estado</th><th class="r">Total</th><th class="r">Comisión</th><th class="r">Retenido</th><th class="r">Liquidado</th></tr></thead>
      <tbody>${filas}</tbody></table></div>
      <p class="muted small" style="margin-top:10px">Walvo emite factura afecta a IVA por la comisión. Tú emites la boleta o factura al cliente por el valor del servicio.</p>`;
  } else if (tab === 'equipo') {
    cuerpo = `<div class="grid cols-3">${p.tecnicos.map(t => {
      const asig = mias.filter(r => r.tecnico === t);
      return `<div class="card"><div class="prov"><span class="avatar" style="background:var(--primary)">${esc(iniciales(t))}</span><div><strong>${esc(t)}</strong><br><span class="badge ver">✔ Verificado</span></div></div>
        <dl class="kv" style="margin-top:12px"><dt>Trabajos asignados</dt><dd>${asig.length}</dd><dt>Activos</dt><dd>${asig.filter(r => ['Aceptado', 'En curso'].includes(r.estado)).length}</dd></dl></div>`;
    }).join('')}</div>
    <button class="btn" style="margin-top:16px" data-action="aviso" data-texto="En la versión final se invita al técnico por correo y debe verificar su identidad.">+ Invitar técnico</button>`;
  } else {
    cuerpo = `<div class="grid cols-3">${SERVICIOS.filter(s => s.prestadorId === p.id).map(tarjetaServicio).join('')}</div>
    <button class="btn" style="margin-top:16px" data-action="aviso" data-texto="En la versión final se agrega un servicio con precio fijo, unidad de cobro y qué incluye.">+ Agregar servicio</button>`;
  }
  return cab + cuerpo;
}

/* ---------- vistas: administración ---------- */
function vistaAdmin(tab) {
  const R = S.reservas;
  let cuerpo = '';
  if (tab === 'resumen') {
    const validas = R.filter(r => !['Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado));
    const gmv = validas.reduce((a, r) => a + r.monto, 0);
    const comision = R.filter(r => ['Garantía vigente', 'Cerrado', 'En disputa'].includes(r.estado)).reduce((a, r) => a + desglose(r.monto).comision, 0);
    const marcados = R.reduce((a, r) => a + r.mensajes.filter(m => m.marcado).length, 0);
    const resenas = S.resenas;
    const prom = resenas.reduce((a, r) => a + r.puntaje, 0) / resenas.length;
    cuerpo = `<div class="kpis">
      <div class="kpi"><div class="v">${PRESTADORES.length}</div><div class="l">Prestadores verificados</div></div>
      <div class="kpi"><div class="v">${R.length}</div><div class="l">Servicios contratados</div></div>
      <div class="kpi"><div class="v">${fmt(gmv)}</div><div class="l">Monto transado</div></div>
      <div class="kpi"><div class="v">${fmt(comision)}</div><div class="l">Comisiones devengadas</div></div>
      <div class="kpi"><div class="v">${prom.toFixed(1)} ★</div><div class="l">Calificación promedio</div></div>
      <div class="kpi"><div class="v">${R.filter(r => r.estado === 'En disputa').length}</div><div class="l">Disputas abiertas</div></div>
      <div class="kpi"><div class="v">${marcados}</div><div class="l">Intentos de contacto bloqueados</div></div>
      <div class="kpi"><div class="v">${S.postulaciones.filter(p => p.estado === 'Pendiente').length}</div><div class="l">Postulaciones pendientes</div></div></div>
      <div class="card table-wrap"><h2>Todos los servicios</h2><table class="data"><thead><tr><th>N.º</th><th>Servicio</th><th>Cliente</th><th>Prestador</th><th>Estado</th><th class="r">Monto</th></tr></thead><tbody>
      ${[...R].sort((a, b) => b.id.localeCompare(a.id)).map(r => `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${esc(r.clienteNombre)}</td><td>${esc(prestador(r.prestadorId).nombre)}</td><td>${badgeEstado(r.estado)}</td><td class="r">${fmt(r.monto)}</td></tr>`).join('')}
      </tbody></table></div>`;
  } else if (tab === 'verificaciones') {
    const ps = [...S.postulaciones].sort((a, b) => b.fecha.localeCompare(a.fecha));
    cuerpo = ps.length ? ps.map(p => `<div class="card req"><div>
        <strong>${esc(p.nombre)}</strong> <span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>
        <span class="badge ${p.estado === 'Aprobado' ? 'ok' : p.estado === 'Rechazado' ? 'bad' : 'warn'}">${p.estado}</span><br>
        <span class="muted small">RUT ${esc(p.rut)} · ${p.categorias.map(c => categoria(c)?.nombre).filter(Boolean).join(', ') || 'Sin categoría'} · ${p.comunas.join(', ') || 'Sin comunas'} · ${fMomento(p.fecha)}</span>
        <p class="small" style="margin:6px 0">${esc(p.descripcion)}</p>
        <div class="chips">${p.documentos.length ? p.documentos.map(d => `<span class="badge">📎 ${esc(d)}</span>`).join('') : '<span class="badge bad">Sin documentos</span>'}</div></div>
        ${p.estado === 'Pendiente' ? `<div class="btn-row"><button class="btn primary sm" data-action="verificar" data-ok="1" data-id="${p.id}">Aprobar</button><button class="btn danger sm" data-action="verificar" data-ok="0" data-id="${p.id}">Rechazar</button></div>` : '<span></span>'}
      </div>`).join('') : vacio('✅', 'No hay postulaciones.');
  } else if (tab === 'disputas') {
    const ds = R.filter(r => r.estado === 'En disputa' || r.reclamo);
    cuerpo = ds.length ? ds.map(r => `<div class="card req"><div><strong>${r.id} · ${esc(servicio(r.servicioId).nombre)}</strong> ${badgeEstado(r.estado)}<br>
      <span class="muted small">${esc(r.clienteNombre)} vs. ${esc(prestador(r.prestadorId).nombre)} · reclamo del ${fMomento(r.reclamo?.fecha || r.historial.at(-1).fecha)}</span>
      <p class="small" style="margin:6px 0 0">“${esc(r.reclamo?.texto || '')}”${r.resolucion ? `<br><strong>Resolución:</strong> ${esc(r.resolucion)}` : ''}</p></div>
      <a class="btn ${r.estado === 'En disputa' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'En disputa' ? 'Mediar' : 'Ver'}</a></div>`).join('')
      : vacio('🕊️', 'No hay disputas.');
  } else {
    const filas = R.flatMap(r => r.mensajes.filter(m => m.marcado).map(m => ({ r, m })));
    cuerpo = filas.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>Servicio</th><th>Autor</th><th>Mensaje (contacto oculto)</th><th>Fecha</th></tr></thead><tbody>
      ${filas.map(({ r, m }) => `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${m.autor === 'cliente' ? esc(r.clienteNombre) : esc(prestador(r.prestadorId).nombre)}</td><td>${esc(m.texto)}</td><td>${fMomento(m.fecha)}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small" style="margin-top:10px">Los prestadores con intentos repetidos pierden visibilidad o son suspendidos.</p>`
      : vacio('💬', 'No hay mensajes marcados.');
  }
  return `<h1>Administración</h1>${cuerpo}`;
}

/* ---------- enrutador ---------- */
function render() {
  const [ruta, qs] = (location.hash.slice(1) || '/').split('?');
  const partes = ruta.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const zona = partes[0];

  // Cada rol solo ve sus pantallas; las fichas públicas y el detalle de reserva son compartidos.
  const compartidas = ['servicio', 'prestador', 'reserva'];
  const deCliente = [undefined, 'servicios', 'mis-servicios', 'ofrecer'];
  if ((S.rol !== 'cliente' && deCliente.includes(zona)) || (S.rol !== 'prestador' && zona === 'panel') || (S.rol !== 'admin' && zona === 'admin')) {
    if (!compartidas.includes(zona)) { location.replace(INICIO_ROL[S.rol]); return; }
  }

  let html;
  switch (zona) {
    case undefined: html = vistaInicio(); break;
    case 'servicios': html = vistaServicios(q); break;
    case 'servicio': html = vistaServicio(partes[1]); break;
    case 'prestador': html = vistaPrestador(partes[1]); break;
    case 'mis-servicios': html = vistaMisServicios(); break;
    case 'reserva': html = vistaReserva(partes[1]); break;
    case 'ofrecer': html = vistaOfrecer(q); break;
    case 'panel': html = vistaPanel(['solicitudes', 'cobros', 'equipo', 'servicios'].includes(partes[1]) ? partes[1] : 'solicitudes'); break;
    case 'admin': html = vistaAdmin(['resumen', 'verificaciones', 'disputas', 'chat'].includes(partes[1]) ? partes[1] : 'resumen'); break;
    default: html = vacio('🧭', 'Página no encontrada.', `<a class="btn" href="${INICIO_ROL[S.rol]}">Ir al inicio</a>`);
  }
  pintarNav('/' + partes.join('/'));
  const app = $('#app');
  const mismaPagina = render._ultima === location.hash;
  app.innerHTML = html;
  const chat = $('#chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
  if (!mismaPagina) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  render._ultima = location.hash;
  document.title = 'Walvo · Prototipo';
}

/* ---------- pago (modal) ---------- */
function abrirPago(datos) {
  const s = servicio(datos.servicioId), p = prestador(s.prestadorId);
  const m = $('#modal');
  m.innerHTML = `<form class="modal-body" data-form="pagar" method="dialog">
    <div class="modal-head"><h2 style="margin:0">Pagar servicio</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">✕</button></div>
    <dl class="kv" style="margin-bottom:14px"><dt>Servicio</dt><dd>${esc(s.nombre)}</dd><dt>Prestador</dt><dd>${esc(p.nombre)}</dd>
      <dt>Cuándo</dt><dd>${fFecha(datos.fecha)} a las ${datos.hora}</dd><dt>Dónde</dt><dd>${esc(datos.direccion)}, ${esc(datos.comuna)}</dd></dl>
    <fieldset style="border:0;padding:0;margin:0"><legend class="small" style="font-weight:600;margin-bottom:6px">Medio de pago (simulado)</legend>
      ${['Tarjeta de crédito', 'Tarjeta de débito', 'Dinero en cuenta'].map((x, i) => `<label class="pay-opt"><input type="radio" name="metodo" value="${x}"${i === 0 ? ' checked' : ''}> ${x}</label>`).join('')}
    </fieldset>
    <div class="note" style="margin:12px 0">🔒 En la versión real los datos de tarjeta los maneja la pasarela (Mercado Pago o Webpay); Walvo nunca los ve. Tu dinero queda en custodia hasta que entregues tu código.</div>
    <button class="btn primary block">Pagar ${fmt(s.precio)}</button>
  </form>`;
  abrirPago.datos = datos;
  m.showModal();
}

/* ---------- acciones ---------- */
function confirmarConCodigo(r) {
  setEstado(r, 'Confirmado', 'Código de confirmación validado.');
  setEstado(r, 'Garantía vigente', `Liquidación al prestador y retención de garantía por ${DIAS_GARANTIA} días.`);
  r.garantiaVence = diasDesdeHoy(DIAS_GARANTIA);
}

const ACCIONES = {
  reiniciar() {
    if (!confirm('¿Borrar los cambios y volver a los datos de ejemplo?')) return;
    const rol = S.rol; S = estadoInicial(); S.rol = rol; guardar(); toast('Datos de ejemplo restaurados'); render();
  },
  tema() {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t; localStorage.setItem(STORE + '-tema', t);
  },
  'cerrar-modal'() { $('#modal').close(); },
  aviso(el) { toast(el.dataset.texto); },
  cancelar(el, r) { setEstado(r, 'Cancelado', 'Reembolso total al cliente.'); toast('Servicio cancelado. Te devolvimos el pago completo.'); },
  aceptar(el, r) { r.tecnico = $('#tecnico').value; setEstado(r, 'Aceptado', `Técnico asignado: ${r.tecnico}.`); toast('Solicitud aceptada'); },
  rechazar(el, r) { setEstado(r, 'Rechazado', 'Reembolso total al cliente.'); toast('Solicitud rechazada. Se reembolsa al cliente.'); },
  iniciar(el, r) { setEstado(r, 'En curso'); toast('Servicio iniciado'); },
  'sim-aceptar'(el, r) { const p = prestador(r.prestadorId); r.tecnico = (p.tecnicos || [p.nombre])[0]; setEstado(r, 'Aceptado', `Técnico asignado: ${r.tecnico}.`); toast('El prestador aceptó tu solicitud'); },
  'sim-iniciar'(el, r) { setEstado(r, 'En curso'); toast('El prestador llegó y comenzó el servicio'); },
  'sim-codigo'(el, r) { confirmarConCodigo(r); toast('Servicio confirmado. Se liberó el pago al prestador.'); },
  'sim-fin'(el, r) { setEstado(r, 'Cerrado', 'Sin reclamos: retención liberada al prestador.'); toast('Garantía finalizada sin reclamos'); },
  resolver(el, r) {
    const d = desglose(r.monto);
    if (el.dataset.res === 'repetir') {
      r.resolucion = 'Repetición del servicio por el mismo prestador, sin costo de mano de obra.';
      setEstado(r, 'Garantía vigente', r.resolucion);
    } else if (el.dataset.res === 'parcial') {
      r.resolucion = `Devolución de la retención (${fmt(d.retencion)}) al cliente.`;
      r.reembolso = d.retencion;
      setEstado(r, 'Cerrado', r.resolucion);
    } else {
      r.resolucion = 'Reembolso total al cliente; se descuenta al prestador.';
      setEstado(r, 'Reembolsado', r.resolucion);
    }
    toast('Disputa resuelta');
  },
  verificar(el) {
    const p = S.postulaciones.find(x => x.id === el.dataset.id);
    p.estado = el.dataset.ok === '1' ? 'Aprobado' : 'Rechazado';
    toast(p.estado === 'Aprobado' ? `${p.nombre} quedó verificado` : `Postulación de ${p.nombre} rechazada`);
  },
};

const FORMULARIOS = {
  buscar(f, d) { ir('#/servicios?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString()); },
  filtros(f, d) { ir('#/servicios?' + new URLSearchParams(Object.entries(d).filter(([, v]) => v)).toString()); },
  contratar(f, d) { abrirPago({ servicioId: f.dataset.id, ...d }); },
  pagar(f, d) {
    const { servicioId, comuna, direccion, fecha, hora, nota } = abrirPago.datos;
    const s = servicio(servicioId);
    const r = {
      id: 'R-' + (S.seq++), clienteId: CLIENTE_ACTUAL.id, clienteNombre: CLIENTE_ACTUAL.nombre, servicioId, prestadorId: s.prestadorId,
      tecnico: null, comuna, direccion, fecha, hora, nota, monto: s.precio, metodo: d.metodo, estado: 'Pagado',
      codigo: String(Math.floor(1000 + Math.random() * 9000)), calificado: false, historial: [], mensajes: [],
    };
    setEstado(r, 'Pagado', `Pago de ${fmt(s.precio)} en custodia.`);
    S.reservas.push(r);
    $('#modal').close();
    guardar();
    toast('¡Pago recibido! Tu dinero queda en custodia.');
    ir('#/reserva/' + r.id);
    return true;
  },
  mensaje(f, d, r) {
    const texto = d.texto.trim();
    if (!texto) return;
    const autor = S.rol === 'cliente' ? 'cliente' : 'prestador';
    const antesDelServicio = !r.historial.some(h => h.estado === 'Confirmado');
    if (antesDelServicio && contieneContacto(texto)) {
      r.mensajes.push({ autor, texto: texto.replace(/\S*\d[\d\s.-]{6,}\d\S*|[^\s@]+@[^\s@]+\.[^\s@]+/g, '[dato de contacto oculto]'), fecha: new Date().toISOString(), marcado: true });
      r.mensajes.push({ autor: 'sistema', texto: 'Por tu seguridad, no se comparten datos de contacto antes del primer servicio. Los pagos fuera de Walvo no tienen garantía.', fecha: new Date().toISOString() });
      toast('Mensaje con datos de contacto: se ocultaron', true);
    } else {
      r.mensajes.push({ autor, texto, fecha: new Date().toISOString() });
    }
  },
  codigo(f, d, r) {
    if (d.codigo !== r.codigo) { toast('Código incorrecto', true); return true; }
    confirmarConCodigo(r);
    toast(`Confirmado. Se liquidan ${fmt(desglose(r.monto).neto)} a tu cuenta.`);
  },
  calificar(f, d, r) {
    r.calificado = true;
    S.resenas.push({ prestadorId: r.prestadorId, autor: 'Camila R.', puntaje: Number(d.puntaje), comentario: d.comentario, fecha: new Date().toISOString() });
    toast('¡Gracias por tu reseña!');
  },
  reclamar(f, d, r) {
    r.reclamo = { texto: d.texto, fecha: new Date().toISOString() };
    setEstado(r, 'En disputa', 'Reclamo de garantía del cliente.');
    toast('Reclamo enviado. Los fondos retenidos quedan congelados.');
  },
  postular(f, d) {
    const fd = new FormData(f);
    const docs = [['doc_cedula', 'Cédula'], ['doc_selfie', 'Selfie'], ['doc_antecedentes', 'Antecedentes'], ['doc_empresa', 'RUT e inicio de actividades']]
      .filter(([k]) => fd.get(k) && fd.get(k).name).map(([, t]) => t);
    S.postulaciones.push({
      id: 'PO-' + (S.seq++), tipo: d.tipo, nombre: d.nombre, rut: d.rut, categorias: fd.getAll('categorias'), comunas: fd.getAll('comunas'),
      descripcion: d.descripcion, documentos: docs, fecha: new Date().toISOString(), estado: 'Pendiente',
    });
    guardar();
    ir('#/ofrecer?ok=1');
    return true;
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const fn = ACCIONES[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  const r = el.dataset.id ? S.reservas.find(x => x.id === el.dataset.id) : null;
  fn(el, r);
  if (!['tema', 'cerrar-modal', 'aviso', 'reiniciar'].includes(el.dataset.action)) { guardar(); render(); }
});

document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  const fn = FORMULARIOS[f.dataset.form];
  const datos = Object.fromEntries(new FormData(f));
  const r = f.dataset.id ? S.reservas.find(x => x.id === f.dataset.id) : null;
  const yaNavego = fn(f, datos, r);
  if (!yaNavego && !['buscar', 'filtros', 'contratar'].includes(f.dataset.form)) { guardar(); render(); }
});

$('#rol').addEventListener('change', e => {
  S.rol = e.target.value;
  guardar();
  ir(INICIO_ROL[S.rol]);
});
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') e.target.close(); });

document.documentElement.dataset.theme = localStorage.getItem(STORE + '-tema')
  || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
window.addEventListener('hashchange', render);
render();
