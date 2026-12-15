// Página de erro (404.html): o Cloudflare a mostra em qualquer endereço que não existe,
// inclusive em caminhos fundos como /fotos/x. Por isso nenhum endereço dela pode ser relativo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';

const PAGINA = await readFile(new URL('../404.html', import.meta.url), 'utf8');
const WRANGLER = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

test('404.html: endereços absolutos, sem script, fora do Google e com o caminho para agendar', () => {
  const doc = new JSDOM(PAGINA).window.document;
  assert.equal(doc.querySelectorAll('script').length, 0);
  assert.equal(doc.querySelector('meta[name="robots"]').content, 'noindex');
  for (const el of doc.querySelectorAll('[href], [src]')) {
    const endereco = el.getAttribute('href') ?? el.getAttribute('src');
    assert.match(endereco, /^(\/|#|https:\/\/)/, endereco);
  }
  for (const u of doc.querySelectorAll('use')) assert.ok(doc.getElementById(u.getAttribute('href').slice(1)), u.getAttribute('href'));
  assert.ok(doc.querySelector('a[href="/agendar"]'));
});

test('o Cloudflare está configurado para mostrar a 404.html', () => {
  assert.match(WRANGLER, /"not_found_handling":\s*"404-page"/);
});
