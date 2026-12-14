// Pruebas de las Edge Functions (supabase/functions/*/logica.ts) con una base y un Resend simulados.
// Node 22.18 o más nuevo ejecuta TypeScript simple sin compilar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { servir, urlConfigurada } from '../supabase/functions/_compartido/http.ts';
import { avisarPostulacion } from '../supabase/functions/avisar-postulacion/logica.ts';
import { aprobarPostulacion } from '../supabase/functions/aprobar-postulacion/logica.ts';

const ADMIN = '4a873187-d7ff-4528-8956-04404b97dcb9', CLIENTE = 'd9392228-85d3-4435-8388-f519d68ce9e1';
const PID = '11111111-2222-3333-4444-555555555555';
const ORIGEN = 'https://palomawatona.github.io';

// Base simulada: tablas en memoria y un constructor de consultas con lo que usan las funciones.
function baseFalsa({ postulacion, cuentas = [], rpcFalla = null, archivos = 2 } = {}) {
  const t = {
    postulaciones: postulacion ? [{ ...postulacion }] : [],
    usuarios: [{ id: ADMIN, es_admin: true }, { id: CLIENTE, es_admin: false }],
    categorias: [{ id: 1, nombre: 'Aseo' }, { id: 3, nombre: 'Belleza' }],
    comunas: [{ id: 6101, nombre: 'Rancagua' }],
  };
  const log = { creadas: [], borradas: [], enlaces: [], rpc: [] };
  const sesiones = { 'token-admin': ADMIN, 'token-cliente': CLIENTE };
  function desde(nombre) {
    const filtros = []; let cambio = null;
    const q = {
      select() { return q; }, eq(c, v) { filtros.push(r => r[c] === v); return q; }, in(c, vs) { filtros.push(r => vs.includes(r[c])); return q; },
      is(c, v) { filtros.push(r => (r[c] ?? null) === v); return q; }, gte(c, v) { filtros.push(r => r[c] >= v); return q; },
      update(c) { cambio = c; return q; },
      filas() { return t[nombre].filter(r => filtros.every(f => f(r))); },
      maybeSingle() { return Promise.resolve({ data: q.filas()[0] ?? null, error: null }); },
      then(ok, mal) {
        const filas = q.filas();
        if (cambio) filas.forEach(r => Object.assign(r, cambio));
        return Promise.resolve({ data: filas.map(r => ({ ...r })), error: null }).then(ok, mal);
      },
    };
    return q;
  }
  const db = {
    t, log,
    from: desde,
    storage: { from: () => ({ list: async () => ({ data: Array.from({ length: archivos }, (_, i) => ({ name: 'f' + i })), error: null }) }) },
    async rpc(nombre, args) {
      log.rpc.push([nombre, args]);
      if (nombre === 'cuenta_por_correo') return { data: cuentas.filter(c => c.correo === args.p_correo).map(({ id, ya_entro }) => ({ id, ya_entro })), error: null };
      if (nombre === 'aprobar_postulacion') {
        if (rpcFalla) return { data: null, error: { message: rpcFalla } };
        t.postulaciones[0].estado = 'aprobada';
        return { data: 'prestador-nuevo', error: null };
      }
      throw new Error('rpc inesperada ' + nombre);
    },
    auth: {
      async getUser(token) { return sesiones[token] ? { data: { user: { id: sesiones[token] } }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }; },
      admin: {
        async createUser(d) { log.creadas.push(d); return { data: { user: { id: 'cuenta-nueva' } }, error: null }; },
        async deleteUser(id) { log.borradas.push(id); return { error: null }; },
        async generateLink(d) { log.enlaces.push(d); return { data: { properties: { action_link: 'https://x.supabase.co/auth/v1/verify?token=abc&type=recovery' } }, error: null }; },
      },
    },
  };
  return db;
}

