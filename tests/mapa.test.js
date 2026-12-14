// Pruebas de la búsqueda de direcciones del mapa (js/mapa.js) con un Nominatim simulado: no sale a internet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Carga reglas.js y mapa.js en un contexto con reloj y fetch falsos. respuestas: función (params) => lista o error.
function cargar(respuestas) {
  let ahora = 1_000_000;
  const pedidos = [];
  const ctx = {
    console, URLSearchParams, Promise,
    Date: { now: () => ahora },
    setTimeout: (fn, ms) => { ahora += ms; fn(); },
    sessionStorage: { getItem: () => null, setItem() {} },
    fetch: async url => {
      const u = new URL(url);
      const params = Object.fromEntries(u.searchParams);
      pedidos.push({ ruta: u.pathname, params, en: ahora });
      const r = respuestas(params);
      if (r && r.status) return { ok: false, status: r.status, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => r };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  const js = f => fs.readFileSync(path.join(__dirname, '../js', f), 'utf8');
  vm.runInContext(`${js('reglas.js')}\n${js('mapa.js')}\nthis.MAPA = MAPA;`, ctx);
  return { MAPA: ctx.MAPA, pedidos };
}
const lugar = (lat, lon, address, extra = {}) => ({ lat: String(lat), lon: String(lon), address, display_name: Object.values(address).join(', '), ...extra });
const BRASIL_RANCAGUA = lugar(-34.1689, -70.7452, { road: 'Avenida Brasil', house_number: '1050', city: 'Rancagua' });

test('mapa: la dirección se limpia antes de buscar', () => {
  const { MAPA } = cargar(() => []);
  const casos = [
    ['Av. Brasil 1050, Rancagua', 'Rancagua', 'Avenida Brasil 1050'],
    ['Avenida Brasil 1050 Rancagua', 'Rancagua', 'Avenida Brasil 1050'],
    ['avda brasil 1050, rancagua, Chile', 'Rancagua', 'Avenida brasil 1050'],
    ['Pje. Los Aromos #345, depto 12', 'Machalí', 'Pasaje Los Aromos 345'],
    ['Av. Kennedy N° 5413 of. 301', 'Las Condes', 'Avenida Kennedy 5413'],
    ['Irarrázaval 2401, Ñuñoa', 'Ñuñoa', 'Irarrázaval 2401'],
    ['Calle Casa Blanca 123', 'Ñuñoa', 'Calle Casa Blanca 123'],      // "Casa" de la calle no es una casa
    ['Germán Riesco 230, Rengo', 'Rancagua', 'Germán Riesco 230, Rengo'],
  ];
  for (const [texto, comuna, esperado] of casos) assert.equal(MAPA.limpiarDireccion(texto, comuna), esperado, texto);
});

test('mapa: se prueban varias consultas, de la más precisa a la calle sin número', () => {
  const { MAPA } = cargar(() => []);
  const qs = MAPA.consultasPara('Av. Brasil 1050, Rancagua', 'Rancagua');
  assert.deepEqual([...qs].map(q => q.q || `calle:${q.street}|${q.city}`), [
    'calle:Avenida Brasil 1050|Rancagua', 'Avenida Brasil 1050, Rancagua, Chile', 'Avenida Brasil 1050, Chile', 'Avenida Brasil, Rancagua, Chile']);
  assert.equal(qs.at(-1).aproximado, '1');
  for (const q of qs) {
    assert.equal(q.countrycodes, 'cl');
    assert.match(q.viewbox, /^-70\.\d+,-34\.\d+,-70\.\d+,-34\.\d+$/, 'cerca de Rancagua primero');
  }
  // Si la persona escribió otra ciudad, se busca primero lo que escribió.
  assert.equal(MAPA.consultasPara('Germán Riesco 230, Rengo', 'Rancagua')[0].q, 'Germán Riesco 230, Rengo, Chile');
  // Sin comuna (punto de partida del prestador): sin cuadro ni búsqueda por calle y ciudad.
  const sin = MAPA.consultasPara('Rengo', '');
  assert.deepEqual([...sin].map(q => q.q), ['Rengo, Chile']);
  assert.equal(sin[0].viewbox, undefined);
  assert.equal(MAPA.consultasPara('  ', 'Rancagua').length, 0);
});

test('mapa: encuentra la dirección en la primera consulta que responde', async () => {
  const { MAPA, pedidos } = cargar(p => (p.street ? [] : p.q === 'Avenida Brasil 1050, Rancagua, Chile' ? [BRASIL_RANCAGUA] : []));
  const r = await MAPA.buscar('Av. Brasil 1050, Rancagua', 'Rancagua');
  assert.equal(r.lat, -34.1689);
  assert.equal(r.texto, 'Avenida Brasil 1050');
  assert.equal(r.enComuna, true);
  assert.equal(r.aproximado, false);
  assert.equal(pedidos.length, 2, 'se detiene al encontrar');
  assert.ok(pedidos[1].en - pedidos[0].en >= 1000, 'una consulta por segundo como máximo');
});

test('mapa: si el número no está en el mapa, marca la calle y avisa que es aproximado', async () => {
  const calle = lugar(-34.1695, -70.7460, { road: 'Avenida Brasil', city: 'Rancagua' });
  const { MAPA, pedidos } = cargar(p => (p.q === 'Avenida Brasil, Rancagua, Chile' ? [calle] : []));
  const r = await MAPA.buscar('Av. Brasil 1050', 'Rancagua');
  assert.equal(r.aproximado, true);
  assert.equal(r.texto, 'Avenida Brasil');
  assert.equal(pedidos.length, 4);
  for (let i = 1; i < pedidos.length; i++) assert.ok(pedidos[i].en - pedidos[i - 1].en >= 1000);
});

test('mapa: prefiere la comuna elegida y ofrece las demás coincidencias', async () => {
  const otra = lugar(-33.4489, -70.6693, { road: 'Avenida Brasil', house_number: '1050', city: 'Santiago' });
  const repetida = lugar(-34.16891, -70.74521, { road: 'Avenida Brasil', house_number: '1050', city: 'Rancagua' });
  const { MAPA } = cargar(() => [otra, BRASIL_RANCAGUA, repetida]);
  const r = await MAPA.buscar('Avenida Brasil 1050', 'Rancagua');
  assert.equal(r.lat, -34.1689, 'la de Rancagua primero');
  assert.equal(r.opciones.length, 2, 'sin repetir un punto casi igual');
  assert.equal(r.opciones[1].detalle, 'Santiago');
  assert.equal(r.opciones[1].enComuna, false);
});

test('mapa: descarta resultados fuera de Chile y sigue con la siguiente consulta si una falla', async () => {
  const fuera = lugar(-34.6037, -58.3816, { road: 'Avenida Brasil', city: 'Buenos Aires' });
  const { MAPA } = cargar(p => (p.street ? { status: 500 } : p.q.endsWith('Rancagua, Chile') ? [fuera] : [BRASIL_RANCAGUA]));
  const r = await MAPA.buscar('Avenida Brasil 1050', 'Rancagua');
  assert.equal(r.lat, -34.1689);
});

test('mapa: no insiste si el buscador avisa que hay demasiadas consultas', async () => {
  const { MAPA, pedidos } = cargar(() => ({ status: 429 }));
  await assert.rejects(MAPA.buscar('Avenida Brasil 1050', 'Rancagua'), e => e.limite === true);
  assert.equal(pedidos.length, 1);
});

test('mapa: sin resultados devuelve null; si todas las consultas fallan, avisa el error', async () => {
  assert.equal(await cargar(() => []).MAPA.buscar('Calle que no existe 1', 'Rancagua'), null);
  const { MAPA, pedidos } = cargar(() => ({ status: 500 }));
  await assert.rejects(MAPA.buscar('Avenida Brasil 1050', 'Rancagua'), /no respondió \(500\)/);
  assert.equal(pedidos.length, 4, 'probó todas antes de rendirse');
});

test('mapa: una búsqueda ya hecha no vuelve a consultar el servicio', async () => {
  const { MAPA, pedidos } = cargar(() => [BRASIL_RANCAGUA]);
  await MAPA.buscar('Avenida Brasil 1050', 'Rancagua');
  await MAPA.buscar('Avenida Brasil 1050', 'Rancagua');
  assert.equal(pedidos.length, 1);
});

test('mapa: si la calle no lleva "Pasaje" en el mapa, la busca sin el tipo de vía', async () => {
  const { MAPA } = cargar(() => []);
  assert.equal(MAPA.sinTipoDeVia('pasaje rio longavi 445'), 'rio longavi 445');
  assert.equal(MAPA.sinTipoDeVia('Calle Los Aromos 12'), 'Los Aromos 12');
  assert.equal(MAPA.sinTipoDeVia('Avenida Brasil 1050'), 'Avenida Brasil 1050', 'las avenidas suelen llevar "Avenida" en el nombre');
  assert.equal(MAPA.sinTipoDeVia('Calle 5 Norte 123'), 'Calle 5 Norte 123', 'calle con número en el nombre');
  assert.equal(MAPA.sinTipoDeVia('Pasajeros 12'), 'Pasajeros 12');
  const qs = [...MAPA.consultasPara('pasaje rio longavi 445, Rengo', 'Rancagua')].map(q => q.q);
  assert.ok(qs.includes('rio longavi 445, Rengo, Chile'));
  assert.equal(qs.at(-1), 'rio longavi, Rengo, Chile', 'la última opción es la calle sola, sin tipo de vía');
  // El mapa la tiene como "Río Longaví" con su número: la encuentra exacta, sin tildes ni "pasaje".
  const casa = lugar(-34.4061, -70.8612, { road: 'Río Longaví', house_number: '445', town: 'Rengo' });
  const buscador = cargar(p => (p.q === 'rio longavi 445, Rengo, Chile' ? [casa] : []));
  const r = await buscador.MAPA.buscar('pasaje rio longavi 445, Rengo', 'Rancagua');
  assert.equal(r.texto, 'Río Longaví 445');
  assert.equal(r.detalle, 'Rengo');
  assert.equal(r.aproximado, false);
  // Sin el número en el mapa, queda la calle, aproximada.
  const calle = lugar(-34.4063, -70.8610, { road: 'Río Longaví', town: 'Rengo' });
  const solo = cargar(p => (p.q === 'rio longavi, Rengo, Chile' ? [calle] : []));
  const r2 = await solo.MAPA.buscar('pasaje rio longavi 445, Rengo', 'Rancagua');
  assert.equal(r2.aproximado, true);
  assert.equal(solo.pedidos.length, 5);
});
