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
const dec = n => n.toFixed(1).replace('.', ',');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const fFecha = iso => { if (!iso) return ''; const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fMomento = iso => { const d = new Date(iso); return `${fFecha(d.toISOString())}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const iniciales = n => n.replace(/(SpA|Ltda\.?|Dra?\.)/g, '').trim().split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
const estrellas = r => '★'.repeat(Math.round(r)) + '☆'.repeat(5 - Math.round(r));

const prestador = id => PRESTADORES.find(p => p.id === id);
const servicio = id => SERVICIOS.find(s => s.id === id);
const categoria = id => CATEGORIAS.find(c => c.id === id);
const desglose = monto => {
  const comision = Math.round(monto * COMISION), retencion = Math.round(monto * RETENCION);
  return { monto, comision, retencion, neto: monto - comision - retencion };
};

/* ---------- íconos (trazos propios, 24 × 24) ---------- */
const ICO = {
  aseo: '<path d="M9 8.5h6v2.5l2 3V21H7v-7l2-3z"/><path d="M9 8.5V5h5l3 2"/><path d="M19.5 4h.01M21 6.5h.01M19.5 9h.01"/>',
  mascotas: '<circle cx="6.5" cy="10" r="1.7"/><circle cx="10" cy="6.3" r="1.7"/><circle cx="14.5" cy="6.3" r="1.7"/><circle cx="18" cy="10" r="1.7"/><path d="M8 17.2c0-3 2-5.2 4.3-5.2s4.3 2.2 4.3 5.2c0 1.9-1.3 2.8-2.7 2.8-1 0-1.1-.6-1.6-.6s-.6.6-1.6.6C9.3 20 8 19.1 8 17.2z"/>',
  belleza: '<circle cx="6.5" cy="7" r="2.7"/><circle cx="6.5" cy="17" r="2.7"/><path d="M8.8 8.6L20 18.5M8.8 15.4L20 5.5"/>',
  auto: '<path d="M3.5 16.5v-4l2.2-5h12.6l2.2 5v4z"/><path d="M3.5 12.5h17"/><circle cx="7.5" cy="16.5" r="1.9"/><circle cx="16.5" cy="16.5" r="1.9"/>',
  eventos: '<path d="M4.5 9h12v4.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z"/><path d="M16.5 10h1.3a2.4 2.4 0 0 1 0 4.8h-1.6"/><path d="M8.5 3.5v3M12.5 3.5v3"/>',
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
};
const ico = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[n]}</svg>`;
const tinte = cat => `style="--tint:var(--t-${cat})"`;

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
  'Cerrado': '', 'Rechazado': 'bad', 'Cancelado': 'bad', 'Reembolsado': 'bad', 'En disputa': 'bad',
};
const badgeEstado = e => `<span class="badge ${BADGE_ESTADO[e] ?? ''}">${esc(e)}</span>`;

function avatar(p, lg = false) {
  return `<span class="avatar${lg ? ' lg' : ''}" style="background:${p.color}" aria-hidden="true">${esc(iniciales(p.nombre))}</span>`;
}
function selloPrestador(p) {
  return `<span class="badge ver">${ico('shield')} Verificado</span><span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>`;
}
const notaRating = p => `<span class="rating"><span class="star">★</span> ${dec(p.rating)} <span>(${p.resenas} reseñas)</span></span>`;

function tarjetaServicio(s) {
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  return `<a class="card svc" href="#/servicio/${s.id}">
    <span class="svc-cat" ${tinte(c.id)}>${ico(c.id)} ${esc(c.nombre)}</span>
    <span class="svc-body">
      <span class="title">${esc(s.nombre)}</span>
      <span class="svc-price"><span class="price">${fmt(s.precio)}</span><span class="muted small">${esc(s.unidad)}</span></span>
      <span class="tags">${selloPrestador(p)}<span class="badge">${ico('clock')} ${esc(s.duracion)}</span></span>
    </span>
    <span class="svc-foot"><span class="prov">${avatar(p)}<span><span class="prov-name">${esc(p.nombre)}</span>${notaRating(p)}</span></span></span>
  </a>`;
}
const vacio = (icono, texto, extra = '') => `<div class="card empty">${ico(icono)}<p>${texto}</p>${extra}</div>`;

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
        <span class="muted small">Brillo Hogar SpA, RUT 77.111.222-3</span>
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
      <li><span class="n">1</span><h3>Elige con el precio a la vista</h3><p>Ves cuánto pagarás antes de contratar, y el nombre y RUT de quien te atiende.</p></li>
      <li><span class="n">2</span><h3>Paga en la app</h3><p>Tu dinero queda en custodia. Si nadie acepta en 24 horas, te lo devolvemos completo.</p></li>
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
  return rs.map(r => `<div class="review"><div class="review-head"><span class="stars" aria-label="${r.puntaje} de 5">${estrellas(r.puntaje)}</span><strong>${esc(r.autor)}</strong><span class="muted small">${fFecha(r.fecha)}</span></div>${esc(r.comentario)}</div>`).join('');
}