function resendFalso(ok = true) {
  const enviados = [];
  const f = async (url, init) => { enviados.push({ url, ...JSON.parse(init.body), auth: init.headers.Authorization }); return { ok, status: ok ? 200 : 403, text: async () => 'no' }; };
  f.enviados = enviados;
  return f;
}
const envDe = obj => k => obj[k];
const pedir = (cuerpo, { token, origen = ORIGEN } = {}) => new Request('https://x.supabase.co/functions/v1/f', {
  method: 'POST', body: JSON.stringify(cuerpo),
  headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(origen ? { origin: origen } : {}) },
});
const postulacion = (extra = {}) => ({ id: PID, tipo: 'independiente', nombre: 'Ana <b>Pérez</b>', rut: '12.345.678-5', contacto: 'Ana Pérez',
  correo: 'ana@correo.cl', telefono: null, descripcion: 'Peluquera', servicio_detalle: 'Corte y <i>color</i> a domicilio', categorias: [1, 3], comunas: [6101], estado: 'pendiente',
  creado_en: new Date().toISOString(), aviso_enviado_en: null, ...extra });
const leer = async r => ({ status: r.status, ...(await r.json()) });

test('avisar: sin Resend configurado no envía y no marca nada', async () => {
  const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
  const r = await leer(await avisarPostulacion(pedir({ id: PID }), { db, env: envDe({}), fetch: f }));
  assert.deepEqual([r.enviado, r.motivo], [false, 'sin_configurar']);
  assert.equal(f.enviados.length, 0);
  assert.equal(db.t.postulaciones[0].aviso_enviado_en, null);
});

