// Cotizar con fotos: el cliente sube fotos de lo que necesita y lo describe; los prestadores aprobados de esa
// categoría que atienden en su comuna responden con un precio y una nota. El cliente elige una oferta y la agenda
// con el calendario y el pago de siempre (contratar con p_oferta: el precio de la solicitud es el de la oferta).
// La base está en supabase/migrations/20261217050000_cotizar_con_fotos.sql; las reglas, en REGLAS.COTIZACION.
//
// Este archivo se carga antes de app.js: las pantallas usan funciones de app.js (esc, fmt, ico, toast…) recién
// cuando se llaman, y app.js suma ACCIONES_COTIZAR y FORMULARIOS_COTIZAR a sus acciones y formularios.

const COTIZACIONES = { disponible: true, mias: [], paraMi: [] };
const BUCKET_COTIZACIONES = 'cotizaciones';

const ofertaPorId = id => COTIZACIONES.mias.flatMap(c => c.ofertas.map(o => ({ ...o, cot: c }))).find(o => o.id === id) || null;
// Oferta que el cliente puede contratar ahora para este servicio: suya, enviada y con la cotización abierta.
function ofertaElegible(id, servicioId) {
  const o = ofertaPorId(id);
  if (!o || o.servicioId !== servicioId || o.estado !== 'enviada' || o.cot.estado !== 'abierta') return null;
  return o;
}
const estadoCotizacion = c => c.estado === 'abierta' && new Date(c.venceEn).getTime() <= Date.now() ? 'vencida' : c.estado;
const numeroCotizacion = n => 'C-' + n;

/* ---------- fotos: se achican y se vuelven a guardar como JPG en el navegador ----------
   Así pesan poco, y la foto nueva ya no trae los datos de ubicación (EXIF) que guarda el celular. */
async function fotoReducida(archivo, lado = REGLAS.COTIZACION.fotoLadoMax, calidad = 0.82) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(archivo.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(archivo.name || '')) {
    throw new Error(`«${archivo.name}» no es una foto. Sube fotos JPG, PNG o WebP`);
  }
  let imagen;
  try { imagen = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); }
  catch (e) {
    imagen = await new Promise((ok, mal) => {
      const img = new Image(), url = URL.createObjectURL(archivo);
      img.onload = () => { URL.revokeObjectURL(url); ok(img); };
      img.onerror = () => { URL.revokeObjectURL(url); mal(new Error(`No pudimos abrir «${archivo.name}». Prueba con una foto JPG o PNG`)); };
      img.src = url;
    });
  }
  const escala = Math.min(1, lado / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement('canvas');
  lienzo.width = Math.max(1, Math.round(imagen.width * escala));
  lienzo.height = Math.max(1, Math.round(imagen.height * escala));
  lienzo.getContext('2d').drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close?.();
  const blob = await new Promise(ok => lienzo.toBlob(ok, 'image/jpeg', calidad));
  if (!blob) throw new Error(`No pudimos preparar «${archivo.name}». Prueba con otra foto`);
  if (blob.size > REGLAS.COTIZACION.fotoBytesMax) throw new Error(`«${archivo.name}» es muy pesada incluso achicada. Prueba con otra foto`);
  return blob;
}
const comoDataUrl = blob => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(blob); });

