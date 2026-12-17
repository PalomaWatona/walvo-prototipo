// Pruebas de las fotos de las reseñas (js/fotos-resena.js) y de que sus límites calcen con la base.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const raiz = path.join(__dirname, '..');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(`${fs.readFileSync(path.join(raiz, 'js/fotos-resena.js'), 'utf8')}\nthis.FOTOS_RESENA = FOTOS_RESENA;`, ctx);
const F = ctx.FOTOS_RESENA;
const foto = (name, type = 'image/jpeg', size = 2_000_000) => ({ name, type, size });

test('fotos de reseña: hasta 4, solo imágenes y de un peso razonable', () => {
  assert.equal(F.revisar([]), null);
  assert.equal(F.revisar(null), null);
  assert.equal(F.revisar([foto('a.jpg'), foto('b.png', 'image/png'), foto('c.heic', 'image/heic'), foto('d.webp', 'image/webp')]), null);
  assert.match(F.revisar([1, 2, 3, 4, 5].map(n => foto(`${n}.jpg`))), /hasta 4 fotos/);
  assert.match(F.revisar([foto('contrato.pdf', 'application/pdf')]), /no es una foto/);
  assert.match(F.revisar([foto('sin-tipo', '')]), /no es una foto/);
  assert.match(F.revisar([foto('enorme.jpg', 'image/jpeg', 30 * 1024 * 1024)]), /muy pesada/);
});

test('fotos de reseña: se achican al lado mayor sin agrandar las chicas', () => {
  const m = (a, b, l) => JSON.parse(JSON.stringify(F.medidas(a, b, l)));
  assert.deepEqual(m(4000, 3000), { ancho: 1600, alto: 1200 });
  assert.deepEqual(m(3000, 4000), { ancho: 1200, alto: 1600 });
  assert.deepEqual(m(800, 600), { ancho: 800, alto: 600 });
  assert.deepEqual(m(4000, 3000, 800), { ancho: 800, alto: 600 });
  assert.deepEqual(m(10000, 1), { ancho: 1600, alto: 1 });
});

test('fotos de reseña: los límites de la app calzan con la migración', () => {
  const sql = fs.readFileSync(path.join(raiz, 'supabase/migrations/20261217013700_fotos_en_resenas.sql'), 'utf8');
  assert.match(sql, new RegExp(`cardinality\\(fotos\\) <= ${F.MAX}\\)`), 'check de resenas.fotos');
  assert.match(sql, new RegExp(`values \\('resenas', 'resenas', false, ${F.MAX_BYTES}, array\\['${F.TIPO}'\\]\\)`), 'bucket privado, peso y tipo');
  assert.equal(F.TIPO, 'image/jpeg');
  // La ruta que arma la app (<solicitud>/<uuid>.jpg) es la que acepta la política del bucket.
  const datos = fs.readFileSync(path.join(raiz, 'js/datos.js'), 'utf8');
  assert.match(datos, /`\$\{r\.id\}\/\$\{crypto\.randomUUID\(\)\}\.jpg`/);
  const politica = sql.match(/name ~ '(\^\[0-9a-f-\]\{36\}\/[^']+)'/)[1];
  assert.match('7b9a2c3e-1111-4222-8333-944455556666/0f1e2d3c-4b5a-4697-8a9b-0c1d2e3f4a5b.jpg', new RegExp(politica));
  assert.doesNotMatch('7b9a2c3e-1111-4222-8333-944455556666/casa.jpg', new RegExp(politica));
});

test('fotos de reseña: index.html carga el archivo antes de la capa de datos y de la app', () => {
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const i = s => html.indexOf(s);
  assert.ok(i('js/fotos-resena.js') > 0, 'index.html carga js/fotos-resena.js');
  assert.ok(i('js/fotos-resena.js') < i('js/datos.js') && i('js/datos.js') < i('js/app.js'));
});
