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
