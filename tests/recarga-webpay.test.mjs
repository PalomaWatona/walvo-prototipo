// Pruebas de la recarga con Webpay (supabase/functions/recarga-webpay/logica.ts) con una base y un Transbank simulados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { manejar, INTEGRACION, HOST_PRODUCCION } from '../supabase/functions/recarga-webpay/logica.ts';

const CLIENTE = 'd9392228-85d3-4435-8388-f519d68ce9e1';
const ORIGEN = 'https://palomawatona.github.io';
const SITIO = ORIGEN + '/walvo-prototipo/';
const FUNCION = 'https://x.supabase.co/functions/v1/recarga-webpay';

// Base simulada con la tabla recargas y las dos funciones de la migración, con sus mismas reglas.
function baseFalsa() {
  const recargas = [];
  const log = { rpc: [] };
  let n = 0;
  function desde() {
    const filtros = []; let cambio = null;
    const q = {
      select() { return q; }, eq(c, v) { filtros.push(r => r[c] === v); return q; },
      update(c) { cambio = c; return q; },
      filas() { return recargas.filter(r => filtros.every(f => f(r))); },
      maybeSingle() { return Promise.resolve({ data: q.filas()[0] ? { ...q.filas()[0] } : null, error: null }); },
      then(ok, mal) {
        const filas = q.filas();
        if (cambio) filas.forEach(r => Object.assign(r, cambio));
        return Promise.resolve({ data: filas.map(r => ({ ...r })), error: null }).then(ok, mal);
      },
    };
    return q;
  }
  const db = {
    recargas, log, from: desde, saldo: 0,
    async rpc(nombre, a) {
      log.rpc.push([nombre, a]);
      if (nombre === 'iniciar_recarga_webpay') {
        const id = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
        const r = { id, usuario_id: a.p_usuario, medio: 'webpay', monto_clp: a.p_monto, estado: 'pendiente',
          orden_compra: 'WR' + id.replace(/-/g, '').slice(0, 20), token_pasarela: null, volver: a.p_volver, autorizacion: null, detalle: null };
        recargas.push(r);
        return { data: { ...r }, error: null };
      }
      if (nombre === 'cerrar_recarga_webpay') {
        const r = recargas.find(x => x.orden_compra === a.p_orden);
        if (!r) return { data: null, error: { message: 'no existe' } };
        if (r.estado !== 'pendiente') return { data: { ...r }, error: null };
        if (a.p_estado === 'aprobada' && a.p_monto !== r.monto_clp) Object.assign(r, { estado: 'rechazada', detalle: 'monto distinto' });
        else Object.assign(r, { estado: a.p_estado, autorizacion: a.p_autorizacion, detalle: a.p_detalle });
        if (r.estado === 'aprobada') db.saldo += r.monto_clp;
        return { data: { ...r }, error: null };
      }
      throw new Error('rpc inesperada ' + nombre);
    },
    auth: { async getUser(t) { return t === 'token-cliente' ? { data: { user: { id: CLIENTE } }, error: null } : { data: { user: null }, error: { message: 'jwt' } }; } },
  };
  return db;
}

// Transbank simulado: crea con token fijo y confirma con la respuesta que se le pida.
function transbankFalso({ crearFalla = false, confirmar = null, confirmarFalla = false, estado = null } = {}) {
  const llamadas = [];
  const f = async (url, init) => {
    llamadas.push({ url, metodo: init.method, headers: init.headers, cuerpo: init.body ? JSON.parse(init.body) : null });
    const resp = (status, d) => ({ ok: status < 300, status, json: async () => d });
    if (init.method === 'POST') return crearFalla ? resp(500, { error_message: 'caído' }) : resp(200, { token: 'tok-1', url: 'https://webpay3gint.transbank.cl/webpayserver/initTransaction' });
    const ultima = llamadas.find(l => l.metodo === 'POST');
    const base = { vci: 'TSY', amount: ultima?.cuerpo.amount, status: 'AUTHORIZED', buy_order: ultima?.cuerpo.buy_order,
      session_id: ultima?.cuerpo.session_id, authorization_code: '1213', response_code: 0 };
    if (init.method === 'PUT') return confirmarFalla ? resp(500, {}) : resp(200, { ...base, ...(confirmar || {}) });
    if (init.method === 'GET') return estado ? resp(200, { ...base, ...estado }) : resp(500, {});
    return resp(405, {});
  };
  f.llamadas = llamadas;
  return f;
}