test('avisar: manda un correo al administrador, una sola vez, con los datos escapados', async () => {
  const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl', SITIO_URL: ORIGEN + '/walvo-prototipo/' });
  const r1 = await leer(await avisarPostulacion(pedir({ id: PID }), { db, env, fetch: f }));
  const r2 = await leer(await avisarPostulacion(pedir({ id: PID }), { db, env, fetch: f }));
  assert.equal(r1.enviado, true);
  assert.deepEqual([r2.enviado, r2.motivo], [false, 'ya_avisada']);
  assert.equal(f.enviados.length, 1);
  const c = f.enviados[0];
  assert.deepEqual(c.to, ['dueno@ejemplo.cl']);
  assert.equal(c.auth, 'Bearer re_x');
  assert.match(c.html, /Ana &lt;b&gt;Pérez&lt;\/b&gt;/);
  assert.match(c.html, /Aseo, Belleza/);
  assert.match(c.html, /https:\/\/palomawatona\.github\.io\/walvo-prototipo\/#\/admin\/verificaciones/);
  assert.match(c.text, /Documentos adjuntos: 2/);
  assert.match(c.html, /Tipo de servicio<\/td><td>Aseo, Belleza/);
  assert.match(c.html, /Corte y &lt;i&gt;color&lt;\/i&gt; a domicilio/);
  assert.match(c.text, /Detalle del servicio: Corte y <i>color<\/i> a domicilio/);
});

test('avisar: una postulación de antes, sin detalle del servicio, igual avisa', async () => {
  const db = baseFalsa({ postulacion: postulacion({ servicio_detalle: null }) }), f = resendFalso();
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl' });
  await avisarPostulacion(pedir({ id: PID }), { db, env, fetch: f });
  assert.match(f.enviados[0].text, /Detalle del servicio: No lo indicó/);
});

test('avisar: no usa direcciones de otro sitio para el enlace al panel', async () => {
  const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl' });
  await avisarPostulacion(pedir({ id: PID, sitio: 'https://malo.example/' }), { db, env, fetch: f });
  assert.doesNotMatch(f.enviados[0].html, /malo\.example/);
});

test('avisar: el enlace al panel sale solo de SITIO_URL, aunque la solicitud traiga un origen falso', async () => {
  const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl', SITIO_URL: ORIGEN + '/walvo-prototipo/?x=1#/inicio' });
  // Alguien llama a la función fuera del navegador, con el origen y la dirección de su propio sitio.
  await avisarPostulacion(pedir({ id: PID, sitio: 'https://malo.example/walvo/' }, { origen: 'https://malo.example' }), { db, env, fetch: f });
  const c = f.enviados[0];
  for (const cuerpo of [c.html, c.text]) {
    assert.doesNotMatch(cuerpo, /malo\.example/);
    assert.match(cuerpo, /https:\/\/palomawatona\.github\.io\/walvo-prototipo\/#\/admin\/verificaciones/);
  }
});

test('avisar: sin SITIO_URL válida el correo no lleva enlace', async () => {
  const env0 = { RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl' };
  for (const sitioUrl of [undefined, '', 'http://walvo.cl/', 'javascript:alert(1)', 'https://usuario:clave@walvo.cl/', 'no es una dirección']) {
    const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
    await avisarPostulacion(pedir({ id: PID, sitio: ORIGEN + '/walvo-prototipo/' }),
      { db, env: envDe({ ...env0, SITIO_URL: sitioUrl }), fetch: f });
    const c = f.enviados[0];
    assert.doesNotMatch(c.html, /<a /, String(sitioUrl));
    assert.match(c.text, /Revísala en el panel de administración de Walvo, en Verificaciones\./);
  }
});

test('urlConfigurada: acepta https y localhost, y quita búsqueda y ancla', () => {
  assert.equal(urlConfigurada('https://walvo.cl/app/?a=1#/x'), 'https://walvo.cl/app/');
  assert.equal(urlConfigurada(' http://localhost:8000/ '), 'http://localhost:8000/');
  for (const malo of ['http://walvo.cl/', 'ftp://walvo.cl/', 'javascript:alert(1)', 'https://a:b@walvo.cl/', '', null, 42]) {
    assert.equal(urlConfigurada(malo), null, String(malo));
  }
});

test('avisar: postulaciones viejas, revisadas o inexistentes no generan correo', async () => {
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl' });
  for (const p of [postulacion({ creado_en: new Date(Date.now() - 2 * 3600e3).toISOString() }), postulacion({ estado: 'aprobada' }), null]) {
    const f = resendFalso();
    const r = await leer(await avisarPostulacion(pedir({ id: PID }), { db: baseFalsa({ postulacion: p }), env, fetch: f }));
    assert.equal(r.enviado, false);
    assert.equal(f.enviados.length, 0);
  }
});

test('avisar: si Resend falla, se desmarca para poder reintentar', async () => {
  const db = baseFalsa({ postulacion: postulacion() });
  const env = envDe({ RESEND_API_KEY: 're_x', AVISO_CORREO: 'dueno@ejemplo.cl' });
  const r = await leer(await avisarPostulacion(pedir({ id: PID }), { db, env, fetch: resendFalso(false) }));
  assert.equal(r.enviado, false);
  assert.equal(db.t.postulaciones[0].aviso_enviado_en, null);
});

test('aprobar: exige sesión de administrador', async () => {
  const handler = servir(req => aprobarPostulacion(req, { db: baseFalsa({ postulacion: postulacion() }), env: envDe({}), fetch: resendFalso() }));
  assert.equal((await handler(pedir({ id: PID }))).status, 401);
  assert.equal((await handler(pedir({ id: PID }, { token: 'inventado' }))).status, 401);
  const r = await handler(pedir({ id: PID }, { token: 'token-cliente' }));
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /Solo un administrador/);
});

test('aprobar: correo nuevo crea la cuenta sin clave y devuelve el enlace para crearla si no hay correo configurado', async () => {
  const db = baseFalsa({ postulacion: postulacion() });
  const portal = ORIGEN + '/walvo-prototipo/';
  const r = await leer(await aprobarPostulacion(pedir({ id: PID, portal }, { token: 'token-admin' }), { db, env: envDe({}), fetch: resendFalso() }));
  assert.equal(r.status, 200);
  assert.equal(db.log.creadas.length, 1);
  assert.equal(db.log.creadas[0].email, 'ana@correo.cl');
  assert.equal(db.log.creadas[0].password, undefined);
  assert.equal(db.log.creadas[0].email_confirm, true);
  assert.deepEqual(db.log.rpc.at(-1), ['aprobar_postulacion', { p_id: PID, p_usuario: 'cuenta-nueva', p_admin: ADMIN }]);
  assert.deepEqual(db.log.enlaces[0], { type: 'recovery', email: 'ana@correo.cl', options: { redirectTo: portal } });
  assert.equal(r.cuentaNueva, true);
  assert.equal(r.correoEnviado, false);
  assert.match(r.enlace, /type=recovery/);
  assert.equal(r.portal, portal);
});

test('aprobar: con correo configurado se lo manda al prestador y no muestra el enlace', async () => {
  const db = baseFalsa({ postulacion: postulacion() }), f = resendFalso();
  const env = envDe({ RESEND_API_KEY: 're_x', CORREO_REMITENTE: 'Walvo <avisos@walvo.cl>', SITIO_URL: 'https://walvo.cl/' });
  const r = await leer(await aprobarPostulacion(pedir({ id: PID }, { token: 'token-admin', origen: null }), { db, env, fetch: f }));
  assert.equal(r.correoEnviado, true);
  assert.equal(r.enlace, null);
  assert.deepEqual(f.enviados[0].to, ['ana@correo.cl']);
  assert.equal(f.enviados[0].from, 'Walvo <avisos@walvo.cl>');
  assert.match(f.enviados[0].text, /type=recovery/);
  assert.match(f.enviados[0].text, /https:\/\/walvo\.cl\/ con «Entrar» y elige «Prestador de servicios»/);
});

test('aprobar: si la persona ya usaba Walvo con clave, no se crea cuenta ni enlace', async () => {
  const db = baseFalsa({ postulacion: postulacion({ correo: 'cliente@walvo.test' }), cuentas: [{ correo: 'cliente@walvo.test', id: CLIENTE, ya_entro: true }] });
  const r = await leer(await aprobarPostulacion(pedir({ id: PID }, { token: 'token-admin' }), { db, env: envDe({}), fetch: resendFalso() }));
  assert.equal(db.log.creadas.length, 0);
  assert.equal(db.log.enlaces.length, 0);
  assert.equal(db.log.rpc.at(-1)[1].p_usuario, CLIENTE);
  assert.deepEqual([r.cuentaNueva, r.yaTeniaClave, r.enlace], [false, true, null]);
});

test('aprobar: si la base rechaza, borra la cuenta recién creada y explica por qué', async () => {
  const db = baseFalsa({ postulacion: postulacion(), rpcFalla: 'Ya hay un prestador registrado con ese RUT' });
  const r = await leer(await servir(req => aprobarPostulacion(req, { db, env: envDe({}), fetch: resendFalso() }))(pedir({ id: PID }, { token: 'token-admin' })));
  assert.equal(r.status, 409);
  assert.match(r.error, /RUT/);
  assert.deepEqual(db.log.borradas, ['cuenta-nueva']);
});

test('aprobar: no se aprueba dos veces, y se puede pedir un enlace nuevo después', async () => {
  const db = baseFalsa({ postulacion: postulacion({ estado: 'aprobada' }), cuentas: [{ correo: 'ana@correo.cl', id: 'x', ya_entro: false }] });
  const handler = servir(req => aprobarPostulacion(req, { db, env: envDe({}), fetch: resendFalso() }));
  assert.equal((await handler(pedir({ id: PID }, { token: 'token-admin' }))).status, 409);
  const r = await leer(await handler(pedir({ id: PID, nuevoEnlace: true }, { token: 'token-admin' })));
  assert.equal(r.status, 200);
  assert.match(r.enlace, /type=recovery/);
  assert.equal(db.log.creadas.length, 0);
});

test('CORS: responde la consulta previa del navegador', async () => {
  const r = await servir(async () => new Response('no'))(new Request('https://x/f', { method: 'OPTIONS' }));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});