function vistaServicio(id) {
  const s = servicio(id);
  if (!s) return vacio('search', 'Este servicio ya no está disponible.', '<a class="btn" href="#/servicios">Ver servicios</a>');
  const p = prestador(s.prestadorId), c = categoria(s.cat);
  const otros = SERVICIOS.filter(x => x.prestadorId === p.id && x.id !== s.id);
  const formulario = S.rol !== 'cliente'
    ? `<div class="note warn">Para contratar, cambia arriba a la vista <strong>Cliente</strong>.</div>`
    : `<form data-form="contratar" data-id="${s.id}">
        <label class="field"><span>Comuna</span><select name="comuna" required>${p.comunas.map(x => `<option>${x}</option>`).join('')}</select></label>
        <label class="field"><span>Dirección</span><input name="direccion" required placeholder="Calle, número y depto." autocomplete="street-address"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <label class="field"><span>Fecha</span><input type="date" name="fecha" required min="${diasDesdeHoy(1)}" value="${diasDesdeHoy(2)}"></label>
          <label class="field"><span>Hora</span><select name="hora">${HORAS.map(h => `<option${h === '10:00' ? ' selected' : ''}>${h}</option>`).join('')}</select></label>
        </div>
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
          <div><dt>Se cobra por</dt><dd>${esc(s.unidad)}</dd></div>
          <div><dt>Duración aproximada</dt><dd>${esc(s.duracion)}</dd></div>
          <div><dt>Garantía</dt><dd>${DIAS_GARANTIA} días</dd></div>
        </dl>
        <h3>Qué incluye</h3>
        <ul class="list-plain">${s.incluye.map(i => `<li>${esc(i)}</li>`).join('')}</ul>
      </div>
      <div class="card">
        <h2>Quién te atiende</h2>
        <div class="prov-card">${avatar(p, true)}<div>
          <a href="#/prestador/${p.id}"><strong style="font-size:1.15rem">${esc(p.nombre)}</strong></a>
          <div class="muted small">RUT ${esc(p.rut)}, en Walvo desde ${p.desde}</div>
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
        <span class="muted small">Precio fijo, ${esc(s.unidad)}</span>
        <div class="price-big" style="margin:6px 0 20px">${fmt(s.precio)}</div>
        ${formulario}
      </div>
      <div class="ticket-cut"></div>
      <div class="ticket-bottom small muted" style="display:flex;gap:10px">${ico('lock')}<span>Tu pago queda guardado hasta que confirmes con tu código. Si nadie acepta en 24 horas, te devolvemos todo.</span></div>
    </aside>
  </div>`;
}

function vistaPrestador(id) {
  const p = prestador(id);
  if (!p) return vacio('search', 'No encontramos a este prestador.');
  return `
  <div class="card">
    <div class="prov-card">${avatar(p, true)}<div>
      <h1 style="font-size:2rem;margin:0 0 4px">${esc(p.nombre)}</h1>
      <div class="muted">RUT ${esc(p.rut)}, en Walvo desde ${p.desde}</div>
      <div class="tags" style="margin-top:10px">${selloPrestador(p)}${notaRating(p)}</div></div></div>
    <p style="margin:18px 0 12px;max-width:65ch">${esc(p.bio)}</p>
    <dl class="kv"><dt>Comunas</dt><dd>${p.comunas.join(', ')}</dd>
    ${p.tecnicos ? `<dt>Equipo</dt><dd>${p.tecnicos.length} técnicos verificados</dd>` : ''}</dl>
  </div>
  <div class="section"><div class="section-head"><h2>Servicios</h2></div><div class="grid cols-3">${SERVICIOS.filter(s => s.prestadorId === id).map(tarjetaServicio).join('')}</div></div>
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
    <span class="svc-foot"><span class="muted small">Pedido ${r.id}</span><strong class="num">${fmt(r.monto)}</strong></span>
  </a>`;
}