const envDe = obj => k => ({ SUPABASE_URL: 'https://x.supabase.co', ...obj })[k];
const pedir = (cuerpo, { token = 'token-cliente', origen = ORIGEN } = {}) => new Request(FUNCION, {
  method: 'POST', body: JSON.stringify(cuerpo),
  headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(origen ? { origin: origen } : {}) },
});
const volverGet = q => new Request(FUNCION + '?' + new URLSearchParams(q));
const volverPost = q => new Request(FUNCION, { method: 'POST', body: new URLSearchParams(q), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

async function iniciar(db, tbk, env = envDe({}), monto = 20000) {
  const r = await manejar(pedir({ monto, volver: SITIO }), { db, env, fetch: tbk });
  return { status: r.status, ...(await r.json()) };
}

test('webpay: sin sesión o con monto inválido no crea nada', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  assert.equal((await manejar(pedir({ monto: 20000, volver: SITIO }, { token: null }), { db, env: envDe({}), fetch: tbk })).status, 401);
  assert.equal((await manejar(pedir({ monto: 20000, volver: SITIO }, { token: 'otro' }), { db, env: envDe({}), fetch: tbk })).status, 401);
  for (const monto of [500, 1500000, 1000.5, 'mil']) assert.equal((await iniciar(db, tbk, envDe({}), monto)).status, 400);
  assert.equal(db.recargas.length, 0);
  assert.equal(tbk.llamadas.length, 0);
});

test('webpay: crea la recarga en integración con las credenciales públicas de prueba', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  const r = await iniciar(db, tbk);
  assert.equal(r.status, 200);
  assert.deepEqual([r.token, r.ambiente], ['tok-1', 'integracion']);
  const l = tbk.llamadas[0];
  assert.equal(l.url, INTEGRACION.host + '/rswebpaytransaction/api/webpay/v1.2/transactions');
  assert.equal(l.headers['Tbk-Api-Key-Id'], INTEGRACION.codigo);
  assert.equal(l.cuerpo.amount, 20000);
  assert.equal(l.cuerpo.return_url, FUNCION);
  assert.ok(l.cuerpo.buy_order.length <= 26);
  assert.equal(db.recargas[0].token_pasarela, 'tok-1');
  assert.equal(db.recargas[0].volver, SITIO);
});

test('webpay: en producción sin credenciales no abre nada y avisa', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  const r = await iniciar(db, tbk, envDe({ TBK_AMBIENTE: 'produccion' }));
  assert.equal(r.status, 503);
  assert.match(r.error, /transferencia/);
  assert.equal(db.recargas.length, 0);
  assert.equal(tbk.llamadas.length, 0);
});

test('webpay: en producción usa el host y las llaves de los secretos', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  await iniciar(db, tbk, envDe({ TBK_AMBIENTE: 'produccion', TBK_CODIGO_COMERCIO: '5970XXXX', TBK_API_KEY: 'llave' }));
  assert.ok(tbk.llamadas[0].url.startsWith(HOST_PRODUCCION));
  assert.equal(tbk.llamadas[0].headers['Tbk-Api-Key-Id'], '5970XXXX');
  assert.equal(tbk.llamadas[0].headers['Tbk-Api-Key-Secret'], 'llave');
});

test('webpay: si Transbank no abre el pago, la recarga queda anulada', async () => {
  const db = baseFalsa();
  const r = await iniciar(db, transbankFalso({ crearFalla: true }));
  assert.equal(r.status, 502);
  assert.equal(db.recargas[0].estado, 'anulada');
});

