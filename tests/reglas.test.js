// Pruebas de las reglas de negocio del prototipo. Ejecutar con: node --test tests/
// Los casos del chat (casos-contacto.json) son los mismos que deben cumplir
// contiene_contacto() y ocultar_contacto() en la base de Supabase.
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/reglas.js');
const casos = require('./casos-contacto.json');

test('desglose de un servicio de $32.000', () => {
  assert.deepEqual(R.desglose(32000), { monto: 32000, comision: 3840, retencion: 4800, neto: 23360 });
});

test('el desglose usa la comisión y la retención guardadas en el pago si existen', () => {
  assert.deepEqual(R.desglose(10000, 1000, 1500), { monto: 10000, comision: 1000, retencion: 1500, neto: 7500 });
});

for (const c of casos) {
  test(`chat: «${c.texto}»`, () => {
    assert.equal(R.contieneContacto(c.texto), c.marcado);
    if (c.marcado) assert.equal(R.ocultarContacto(c.texto), c.oculto);
  });
}

test('un @usuario ya no pasa sin ocultar', () => {
  const t = R.ocultarContacto('agrégame @walvo_fan');
  assert.ok(!t.includes('@'));
});

test('promedio de calificación con dos decimales', () => {
  assert.equal(R.promedio([5, 4]), 4.5);
  assert.equal(R.promedio([5, 4, 4]), 4.33);
  assert.equal(R.promedio([]), 0);
});

test('la unidad de cobro solo admite los valores del MER', () => {
  assert.deepEqual(Object.keys(R.UNIDADES).sort(), ['bloque_horas', 'clase', 'persona', 'servicio', 'tamano', 'unidad']);
});

test('unirRangos junta horarios que se tocan o se cruzan y los ordena', () => {
  assert.deepEqual(R.unirRangos([['15:00', '18:00'], ['09:00', '12:00'], ['11:00', '13:00'], ['13:00', '14:00']]),
    [['09:00', '14:00'], ['15:00', '18:00']]);
  assert.deepEqual(R.unirRangos([]), []);
});

test('restarRango quita un tramo y deja lo demás', () => {
  assert.deepEqual(R.restarRango([['09:00', '18:00']], '12:00', '14:00'), [['09:00', '12:00'], ['14:00', '18:00']]);
  assert.deepEqual(R.restarRango([['09:00', '12:00']], '08:00', '13:00'), []);
  assert.deepEqual(R.restarRango([['09:00', '12:00']], '13:00', '14:00'), [['09:00', '12:00']]);
});

test('horasDeInicio solo ofrece horas donde cabe el servicio completo', () => {
  const horas = R.horasDeInicio([['10:00', '12:00']], 90);
  assert.deepEqual(horas.map(h => h.hora), ['10:00', '10:30']);
  assert.ok(horas.every(h => h.libre));
});

test('horasDeInicio marca ocupadas las horas que se cruzan con una reserva', () => {
  const horas = R.horasDeInicio([['10:00', '13:00']], 60, [[R.minutos('11:00'), R.minutos('12:00')]]);
  assert.deepEqual(horas.filter(h => h.libre).map(h => h.hora), ['10:00', '12:00']);
  assert.deepEqual(horas.filter(h => !h.libre).map(h => h.hora), ['10:30', '11:00', '11:30']);
});

test('horasDeInicio no ofrece horas antes del mínimo de anticipación', () => {
  const horas = R.horasDeInicio([['08:00', '12:00']], 60, [], R.minutos('10:15'));
  assert.equal(horas[0].hora, '10:30');
});

test('cargoCancelacion cobra la mitad solo si estaba aceptado y faltan menos de 24 horas', () => {
  assert.equal(R.cargoCancelacion(30000, true, 10), 15000);
  assert.equal(R.cargoCancelacion(30001, true, 23.9), 15001);
  assert.equal(R.cargoCancelacion(30000, true, 24), 0);
  assert.equal(R.cargoCancelacion(30000, false, 2), 0);
});

/* ---------- motivos del reclamo de garantía ---------- */
const fs = require('node:fs');
const path = require('node:path');

test('hay exactamente 5 motivos de garantía por cada una de las 9 categorías', () => {
  assert.deepEqual(Object.keys(R.MOTIVOS_GARANTIA).sort(),
    ['armado', 'aseo', 'auto', 'belleza', 'eventos', 'fletes', 'mascotas', 'reparaciones', 'veterinaria']);
  for (const [cat, ms] of Object.entries(R.MOTIVOS_GARANTIA)) {
    assert.equal(ms.length, 5, cat);
    for (const m of ms) {
      assert.match(m.codigo, new RegExp(`^${cat}_[a-z]+$`));
      assert.ok(m.texto.length >= 3 && m.texto.length <= 120, m.codigo);
    }
  }
  const codigos = Object.values(R.MOTIVOS_GARANTIA).flat().map(m => m.codigo);
  assert.equal(new Set(codigos).size, 45);
});