function vistaMisServicios() {
  const mias = S.reservas.filter(r => r.clienteId === CLIENTE_ACTUAL.id).sort((a, b) => b.id.localeCompare(a.id));
  const activas = mias.filter(r => ['Pagado', 'Aceptado', 'En curso', 'En disputa'].includes(r.estado));
  const resto = mias.filter(r => !activas.includes(r));
  return `
  <div class="page-head">
    <h1>Mis servicios</h1>
    <p class="muted">Hola, ${esc(CLIENTE_ACTUAL.nombre.split(' ')[0])}. Aquí ves en qué va cada servicio y dónde está tu dinero.</p>
  </div>
  <h2 class="group-title">Por realizar</h2>
  ${activas.length ? `<div class="grid cols-3">${activas.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>`
    : vacio('inbox', 'No tienes servicios pendientes.', '<a class="btn primary" href="#/servicios">Buscar un servicio</a>')}
  <h2 class="group-title">Anteriores</h2>
  ${resto.length ? `<div class="grid cols-3">${resto.map(r => tarjetaReserva(r, 'cliente')).join('')}</div>` : '<p class="muted">Aquí aparecerán tus servicios terminados.</p>'}`;
}

/* ---------- detalle de una reserva (los tres roles) ---------- */
function estadoDinero(r) {
  const d = desglose(r.monto);
  switch (r.estado) {
    case 'Pagado': case 'Aceptado': case 'En curso':
      return ['info', `${fmt(r.monto)} guardados en custodia. Se liberan cuando el cliente entrega su código.`];
    case 'Garantía vigente':
      return ['ok', `Se pagaron ${fmt(d.neto)} al prestador. ${fmt(d.retencion)} quedan retenidos como garantía hasta el ${fFecha(r.garantiaVence)}.`];
    case 'Cerrado':
      return r.reembolso
        ? ['ok', `Caso cerrado. Se devolvieron ${fmt(r.reembolso)} al cliente desde la retención de garantía.`]
        : ['ok', `Caso cerrado. El prestador recibió ${fmt(d.monto - d.comision)} en total, incluida la retención.`];
    case 'En disputa':
      return ['warn', `${fmt(r.historial.some(h => h.estado === 'Confirmado') ? d.retencion : r.monto)} retenidos mientras Walvo revisa el reclamo.`];
    default:
      return ['bad', `Se devolvieron ${fmt(r.monto)} al medio de pago del cliente.`];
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
      ${S.rol === 'admin' || m.autor !== yo ? `<span class="msg-author">${esc(quien)}</span>` : ''}${esc(m.texto)}<time>${fMomento(m.fecha)}</time></div>`;
  }).join('');
  const cerrado = ['Cerrado', 'Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado);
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
    html += `<div class="card"><div class="note">${esc(prestador(r.prestadorId).nombre)} tiene 24 horas para aceptar. Si no responde, te devolvemos el pago completo.</div></div>`;
  }
  if (['Pagado', 'Aceptado'].includes(r.estado)) {
    html += `<div class="card"><h3>¿Cambiaste de planes?</h3><p class="muted small">Puedes cancelar sin costo hasta 24 horas antes del servicio.</p>
      <button class="btn danger" data-action="cancelar" data-id="${r.id}">Cancelar servicio</button></div>`;
  }
  if (['Garantía vigente', 'Cerrado'].includes(r.estado) && !r.calificado) {
    html += `<div class="card"><h2>¿Cómo te fue?</h2>
      <form data-form="calificar" data-id="${r.id}">
        <div class="rate" role="radiogroup" aria-label="Puntaje">${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="st${n}" name="puntaje" value="${n}"${n === 5 ? ' checked' : ''}><label for="st${n}" title="${n} de 5">★</label>`).join('')}</div>
        <label class="field"><span>Comentario</span><textarea name="comentario" required placeholder="Cuéntale a otros clientes cómo fue el servicio"></textarea></label>
        <button class="btn primary">Publicar reseña</button></form></div>`;
  }
  if (r.estado === 'Garantía vigente') {
    html += `<div class="card"><h3>¿Algo quedó mal?</h3><p class="muted small">Tu garantía vence el ${fFecha(r.garantiaVence)}. Primero le pedimos al mismo prestador que lo corrija sin cobrar mano de obra.</p>
      <form data-form="reclamar" data-id="${r.id}"><label class="field"><span>Qué pasó</span><textarea name="texto" required></textarea></label>
      <label class="field"><span>Fotos (opcional)</span><input type="file" accept="image/*" multiple></label>
      <button class="btn danger">Enviar reclamo</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    html += `<div class="card"><div class="note warn"><strong>Estamos revisando tu reclamo.</strong><br>${esc(r.reclamo?.texto || '')}<br>Revisaremos los mensajes y las fotos y te contactaremos.</div></div>`;
  }
  const demo = [];
  if (r.estado === 'Pagado') demo.push(['sim-aceptar', 'El prestador acepta']);
  if (r.estado === 'Aceptado') demo.push(['sim-iniciar', 'El prestador llega']);
  if (r.estado === 'En curso') demo.push(['sim-codigo', 'El prestador ingresa tu código']);
  if (r.estado === 'Garantía vigente') demo.push(['sim-fin', `Pasan los ${DIAS_GARANTIA} días de garantía`]);
  if (demo.length) {
    html += `<div class="demo-box"><h3>${ico('bolt')} Controles de demostración</h3>
      <p class="small">Simulan lo que haría la otra parte.${r.prestadorId === PRESTADOR_ACTUAL ? ' También puedes cambiar arriba a «Empresa prestadora».' : ''}</p>
      <div class="btn-row">${demo.map(([a, t]) => `<button class="btn sm" data-action="${a}" data-id="${r.id}">${t}</button>`).join('')}</div></div>`;
  }
  return html;
}

function accionesPrestador(r) {
  const p = prestador(r.prestadorId);
  if (r.estado === 'Pagado') {
    return `<div class="card"><h2>Nueva solicitud</h2><p>El cliente ya pagó ${fmt(r.monto)} y el dinero está en custodia.</p>
      <label class="field"><span>Técnico asignado</span><select id="tecnico">${(p.tecnicos || [p.nombre]).map(t => `<option>${esc(t)}</option>`).join('')}</select></label>
      <div class="btn-row"><button class="btn primary" data-action="aceptar" data-id="${r.id}">Aceptar solicitud</button>
      <button class="btn danger" data-action="rechazar" data-id="${r.id}">Rechazar</button></div></div>`;
  }
  if (r.estado === 'Aceptado') {
    return `<div class="card"><h2>Servicio agendado</h2><p>${fFecha(r.fecha)} a las ${r.hora}, con <strong>${esc(r.tecnico)}</strong>.</p>
      <button class="btn primary" data-action="iniciar" data-id="${r.id}">Marcar llegada</button></div>`;
  }
  if (r.estado === 'En curso') {
    return `<div class="card"><h2>Terminar y cobrar</h2><p class="muted small">Al terminar, pide al cliente su código de 4 dígitos. En este prototipo el código es <strong>${r.codigo}</strong>.</p>
      <form data-form="codigo" data-id="${r.id}" class="chat-form"><input name="codigo" inputmode="numeric" maxlength="4" pattern="\\d{4}" required placeholder="Código del cliente" aria-label="Código de confirmación">
      <button class="btn primary">Confirmar y cobrar</button></form></div>`;
  }
  if (r.estado === 'En disputa') {
    return `<div class="card"><div class="note warn"><strong>El cliente hizo un reclamo:</strong> ${esc(r.reclamo?.texto || '')}<br>Walvo te contactará para coordinar la corrección.</div></div>`;
  }
  return '';
}

function accionesAdmin(r) {
  if (r.estado !== 'En disputa') return '';
  return `<div class="card"><h2>Resolver reclamo</h2><div class="note warn" style="margin-bottom:14px">${esc(r.reclamo?.texto || '')}</div>
    <div class="btn-row" style="flex-direction:column;align-items:stretch">
      <button class="btn" data-action="resolver" data-res="repetir" data-id="${r.id}">Repetir el servicio con el mismo prestador</button>
      <button class="btn" data-action="resolver" data-res="parcial" data-id="${r.id}">Devolver la retención al cliente (${fmt(desglose(r.monto).retencion)})</button>
      <button class="btn danger" data-action="resolver" data-res="total" data-id="${r.id}">Devolver todo al cliente</button>
    </div></div>`;
}

function vistaReserva(id) {
  const r = S.reservas.find(x => x.id === id);
  const permitido = r && (S.rol === 'admin' || (S.rol === 'cliente' && r.clienteId === CLIENTE_ACTUAL.id) || (S.rol === 'prestador' && r.prestadorId === PRESTADOR_ACTUAL));
  if (!permitido) return vacio('lock', 'Este servicio no está disponible con el rol que elegiste.', `<a class="btn" href="${INICIO_ROL[S.rol]}">Volver al inicio</a>`);
  const s = servicio(r.servicioId), p = prestador(r.prestadorId), d = desglose(r.monto), c = categoria(s.cat);
  const [tipo, textoDinero] = estadoDinero(r);
  const volver = S.rol === 'cliente' ? ['#/mis-servicios', 'Mis servicios'] : S.rol === 'prestador' ? ['#/panel/solicitudes', 'Solicitudes'] : ['#/admin/resumen', 'Resumen'];
  const acciones = S.rol === 'cliente' ? accionesCliente(r) : S.rol === 'prestador' ? accionesPrestador(r) : accionesAdmin(r);
  const muestraCodigo = S.rol === 'cliente' && ['Aceptado', 'En curso'].includes(r.estado);
  const historial = `<ul class="history">${r.historial.map(h => `<li><strong>${esc(h.estado)}</strong> <span class="muted small">${fMomento(h.fecha)}</span>${h.nota ? `<br><span class="small">${esc(h.nota)}</span>` : ''}</li>`).join('')}</ul>`;
  return `
  <nav class="crumbs" aria-label="Ruta"><a href="${volver[0]}">${volver[1]}</a><span class="sep">/</span><span>Pedido ${r.id}</span></nav>
  <div class="layout-2 res-layout">
    <div>
      <div class="card">
        <div class="res-head"><span class="ticket-cat">${ico(c.id)} ${c.nombre}</span>${badgeEstado(r.estado)}</div>
        <h1 style="font-size:clamp(1.6rem,3vw,2.2rem);margin-top:10px">${esc(s.nombre)}</h1>
        ${stepper(r)}
        <dl class="kv" style="margin-top:20px">
          <dt>Prestador</dt><dd>${esc(p.nombre)}, RUT ${esc(p.rut)}</dd>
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
      <div class="ticket">
        <div class="ticket-top">
          <span class="muted small">Comprobante del pedido ${r.id}</span>
          <h2 style="margin:4px 0 14px">Tu dinero</h2>
          <div class="note ${tipo}" style="margin-bottom:12px">${textoDinero}</div>
          <div class="ticket-row"><span>Pagado con ${esc(r.metodo.toLowerCase())}</span><strong>${fmt(d.monto)}</strong></div>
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

/* ---------- postulación de prestadores ---------- */
function vistaOfrecer(q) {
  if (q.ok) {
    return `<div class="card empty" style="max-width:620px;margin:40px auto">${ico('check')}
      <h1 style="font-size:1.8rem;color:var(--tinta)">Recibimos tu postulación</h1>
      <p>Vamos a revisar tus documentos y comparar tu selfie con tu cédula. Te avisaremos cuando tu perfil esté verificado.</p>
      <p class="small">En este prototipo puedes aprobarla tú: cambia arriba a <strong>Administrador</strong> y entra a Verificaciones.</p>
      <a class="btn" href="#/">Volver al inicio</a></div>`;
  }
  return `
  <div style="max-width:780px;margin:0 auto">
    <div class="page-head">
      <h1>Ofrece tus servicios en Walvo</h1>
      <p class="muted">No pagas por aparecer. Pagas una comisión de ${COMISION * 100} % solo cuando un servicio ya está pagado, y el dinero llega a tu cuenta sin que tengas que cobrar.</p>
    </div>
    <form class="card" data-form="postular">
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Tipo de cuenta</legend>
        <div class="check-grid">
          <label class="pay-opt"><input type="radio" name="tipo" value="independiente" checked> Trabajo por mi cuenta</label>
          <label class="pay-opt"><input type="radio" name="tipo" value="empresa"> Empresa con técnicos</label>
        </div></fieldset>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
        <label class="field"><span>Nombre o razón social</span><input name="nombre" required></label>
        <label class="field"><span>RUT</span><input name="rut" required placeholder="12.345.678-9" pattern="[0-9.]{7,10}-[0-9kK]" title="Formato 12.345.678-9"></label>
      </div>
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Qué servicios ofreces</legend>
        <div class="check-grid">${CATEGORIAS.map(c => `<label class="check"><input type="checkbox" name="categorias" value="${c.id}"> ${ico(c.id)} ${c.nombre}</label>`).join('')}</div></fieldset>
      <fieldset style="border:0;padding:0;margin:0 0 16px"><legend class="field-label">Dónde atiendes</legend>
        <div class="check-grid">${COMUNAS.map(c => `<label class="check"><input type="checkbox" name="comunas" value="${c}"> ${c}</label>`).join('')}</div></fieldset>
      <label class="field"><span>Tus servicios y precios</span><textarea name="descripcion" required placeholder="Por ejemplo: aseo por bloques de 4 horas a $30.000"></textarea></label>
      <h3 style="margin-top:8px">Documentos para verificar tu identidad</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 12px">
        <label class="field"><span>Cédula por ambos lados</span><input type="file" name="doc_cedula" accept="image/*,.pdf"></label>
        <label class="field"><span>Selfie</span><input type="file" name="doc_selfie" accept="image/*"></label>
        <label class="field"><span>Certificado de antecedentes</span><input type="file" name="doc_antecedentes" accept="image/*,.pdf"></label>
        <label class="field"><span>Si eres empresa: RUT e inicio de actividades</span><input type="file" name="doc_empresa" accept="image/*,.pdf"></label>
      </div>
      <p class="muted small">En este prototipo los archivos no se envían a ningún lado.</p>
      <label class="check plain" style="margin-bottom:20px"><input type="checkbox" required> Acepto los términos y entiendo que presto servicios de forma independiente.</label>
      <button class="btn primary">Enviar postulación</button>
    </form>
  </div>`;
}

/* ---------- empresa prestadora ---------- */
function vistaPanel(tab) {
  const p = prestador(PRESTADOR_ACTUAL);
  const mias = S.reservas.filter(r => r.prestadorId === p.id).sort((a, b) => b.id.localeCompare(a.id));
  const cab = `<div class="prov-card page-head" style="align-items:center">${avatar(p, true)}<div>
    <h1 style="font-size:2rem;margin:0 0 6px">${esc(p.nombre)}</h1>
    <div class="tags">${selloPrestador(p)}<span class="badge">${ico('team')} ${p.tecnicos.length} técnicos</span><span class="badge">RUT ${esc(p.rut)}</span></div></div></div>`;
  let cuerpo = '';
  if (tab === 'solicitudes') {
    const grupos = [
      ['Nuevas, esperan tu respuesta', mias.filter(r => r.estado === 'Pagado')],
      ['Agendadas y en curso', mias.filter(r => ['Aceptado', 'En curso', 'En disputa'].includes(r.estado))],
      ['Terminadas', mias.filter(r => ['Garantía vigente', 'Cerrado'].includes(r.estado))],
      ['Rechazadas o canceladas', mias.filter(r => ['Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado))],
    ];
    cuerpo = grupos.map(([t, l]) => `<h2 class="group-title">${t} <span class="count">${l.length}</span></h2>` +
      (l.length ? l.map(r => {
        const s = servicio(r.servicioId);
        return `<div class="card req"><div>
          <div class="req-title">${esc(s.nombre)} ${badgeEstado(r.estado)}</div>
          <div class="meta"><span>${ico('user')} ${esc(r.clienteNombre)}</span><span>${ico('pin')} ${esc(r.comuna)}</span><span>${ico('cal')} ${fFecha(r.fecha)}, ${r.hora}</span>${r.tecnico ? `<span>${ico('team')} ${esc(r.tecnico)}</span>` : ''}</div></div>
          <div class="btn-row" style="align-items:center"><strong class="num">${fmt(r.monto)}</strong><a class="btn ${r.estado === 'Pagado' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'Pagado' ? 'Responder' : 'Abrir'}</a></div></div>`;
      }).join('') : '<p class="muted">No hay solicitudes en este grupo.</p>')).join('');
  } else if (tab === 'cobros') {
    let recibido = 0, retenido = 0, custodia = 0, comisiones = 0;
    const filas = mias.map(r => {
      const d = desglose(r.monto);
      let rec = 0, ret = 0, cus = 0, com = 0;
      if (['Pagado', 'Aceptado', 'En curso'].includes(r.estado)) cus = r.monto;
      else if (r.estado === 'Garantía vigente' || r.estado === 'En disputa') { rec = d.neto; ret = d.retencion; com = d.comision; }
      else if (r.estado === 'Cerrado') { rec = d.neto + (r.reembolso ? 0 : d.retencion); com = d.comision; }
      recibido += rec; retenido += ret; custodia += cus; comisiones += com;
      return `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${badgeEstado(r.estado)}</td>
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
  } else {
    cuerpo = `<div class="grid cols-3">${SERVICIOS.filter(s => s.prestadorId === p.id).map(tarjetaServicio).join('')}</div>
    <button class="btn" style="margin-top:18px" data-action="aviso" data-texto="En la versión final agregas el servicio con su precio fijo, la unidad de cobro y lo que incluye.">Agregar servicio</button>`;
  }
  return cab + cuerpo;
}

/* ---------- administración ---------- */
function vistaAdmin(tab) {
  const R = S.reservas;
  const titulos = { resumen: 'Resumen', verificaciones: 'Verificación de prestadores', disputas: 'Reclamos y disputas', chat: 'Mensajes con datos de contacto' };
  let cuerpo = '';
  if (tab === 'resumen') {
    const validas = R.filter(r => !['Rechazado', 'Cancelado', 'Reembolsado'].includes(r.estado));
    const gmv = validas.reduce((a, r) => a + r.monto, 0);
    const comision = R.filter(r => ['Garantía vigente', 'Cerrado', 'En disputa'].includes(r.estado)).reduce((a, r) => a + desglose(r.monto).comision, 0);
    const marcados = R.reduce((a, r) => a + r.mensajes.filter(m => m.marcado).length, 0);
    const prom = S.resenas.reduce((a, r) => a + r.puntaje, 0) / S.resenas.length;
    cuerpo = `<div class="kpis">
      <div class="kpi hi"><div class="v">${fmt(gmv)}</div><div class="l">Monto pagado en la app</div></div>
      <div class="kpi"><div class="v">${fmt(comision)}</div><div class="l">Comisiones ganadas</div></div>
      <div class="kpi"><div class="v">${R.length}</div><div class="l">Servicios contratados</div></div>
      <div class="kpi"><div class="v">${PRESTADORES.length}</div><div class="l">Prestadores verificados</div></div>
      <div class="kpi"><div class="v">${dec(prom)} ★</div><div class="l">Calificación promedio</div></div>
      <div class="kpi"><div class="v">${R.filter(r => r.estado === 'En disputa').length}</div><div class="l">Reclamos abiertos</div></div>
      <div class="kpi"><div class="v">${marcados}</div><div class="l">Datos de contacto bloqueados</div></div>
      <div class="kpi"><div class="v">${S.postulaciones.filter(p => p.estado === 'Pendiente').length}</div><div class="l">Postulaciones por revisar</div></div></div>
      <div class="card table-wrap"><h2>Todos los servicios</h2><table class="data"><thead><tr><th>Pedido</th><th>Servicio</th><th>Cliente</th><th>Prestador</th><th>Estado</th><th class="r">Monto</th></tr></thead><tbody>
      ${[...R].sort((a, b) => b.id.localeCompare(a.id)).map(r => `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${esc(servicio(r.servicioId).nombre)}</td><td>${esc(r.clienteNombre)}</td><td>${esc(prestador(r.prestadorId).nombre)}</td><td>${badgeEstado(r.estado)}</td><td class="r">${fmt(r.monto)}</td></tr>`).join('')}
      </tbody></table></div>`;
  } else if (tab === 'verificaciones') {
    const ps = [...S.postulaciones].sort((a, b) => b.fecha.localeCompare(a.fecha));
    cuerpo = ps.length ? ps.map(p => `<div class="card req"><div>
        <div class="req-title">${esc(p.nombre)} <span class="badge ${p.tipo === 'empresa' ? 'emp' : ''}">${p.tipo === 'empresa' ? 'Empresa' : 'Independiente'}</span>
        <span class="badge ${p.estado === 'Aprobado' ? 'ok' : p.estado === 'Rechazado' ? 'bad' : 'warn'}">${p.estado}</span></div>
        <div class="meta"><span>RUT ${esc(p.rut)}</span><span>${ico('pin')} ${p.comunas.join(', ') || 'Sin comunas'}</span><span>${ico('cal')} ${fMomento(p.fecha)}</span></div>
        <p class="small" style="margin:8px 0">${p.categorias.map(c => categoria(c)?.nombre).filter(Boolean).join(', ') || 'Sin categoría'}. ${esc(p.descripcion)}</p>
        <div class="tags">${p.documentos.length ? p.documentos.map(d => `<span class="badge">${ico('check')} ${esc(d)}</span>`).join('') : '<span class="badge bad">Sin documentos</span>'}</div></div>
        ${p.estado === 'Pendiente' ? `<div class="btn-row"><button class="btn primary sm" data-action="verificar" data-ok="1" data-id="${p.id}">Aprobar</button><button class="btn danger sm" data-action="verificar" data-ok="0" data-id="${p.id}">Rechazar</button></div>` : '<span></span>'}
      </div>`).join('') : vacio('check', 'No hay postulaciones por revisar.');
  } else if (tab === 'disputas') {
    const ds = R.filter(r => r.estado === 'En disputa' || r.reclamo);
    cuerpo = ds.length ? ds.map(r => `<div class="card req"><div>
      <div class="req-title">${esc(servicio(r.servicioId).nombre)} ${badgeEstado(r.estado)}</div>
      <div class="meta"><span>Pedido ${r.id}</span><span>${ico('user')} ${esc(r.clienteNombre)}</span><span>${ico('team')} ${esc(prestador(r.prestadorId).nombre)}</span><span>${ico('cal')} ${fMomento(r.reclamo?.fecha || r.historial.at(-1).fecha)}</span></div>
      <p class="small" style="margin:8px 0 0">“${esc(r.reclamo?.texto || '')}”${r.resolucion ? `<br><strong>Resolución:</strong> ${esc(r.resolucion)}` : ''}</p></div>
      <a class="btn ${r.estado === 'En disputa' ? 'primary' : ''} sm" href="#/reserva/${r.id}">${r.estado === 'En disputa' ? 'Revisar' : 'Abrir'}</a></div>`).join('')
      : vacio('check', 'No hay reclamos abiertos.');
  } else {
    const filas = R.flatMap(r => r.mensajes.filter(m => m.marcado).map(m => ({ r, m })));
    cuerpo = filas.length ? `<div class="card table-wrap"><table class="data"><thead><tr><th>Pedido</th><th>Autor</th><th>Mensaje, con el dato oculto</th><th>Fecha</th></tr></thead><tbody>
      ${filas.map(({ r, m }) => `<tr><td><a href="#/reserva/${r.id}">${r.id}</a></td><td>${m.autor === 'cliente' ? esc(r.clienteNombre) : esc(prestador(r.prestadorId).nombre)}</td><td>${esc(m.texto)}</td><td>${fMomento(m.fecha)}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small" style="margin-top:12px">Quien insiste en compartir datos de contacto pierde visibilidad y puede ser suspendido.</p>`
      : vacio('chat', 'Nadie ha intentado compartir datos de contacto.');
  }
  return `<div class="page-head"><h1>${titulos[tab]}</h1></div>${cuerpo}`;
}

/* ---------- enrutador ---------- */
function render() {
  const [ruta, qs] = (location.hash.slice(1) || '/').split('?');
  const partes = ruta.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(qs || ''));
  const zona = partes[0];

  // Cada rol ve sus pantallas; las fichas públicas y el detalle de un pedido son compartidos.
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
    default: html = vacio('pin', 'Esta página no existe.', `<a class="btn" href="${INICIO_ROL[S.rol]}">Ir al inicio</a>`);
  }
  pintarNav('/' + partes.join('/'));
  const app = $('#app');
  const mismaPagina = render._ultima === location.hash;
  app.innerHTML = html;
  const chat = $('#chat');
  if (chat) chat.scrollTop = chat.scrollHeight;
  if (!mismaPagina) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
  render._ultima = location.hash;
}

/* ---------- pago (modal) ---------- */
function abrirPago(datos) {
  const s = servicio(datos.servicioId), p = prestador(s.prestadorId);
  const m = $('#modal');
  m.innerHTML = `<form class="modal-body" data-form="pagar" method="dialog">
    <div class="modal-head"><h2 style="margin:0">Pagar servicio</h2><button type="button" class="icon-btn" data-action="cerrar-modal" aria-label="Cerrar">${ico('x')}</button></div>
    <dl class="kv" style="margin-bottom:18px"><dt>Servicio</dt><dd>${esc(s.nombre)}</dd><dt>Prestador</dt><dd>${esc(p.nombre)}</dd>
      <dt>Cuándo</dt><dd>${fFecha(datos.fecha)} a las ${datos.hora}</dd><dt>Dónde</dt><dd>${esc(datos.direccion)}, ${esc(datos.comuna)}</dd></dl>
    <fieldset style="border:0;padding:0;margin:0"><legend class="field-label">Medio de pago (simulado)</legend>
      ${['Tarjeta de crédito', 'Tarjeta de débito', 'Dinero en cuenta'].map((x, i) => `<label class="pay-opt"><input type="radio" name="metodo" value="${x}"${i === 0 ? ' checked' : ''}> ${x}</label>`).join('')}
    </fieldset>
    <div class="note" style="margin:14px 0 18px;display:flex;gap:10px">${ico('lock')}<span>En la versión real los datos de tu tarjeta los maneja la pasarela de pago y Walvo nunca los ve. Tu dinero queda en custodia hasta que entregues tu código.</span></div>
    <button class="btn primary block">Pagar ${fmt(s.precio)}</button>
  </form>`;
  abrirPago.datos = datos;
  m.showModal();
}

/* ---------- acciones ---------- */
function confirmarConCodigo(r) {
  setEstado(r, 'Confirmado', 'Código de confirmación validado.');
  setEstado(r, 'Garantía vigente', `Pago al prestador y garantía retenida por ${DIAS_GARANTIA} días.`);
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
  cancelar(el, r) { setEstado(r, 'Cancelado', 'Se devolvió el pago completo al cliente.'); toast('Servicio cancelado. Te devolvimos el pago completo.'); },
  aceptar(el, r) { r.tecnico = $('#tecnico').value; setEstado(r, 'Aceptado', `Técnico asignado: ${r.tecnico}.`); toast('Solicitud aceptada'); },
  rechazar(el, r) { setEstado(r, 'Rechazado', 'Se devolvió el pago completo al cliente.'); toast('Solicitud rechazada. Le devolvimos el pago al cliente.'); },
  iniciar(el, r) { setEstado(r, 'En curso'); toast('Llegada marcada'); },
  'sim-aceptar'(el, r) { const p = prestador(r.prestadorId); r.tecnico = (p.tecnicos || [p.nombre])[0]; setEstado(r, 'Aceptado', `Técnico asignado: ${r.tecnico}.`); toast('El prestador aceptó tu solicitud'); },
  'sim-iniciar'(el, r) { setEstado(r, 'En curso'); toast('El prestador llegó'); },
  'sim-codigo'(el, r) { confirmarConCodigo(r); toast('Servicio confirmado. Se liberó el pago al prestador.'); },
  'sim-fin'(el, r) { setEstado(r, 'Cerrado', 'Sin reclamos: la garantía retenida se pagó al prestador.'); toast('Terminó la garantía sin reclamos'); },
  resolver(el, r) {
    const d = desglose(r.monto);
    if (el.dataset.res === 'repetir') {
      r.resolucion = 'El mismo prestador repite el servicio sin cobrar mano de obra.';
      setEstado(r, 'Garantía vigente', r.resolucion);
    } else if (el.dataset.res === 'parcial') {
      r.resolucion = `Se devolvió la garantía retenida (${fmt(d.retencion)}) al cliente.`;
      r.reembolso = d.retencion;
      setEstado(r, 'Cerrado', r.resolucion);
    } else {
      r.resolucion = 'Se devolvió todo al cliente y se descuenta al prestador.';
      setEstado(r, 'Reembolsado', r.resolucion);
    }
    toast('Reclamo resuelto');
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
    setEstado(r, 'Pagado', `Pago de ${fmt(s.precio)} guardado en custodia.`);
    S.reservas.push(r);
    $('#modal').close();
    guardar();
    toast('Pago recibido. Tu dinero queda en custodia.');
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
      toast('Ocultamos un dato de contacto de tu mensaje', true);
    } else {
      r.mensajes.push({ autor, texto, fecha: new Date().toISOString() });
    }
  },
  codigo(f, d, r) {
    if (d.codigo !== r.codigo) { toast('El código no coincide. Pídelo de nuevo al cliente.', true); return true; }
    confirmarConCodigo(r);
    toast(`Servicio confirmado. Se pagan ${fmt(desglose(r.monto).neto)} a tu cuenta.`);
  },
  calificar(f, d, r) {
    r.calificado = true;
    S.resenas.push({ prestadorId: r.prestadorId, autor: 'Camila R.', puntaje: Number(d.puntaje), comentario: d.comentario, fecha: new Date().toISOString() });
    toast('Reseña publicada');
  },
  reclamar(f, d, r) {
    r.reclamo = { texto: d.texto, fecha: new Date().toISOString() };
    setEstado(r, 'En disputa', 'Reclamo de garantía del cliente.');
    toast('Reclamo enviado. La garantía queda retenida mientras lo revisamos.');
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