/* ---------- modo de demostración (navegador) ---------- */
const enCatDe = (pid, cat) => SERVICIOS.filter(s => s.prestadorId === pid && s.cat === cat && s.activo !== false);
function armarCotizacionesLocal() {
  S.cotizaciones ??= [];
  // Si la reserva de una oferta aceptada se rechazó, venció o se canceló, la cotización vuelve a abrirse (igual que
  // el trigger solicitudes_cotizacion_caida de la base).
  for (const c of S.cotizaciones) {
    const aceptada = c.ofertas.find(o => o.estado === 'aceptada');
    const r = aceptada && S.reservas.find(x => x.id === aceptada.reservaId);
    if (r && ['Rechazado', 'Vencido', 'Cancelado'].includes(r.estado)) {
      aceptada.estado = 'no_elegida';
      if (c.estado === 'contratada' && new Date(c.venceEn).getTime() > Date.now()) {
        c.estado = 'abierta';
        c.ofertas.filter(o => o !== aceptada && o.estado === 'no_elegida').forEach(o => { o.estado = 'enviada'; });
      }
    }
  }
  COTIZACIONES.disponible = true;
  COTIZACIONES.mias = S.cotizaciones.filter(c => c.clienteId === SESION.usuario?.id)
    .map(c => ({ ...c, estado: estadoCotizacion(c), reservaId: c.ofertas.find(o => o.estado === 'aceptada')?.reservaId || null }))
    .sort((a, b) => b.numero - a.numero);
  const pid = SESION.prestadorId, p = pid && PRESTADORES.find(x => x.id === pid);
  COTIZACIONES.paraMi = !p ? [] : S.cotizaciones
    .filter(c => c.ofertas.some(o => o.prestadorId === pid)
      || (estadoCotizacion(c) === 'abierta' && p.comunas.includes(c.comuna) && enCatDe(pid, c.cat).length))
    .map(c => ({ id: c.id, numero: c.numero, cat: c.cat, comuna: c.comuna, descripcion: c.descripcion, fechaDeseada: c.fechaDeseada,
      estado: estadoCotizacion(c), venceEn: c.venceEn, creadoEn: c.creadoEn, fotos: c.fotos, prestadorId: pid,
      miOferta: c.ofertas.find(o => o.prestadorId === pid) || null }))
    .sort((a, b) => b.numero - a.numero);
}
function ofertaParaContratarLocal(ofertaId, servicioId, comuna) {
  const c = (S.cotizaciones || []).find(x => x.ofertas.some(o => o.id === ofertaId));
  const o = c?.ofertas.find(x => x.id === ofertaId);
  if (!o || c.clienteId !== SESION.usuario?.id) throw new Error('No encontramos esta oferta');
  if (o.estado !== 'enviada' || estadoCotizacion(c) !== 'abierta') throw new Error('Esta oferta ya no está disponible');
  if (o.servicioId !== servicioId) throw new Error('La oferta no corresponde a este servicio');
  if (c.comuna !== comuna) throw new Error('La oferta es para la comuna de tu cotización');
  return { oferta: o, cotizacion: c };
}
function marcarOfertaContratadaLocal({ oferta, cotizacion }, reservaId) {
  oferta.estado = 'aceptada'; oferta.reservaId = reservaId;
  cotizacion.ofertas.filter(o => o !== oferta && o.estado === 'enviada').forEach(o => { o.estado = 'no_elegida'; });
  cotizacion.estado = 'contratada';
}

