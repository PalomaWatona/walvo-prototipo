// Mapas de Walvo: Leaflet (vendor/leaflet) con el mapa de OpenStreetMap y búsqueda de direcciones con Nominatim.
//
// Se usa en tres lugares, marcados en el HTML con data-mapa:
//   data-mapa="elegir": el cliente marca dónde se hace el servicio (formulario de contratar).
//   data-mapa="base":   el prestador marca su punto de partida (pestaña «Punto de partida»).
//   data-mapa="ver":    detalle de una reserva: el punto del cliente y, para el prestador, su punto de partida.
// En «elegir» y «base», el punto va a los campos ocultos latitud y longitud del formulario. data-texto es el nombre
// del campo de texto que se busca con el botón [data-mapa-buscar], y data-comuna el del selector de comuna.
//
// Nominatim (el buscador de direcciones de OpenStreetMap) es gratis y sin clave, con estas reglas de uso
// (https://operations.osmfoundation.org/policies/nominatim/), que este archivo respeta:
//   - como máximo 1 consulta por segundo: las consultas se ponen en fila;
//   - sin autocompletar: solo se busca cuando la persona toca «Buscar», y al soltar el marcador;
//   - resultados guardados en el navegador para no repetir la misma consulta;
//   - el crédito a OpenStreetMap se ve en el mapa;
//   - se puede apagar sin tocar el código: en js/config.js, mapas: { buscarDirecciones: false }.
// Solo se manda la dirección escrita (o el punto) con la comuna y «Chile», nunca el nombre ni el correo de nadie.
// Para producción con muchos usuarios hay que usar un servicio con contrato o una instalación propia (ver README).

