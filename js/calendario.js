// Calendarios de Walvo (sin librerías).
// - Editor del prestador: marca los días y los rangos de horas en que atiende cada servicio.
// - Selector del cliente: elige un día con horas libres y una hora de inicio.
// Los dos se dibujan dentro del formulario y se redibujan solos al tocarlos, sin recargar la página.
// Usa HORARIOS, OCUPADAS, opcionesDeHora(), hoySantiago(), sumarDias() y diaSemana() de js/datos.js.

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DIAS_LARGOS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
const MESES_ADELANTE = 5;                 // se publican horarios hasta 6 meses (contando el actual)
const HORAS_EDITOR = Array.from({ length: 36 }, (_, i) => REGLAS.hhmm(6 * 60 + i * 30));   // 06:00 a 23:30

const AGENDAS = {};    // estado de cada editor abierto, por clave ('nuevo' o id del servicio)
const ELECCIONES = {}; // estado del selector del cliente, por id del servicio

const mesDe = fecha => fecha.slice(0, 7);
const moverMes = (mes, n) => { const [y, m] = mes.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const nombreMes = mes => { const [y, m] = mes.split('-').map(Number); return `${MESES[m - 1]} de ${y}`; };
const fechaLarga = f => { const [y, m, d] = f.split('-').map(Number); return `${DIAS_LARGOS[diaSemana(f) - 1].replace(/s$/, '')} ${d} de ${MESES[m - 1]}`; };
const horaCorta = h => h.endsWith(':00') ? String(Number(h.slice(0, 2))) : `${Number(h.slice(0, 2))}:${h.slice(3)}`;
const rangoCorto = ([a, b]) => `${horaCorta(a)}–${horaCorta(b)}`;

// Días del mes en una grilla que parte en lunes: null para los huecos.
function diasDelMes(mes) {
  const primero = mes + '-01';
  const celdas = Array(diaSemana(primero) - 1).fill(null);
  for (let f = primero; mesDe(f) === mes; f = sumarDias(f, 1)) celdas.push(f);
  return celdas;
}

function cabeceraMes(mes, minimo, maximo, atributo) {
  return `<div class="cal-head">
    <button type="button" class="icon-btn" data-cal="mes" data-paso="-1" ${atributo} aria-label="Mes anterior"${mes <= minimo ? ' disabled' : ''}>${ico('back')}</button>
    <strong class="cal-mes">${nombreMes(mes)}</strong>
    <button type="button" class="icon-btn cal-sig" data-cal="mes" data-paso="1" ${atributo} aria-label="Mes siguiente"${mes >= maximo ? ' disabled' : ''}>${ico('back')}</button>
  </div>`;
}

/* ---------- editor del prestador ---------- */

function estadoAgenda(clave, servicioId) {
  if (!AGENDAS[clave]) {
    const hoy = hoySantiago();
    const horarios = Object.fromEntries(Object.entries((servicioId && HORARIOS[servicioId]) || {})
      .filter(([f]) => f >= hoy).map(([f, r]) => [f, r.map(x => x.slice())]));
    AGENDAS[clave] = { servicioId, mes: mesDe(hoy), sel: [], horarios, desde: '09:00', hasta: '18:00', repetir: '1' };
  }
  return AGENDAS[clave];
}

// clave: 'nuevo' para el formulario de alta, o el id del servicio que se edita.
function editorAgenda(clave, servicioId = null) {
  const st = estadoAgenda(clave, servicioId);
  const hoy = hoySantiago(), mesHoy = mesDe(hoy), mesMax = moverMes(mesHoy, MESES_ADELANTE);
  const attr = `data-agenda="${esc(clave)}"`;
  const reservas = f => servicioId ? (OCUPADAS[servicioId] || []).filter(o => o.fecha === f).length : 0;
  const celdas = diasDelMes(st.mes).map(f => {
    if (!f) return '<span class="cal-dia vacio" aria-hidden="true"></span>';
    const rangos = st.horarios[f] || [], pasado = f < hoy, elegido = st.sel.includes(f), n = reservas(f);
    const etiqueta = `${fechaLarga(f)}${rangos.length ? ', atiende ' + rangos.map(rangoCorto).join(' y ') : ', sin horario'}${n ? `, ${n} reserva${n === 1 ? '' : 's'}` : ''}`;
    return `<button type="button" class="cal-dia${rangos.length ? ' con-horario' : ''}${elegido ? ' elegido' : ''}${f === hoy ? ' hoy' : ''}"
      data-cal="dia" data-fecha="${f}" ${attr} aria-pressed="${elegido}" aria-label="${etiqueta}"${pasado ? ' disabled' : ''}>
      <span class="cal-num">${Number(f.slice(8))}</span>
      ${rangos.slice(0, 2).map(r => `<span class="cal-rango">${rangoCorto(r)}</span>`).join('')}${rangos.length > 2 ? `<span class="cal-rango">+${rangos.length - 2}</span>` : ''}
      ${n ? `<span class="cal-reservas" title="${n} reserva${n === 1 ? '' : 's'}">${n}</span>` : ''}
    </button>`;
  }).join('');
  const total = Object.keys(st.horarios).filter(f => f >= hoy).length;
  const opciones = (valor, lista) => lista.map(h => `<option${h === valor ? ' selected' : ''}>${h}</option>`).join('');
  const lista = JSON.stringify(Object.fromEntries(Object.entries(st.horarios).filter(([f, r]) => f >= hoy && r.length)));
  return `<div class="agenda" ${attr}>
    ${cabeceraMes(st.mes, mesHoy, mesMax, attr)}
    <div class="cal-grid editor" role="group" aria-label="Días de ${nombreMes(st.mes)}">
      ${DIAS_CORTOS.map((d, i) => `<button type="button" class="cal-dow" data-cal="dow" data-dow="${i + 1}" ${attr} title="Elegir todos los ${DIAS_LARGOS[i]} de este mes">${d}</button>`).join('')}
      ${celdas}
    </div>
    <div class="agenda-panel">
      <p class="small" style="margin:0 0 10px">${st.sel.length
        ? `<strong>${st.sel.length} día${st.sel.length === 1 ? '' : 's'} elegido${st.sel.length === 1 ? '' : 's'}.</strong> Ahora indica el horario y tócalo en «Agregar».`
        : 'Toca los días en que atiendes. Para elegir todos los lunes del mes, toca «Lun».'}</p>
      <div class="agenda-campos">
        <label class="field"><span>Desde</span><select data-cal-campo="desde" ${attr}>${opciones(st.desde, HORAS_EDITOR.slice(0, -1))}</select></label>
        <label class="field"><span>Hasta</span><select data-cal-campo="hasta" ${attr}>${opciones(st.hasta, HORAS_EDITOR.slice(1))}</select></label>
        <label class="field"><span>Repetir</span><select data-cal-campo="repetir" ${attr}>
          ${[['1', 'Solo los días elegidos'], ['4', 'Cada semana, por 4 semanas'], ['8', 'Cada semana, por 8 semanas'], ['12', 'Cada semana, por 12 semanas']]
            .map(([v, t]) => `<option value="${v}"${v === st.repetir ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      </div>
      <div class="btn-row">
        <button type="button" class="btn sm primary" data-cal="agregar" ${attr}${st.sel.length ? '' : ' disabled'}>Agregar horario</button>
        <button type="button" class="btn sm" data-cal="quitar" ${attr}${st.sel.length ? '' : ' disabled'}>Quitar ese horario</button>
        <button type="button" class="btn sm" data-cal="vaciar" ${attr}${st.sel.length ? '' : ' disabled'}>Dejar sin horario</button>
        <button type="button" class="link-btn small" data-cal="deseleccionar" ${attr}${st.sel.length ? '' : ' disabled'}>Desmarcar días</button>
      </div>
    </div>
    <p class="muted small" style="margin:10px 0 0">${total ? `Atiendes ${total} día${total === 1 ? '' : 's'} desde hoy.` : 'Todavía no marcas ningún día.'}
      ${servicioId ? 'El número en un día indica cuántas reservas tienes.' : ''} Los clientes solo pueden elegir horas dentro de estos horarios.</p>
    <input type="hidden" name="horarios" value="${esc(lista)}">
  </div>`;
}

// Aplica una acción a los días elegidos (y a las semanas siguientes si se pidió repetir).
function aplicarAgenda(st, accion) {
  const hoy = hoySantiago(), max = sumarDias(hoy, 186);
  const dias = new Set();
  for (const f of st.sel) for (let k = 0; k < Number(st.repetir); k++) {
    const g = sumarDias(f, 7 * k);
    if (g >= hoy && g <= max) dias.add(g);
  }
  if (accion !== 'vaciar' && REGLAS.minutos(st.desde) >= REGLAS.minutos(st.hasta)) {
    toast('El horario debe terminar después de empezar', true); return false;
  }
  for (const f of dias) {
    const actuales = st.horarios[f] || [];
    const nuevos = accion === 'agregar' ? REGLAS.unirRangos([...actuales, [st.desde, st.hasta]])
      : accion === 'quitar' ? REGLAS.restarRango(actuales, st.desde, st.hasta) : [];
    if (nuevos.length) st.horarios[f] = nuevos; else delete st.horarios[f];
  }
  return true;
}

/* ---------- selector del cliente ---------- */

// Días del calendario del servicio, con sus horas: libres, ocupadas o ninguna.
function diasDelServicio(servicioId) {
  return Object.keys(HORARIOS[servicioId] || {}).sort().map(f => {
    const ops = opcionesDeHora(servicioId, f);
    return { fecha: f, libres: ops.filter(o => o.libre).length, total: ops.length };
  }).filter(d => d.total);
}

function selectorFecha(servicioId) {
  const dias = diasDelServicio(servicioId);
  const conLibres = dias.filter(d => d.libres);
  if (!conLibres.length) {
    return `<div class="note warn">${dias.length ? 'Todas las horas publicadas de este servicio ya están tomadas.' : 'Este servicio no tiene horarios disponibles por ahora.'}
      Vuelve a revisar más adelante o mira otros prestadores.</div>`;
  }
  const hoy = hoySantiago(), mesHoy = mesDe(hoy);
  const st = ELECCIONES[servicioId] ??= { mes: mesDe(conLibres[0].fecha), fecha: null };
  if (st.fecha && !conLibres.some(d => d.fecha === st.fecha)) st.fecha = null;
  const porFecha = Object.fromEntries(dias.map(d => [d.fecha, d]));
  const ultimoMes = mesDe(dias.at(-1).fecha);
  const attr = `data-eleccion="${esc(servicioId)}"`;
  const celdas = diasDelMes(st.mes).map(f => {
    if (!f) return '<span class="cal-dia vacio" aria-hidden="true"></span>';
    const d = porFecha[f];
    const clase = !d ? 'sin' : d.libres ? 'libre' : 'lleno';
    const etiqueta = `${fechaLarga(f)}: ${!d ? 'no atiende' : d.libres ? `${d.libres} hora${d.libres === 1 ? '' : 's'} libre${d.libres === 1 ? '' : 's'}` : 'ocupado'}`;
    return `<button type="button" class="cal-dia ${clase}${st.fecha === f ? ' elegido' : ''}${f === hoy ? ' hoy' : ''}" data-cal="elegir-dia" data-fecha="${f}" ${attr}
      aria-pressed="${st.fecha === f}" aria-label="${etiqueta}"${clase === 'libre' ? '' : ' disabled'}>
      <span class="cal-num">${Number(f.slice(8))}</span>${clase === 'lleno' ? '<span class="cal-rango">Ocupado</span>' : ''}</button>`;
  }).join('');
  const horas = st.fecha ? opcionesDeHora(servicioId, st.fecha) : [];
  return `<div class="agenda cliente" ${attr}>
    ${cabeceraMes(st.mes, mesHoy, ultimoMes, attr)}
    <div class="cal-grid" role="group" aria-label="Días de ${nombreMes(st.mes)}">
      ${DIAS_CORTOS.map(d => `<span class="cal-dow">${d}</span>`).join('')}
      ${celdas}
    </div>
    <div class="cal-leyenda small muted"><span><i class="dot libre"></i>Con horas libres</span><span><i class="dot lleno"></i>Ocupado</span><span><i class="dot sin"></i>No atiende</span></div>
    ${st.fecha ? `<fieldset class="horas"><legend class="field-label">Hora de inicio, ${fechaLarga(st.fecha)}</legend>
        <div class="horas-grid">${horas.map(o => o.libre
          ? `<label class="hora-opt"><input type="radio" name="hora" value="${o.hora}" required> ${o.hora}</label>`
          : `<span class="hora-opt ocupada" title="Hora tomada">${o.hora}<small>Ocupado</small></span>`).join('')}</div>
      </fieldset>`
      : '<p class="small muted" style="margin:10px 0 0">Elige un día para ver las horas libres.</p>'}
    <input type="hidden" name="fecha" value="${st.fecha || ''}">
  </div>`;
}

/* ---------- interacción ---------- */

function redibujar(el) {
  const cont = el.closest('.agenda');
  if (cont.dataset.agenda !== undefined) {
    const clave = cont.dataset.agenda;
    cont.outerHTML = editorAgenda(clave, AGENDAS[clave].servicioId);
    document.querySelector(`.agenda[data-agenda="${CSS.escape(clave)}"]`)?.querySelector(`[data-cal="${el.dataset.cal}"]${el.dataset.fecha ? `[data-fecha="${el.dataset.fecha}"]` : ''}${el.dataset.dow ? `[data-dow="${el.dataset.dow}"]` : ''}${el.dataset.paso ? `[data-paso="${el.dataset.paso}"]` : ''}`)?.focus();
  } else {
    const id = cont.dataset.eleccion;
    cont.outerHTML = selectorFecha(id);
    const nuevo = document.querySelector(`.agenda[data-eleccion="${CSS.escape(id)}"]`);
    const destino = (el.dataset.cal === 'elegir-dia' && nuevo?.querySelector('input[name="hora"]'))
      || nuevo?.querySelector(`[data-cal="${el.dataset.cal}"]${el.dataset.fecha ? `[data-fecha="${el.dataset.fecha}"]` : ''}${el.dataset.paso ? `[data-paso="${el.dataset.paso}"]` : ''}`);
    destino?.focus();
  }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-cal]');
  if (!el || el.disabled) return;
  e.preventDefault();
  if (el.dataset.eleccion !== undefined) {
    const st = ELECCIONES[el.dataset.eleccion];
    if (el.dataset.cal === 'mes') st.mes = moverMes(st.mes, Number(el.dataset.paso));
    if (el.dataset.cal === 'elegir-dia') st.fecha = el.dataset.fecha;
    redibujar(el);
    return;
  }
  const st = AGENDAS[el.dataset.agenda];
  if (!st) return;
  const hoy = hoySantiago();
  switch (el.dataset.cal) {
    case 'mes': st.mes = moverMes(st.mes, Number(el.dataset.paso)); break;
    case 'dia': st.sel = st.sel.includes(el.dataset.fecha) ? st.sel.filter(f => f !== el.dataset.fecha) : [...st.sel, el.dataset.fecha]; break;
    case 'dow': {
      const delDia = diasDelMes(st.mes).filter(f => f && f >= hoy && diaSemana(f) === Number(el.dataset.dow));
      const todos = delDia.every(f => st.sel.includes(f));
      st.sel = todos ? st.sel.filter(f => !delDia.includes(f)) : [...new Set([...st.sel, ...delDia])];
      break;
    }
    case 'agregar': case 'quitar': case 'vaciar':
      if (!aplicarAgenda(st, el.dataset.cal)) return;
      st.sel = [];
      break;
    case 'deseleccionar': st.sel = []; break;
  }
  redibujar(el);
});

document.addEventListener('change', e => {
  const el = e.target.closest('[data-cal-campo]');
  if (!el) return;
  const st = AGENDAS[el.dataset.agenda];
  if (st) st[el.dataset.calCampo] = el.value;
});