Object.assign(Local, {
  async pedirCotizacion({ categoria, comuna, descripcion, fechaDeseada }, archivos) {
    const C = REGLAS.COTIZACION;
    S.cotizaciones ??= [];
    const mias = S.cotizaciones.filter(c => c.clienteId === SESION.usuario.id);
    if (mias.filter(c => estadoCotizacion(c) === 'abierta').length >= C.abiertasMax) {
      throw new Error(`Ya tienes ${C.abiertasMax} cotizaciones abiertas. Cierra alguna o espera a que venzan para pedir otra`);
    }
    // En el navegador las fotos se guardan más chicas, para que quepan en el almacenamiento local.
    const fotos = [];
    for (const [i, a] of archivos.entries()) fotos.push({ n: i + 1, url: await comoDataUrl(await fotoReducida(a, 640, 0.7)) });
    S.seqCot ??= 501;
    const numero = S.seqCot++;
    S.cotizaciones.push({ id: 'C-' + numero, numero, clienteId: SESION.usuario.id, cat: categoria, comuna, descripcion: descripcion.trim(),
      fechaDeseada: fechaDeseada || null, estado: 'abierta', creadoEn: new Date().toISOString(),
      venceEn: new Date(Date.now() + C.diasVigencia * 864e5).toISOString(), fotos, ofertas: [] });
    return 'C-' + numero;
  },
  async cerrarCotizacion(id) {
    const c = S.cotizaciones.find(x => x.id === id);
    if (!c || estadoCotizacion(c) !== 'abierta') throw new Error('Esta cotización ya no está abierta');
    c.estado = 'cerrada';
    c.ofertas.filter(o => o.estado === 'enviada').forEach(o => { o.estado = 'no_elegida'; });
  },
  async ofertar(cotizacionId, { servicio, precio, nota }) {
    const c = S.cotizaciones.find(x => x.id === cotizacionId);
    if (!c || estadoCotizacion(c) !== 'abierta') throw new Error('Esta cotización ya no recibe ofertas');
    const s = SERVICIOS.find(x => x.id === servicio);
    if (!s || s.prestadorId !== SESION.prestadorId) throw new Error('Elige uno de tus servicios activos');
    if (s.cat !== c.cat) throw new Error('El servicio tiene que ser de la categoría de la cotización');
    if (!Object.keys(HORARIOS[s.id] || {}).length) throw new Error('Ese servicio no tiene horarios publicados. Agrega días en Mis servicios para que el cliente pueda agendar tu oferta');
    const o = c.ofertas.find(x => x.prestadorId === SESION.prestadorId);
    if (o && !['enviada', 'retirada'].includes(o.estado)) throw new Error('Tu oferta ya no se puede cambiar');
    const datos = { servicioId: s.id, precio: Number(precio), nota: String(nota || '').trim() || null, estado: 'enviada', fecha: new Date().toISOString() };
    if (o) Object.assign(o, datos);
    else c.ofertas.push({ id: `${c.id}-${SESION.prestadorId}`, prestadorId: SESION.prestadorId, ...datos });
  },
  async retirarOferta(id) {
    const o = S.cotizaciones.flatMap(c => c.ofertas).find(x => x.id === id && x.prestadorId === SESION.prestadorId);
    if (!o || o.estado !== 'enviada') throw new Error('Esta oferta ya no se puede retirar');
    o.estado = 'retirada';
  },
});