test('textoMotivo y motivosDe', () => {
  assert.equal(R.textoMotivo('auto_danos'), 'Mi vehículo quedó con rayas, golpes u otro daño');
  assert.equal(R.textoMotivo('no_existe'), null);
  assert.equal(R.textoMotivo(undefined), null);
  assert.equal(R.motivosDe('mascotas').length, 5);
  assert.deepEqual(R.motivosDe('otra'), []);
});

test('los motivos de las migraciones son los mismos de js/reglas.js', () => {
  const sql = ['20261213190000_motivos_garantia.sql', '20261214030000_categorias_reparaciones_armado_fletes.sql',
    '20261214040000_veterinaria_y_urgencias.sql']
    .map(f => fs.readFileSync(path.join(__dirname, '../supabase/migrations', f), 'utf8')).join('\n');
  const filas = [...sql.matchAll(/\('([a-z_]+)', '([a-z]+)', (\d+), '((?:[^']|'')*)'\)/g)]
    .map(([, codigo, cat, orden, texto]) => ({ codigo, cat, orden: Number(orden), texto: texto.replace(/''/g, "'") }));
  const esperado = Object.entries(R.MOTIVOS_GARANTIA).flatMap(([cat, ms]) => ms.map((m, i) => ({ codigo: m.codigo, cat, orden: i + 1, texto: m.texto })));
  assert.deepEqual(filas, esperado);
});

