// El link principal (index.html) y el acceso de prestadores (prestadores.html) son la misma app:
// tienen que cargar los mismos archivos, en el mismo orden. Si agregas un <script> a una, agrégalo a la otra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const scripts = html => [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);
const sinScripts = html => html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<title>.*<\/title>/, '').replace(/<meta name="(description|robots)"[^>]*>/g, '').replace(/\s+/g, ' ');

test('las dos páginas cargan los mismos archivos', () => {
  assert.deepEqual(scripts(leer('prestadores.html')), scripts(leer('index.html')));
});

test('las dos páginas tienen la misma estructura', () => {
  assert.equal(sinScripts(leer('prestadores.html')), sinScripts(leer('index.html')));
});

test('solo prestadores.html abre el acceso de prestadores', () => {
  assert.match(leer('prestadores.html'), /window\.WALVO_PORTAL = 'prestador'/);
  assert.doesNotMatch(leer('index.html'), /WALVO_PORTAL/);
  assert.match(leer('prestadores.html'), /<meta name="robots" content="noindex">/);
});