/* ---------- con Supabase ---------- */
Object.assign(Nube, {
  // Cotizaciones del cliente (tablas con RLS) o del prestador (función cotizaciones_para_prestador, sin datos del
  // cliente). Si la migración todavía no está aplicada, la sección queda apagada y el resto de la app sigue igual.
  async cargarCotizaciones() {
    COTIZACIONES.mias = []; COTIZACIONES.paraMi = [];
    if (!SESION.usuario) return;
    const slugDe = Object.fromEntries(CATEGORIAS.map(c => [c.dbId, c.id]));
    const comunaDe = Object.fromEntries(Object.entries(COMUNA_ID).map(([n, id]) => [id, n]));
    try {
      if (PORTAL === 'prestador') {
        if (!SESION.prestadorId) return;
        const lista = await this.rpc('cotizaciones_para_prestador');
        COTIZACIONES.paraMi = (lista || []).map(c => ({
          id: c.id, numero: c.numero, cat: slugDe[c.categoria_id], comuna: comunaDe[c.comuna_id] || '', descripcion: c.descripcion,
          fechaDeseada: c.fecha_deseada, estado: c.estado, venceEn: c.vence_en, creadoEn: c.creado_en, prestadorId: c.prestador_id,
          fotos: (c.fotos || []).map((path, i) => ({ n: i + 1, path })),
          miOferta: c.mi_oferta ? { id: c.mi_oferta.id, servicioId: c.mi_oferta.servicio_id, precio: c.mi_oferta.precio_clp,
            nota: c.mi_oferta.nota, estado: c.mi_oferta.estado, fecha: c.mi_oferta.actualizado_en } : null,
        }));
      } else {
        const [cots, sols] = await Promise.all([
          this.q(this.sb.from('cotizaciones').select(`id, numero, categoria_id, comuna_id, descripcion, fecha_deseada, estado, vence_en, creado_en,
            cotizacion_fotos (n, archivo_path),
            cotizacion_ofertas (id, prestador_id, servicio_id, precio_clp, nota, estado, actualizado_en)`)
            .eq('cliente_id', SESION.usuario.id).order('creado_en', { ascending: false }).limit(50)),
          this.q(this.sb.from('solicitudes').select('id, oferta_id').not('oferta_id', 'is', null)),
        ]);
        const reservaDe = Object.fromEntries(sols.map(s => [s.oferta_id, s.id]));
        COTIZACIONES.mias = cots.map(c => {
          const ofertas = (c.cotizacion_ofertas || []).map(o => ({ id: o.id, prestadorId: o.prestador_id, servicioId: o.servicio_id,
            precio: o.precio_clp, nota: o.nota, estado: o.estado, fecha: o.actualizado_en })).sort((a, b) => a.precio - b.precio);
          const aceptada = ofertas.find(o => o.estado === 'aceptada');
          return { id: c.id, numero: c.numero, cat: slugDe[c.categoria_id], comuna: comunaDe[c.comuna_id] || '', descripcion: c.descripcion,
            fechaDeseada: c.fecha_deseada, estado: estadoCotizacion({ estado: c.estado, venceEn: c.vence_en }), venceEn: c.vence_en,
            creadoEn: c.creado_en, fotos: (c.cotizacion_fotos || []).sort(porN).map(f => ({ n: f.n, path: f.archivo_path })),
            ofertas, reservaId: aceptada ? reservaDe[aceptada.id] || null : null };
        });
      }
      COTIZACIONES.disponible = true;
    } catch (e) {
      console.warn('Cotizar con fotos no está disponible (¿falta aplicar la migración 20261217050000?)', e);
      COTIZACIONES.disponible = false;
      return;
    }
    // Enlaces firmados de las fotos, por una hora (el bucket es privado). Se piden todos juntos.
    const fotos = [...COTIZACIONES.mias, ...COTIZACIONES.paraMi].flatMap(c => c.fotos);
    if (!fotos.length) return;
    const { data, error } = await this.sb.storage.from(BUCKET_COTIZACIONES).createSignedUrls(fotos.map(f => f.path), 3600);
    if (error) { console.warn('No se pudieron firmar las fotos de las cotizaciones', error); return; }
    const urlDe = Object.fromEntries((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    for (const f of fotos) f.url = urlDe[f.path] || null;
  },
  // Primero suben las fotos a <id>/<n>.jpg (el id lo genera el navegador) y después se registra la cotización.
  async pedirCotizacion({ categoria, comuna, descripcion, fechaDeseada }, archivos) {
    const id = crypto.randomUUID();
    const blobs = [];
    for (const a of archivos) blobs.push(await fotoReducida(a));
    for (const [i, blob] of blobs.entries()) {
      await this.q(this.sb.storage.from(BUCKET_COTIZACIONES).upload(`${id}/${i + 1}.jpg`, blob, { contentType: 'image/jpeg', upsert: false }));
    }
    const numero = await this.rpc('pedir_cotizacion', { p_id: id, p_categoria: CATEGORIAS.find(c => c.id === categoria)?.dbId,
      p_comuna: COMUNA_ID[comuna], p_descripcion: descripcion, p_fecha_deseada: fechaDeseada || null });
    return { id, numero };
  },
  cerrarCotizacion(id) { return this.rpc('cerrar_cotizacion', { p_id: id }); },
  ofertar(cotizacionId, { servicio, precio, nota }) {
    return this.rpc('ofertar_cotizacion', { p_cotizacion: cotizacionId, p_servicio: servicio, p_precio: Number(precio), p_nota: nota || null });
  },
  retirarOferta(id) { return this.rpc('retirar_oferta', { p_oferta: id }); },
});

/* ---------- pantallas ---------- */
const badgeCotizacion = estado => `<span class="badge ${{ abierta: 'info', contratada: 'ok', cerrada: '', vencida: '' }[estado] ?? ''}">${REGLAS.ESTADOS_COTIZACION[estado] || estado}</span>`;
const badgeOferta = estado => `<span class="badge ${{ enviada: 'info', aceptada: 'ok', no_elegida: '', retirada: '' }[estado] ?? ''}">${REGLAS.ESTADOS_OFERTA[estado] || estado}</span>`;
const fotosCotizacion = (c, chicas = false) => `<div class="fotos-cot${chicas ? ' chicas' : ''}">${c.fotos.map(f => f.url
  ? `<a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="Foto ${f.n} de la cotización ${numeroCotizacion(c.numero)}" loading="lazy"></a>`
  : `<span class="foto-falta">${ico('camara')}</span>`).join('')}</div>`;
const venceTexto = c => c.estado === 'abierta' ? `Recibe ofertas hasta el ${fMomento(c.venceEn)}` : '';
const noDisponible = () => vacio('camara', 'Cotizar con fotos todavía no está activo en esta versión de Walvo.', '<a class="btn" href="#/servicios">Ver servicios</a>');

function vistaCotizar() {
  if (!SESION.usuario) return pedirSesion('Entra para pedir cotizaciones con fotos.');
  if (!COTIZACIONES.disponible) return noDisponible();
  const C = REGLAS.COTIZACION;
  const hoy = hoySantiago();
  const mias = COTIZACIONES.mias;
  return `
  <div class="page-head">
    <h1>Cotizar con fotos</h1>
    <p class="muted" style="max-width:62ch">¿No sabes cuánto cuesta lo que necesitas? Sube fotos y cuéntalo. Los prestadores verificados de esa categoría que atienden en tu comuna te mandan su precio, y tú eliges con cuál agendar. Pagas igual que siempre, con tu saldo en Walvo y con garantía.</p>
  </div>
  <div class="layout-2">
    <div>
      <h2 class="group-title">Mis cotizaciones</h2>
      ${mias.length ? `<div class="grid cols-2">${mias.map(c => {
        const vivas = c.ofertas.filter(o => ['enviada', 'aceptada'].includes(o.estado));
        const menor = vivas.length ? Math.min(...vivas.map(o => o.precio)) : null;
        return `<a class="card cot-card" href="#/cotizacion/${c.id}">
          ${fotosCotizacion(c, true)}
          <div class="req-title">${esc(categoria(c.cat).nombre)} ${badgeCotizacion(c.estado)}</div>
          <p class="muted small cot-desc">${esc(c.descripcion)}</p>
          <div class="meta small"><span>${ico('pin')} ${esc(c.comuna)}</span><span>${numeroCotizacion(c.numero)}</span>
            <span>${vivas.length ? `${vivas.length} oferta${vivas.length === 1 ? '' : 's'}${menor ? `, desde ${fmt(menor)}` : ''}` : 'Sin ofertas todavía'}</span></div></a>`;
      }).join('')}</div>` : '<p class="muted">Aquí verás tus cotizaciones y las ofertas que te lleguen.</p>'}
    </div>
    <aside class="card">
      <h2 style="margin-top:0">Pedir una cotización</h2>
      <form data-form="pedir-cotizacion">
        <label class="field"><span>Categoría</span><select name="categoria" required><option value="">Elige una</option>${CATEGORIAS.map(c => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}</select></label>
        <label class="field"><span>Comuna</span><select name="comuna" required><option value="">Elige una</option>${COMUNAS.map(x => `<option>${esc(x)}</option>`).join('')}</select></label>
        <label class="field"><span>¿Qué necesitas?</span><textarea name="descripcion" required minlength="${C.descripcion.min}" maxlength="${C.descripcion.max}" placeholder="Por ejemplo: se rompió la llave del lavaplatos y gotea. Es una llave monomando."></textarea></label>
        <label class="field"><span>Fotos (de 1 a ${C.fotosMax})</span><input type="file" name="fotos" accept="image/jpeg,image/png,image/webp" multiple required data-fotos-cotizacion></label>
        <div class="fotos-cot chicas" data-vista-previa></div>
        <label class="field"><span>¿Para cuándo? (opcional)</span><input type="date" name="fecha" min="${hoy}" max="${sumarDias(hoy, C.diasFechaDeseada)}"></label>
        <p class="muted small">No pongas tu teléfono, correo ni dirección exacta: los prestadores ven las fotos, la descripción y la comuna, pero no tu nombre. Las fotos se achican antes de subirlas y pierden los datos de ubicación del celular. La cotización recibe ofertas por ${C.diasVigencia} días.</p>
        <button class="btn primary block">Pedir cotización</button>
      </form>
    </aside>
  </div>`;
}

function vistaCotizacion(id) {
  if (!SESION.usuario) return pedirSesion('Entra para ver tu cotización.');
  if (!COTIZACIONES.disponible) return noDisponible();
  const c = COTIZACIONES.mias.find(x => x.id === id);
  if (!c) return vacio('search', 'No encontramos esta cotización.', '<a class="btn" href="#/cotizar">Mis cotizaciones</a>');
  const visibles = c.ofertas.filter(o => o.estado !== 'retirada');
  const ofertas = visibles.length ? visibles.map(o => {
    const p = prestador(o.prestadorId), s = servicio(o.servicioId);
    const elegible = c.estado === 'abierta' && o.estado === 'enviada';
    return `<div class="card oferta">
      <div class="prov-card">${avatar(p)}<div>
        <a href="#/prestador/${p.id}"><strong>${esc(p.nombre)}</strong></a> ${badgeOferta(o.estado)}
        <div class="tags" style="margin-top:6px">${selloPrestador(p)}</div>
        <div class="muted small" style="margin-top:6px">Servicio: <a href="#/servicio/${s.id}">${esc(s.nombre)}</a>, ${esc(duracionTexto(s.duracionMin))}</div>
      </div></div>
      ${o.nota ? `<p style="margin:12px 0 0">${esc(o.nota)}</p>` : ''}
      <div class="oferta-pie"><div><span class="muted small">Precio ofrecido</span><div class="price-big" style="font-size:1.8rem">${fmt(o.precio)}</div>
        ${CONFIG.cargoServicio ? `<span class="muted small">Más ${fmt(CONFIG.cargoServicio)} de cargo de servicio</span>` : ''}</div>
        ${elegible ? `<a class="btn primary" href="#/servicio/${s.id}?oferta=${encodeURIComponent(o.id)}">Elegir y agendar</a>` : ''}
        ${o.estado === 'aceptada' && c.reservaId ? `<a class="btn" href="#/reserva/${c.reservaId}">Ver el pedido</a>` : ''}</div>
    </div>`;
  }).join('') : `<div class="card empty">${ico('clock')}<p>${c.estado === 'abierta' ? 'Todavía no llegan ofertas. Te las mostramos aquí apenas un prestador responda.' : 'Esta cotización no recibió ofertas.'}</p></div>`;
  return `
  <nav class="crumbs" aria-label="Ruta"><a href="#/cotizar">Cotizar con fotos</a><span class="sep">/</span><span>${numeroCotizacion(c.numero)}</span></nav>
  <div class="layout-2">
    <div>
      <h2 class="group-title">Ofertas <span class="count">${visibles.length}</span></h2>
      ${c.estado === 'abierta' && visibles.length ? '<p class="muted small">Al elegir una oferta agendas el día y la hora con el calendario del prestador y pagas el precio ofrecido con tu saldo en Walvo. Las demás ofertas quedan sin elegir.</p>' : ''}
      ${ofertas}
    </div>
    <aside class="card">
      <span class="ticket-cat">${ico(c.cat)} ${esc(categoria(c.cat).nombre)}</span>
      <h1 style="font-size:1.6rem;margin:10px 0 6px">Cotización ${numeroCotizacion(c.numero)}</h1>
      <div class="tags">${badgeCotizacion(c.estado)}</div>
      ${fotosCotizacion(c)}
      <p>${esc(c.descripcion)}</p>
      <dl class="kv"><dt>Comuna</dt><dd>${esc(c.comuna)}</dd>${c.fechaDeseada ? `<dt>Para cuándo</dt><dd>${fFecha(c.fechaDeseada)}</dd>` : ''}<dt>Pedida</dt><dd>${fMomento(c.creadoEn)}</dd></dl>
      ${venceTexto(c) ? `<p class="muted small">${venceTexto(c)}.</p>` : ''}
      ${c.estado === 'abierta' ? `<button class="btn block" data-action="cerrar-cotizacion" data-cotizacion="${c.id}">Cerrar sin elegir</button>` : ''}
    </aside>
  </div>`;
}

// Pestaña «Cotizaciones» del prestador aprobado: lo que piden los clientes de sus categorías en sus comunas.
function panelCotizaciones(p) {
  if (!COTIZACIONES.disponible) return noDisponible();
  const C = REGLAS.COTIZACION;
  const lista = COTIZACIONES.paraMi;
  const abiertas = lista.filter(c => c.estado === 'abierta'), resto = lista.filter(c => c.estado !== 'abierta');
  const tarjeta = c => {
    const o = c.miOferta;
    const mios = enCatDe(c.prestadorId, c.cat);
    const conHorario = mios.filter(s => Object.keys(HORARIOS[s.id] || {}).length);
    const puedeOfertar = c.estado === 'abierta' && (!o || ['enviada', 'retirada'].includes(o.estado));
    const form = !puedeOfertar ? '' : !conHorario.length
      ? `<div class="note warn small">Para ofertar necesitas un servicio activo de ${esc(categoria(c.cat).nombre)} con días publicados. <a href="#/panel/servicios">Ir a Mis servicios</a></div>`
      : `<form data-form="ofertar" data-cotizacion="${c.id}" class="oferta-form">
        <label class="field"><span>Con cuál servicio se agenda</span><select name="servicio" required>${conHorario.map(s => `<option value="${s.id}"${o?.servicioId === s.id ? ' selected' : ''}>${esc(s.nombre)} (precio de lista ${fmt(s.precio)})</option>`).join('')}</select></label>
        <label class="field"><span>Tu precio, en pesos</span><input name="precio" type="number" inputmode="numeric" required min="${C.precio.min}" max="${C.precio.max}" step="1" value="${o?.precio ?? ''}"></label>
        <label class="field"><span>Nota para el cliente (opcional)</span><textarea name="nota" maxlength="${C.notaMax}" placeholder="Qué incluye tu precio, materiales, cuánto demora">${esc(o?.nota || '')}</textarea></label>
        <p class="muted small" style="margin-top:0">Sin teléfonos, correos ni redes sociales. El cliente agenda en tu calendario y paga este precio con la garantía de siempre.</p>
        <div class="btn-row"><button class="btn primary">${o?.estado === 'enviada' ? 'Cambiar oferta' : 'Enviar oferta'}</button>
        ${o?.estado === 'enviada' ? `<button type="button" class="btn" data-action="retirar-oferta" data-oferta="${o.id}">Retirar</button>` : ''}</div>
      </form>`;
    return `<div class="card cot-prestador">
      <div class="req-title">${esc(categoria(c.cat).nombre)} ${badgeCotizacion(c.estado)} ${o ? badgeOferta(o.estado) : ''}</div>
      <div class="meta small"><span>${ico('pin')} ${esc(c.comuna)}</span>${c.fechaDeseada ? `<span>${ico('cal')} Para el ${fFecha(c.fechaDeseada)}</span>` : ''}<span>${numeroCotizacion(c.numero)}</span></div>
      ${fotosCotizacion(c)}
      <p>${esc(c.descripcion)}</p>
      ${venceTexto(c) ? `<p class="muted small">${venceTexto(c)}.</p>` : ''}
      ${o && !puedeOfertar ? `<p class="small">Tu oferta: <strong>${fmt(o.precio)}</strong>${o.estado === 'aceptada' ? '. El cliente la eligió: la verás en Solicitudes cuando pague.' : ''}</p>` : ''}
      ${form}
    </div>`;
  };
  return `<p class="muted" style="max-width:70ch">Clientes de tus categorías en tus comunas te piden precio con fotos. No ves su nombre ni su dirección hasta que contratan. Si eligen tu oferta, la solicitud te llega como siempre, con el precio que ofreciste.</p>
    <h2 class="group-title">Esperan tu precio <span class="count">${abiertas.length}</span></h2>
    ${abiertas.length ? `<div class="grid cols-2">${abiertas.map(tarjeta).join('')}</div>` : '<p class="muted">No hay cotizaciones abiertas para ti ahora.</p>'}
    ${resto.length ? `<h2 class="group-title">Anteriores <span class="count">${resto.length}</span></h2><div class="grid cols-2">${resto.map(tarjeta).join('')}</div>` : ''}`;
}

/* ---------- acciones y formularios (app.js los suma a los suyos) ---------- */
const ACCIONES_COTIZAR = {
  async 'cerrar-cotizacion'(el) {
    if (!confirm('¿Cerrar la cotización sin elegir una oferta? Los prestadores ya no podrán responder.')) return NADA;
    await Datos.cerrarCotizacion(el.dataset.cotizacion);
    toast('Cotización cerrada');
  },
  async 'retirar-oferta'(el) {
    if (!confirm('¿Retirar tu oferta? Puedes volver a enviar otra mientras la cotización siga abierta.')) return NADA;
    await Datos.retirarOferta(el.dataset.oferta);
    toast('Oferta retirada');
  },
};
const FORMULARIOS_COTIZAR = {
  async 'pedir-cotizacion'(f, d) {
    const archivos = [...(f.querySelector('[data-fotos-cotizacion]')?.files || [])];
    const falta = REGLAS.faltaEnCotizacion({ categoria: d.categoria, comuna: d.comuna, descripcion: d.descripcion, fotos: archivos.length });
    if (falta) { toast(falta, true); return NADA; }
    const r = await Datos.pedirCotizacion({ categoria: d.categoria, comuna: d.comuna, descripcion: d.descripcion, fechaDeseada: d.fecha }, archivos);
    toast('Cotización enviada. Te avisamos aquí cuando lleguen ofertas.');
    await Datos.recargar();
    ir('#/cotizacion/' + (typeof r === 'string' ? r : r.id));
    return NADA;
  },
  async ofertar(f, d) {
    const falta = REGLAS.faltaEnOferta({ servicio: d.servicio, precio: d.precio, nota: d.nota });
    if (falta) { toast(falta, true); return NADA; }
    await Datos.ofertar(f.dataset.cotizacion, d);
    toast('Oferta enviada al cliente');
  },
};

// Vista previa de las fotos elegidas, antes de subirlas.
document.addEventListener('change', e => {
  const input = e.target.closest?.('[data-fotos-cotizacion]');
  if (!input) return;
  const caja = input.form?.querySelector('[data-vista-previa]');
  if (!caja) return;
  caja.querySelectorAll('img').forEach(img => URL.revokeObjectURL(img.src));
  const archivos = [...input.files];
  const max = REGLAS.COTIZACION.fotosMax;
  caja.innerHTML = archivos.slice(0, max).map(a => `<img src="${URL.createObjectURL(a)}" alt="">`).join('')
    + (archivos.length > max ? `<p class="small warn-text">Elegiste ${archivos.length} fotos; el máximo es ${max}.</p>` : '');
});
