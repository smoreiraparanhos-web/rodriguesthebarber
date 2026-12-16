// Service worker do painel: mostra o aviso que a função avisar-tiago manda, e o toque só leva
// para dentro do painel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const CODIGO = await readFile(new URL('../painel/sw.js', import.meta.url), 'utf8');

function carregar() {
  const ouvintes = {};
  const mostradas = [];
  const abertas = [];
  const self = {
    location: new URL('https://rodriguesthebarber.com.br/painel/sw.js?v=49'),
    addEventListener: (tipo, f) => { ouvintes[tipo] = f; },
    skipWaiting: () => {},
    registration: { showNotification: async (titulo, opcoes) => { mostradas.push({ titulo, ...opcoes }); } },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async (url) => { abertas.push(url); } },
  };
  vm.runInNewContext(CODIGO, { self, URL });
  const disparar = async (tipo, evento) => {
    let promessa;
    ouvintes[tipo]({ ...evento, waitUntil: (p) => { promessa = p; } });
    await promessa;
  };
  return { disparar, mostradas, abertas };
}

test('mostra título, texto e o dia da reserva', async () => {
  const sw = carregar();
  const dados = { titulo: 'Reserva nova: amanhã às 14h', texto: 'João · Corte do jaca', url: '/painel/?dia=2026-12-16', tag: 'reserva-12' };
  await sw.disparar('push', { data: { json: () => dados } });
  assert.equal(sw.mostradas.length, 1);
  assert.equal(sw.mostradas[0].titulo, 'Reserva nova: amanhã às 14h');
  assert.equal(sw.mostradas[0].body, 'João · Corte do jaca');
  assert.equal(sw.mostradas[0].tag, 'reserva-12');
  await sw.disparar('notificationclick', { notification: { close() {}, data: sw.mostradas[0].data } });
  assert.deepEqual(sw.abertas, ['https://rodriguesthebarber.com.br/painel/?dia=2026-12-16']);
});

test('aviso sem dados ou com endereço de fora abre só o painel', async () => {
  const sw = carregar();
  await sw.disparar('push', { data: { json: () => ({ url: 'https://golpe.exemplo/' }) } });
  assert.equal(sw.mostradas[0].titulo, 'Reserva nova');
  await sw.disparar('notificationclick', { notification: { close() {}, data: sw.mostradas[0].data } });
  assert.deepEqual(sw.abertas, ['https://rodriguesthebarber.com.br/painel/']);
  await sw.disparar('push', { data: { json: () => { throw new Error('não é JSON'); } } });
  assert.equal(sw.mostradas[1].titulo, 'Reserva nova');
});

test('painel instalável: manifesto válido e CSP libera manifesto e service worker do próprio site', async () => {
  const manifesto = JSON.parse(await readFile(new URL('../painel/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(manifesto.scope, '/painel/');
  assert.equal(manifesto.display, 'standalone');
  const pagina = await readFile(new URL('../painel/index.html', import.meta.url), 'utf8');
  assert.match(pagina, /manifest-src 'self'/);
  assert.match(pagina, /worker-src 'self'/);
});