test('las categorías de la app tienen ícono, color y motivos de garantía', () => {
  const datos = fs.readFileSync(path.join(__dirname, '../js/data.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '../css/styles.css'), 'utf8');
  const cats = [...datos.matchAll(/\{ id: '([a-z]+)', nombre: '[^']+', icono:/g)].map(m => m[1]);
  assert.deepEqual([...cats].sort(), Object.keys(R.MOTIVOS_GARANTIA).sort());
  for (const c of cats) {
    assert.match(app, new RegExp(`^  ${c}: '<`, 'm'), `ícono de ${c}`);
    assert.equal(css.split(`--t-${c}:`).length - 1, 2, `color claro y oscuro de ${c}`);
  }
});

test('cada motivo de garantía aparece en los términos y condiciones', () => {
  const doc = fs.readFileSync(path.join(__dirname, '../docs/terminos-y-condiciones.md'), 'utf8');
  for (const m of Object.values(R.MOTIVOS_GARANTIA).flat()) assert.ok(doc.includes(`\`${m.codigo}\``), m.codigo);
});

/* ---------- garantía de 7 días y saldo en Walvo ---------- */
const MIGRACION_SALDO = path.join(__dirname, '../supabase/migrations/20261213200000_garantia_7_dias_y_saldo.sql');

test('la garantía dura 7 días en el prototipo, en la base y en los términos', () => {
  assert.equal(R.DIAS_GARANTIA, 7);
  const sql = fs.readFileSync(MIGRACION_SALDO, 'utf8');
  const confirmar = sql.slice(sql.indexOf('function confirmar_codigo'));
  assert.match(confirmar.slice(0, confirmar.indexOf('$$;')), new RegExp(`interval '${R.DIAS_GARANTIA} days'`));
  const doc = fs.readFileSync(path.join(__dirname, '../docs/terminos-y-condiciones.md'), 'utf8');
  assert.match(doc, new RegExp(`durante \\*\\*${R.DIAS_GARANTIA} días\\*\\*`));
});

test('el código de confirmación admite los mismos intentos en el prototipo y en la base', () => {
  assert.equal(R.INTENTOS_CODIGO, 5);
  const sql = fs.readFileSync(MIGRACION_SALDO, 'utf8');
  const confirmar = sql.slice(sql.indexOf('function confirmar_codigo'));
  assert.match(confirmar.slice(0, confirmar.indexOf('$$;')), new RegExp(`intentos_codigo >= ${R.INTENTOS_CODIGO} then`));
});

test('los límites de recarga son los mismos que en la base', () => {
  const sql = fs.readFileSync(MIGRACION_SALDO, 'utf8');
  assert.match(sql, new RegExp(`monto_clp between ${R.RECARGA_MIN} and ${R.RECARGA_MAX}`));
  assert.ok(R.recargaValida(1000) && R.recargaValida(1000000));
  assert.ok(!R.recargaValida(999) && !R.recargaValida(1000001) && !R.recargaValida(1500.5));
});

test('saldo: alcanza, mensaje cuando no alcanza y devolución al cancelar tarde', () => {
  assert.ok(R.saldoAlcanza(15000, 15000));
  assert.ok(!R.saldoAlcanza(6000, 15000));
  assert.equal(R.errorSaldo(6000, 15000), 'Tu saldo en Walvo ($6.000) no alcanza para pagar $15.000. Recarga tu saldo para contratar este servicio.');
  assert.equal(R.devolucionAlCancelar(15000, R.cargoCancelacion(15000, true, 3)), 7500);
  assert.equal(R.devolucionAlCancelar(15000, R.cargoCancelacion(15000, false, 3)), 15000);
});

test('pago solo con saldo: la app y la base usan el mismo medio y los mismos mensajes', () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261213210000_pago_solo_con_saldo.sql'), 'utf8');
  const contratar = sql.slice(sql.indexOf('function contratar('));
  assert.ok(contratar.includes(`p_medio is distinct from '${R.PAGO_CON_SALDO}'`));
  assert.ok(contratar.includes(`'${R.ERROR_SOLO_SALDO}'`));
  assert.ok(!/Tarjeta de (crédito|débito)/.test(contratar), 'contratar() no debe aceptar tarjetas');
  assert.ok(sql.includes('no alcanza para pagar %. Recarga tu saldo para contratar este servicio.'));
  assert.ok(!/elige otro medio de pago/.test(sql));
});

test('cargo de servicio y referidos: la app y la base parten con los mismos montos', () => {
  assert.equal(R.COMISION, 0.12);
  assert.equal(R.totalAPagar(15000), 15790);
  assert.equal(R.totalAPagar(15000, 0), 15000);
  assert.equal(R.totalAPagar(15000, -5), 15000);
  const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261214020100_cargo_de_servicio_y_referidos.sql'), 'utf8');
  const x = R.REFERIDOS;
  assert.ok(sql.includes(`values (${R.CARGO_SERVICIO}, ${x.bonoReferente}, ${x.bonoReferido}, ${x.pedidoMinimo}, ${x.maxMes}, ${x.diasVigencia}, ${x.diasParaIngresar})`),
    'los valores iniciales de la tabla configuracion deben coincidir con REGLAS');
});

test('códigos de invitación: 6 letras y números, sin caracteres que se confunden', () => {
  assert.equal(R.normalizarCodigo(' ab-c 23k '), 'ABC23K');
  assert.ok(R.codigoInvitacionValido('abc23k'));
  assert.ok(R.codigoInvitacionValido('ABC-23K'));
  assert.ok(!R.codigoInvitacionValido('ABC23'));
  assert.ok(!R.codigoInvitacionValido('ABC23KX'));
  assert.ok(!R.codigoInvitacionValido('ABCO1I'), 'sin O, 1 ni I');
  assert.ok(!R.codigoInvitacionValido(null));
});

/* ---------- servicios de urgencia ---------- */
const MIGRACION_URGENCIAS = path.join(__dirname, '../supabase/migrations/20261214040000_veterinaria_y_urgencias.sql');
const MIGRACION_PLAZO = path.join(__dirname, '../supabase/migrations/20261214050000_plazo_para_aceptar_antes_del_inicio.sql');

test('urgencias: se contratan desde 30 minutos antes; los demás servicios, desde 2 horas antes', () => {
  assert.equal(R.anticipacionMin(true), 30);
  assert.equal(R.anticipacionMin(false), 120);
  assert.equal(R.anticipacionMin(undefined), 120);
});

test('plazo para aceptar: 15 minutos en una urgencia próxima, 24 horas si no, y siempre 30 minutos antes del servicio', () => {
  const pago = Date.parse('2026-12-14T15:00:00Z');
  const en = min => new Date(pago + min * 60e3).toISOString();
  assert.equal(R.aceptaAntesDe(pago, en(30), true), pago + 15 * 60e3);           // nunca menos de 15 minutos
  assert.equal(R.aceptaAntesDe(pago, en(119), true), pago + 15 * 60e3);
  assert.equal(R.aceptaAntesDe(pago, en(120), true), pago + 90 * 60e3);          // 30 minutos antes del servicio
  assert.equal(R.aceptaAntesDe(pago, en(180), true), pago + 150 * 60e3);
  assert.equal(R.aceptaAntesDe(pago, en(120), false), pago + 90 * 60e3);
  assert.equal(R.aceptaAntesDe(pago, en(600), false), pago + 570 * 60e3);
  assert.equal(R.aceptaAntesDe(pago, en(24 * 60 + 30), false), pago + 24 * 3600e3);
  assert.equal(R.aceptaAntesDe(pago, en(3 * 24 * 60), false), pago + 24 * 3600e3);
  for (let min = 30; min < 4000; min += 7) {
    const plazo = R.aceptaAntesDe(pago, en(min), min % 2 === 0);
    assert.ok(plazo >= pago + 15 * 60e3 && plazo <= pago + 24 * 3600e3, `${min} minutos`);
    if (min >= 45) assert.ok(plazo <= Date.parse(en(min)) - 30 * 60e3, `${min} minutos: termina antes del servicio`);
  }
});

test('plazo para aceptar: se dice en minutos y horas', () => {
  assert.equal(R.textoDuracion(15 * 60e3), '15 minutos');
  assert.equal(R.textoDuracion(60 * 60e3), '1 hora');
  assert.equal(R.textoDuracion(90 * 60e3), '1 hora y 30 minutos');
  assert.equal(R.textoDuracion(150 * 60e3), '2 horas y 30 minutos');
  assert.equal(R.textoDuracion(24 * 3600e3), '24 horas');
  assert.equal(R.textoDuracion(61 * 60e3), '1 hora y 1 minuto');
});

test('urgencias: la app y la base usan los mismos plazos y las mismas categorías', () => {
  const sql = fs.readFileSync(MIGRACION_URGENCIAS, 'utf8');
  const U = R.URGENCIA;
  // Se revisa la última migración que redefine contratar(): es la que queda en la base.
  const ultima = fs.readdirSync(path.join(__dirname, '../supabase/migrations')).sort()
    .filter(f => fs.readFileSync(path.join(__dirname, '../supabase/migrations', f), 'utf8').includes('function contratar(')).at(-1);
  assert.ok(ultima >= path.basename(MIGRACION_PLAZO), 'el plazo antes del inicio sigue en contratar()');
  const texto = fs.readFileSync(path.join(__dirname, '../supabase/migrations', ultima), 'utf8');
  const contratar = texto.slice(texto.search(/create (or replace )?function contratar\(/));
  const cuerpo = contratar.slice(0, contratar.indexOf('$$;'));
  assert.ok(cuerpo.includes(`v_antes := case when v_serv.urgencia then interval '${U.anticipacionMin} minutes' else interval '${R.ANTICIPACION_HORAS} hours' end;`), 'anticipación');
  assert.ok(cuerpo.includes(`v_acepta := now() + case when v_serv.urgencia and v_inicio < now() + interval '${U.ventanaHoras} hours'
                           then interval '${U.minutosParaAceptar} minutes' else interval '${R.HORAS_PARA_ACEPTAR} hours' end;`), 'plazo para aceptar');
  assert.ok(cuerpo.includes(`v_acepta := greatest(least(v_acepta, v_inicio - interval '${R.MINUTOS_ANTES_DEL_INICIO} minutes'), now() + interval '${U.minutosParaAceptar} minutes');`), 'termina antes del servicio');
  const lista = sql.match(/set permite_urgencia = true where slug in \(([^)]+)\)/)[1].match(/'([a-z]+)'/g).map(x => x.slice(1, -1));
  assert.deepEqual(lista.sort(), [...U.categorias].sort());
  for (const c of U.categorias) assert.ok(R.MOTIVOS_GARANTIA[c], `${c} es una categoría de la app`);
});

test('urgencias: el seed marca las mismas categorías y la consulta veterinaria de ejemplo', () => {
  const seed = fs.readFileSync(path.join(__dirname, '../supabase/seed.sql'), 'utf8');
  for (const c of Object.keys(R.MOTIVOS_GARANTIA)) {
    assert.match(seed, new RegExp(`'${c}', '[^']+', ${R.URGENCIA.categorias.includes(c)}\\)`), c);
  }
  assert.match(seed, /'Consulta veterinaria de urgencia a domicilio'[\s\S]*?, 35000, 'servicio', 60, true\)/);
});

/* ---------- mapa: punto del servicio, distancia y costo del viaje ---------- */
const MIGRACION_MAPA = path.join(__dirname, '../supabase/migrations/20261214060000_ubicacion_en_mapa.sql');
const RANCAGUA = { lat: -34.1708, lng: -70.7444 }, MACHALI = { lat: -34.1806, lng: -70.6514 };

test('mapa: distancia en línea recta con la fórmula del haverseno', () => {
  assert.equal(R.distanciaKm(RANCAGUA, RANCAGUA), 0);
  // Plaza de Armas de Santiago a la Plaza de los Héroes de Rancagua: unos 79 km en línea recta.
  const km = R.distanciaKm({ lat: -33.4378, lng: -70.6505 }, { lat: -34.1702, lng: -70.7406 });
  assert.ok(km > 78 && km < 83, `${km} km`);
  // Es simétrica.
  assert.equal(R.distanciaKm(RANCAGUA, MACHALI).toFixed(6), R.distanciaKm(MACHALI, RANCAGUA).toFixed(6));
});

test('mapa: costo del viaje de ida y vuelta con los valores por defecto', () => {
  const v = R.costoViaje(RANCAGUA, MACHALI, { recibe: 23360 });
  const recta = R.distanciaKm(RANCAGUA, MACHALI);
  assert.equal(v.lineaRectaKm, Math.round(recta * 10) / 10);
  assert.equal(v.kmIda, Math.round(recta * R.VIAJE.factorVial * 10) / 10);
  assert.equal(v.kmIdaVuelta, Math.round(recta * R.VIAJE.factorVial * 2 * 10) / 10);
  const esperado = Math.round(recta * R.VIAJE.factorVial * 2 / R.VIAJE.rendimientoKmL * R.VIAJE.precioLitroClp / 10) * 10;
  assert.equal(v.costo, esperado);
  assert.equal(v.costo % 10, 0, 'se redondea a decenas');
  assert.equal(v.pctDeLoQueRecibe, Math.round(esperado / 23360 * 100));
});

test('mapa: el prestador puede usar su propio rendimiento y precio del litro', () => {
  const base = R.costoViaje(RANCAGUA, MACHALI);
  const propio = R.costoViaje(RANCAGUA, MACHALI, { rendimientoKmL: 20, precioLitroClp: R.VIAJE.precioLitroClp * 2 });
  assert.equal(propio.rendimientoKmL, 20);
  assert.ok(Math.abs(propio.costo - base.costo * 2 * R.VIAJE.rendimientoKmL / 20) <= 10);
  // Valores vacíos o imposibles vuelven a los de referencia.
  assert.equal(R.costoViaje(RANCAGUA, MACHALI, { rendimientoKmL: '', precioLitroClp: 0 }).costo, base.costo);
  assert.equal(R.costoViaje(RANCAGUA, MACHALI).pctDeLoQueRecibe, null);
});

test('mapa: el precio de referencia de la bencina dice de dónde viene', () => {
  assert.ok(R.VIAJE.precioLitroClp >= 800 && R.VIAJE.precioLitroClp <= 2500);
  assert.match(R.VIAJE.fuentePrecio, /CNE/);
  assert.match(R.VIAJE.fuentePrecio, /2026/);
});

test('mapa: solo se aceptan puntos de Chile continental', () => {
  assert.ok(R.coordenadasValidas(-34.1708, -70.7444));                   // Rancagua
  assert.ok(R.coordenadasValidas('-33.4378', '-70.6505'));               // texto de un formulario
  assert.ok(R.coordenadasValidas(-18.48, -70.31));                       // Arica
  assert.ok(R.coordenadasValidas(-53.16, -70.91));                       // Punta Arenas
  assert.ok(!R.coordenadasValidas(-34.6037, -58.3816));                  // Buenos Aires
  assert.ok(!R.coordenadasValidas(-70.7444, -34.1708));                  // al revés
  assert.ok(!R.coordenadasValidas('', ''));
  assert.ok(!R.coordenadasValidas(null, -70.7));
  assert.ok(!R.coordenadasValidas(NaN, NaN));
  assert.equal(R.redondearCoordenada(-34.1708123456), -34.170812);
});

test('mapa: la app y la base usan los mismos límites de Chile', () => {
  const sql = fs.readFileSync(MIGRACION_MAPA, 'utf8');
  const { latMin, latMax, lngMin, lngMax } = R.CHILE;
  assert.ok(sql.includes(`p_latitud between ${latMin.toFixed(1)} and ${latMax.toFixed(1)} and p_longitud between ${lngMin.toFixed(1)} and ${lngMax.toFixed(1)}`));
});

test('mapa: contratar() guarda el punto y conserva lo demás de la versión anterior', () => {
  const sql = fs.readFileSync(MIGRACION_MAPA, 'utf8');
  const antes = fs.readFileSync(MIGRACION_URGENCIAS, 'utf8');
  assert.ok(sql.includes('drop function contratar(uuid, integer, text, date, time, text, text);'));
  assert.ok(sql.includes('grant execute on function contratar(uuid, integer, text, date, time, text, text, numeric, numeric) to authenticated;'));
  assert.ok(sql.includes('grant select (latitud, longitud) on solicitudes to anon, authenticated;'), 'permiso de lectura de las columnas nuevas');
  // Las reglas de urgencia, saldo y cargo de servicio siguen iguales.
  for (const linea of ['v_antes := case when v_serv.urgencia', "raise exception 'Los servicios se pagan solo con tu saldo en Walvo.",
    'perform pg_advisory_xact_lock', "perform _mover_saldo(v_uid, 'pago_servicio', -v_total"]) {
    assert.ok(antes.includes(linea) && sql.includes(linea), linea);
  }
});

test('mapa: las reservas de ejemplo tienen su punto, en Chile, y el seed lo carga', () => {
  const vm = require('node:vm');
  const datos = fs.readFileSync(path.join(__dirname, '../js/data.js'), 'utf8');
  const D = vm.runInNewContext(`${datos}; ({ reservasSeed, puntosPartidaSeed, CENTRO_EJEMPLO, COMUNAS })`);
  const reservas = D.reservasSeed();
  for (const r of reservas) assert.ok(R.coordenadasValidas(r.lat, r.lng), r.id);
  for (const c of D.COMUNAS) assert.ok(D.CENTRO_EJEMPLO[c], `centro de ${c}`);
  // Cada punto queda a menos de 3 km del centro de su comuna.
  for (const r of reservas) {
    const [lat, lng] = D.CENTRO_EJEMPLO[r.comuna];
    assert.ok(R.distanciaKm({ lat, lng }, r) < 3, `${r.id} en ${r.comuna}`);
  }
  for (const b of Object.values(D.puntosPartidaSeed())) assert.ok(R.coordenadasValidas(b.lat, b.lng));
  const seed = fs.readFileSync(path.join(__dirname, '../supabase/seed.sql'), 'utf8');
  assert.match(seed, /insert into solicitudes \(id, cliente_id, servicio_id, tecnico_id, comuna_id, direccion, latitud, longitud,/);
  for (const r of reservas) assert.ok(seed.includes(`, ${r.lat}, ${r.lng}, `), `${r.id} en el seed`);
  assert.match(seed, /insert into prestador_ubicaciones/);
});

test('mapa: el mapa carga antes que la app, desde una copia propia de Leaflet', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const i = s => html.indexOf(s);
  assert.ok(i('vendor/leaflet/leaflet.css') > 0 && i('vendor/leaflet/leaflet.css') < i('css/styles.css'));
  assert.ok(i('js/reglas.js') < i('vendor/leaflet/leaflet.js'));
  assert.ok(i('vendor/leaflet/leaflet.js') < i('js/mapa.js') && i('js/mapa.js') < i('js/app.js'));
  for (const f of ['leaflet.js', 'leaflet.css', 'LICENSE', 'images/marker-icon.png']) {
    assert.ok(fs.existsSync(path.join(__dirname, '../vendor/leaflet', f)), f);
  }
  // Es la versión 1.9.4 publicada (mismo hash que el de la página de descargas de Leaflet).
  const hash = require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname, '../vendor/leaflet/leaflet.js'))).digest('base64');
  assert.equal(hash, '20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=');
});