test('webpay: un pago autorizado se confirma una sola vez y abona el saldo', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  await iniciar(db, tbk);
  const r1 = await manejar(volverGet({ token_ws: 'tok-1' }), { db, env: envDe({}), fetch: tbk });
  assert.equal(r1.status, 303);
  assert.equal(r1.headers.get('location'), SITIO + '#/saldo?recarga=aprobada');
  assert.equal(db.recargas[0].autorizacion, '1213');
  assert.equal(db.saldo, 20000);
  // Recargar la página de vuelta no vuelve a confirmar ni abona dos veces.
  const r2 = await manejar(volverPost({ token_ws: 'tok-1' }), { db, env: envDe({}), fetch: tbk });
  assert.equal(r2.headers.get('location'), SITIO + '#/saldo?recarga=aprobada');
  assert.equal(tbk.llamadas.filter(l => l.metodo === 'PUT').length, 1);
  assert.equal(db.saldo, 20000);
});

test('webpay: rechazos, montos distintos u órdenes cruzadas no abonan', async () => {
  for (const confirmar of [{ response_code: -1, status: 'FAILED' }, { amount: 1000 }, { buy_order: 'WRotra' }]) {
    const db = baseFalsa(), tbk = transbankFalso({ confirmar });
    await iniciar(db, tbk);
    const r = await manejar(volverGet({ token_ws: 'tok-1' }), { db, env: envDe({}), fetch: tbk });
    assert.equal(r.headers.get('location'), SITIO + '#/saldo?recarga=rechazada');
    assert.equal(db.saldo, 0);
  }
});

test('webpay: si la confirmación se corta, se consulta el estado antes de decidir', async () => {
  const db = baseFalsa(), tbk = transbankFalso({ confirmarFalla: true, estado: {} });
  await iniciar(db, tbk);
  const r = await manejar(volverGet({ token_ws: 'tok-1' }), { db, env: envDe({}), fetch: tbk });
  assert.equal(r.headers.get('location'), SITIO + '#/saldo?recarga=aprobada');
  assert.equal(db.saldo, 20000);
  const db2 = baseFalsa(), tbk2 = transbankFalso({ confirmarFalla: true });
  await iniciar(db2, tbk2);
  const r2 = await manejar(volverGet({ token_ws: 'tok-1' }), { db: db2, env: envDe({}), fetch: tbk2 });
  assert.equal(r2.headers.get('location'), SITIO + '#/saldo?recarga=rechazada');
  assert.equal(db2.saldo, 0);
});

test('webpay: anular en Webpay o dejar pasar el tiempo deja la recarga anulada sin confirmar', async () => {
  for (const vuelta of [o => ({ TBK_TOKEN: 'tok-1', TBK_ORDEN_COMPRA: o, TBK_ID_SESION: 'x' }), o => ({ TBK_ORDEN_COMPRA: o, TBK_ID_SESION: 'x' })]) {
    const db = baseFalsa(), tbk = transbankFalso();
    await iniciar(db, tbk);
    const r = await manejar(volverPost(vuelta(db.recargas[0].orden_compra)), { db, env: envDe({}), fetch: tbk });
    assert.equal(r.headers.get('location'), SITIO + '#/saldo?recarga=anulada');
    assert.equal(db.recargas[0].estado, 'anulada');
    assert.equal(tbk.llamadas.filter(l => l.metodo !== 'POST').length, 0);
  }
});

test('webpay: una vuelta con un token desconocido no toca nada', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  const r = await manejar(volverGet({ token_ws: 'inventado' }), { db, env: envDe({ SITIO_URL: SITIO }), fetch: tbk });
  assert.equal(r.headers.get('location'), SITIO + '#/saldo?recarga=error');
  assert.equal(tbk.llamadas.length, 0);
});

test('webpay: no acepta volver a otro sitio', async () => {
  const db = baseFalsa(), tbk = transbankFalso();
  const r = await manejar(pedir({ monto: 20000, volver: 'https://malo.example/' }), { db, env: envDe({ SITIO_URL: SITIO }), fetch: tbk });
  assert.equal(r.status, 200);
  assert.equal(db.recargas[0].volver, SITIO);
});