const MAPA = (() => {
  const conf = () => (window.WALVO_CONFIG && window.WALVO_CONFIG.mapas) || {};
  const disponible = () => typeof window.L !== 'undefined' && conf().activos !== false;
  const buscadorActivo = () => conf().buscarDirecciones !== false;
  const TESELAS = () => conf().teselas || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const NOMINATIM = () => (conf().nominatim || 'https://nominatim.openstreetmap.org').replace(/\/$/, '');
  const CREDITO = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

  // Centro aproximado de cada comuna, solo para mostrar el mapa en el lugar correcto antes de marcar.
  // Una comuna que no está aquí se busca en Nominatim por su nombre.
  const CENTROS = {
    'Rancagua': [-34.1708, -70.7444], 'Machalí': [-34.1806, -70.6514], 'Graneros': [-34.0647, -70.7264],
    'Puente Alto': [-33.6117, -70.5758], 'La Florida': [-33.5227, -70.5986], 'Ñuñoa': [-33.4569, -70.5975],
    'Providencia': [-33.4314, -70.6093], 'Las Condes': [-33.4089, -70.5675],
  };
  const INICIO = [-33.9, -70.7];   // entre Santiago y Rancagua

  /* ---------- Nominatim: en fila, una por segundo, con caché ---------- */
  let fila = Promise.resolve();
  let ultima = 0;
  const CACHE = 'walvo-geocodificacion';
  const cache = (() => { try { return JSON.parse(sessionStorage.getItem(CACHE)) || {}; } catch (e) { return {}; } })();
  function guardarCache(url, valor) {
    cache[url] = valor;
    const claves = Object.keys(cache);
    if (claves.length > 200) delete cache[claves[0]];
    try { sessionStorage.setItem(CACHE, JSON.stringify(cache)); } catch (e) { /* sin espacio: se sigue sin caché */ }
  }
  function pedir(ruta, params) {
    const url = `${NOMINATIM()}/${ruta}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'es', ...params })}`;
    if (url in cache) return Promise.resolve(cache[url]);
    const tarea = fila.then(async () => {
      const espera = ultima + 1100 - Date.now();
      if (espera > 0) await new Promise(r => setTimeout(r, espera));
      ultima = Date.now();
      const res = await fetch(url, { headers: { Accept: 'application/json' }, referrerPolicy: 'strict-origin-when-cross-origin' });
      if (!res.ok) {
        const error = new Error('El buscador de direcciones no respondió (' + res.status + ')');
        error.limite = res.status === 429 || res.status === 403;   // demasiadas consultas o bloqueo temporal
        throw error;
      }
      const datos = await res.json();
      guardarCache(url, datos);
      return datos;
    });
    fila = tarea.catch(() => {});
    return tarea;
  }
  const sinTildes = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  // Texto corto de una dirección de Nominatim: calle y número, o el nombre del lugar.
  function textoCorto(r) {
    const a = r.address || {};
    const calle = [a.road || a.pedestrian || a.footway || a.path, a.house_number].filter(Boolean).join(' ');
    return calle || r.name || (r.display_name || '').split(',').slice(0, 2).join(',').trim();
  }
  // ¿El resultado cae en esa comuna? Nominatim la pone en city, town, village, suburb o municipality según el lugar.
  function enComuna(r, comuna) {
    if (!comuna) return true;
    const a = r.address || {};
    const c = sinTildes(comuna);
    return [a.city, a.town, a.village, a.municipality, a.suburb, a.city_district, a.county]
      .some(v => sinTildes(v) === c) || sinTildes(r.display_name).includes(c);
  }

  // Deja la dirección escrita como la entiende Nominatim: sin la comuna repetida ni "Chile" (se agregan aparte),
  // con las abreviaturas comunes escritas completas y sin departamento, casa ni oficina, que no están en el mapa.
  function limpiarDireccion(texto, comuna) {
    let t = String(texto || '').replace(/\s+/g, ' ').trim();
    t = t.replace(/\s*,?\s*\b(depto|dpto|departamento|of|oficina|casa|block|torre|piso|local)\b\.?\s*(n[°º]?\.?\s*)?([a-z]\b|\d[\w-]*).*$/i, '');
    t = t.replace(/(^|\s)(n[°ºo]\.?|nro\.?|n[uú]m(ero)?\.?|#)\s*(?=\d)/gi, '$1');
    const largas = [[/^(av|avd|avda|avda)\.?\s+/i, 'Avenida '], [/^(pje|psje|pje)\.?\s+/i, 'Pasaje '],
      [/^(pob|pobl)\.?\s+/i, 'Población '], [/^(gral)\.?\s+/i, 'General '], [/^(stgo)\.?\s*$/i, 'Santiago']];
    const partes = t.split(',').map(x => x.trim()).filter(Boolean).map(x => largas.reduce((y, [re, por]) => y.replace(re, por), x))
      .filter(x => sinTildes(x) !== 'chile' && !(comuna && sinTildes(x) === sinTildes(comuna)));
    t = partes.join(', ');
    // "Av. Brasil 1050 Rancagua": la comuna pegada al final, sin coma.
    if (comuna) {
      const c = sinTildes(comuna), sin = sinTildes(t);
      if (sin.endsWith(' ' + c)) t = t.slice(0, t.length - comuna.length).trim();
    }
    return t;
  }
  // La calle sin el número, para buscar al menos la calle cuando el número no está en el mapa.
  // Solo se quita el número del final de la calle: "Calle 5 Norte 123" queda "Calle 5 Norte".
  function sinNumero(t) {
    const [calle, ...resto] = t.split(',');
    return [calle.replace(/\s+\d+\s*[a-z]?(\s*-\s*\d+)?\s*$/i, '').trim(), ...resto.map(x => x.trim())].filter(Boolean).join(', ');
  }
  // La calle sin "Pasaje" ni "Calle" adelante: en el mapa muchas se llaman solo "Río Longaví" (las avenidas sí suelen llevar "Avenida").
  // Solo si después viene una palabra: "Calle 5 Norte" queda igual.
  function sinTipoDeVia(t) {
    return t.replace(/^(pasaje|calle)\s+(?=[a-záéíóúñü])/i, '');
  }
  // Cuadro de unos 15 km alrededor de la comuna: los resultados cercanos salen primero (no excluye los demás).
  function cuadro(comuna) {
    const c = CENTROS[comuna];
    if (!c) return {};
    const d = 0.15;
    return { viewbox: [c[1] - d, c[0] + d, c[1] + d, c[0] - d].map(n => n.toFixed(4)).join(',') };
  }
  // Las consultas que se prueban, en orden, hasta que una encuentre algo. Cada una cuenta para el límite de 1 por segundo.
  function consultasPara(texto, comuna) {
    const t = limpiarDireccion(texto, comuna);
    if (!t) return [];
    const base = { countrycodes: 'cl', limit: '5', addressdetails: '1', ...cuadro(comuna) };
    const lista = [];
    // Si la persona escribió la ciudad o el barrio después de una coma, se respeta primero lo que escribió.
    const conLugar = t.includes(',');
    if (conLugar) lista.push({ ...base, q: `${t}, Chile` });
    else if (comuna) lista.push({ ...base, street: t, city: comuna, country: 'Chile' });
    if (comuna) lista.push({ ...base, q: `${t}, ${comuna}, Chile` });
    if (!conLugar) lista.push({ ...base, q: `${t}, Chile` });            // la dirección está en otra comuna
    // Lo mismo sin el tipo de vía, por si en el mapa la calle no lo lleva en el nombre.
    const lugar = conLugar ? '' : comuna;
    const sinTipo = sinTipoDeVia(t);
    if (sinTipo !== t) lista.push({ ...base, q: [sinTipo, lugar, 'Chile'].filter(Boolean).join(', ') });
    // Si el número no está en el mapa, al menos la calle: el punto queda aproximado y se avisa.
    for (const variante of [t, sinTipo]) {
      const calle = sinNumero(variante);
      if (calle && calle !== variante) lista.push({ ...base, q: [calle, lugar, 'Chile'].filter(Boolean).join(', '), aproximado: '1' });
    }
    // Sin repetir la misma consulta.
    const vistas = new Set();
    return lista.filter(c => { const k = JSON.stringify(c); if (vistas.has(k)) return false; vistas.add(k); return true; });
  }
  const aOpcion = (r, comuna, aproximado) => ({ lat: Number(r.lat), lng: Number(r.lon), texto: textoCorto(r),
    detalle: lugarDe(r), enComuna: enComuna(r, comuna), aproximado: !!aproximado });
  // Comuna o ciudad del resultado, para distinguir dos calles con el mismo nombre.
  function lugarDe(r) {
    const a = r.address || {};
    return a.suburb && a.suburb !== (a.city || a.town) ? `${a.suburb}, ${a.city || a.town || a.village || ''}`.replace(/, $/, '')
      : a.city || a.town || a.village || a.municipality || '';
  }
  // Busca la dirección. Devuelve null si no encuentra nada, o el mejor resultado con hasta 4 opciones más.
  async function buscar(texto, comuna) {
    if (!buscadorActivo()) throw new Error('La búsqueda de direcciones está apagada. Marca el punto tocando el mapa.');
    let falla = null;
    for (const consulta of consultasPara(texto, comuna)) {
      const { aproximado, ...params } = consulta;
      let respuesta;
      try { respuesta = await pedir('search', params); } catch (e) {
        if (e.limite) throw e;          // demasiadas consultas: no se sigue insistiendo
        falla = e; continue;            // otra falla en una consulta: se prueba la siguiente
      }
      const lista = (Array.isArray(respuesta) ? respuesta : []).filter(r => REGLAS.coordenadasValidas(r.lat, r.lon));
      if (!lista.length) continue;
      // Primero los de la comuna elegida, sin repetir puntos casi iguales (menos de 30 m).
      const ordenados = [...lista.filter(r => enComuna(r, comuna)), ...lista.filter(r => !enComuna(r, comuna))];
      const opciones = [];
      for (const r of ordenados) {
        const o = aOpcion(r, comuna, aproximado);
        if (!opciones.some(x => REGLAS.distanciaKm(x, o) < 0.03)) opciones.push(o);
      }
      return { ...opciones[0], opciones: opciones.slice(0, 5) };
    }
    if (falla) throw falla;
    return null;
  }
  async function describir(lat, lng) {
    if (!buscadorActivo()) return null;
    const r = await pedir('reverse', { lat: lat.toFixed(6), lon: lng.toFixed(6), zoom: '18', addressdetails: '1' });
    return r && !r.error ? { texto: textoCorto(r), resultado: r } : null;
  }
  async function centroComuna(comuna) {
    if (CENTROS[comuna]) return CENTROS[comuna];
    if (!comuna || !buscadorActivo()) return null;
    try {
      const lista = await pedir('search', { q: `${comuna}, Chile`, countrycodes: 'cl', limit: '1' });
      return lista?.[0] ? [Number(lista[0].lat), Number(lista[0].lon)] : null;
    } catch (e) { return null; }
  }

  /* ---------- dibujo ---------- */
  const pin = (clase, texto) => L.divIcon({ className: 'pin-mapa ' + clase, html: `<span>${texto}</span>`,
    iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] });
  const vivos = [];
  function nuevoMapa(el, centro, zoom) {
    const mapa = L.map(el, { scrollWheelZoom: false }).setView(centro, zoom);
    L.tileLayer(TESELAS(), { maxZoom: 19, attribution: CREDITO }).addTo(mapa);
    vivos.push(mapa);
    setTimeout(() => mapa.invalidateSize(), 50);
    return mapa;
  }
  // Mapas de pantallas anteriores (el HTML se reemplaza en cada vista): se liberan.
  function limpiar() {
    for (let i = vivos.length - 1; i >= 0; i--) {
      if (!vivos[i].getContainer().isConnected) { vivos[i].remove(); vivos.splice(i, 1); }
    }
  }

  function montarSelector(el) {
    const form = el.closest('form');
    const campo = n => n && form?.elements.namedItem(n);
    const lat = campo('latitud'), lng = campo('longitud');
    const texto = campo(el.dataset.texto), comuna = campo(el.dataset.comuna);
    const estado = form?.querySelector('[data-mapa-estado]');
    const boton = form?.querySelector('[data-mapa-buscar]');
    const avisar = (t, malo) => { if (estado) { estado.textContent = t; estado.classList.toggle('warn-text', !!malo); } };
    const tiene = REGLAS.coordenadasValidas(lat?.value, lng?.value);
    const mapa = nuevoMapa(el, tiene ? [Number(lat.value), Number(lng.value)] : (CENTROS[comuna?.value] || INICIO), tiene ? 17 : 13);
    let marcador = null;
    const clase = el.dataset.mapa === 'base' ? 'base' : 'cliente';

    async function revisarComuna(la, ln) {
      // Al marcar a mano, se busca la calle para llenar la dirección si está vacía y avisar si cae en otra comuna.
      try {
        const d = await describir(la, ln);
        if (!d) return;
        if (texto && !texto.value.trim() && d.texto) texto.value = d.texto;
        if (comuna?.value && !enComuna(d.resultado, comuna.value)) {
          avisar(`El punto parece quedar fuera de ${comuna.value}. Revisa que sea el lugar correcto.`, true);
        } else avisar(d.texto ? `Punto marcado cerca de ${d.texto}. Puedes arrastrarlo para ajustarlo.` : 'Punto marcado. Puedes arrastrarlo para ajustarlo.');
      } catch (e) { /* sin buscador: el punto igual queda marcado */ }
    }
    function poner(la, ln, { centrar = false, revisar = true } = {}) {
      if (!REGLAS.coordenadasValidas(la, ln)) { avisar('Ese punto no está en Chile. Marca otro.', true); return; }
      la = REGLAS.redondearCoordenada(la); ln = REGLAS.redondearCoordenada(ln);
      if (lat) lat.value = la;
      if (lng) lng.value = ln;
      if (!marcador) {
        marcador = L.marker([la, ln], { draggable: true, icon: pin(clase, clase === 'base' ? '⌂' : '●'), keyboard: true,
          title: 'Arrastra para ajustar el punto' }).addTo(mapa);
        marcador.on('dragend', () => { const p = marcador.getLatLng(); poner(p.lat, p.lng); });
      } else marcador.setLatLng([la, ln]);
      if (centrar) mapa.setView([la, ln], 17);
      avisar('Punto marcado. Puedes arrastrarlo para ajustarlo.');
      if (revisar) revisarComuna(la, ln);
    }
    // Pone el punto de un resultado de la búsqueda y explica qué tan seguro es.
    function elegir(r) {
      poner(r.lat, r.lng, { centrar: true, revisar: false });
      const donde = r.texto || 'la dirección';
      if (r.aproximado) avisar(`No encontramos ese número en el mapa, así que marcamos ${donde}. Arrastra el marcador hasta el lugar exacto.`, true);
      else if (!r.enComuna && comuna?.value) avisar(`Encontramos ${donde}${r.detalle ? `, en ${r.detalle}` : ''}, pero parece estar fuera de ${comuna.value}. Revísala o toca el mapa.`, true);
      else avisar(`Encontramos ${donde}${r.detalle ? `, ${r.detalle}` : ''}. Si el marcador no quedó justo en el lugar, arrástralo.`);
    }
    // Cuando la búsqueda encuentra varios lugares, se muestran para elegir el correcto.
    let cajaOpciones = null;
    function mostrarOpciones(opciones) {
      if (!cajaOpciones) {
        cajaOpciones = document.createElement('div');
        cajaOpciones.className = 'mapa-opciones';
        cajaOpciones.setAttribute('role', 'group');
        cajaOpciones.setAttribute('aria-label', 'Otros lugares que coinciden con la búsqueda');
        (estado || el).after(cajaOpciones);
      }
      cajaOpciones.replaceChildren();
      cajaOpciones.hidden = !opciones.length;
      if (!opciones.length) return;
      const titulo = document.createElement('span');
      titulo.className = 'muted small';
      titulo.textContent = '¿No es ahí? Otros lugares con ese nombre:';
      cajaOpciones.append(titulo);
      opciones.forEach((o, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn sm' + (i === 0 ? ' activo' : '');
        b.textContent = [o.texto, o.detalle].filter(Boolean).join(', ') || 'Lugar ' + (i + 1);
        b.addEventListener('click', () => {
          cajaOpciones.querySelectorAll('button').forEach(x => x.classList.toggle('activo', x === b));
          elegir(o);
        });
        cajaOpciones.append(b);
      });
    }
    if (tiene) poner(Number(lat.value), Number(lng.value), { revisar: false });
    mapa.on('click', e => poner(e.latlng.lat, e.latlng.lng));

    comuna?.addEventListener('change', async () => {
      if (marcador) return;
      const c = await centroComuna(comuna.value);
      if (c) mapa.setView(c, 13);
    });
    if (boton) {
      if (!buscadorActivo()) boton.hidden = true;
      boton.addEventListener('click', async () => {
        const t = texto?.value.trim();
        if (!t) { avisar('Escribe la dirección y vuelve a tocar «Buscar».', true); texto?.focus(); return; }
        boton.disabled = true; avisar('Buscando la dirección…'); mostrarOpciones([]);
        try {
          const r = await buscar(t, comuna?.value);
          if (!r) { avisar('No encontramos esa dirección. Prueba sin el departamento o con el nombre completo de la calle, o toca el mapa donde corresponde.', true); return; }
          elegir(r);
          if (r.opciones.length > 1) mostrarOpciones(r.opciones);
        } catch (e) {
          avisar(e.limite
            ? 'El buscador de direcciones está ocupado. Espera unos segundos y vuelve a buscar, o toca el mapa.'
            : 'No pudimos buscar la dirección ahora. Toca el mapa donde se hará el servicio.', true);
        } finally { boton.disabled = false; }
      });
      // Enter en el campo de dirección busca en el mapa en vez de enviar el formulario.
      texto?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); boton.click(); } });
    }
  }

  function montarVista(el) {
    const cliente = [Number(el.dataset.lat), Number(el.dataset.lng)];
    const base = el.dataset.baseLat ? [Number(el.dataset.baseLat), Number(el.dataset.baseLng)] : null;
    const mapa = nuevoMapa(el, cliente, 15);
    L.marker(cliente, { icon: pin('cliente', '●'), title: 'Lugar del servicio' }).addTo(mapa).bindPopup('Lugar del servicio');
    if (base) {
      L.marker(base, { icon: pin('base', '⌂'), title: 'Tu punto de partida' }).addTo(mapa).bindPopup('Tu punto de partida');
      L.polyline([base, cliente], { color: '#2547D0', weight: 3, dashArray: '6 8', opacity: .8 }).addTo(mapa);
      mapa.fitBounds([base, cliente], { padding: [36, 36], maxZoom: 16 });
    }
  }

  function montar(raiz = document) {
    limpiar();
    for (const el of raiz.querySelectorAll('[data-mapa]:not([data-montado])')) {
      el.dataset.montado = '1';
      if (!disponible()) {
        el.classList.add('sin-mapa');
        el.innerHTML = '<p class="muted small">No se pudo cargar el mapa. Escribe la dirección completa con número y referencias.</p>';
        continue;
      }
      try {
        if (el.dataset.mapa === 'ver') montarVista(el); else montarSelector(el);
      } catch (e) { console.error('Mapa', e); }
    }
  }

  // Enlaces para abrir el punto en otra aplicación (el prestador, para llegar).
  const enlaceOSM = (lat, lng) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
  const enlaceRuta = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

  return { disponible, buscadorActivo, montar, buscar, describir, enlaceOSM, enlaceRuta, CENTROS,
    limpiarDireccion, sinTipoDeVia, consultasPara };
})();
