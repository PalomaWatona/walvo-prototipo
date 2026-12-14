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
      if (!res.ok) throw new Error('El buscador de direcciones no respondió (' + res.status + ')');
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

  async function buscar(texto, comuna) {
    if (!buscadorActivo()) throw new Error('La búsqueda de direcciones está apagada. Marca el punto tocando el mapa.');
    const q = [texto, comuna, 'Chile'].filter(Boolean).join(', ');
    const lista = await pedir('search', { q, countrycodes: 'cl', limit: '5', addressdetails: '1' });
    const elegido = (lista || []).find(r => enComuna(r, comuna)) || (lista || [])[0];
    if (!elegido) return null;
    return { lat: Number(elegido.lat), lng: Number(elegido.lon), texto: textoCorto(elegido), enComuna: enComuna(elegido, comuna) };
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
        boton.disabled = true; avisar('Buscando la dirección…');
        try {
          const r = await buscar(t, comuna?.value);
          if (!r) { avisar('No encontramos esa dirección. Revisa cómo está escrita o toca el mapa donde corresponde.', true); return; }
          poner(r.lat, r.lng, { centrar: true, revisar: false });
          avisar(r.enComuna
            ? `Encontramos ${r.texto || 'la dirección'}. Si el marcador no quedó justo en el lugar, arrástralo.`
            : `Encontramos ${r.texto || 'una dirección'}, pero parece estar fuera de ${comuna.value}. Revísala o toca el mapa.`, !r.enComuna);
        } catch (e) {
          avisar('No pudimos buscar la dirección ahora. Toca el mapa donde se hará el servicio.', true);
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

  return { disponible, buscadorActivo, montar, buscar, describir, enlaceOSM, enlaceRuta, CENTROS };
})();
