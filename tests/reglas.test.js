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
  const contratar = fs.readFileSync(MIGRACION_PLAZO, 'utf8').slice(fs.readFileSync(MIGRACION_PLAZO, 'utf8').indexOf('function contratar'));
  const cuerpo = contratar.slice(0, contratar.indexOf('$$;'));
  assert.ok(cuerpo.includes(`v_antes := case when v_serv.urgencia then interval '${U.anticipacionMin} minutes' else interval '${R.ANTICIPACION_HORAS} hours' end;`), 'anticipación');
  assert.ok(cuerpo.includes(`v_acepta := now() + case when v_serv.urgencia and v_inicio < now() + interval '${U.ventanaHoras} hours'
                           then interval '${U.minutosParaAceptar} minutes' else interval '${R.HORAS_PARA_ACEPTAR} hours' end;`), 'plazo para aceptar');
  assert.ok(cuerpo.includes(`v_acepta := greatest(least(v_acepta, v_inicio - interval '${R.MINUTOS_ANTES_DEL_INICIO} minutes'), now() + interval '${U.minutosParaAceptar} minutes');`), 'termina antes del servicio');
  // Es la última migración que redefine contratar().
  const ultima = fs.readdirSync(path.join(__dirname, '../supabase/migrations')).sort()
    .filter(f => fs.readFileSync(path.join(__dirname, '../supabase/migrations', f), 'utf8').includes('function contratar(')).at(-1);
  assert.equal(ultima, path.basename(MIGRACION_PLAZO));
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