test('supabase-js: versión fija 2.120.0, desde una copia propia y la misma en las Edge Functions', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const i = s => html.indexOf(s);
  // Ningún script viene de otro sitio: una versión nueva de un CDN no puede cambiar la app sin aviso.
  for (const [, src] of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) assert.doesNotMatch(src, /^(https?:)?\/\//, src);
  assert.ok(i('vendor/supabase-js/supabase.js?v=2.120.0') > 0, 'index.html carga la copia propia');
  assert.ok(i('vendor/supabase-js/supabase.js') < i('js/datos.js'), 'antes de la capa de datos');
  assert.ok(fs.existsSync(path.join(__dirname, '../vendor/supabase-js/LICENSE')));
  // Es dist/umd/supabase.js del paquete @supabase/supabase-js 2.120.0 publicado en npm.
  const archivo = fs.readFileSync(path.join(__dirname, '../vendor/supabase-js/supabase.js'));
  assert.equal(require('node:crypto').createHash('sha256').update(archivo).digest('base64'), 'Qdi7c0qBLEG4dqVb60EP6Be185EO/6LAyuUZnv3R5HQ=');
  assert.match(archivo.toString('utf8'), /2\.120\.0/);
  for (const f of ['avisar-postulacion', 'aprobar-postulacion', 'recarga-webpay']) {
    const ts = fs.readFileSync(path.join(__dirname, '../supabase/functions', f, 'index.ts'), 'utf8');
    const versiones = [...ts.matchAll(/npm:@supabase\/supabase-js@([^'"]+)/g)].map(m => m[1]);
    assert.deepEqual(versiones, ['2.120.0'], f);
  }
});

test('mapa: el buscador respeta las reglas de Nominatim', () => {
  const js = fs.readFileSync(path.join(__dirname, '../js/mapa.js'), 'utf8');
  assert.match(js, /ultima \+ 1100 - Date\.now\(\)/, 'una consulta por segundo como máximo');
  assert.match(js, /countrycodes: 'cl'/, 'solo resultados de Chile');
  assert.match(js, /if \(url in cache\)/, 'guarda los resultados');
  assert.match(js, /buscarDirecciones !== false/, 'se puede apagar desde la configuración');
  assert.match(js, /openstreetmap\.org\/copyright/, 'muestra el crédito de OpenStreetMap');
  // Sin autocompletar: no se busca mientras la persona escribe.
  assert.doesNotMatch(js, /addEventListener\('input'/);
});

test('mapa: el factor de calle se puede cambiar desde la base', () => {
  const base = R.costoViaje(RANCAGUA, MACHALI);
  const largo = R.costoViaje(RANCAGUA, MACHALI, { factorVial: 1.5 });
  assert.equal(largo.factorVial, 1.5);
  assert.ok(largo.kmIda > base.kmIda);
  assert.equal(R.costoViaje(RANCAGUA, MACHALI, { factorVial: 0.5 }).factorVial, R.VIAJE.factorVial, 'menos de 1 no tiene sentido');
});

test('bencina: los valores de respaldo de la app calzan con los de config_viaje', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261214070000_precio_bencina.sql'), 'utf8');
  assert.ok(sql.includes(`rendimiento_km_l    numeric(4,1) not null default ${R.VIAJE.rendimientoKmL} `), 'rendimiento por defecto');
  assert.equal(R.VIAJE.rendimientoKmL, 10, 'Martín pidió 10 km por litro');
  assert.ok(sql.includes(`default ${R.VIAJE.factorVial.toFixed(2)} check (factor_vial`), 'factor de calle');
  assert.ok(sql.includes(`precio_respaldo_clp integer      not null default ${R.VIAJE.precioLitroClp} `), 'precio de respaldo');
  assert.ok(sql.includes(`default '${R.VIAJE.fuentePrecio}'`), 'fuente del precio de respaldo');
  // La descarga diaria usa la API oficial de la CNE y nunca guarda credenciales en el código.
  assert.match(sql, /https:\/\/api\.cne\.cl\/api\/v4\/estaciones/);
  assert.match(sql, /vault\.decrypted_secrets/);
  assert.match(sql, /cron\.schedule\('precio-bencina', '15 11 \* \* \*'/);
  const codigo = sql.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');
  assert.doesNotMatch(codigo, /create_secret/, 'las credenciales las guarda Martín en Vault, no la migración');
});

test('bencina: el prestador ya no escribe el precio del litro a mano', () => {
  const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
  const datos = fs.readFileSync(path.join(__dirname, '../js/datos.js'), 'utf8');
  assert.doesNotMatch(app, /name="precioLitro"/);
  assert.doesNotMatch(datos, /precio_litro_clp/);
  assert.match(datos, /rpc\('precios_bencina_vigentes'\)/);
});

test('datosServicio limpia y revisa lo que el prestador escribe al editar un servicio', () => {
  assert.deepEqual(R.datosServicio({ nombre: '  Aseo   de cocina ', precio: '28000', unidad: 'servicio', duracion: '90', incluye: 'Cocina\n\n  Horno  ' }),
    { nombre: 'Aseo de cocina', precio: 28000, unidad: 'servicio', duracionMin: 90, incluye: ['Cocina', 'Horno'] });
  assert.equal(R.datosServicio({ nombre: 'Aseo', precio: 5000, unidad: 'unidad', duracion: '', incluye: ['Todo'] }).duracionMin, null);
  const base = { nombre: 'Aseo', precio: 5000, unidad: 'servicio', duracion: 60, incluye: 'Todo' };
  for (const [cambio, error] of [
    [{ nombre: ' a ' }, /nombre/], [{ nombre: 'x'.repeat(121) }, /120/],
    [{ precio: 999 }, /precio/], [{ precio: 1500.5 }, /precio/], [{ precio: 'mil' }, /precio/],
    [{ unidad: 'hora' }, /unidad/], [{ unidad: 'toString' }, /unidad/],
    [{ duracion: 10 }, /duración/], [{ duracion: 2000 }, /duración/],
    [{ incluye: ' \n ' }, /incluye/],
  ]) assert.throws(() => R.datosServicio({ ...base, ...cambio }), error, JSON.stringify(cambio));
});

test('la edición del servicio escribe solo columnas que la API deja escribir y nunca la categoría', () => {
  const datos = fs.readFileSync(path.join(__dirname, '../js/datos.js'), 'utf8');
  const nube = datos.slice(datos.lastIndexOf('async editarServicio'));
  const update = nube.slice(nube.indexOf('.update({'), nube.indexOf('}).eq(')).match(/\b(\w+):/g).map(x => x.slice(0, -1));
  assert.deepEqual(update.sort(), ['duracion_min', 'incluye', 'nombre', 'precio_clp', 'unidad']);
  const permitidas = ['categoria_id', 'nombre', 'incluye', 'precio_clp', 'unidad', 'duracion_min', 'activo', 'urgencia'];
  assert.ok(update.every(c => permitidas.includes(c)));
});

test('postulación: pide al menos una categoría, el detalle del servicio y una comuna', () => {
  const ok = { categorias: ['hogar'], comunas: ['Rancagua'], servicioDetalle: 'Gasfitería: cambio de llaves y destape de cañerías' };
  assert.equal(R.faltaEnPostulacion(ok), null);
  for (const [cambio, error] of [
    [{ categorias: [] }, /categoría/], [{ categorias: undefined }, /categoría/],
    [{ servicioDetalle: '' }, /Detalla el servicio/], [{ servicioDetalle: '   Gasfiter   ' }, /al menos 10/],
    [{ servicioDetalle: undefined }, /Detalla el servicio/], [{ servicioDetalle: 'x'.repeat(501) }, /500/],
    [{ comunas: [] }, /comuna/],
  ]) assert.match(R.faltaEnPostulacion({ ...ok, ...cambio }) || '', error, JSON.stringify(cambio));
  assert.equal(R.faltaEnPostulacion({ ...ok, servicioDetalle: '  ' + 'x'.repeat(10) + '  ' }), null);
});

test('postulación: el formulario, la capa de datos y la base piden el mismo detalle del servicio', () => {
  const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
  const datos = fs.readFileSync(path.join(__dirname, '../js/datos.js'), 'utf8');
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261214090000_detalle_del_servicio_en_postulacion.sql'), 'utf8');
  const form = app.slice(app.indexOf('function formularioPostulacion'), app.indexOf('</form>', app.indexOf('function formularioPostulacion')));
  assert.match(form, /<textarea name="servicio_detalle" required minlength="\$\{DETALLE_SERVICIO\.min\}" maxlength="\$\{DETALLE_SERVICIO\.max\}"/);
  assert.match(app.slice(app.indexOf('async postular(')), /^[^]*?faltaEnPostulacion\(/);
  assert.match(datos, /p_servicio_detalle: d\.servicioDetalle/);
  assert.match(datos, /servicioDetalle: p\.servicio_detalle/);
  assert.match(sql, new RegExp(`char_length\\(v_detalle\\) < ${R.DETALLE_SERVICIO.min}\\b`));
  assert.match(sql, new RegExp(`char_length\\(v_detalle\\) > ${R.DETALLE_SERVICIO.max}\\b`));
  assert.match(sql, new RegExp(`servicio_detalle text check \\(char_length\\(servicio_detalle\\) <= ${R.DETALLE_SERVICIO.max}\\)`));
});

test('cotizar con fotos: las reglas del navegador calzan con la migración', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20261217050000_cotizar_con_fotos.sql'), 'utf8');
  const C = R.COTIZACION;
  assert.match(sql, new RegExp(`char_length\\(descripcion\\) between ${C.descripcion.min} and ${C.descripcion.max}`));
  assert.match(sql, new RegExp(`precio_clp between ${C.precio.min} and ${C.precio.max}`));
  assert.match(sql, new RegExp(`char_length\\(nota\\) <= ${C.notaMax}`));
  assert.match(sql, new RegExp(`n between 1 and ${C.fotosMax}`));
  assert.match(sql, new RegExp(`'cotizaciones', false, ${C.fotoBytesMax},`));
  assert.match(sql, new RegExp(`now\\(\\) \\+ interval '${C.diasVigencia} days'`));
  assert.match(sql, new RegExp(`>= ${C.abiertasMax} then\\s+raise exception 'Ya tienes ${C.abiertasMax} cotizaciones abiertas`));
  assert.match(sql, new RegExp(`>= ${C.porDiaMax} then\\s+raise exception 'Ya pediste ${C.porDiaMax} cotizaciones hoy`));
  assert.match(sql, new RegExp(`::date \\+ ${C.diasFechaDeseada}\\)`));
});

test('cotizar con fotos: revisa la descripción, las fotos y la oferta antes de enviar', () => {
  const ok = { categoria: 7, comuna: 1, descripcion: 'Mi perro cojea de la pata trasera', fotos: 2 };
  assert.equal(R.faltaEnCotizacion(ok), null);
  for (const [cambio, error] of [
    [{ categoria: null }, /categoría/], [{ comuna: '' }, /comuna/], [{ descripcion: '  cojea  ' }, /al menos 10/],
    [{ descripcion: 'x'.repeat(1001) }, /1000/], [{ descripcion: 'Mi perro cojea, llámame al +56 9 8765 4321' }, /teléfonos/],
    [{ fotos: 0 }, /al menos una foto/], [{ fotos: 6 }, /hasta 5 fotos/],
  ]) assert.match(R.faltaEnCotizacion({ ...ok, ...cambio }) || '', error, JSON.stringify(cambio));
  const oferta = { servicio: 'abc', precio: 28000, nota: 'Incluye revisión' };
  assert.equal(R.faltaEnOferta(oferta), null);
  assert.equal(R.faltaEnOferta({ ...oferta, nota: '' }), null);
  for (const [cambio, error] of [
    [{ servicio: '' }, /servicios/], [{ precio: 500 }, /entre/], [{ precio: 1500.5 }, /entre/], [{ precio: 10000001 }, /entre/],
    [{ nota: 'x'.repeat(501) }, /500/], [{ nota: 'Escríbeme a vet@ejemplo.cl' }, /correos/],
  ]) assert.match(R.faltaEnOferta({ ...oferta, ...cambio }) || '', error, JSON.stringify(cambio));
});
