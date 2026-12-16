// Testes da foto ampliada da galeria (js/galeria.js) num navegador simulado (jsdom).
// Conferem que a legenda só troca junto com a foto, depois que a foto nova carregou.
// Rodar: cd testes && npm install && npm test

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { iniciarGaleria } from '../js/galeria.js?v=43';

const HTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');

let carregando; // fotos pedidas e ainda não carregadas: src -> liberar()

function abrirPagina() {
  const dom = new JSDOM(HTML, { url: 'https://rodriguesthebarber.com.br/', pretendToBeVisual: true });
  const w = dom.window;
  w.HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  w.HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  // imita a rede: a foto só "carrega" quando o teste libera
  function FotoLenta() {
    const el = w.document.createElement('img');
    el.decode = () => new Promise((r) => { carregando.set(el.src.replace(/^.*\/img\//, ''), r); });
    return el;
  }
  w.HTMLImageElement.prototype.decode = () => Promise.resolve();
  Object.assign(globalThis, {
    window: w, document: w.document, Image: FotoLenta,
    matchMedia: () => ({ matches: false }), // sem animação: o caso em que a legenda trocava antes
    requestAnimationFrame: (f) => f(),
  });
  iniciarGaleria();
  return w.document;
}

const $ = (id) => document.getElementById(id);
const clicar = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const botao = (nome) => document.querySelector(`#galeria button[data-foto="${nome}"]`);
const tela = () => ({
  foto: $('foto-grande').querySelector('img').getAttribute('src'),
  legenda: $('foto-legenda').textContent,
  escondida: $('foto-grande').querySelector('img').classList.contains('trocando'),
});
const esperar = () => new Promise((r) => setTimeout(r, 0));
async function liberar(arquivo) { carregando.get(arquivo)(); await esperar(); await esperar(); }

beforeEach(() => { carregando = new Map(); abrirPagina(); });

test('cada foto da galeria tem legenda, texto alternativo e rótulo iguais', () => {
  for (const b of document.querySelectorAll('#galeria button[data-foto]')) {
    const legenda = b.dataset.legenda;
    assert.ok(legenda && legenda.length > 5, `${b.dataset.foto} sem legenda`);
    assert.equal(b.querySelector('img').alt, legenda, `${b.dataset.foto}: alt diferente da legenda`);
    assert.equal(b.getAttribute('aria-label'), `Ampliar foto: ${legenda}`);
    assert.match(b.querySelector('img').src, new RegExp(`img/${b.dataset.foto}-480\\.webp$`));
  }
});

test('a foto antiga não aparece com a legenda nova enquanto a nova carrega', async () => {
  clicar(botao('corte-04'));
  await liberar('corte-04-900.webp');
  assert.deepEqual(tela(), { foto: 'img/corte-04-900.webp', legenda: botao('corte-04').dataset.legenda, escondida: false });

  $('foto-grande').close();
  clicar(botao('corte-05')); // corte infantil, internet lenta
  await esperar();
  const meio = tela();
  assert.equal(meio.escondida, true, 'a foto do senhor tem que sumir enquanto a nova carrega');
  assert.notEqual(meio.legenda, botao('corte-05').dataset.legenda, 'a legenda não pode trocar antes da foto');

  await liberar('corte-05-900.webp');
  assert.deepEqual(tela(), { foto: 'img/corte-05-900.webp', legenda: botao('corte-05').dataset.legenda, escondida: false });
});

test('passando rápido pelas setas, vale a última foto pedida', async () => {
  clicar(botao('corte-08'));
  await liberar('corte-08-900.webp');
  clicar($('foto-grande').querySelector('.seta-prox')); // corte-02
  clicar($('foto-grande').querySelector('.seta-prox')); // corte-05
  await liberar('corte-05-900.webp');
  await liberar('corte-02-900.webp'); // a do meio chega por último e não pode tomar a tela
  assert.deepEqual(tela(), { foto: 'img/corte-05-900.webp', legenda: botao('corte-05').dataset.legenda, escondida: false });
  assert.equal(document.querySelector('.foto-conta').textContent, '3 de 10');
});

test('antes e depois: dois pares, cada um com a foto de antes e a de depois', async () => {
  const pares = [...document.querySelectorAll('#antes-depois .ad-par')];
  assert.equal(pares.length, 2);
  for (const par of pares) {
    const fotos = [...par.querySelectorAll('.ad-foto')];
    assert.deepEqual(fotos.map((f) => f.querySelector('.ad-selo').textContent), ['Antes', 'Depois']);
    for (const img of par.querySelectorAll('img')) {
      assert.ok(img.alt.length > 20, 'foto sem descrição');
      for (const arquivo of img.getAttribute('srcset').split(', ').map((x) => x.split(' ')[0])) {
        await access(new URL(`../${arquivo}`, import.meta.url)); // a imagem existe no projeto
      }
    }
  }
});

test('antes e depois: "De lado" troca o par de fotos e marca o botão', () => {
  const bloco = $('antes-depois');
  const [frente, lado] = bloco.querySelectorAll('.ad-vista');
  assert.equal(bloco.querySelector('.ad-vistas').hidden, false);
  assert.ok(bloco.classList.contains('com-vistas'));
  assert.ok($('ad-frente').classList.contains('ativa'));
  assert.ok(!$('ad-lado').classList.contains('ativa'));

  clicar(lado);
  assert.ok($('ad-lado').classList.contains('ativa'));
  assert.ok(!$('ad-frente').classList.contains('ativa'));
  assert.equal(lado.getAttribute('aria-pressed'), 'true');
  assert.equal(frente.getAttribute('aria-pressed'), 'false');
});

test('a galeria conta 10 fotos e não repete as do antes e depois', () => {
  assert.equal($('galeria-toda').textContent, 'Ver todas as 10 fotos');
  const nomes = [...document.querySelectorAll('#galeria button[data-foto]')].map((b) => b.dataset.foto);
  assert.equal(new Set(nomes).size, 10);
  assert.ok(!nomes.includes('corte-01') && !nomes.includes('corte-10'));
});

test('sem JavaScript o HTML já mostra os dois pares (botões escondidos)', () => {
  const cru = new JSDOM(HTML).window.document;
  assert.equal(cru.querySelector('#antes-depois .ad-vistas').hidden, true);
  assert.equal(cru.querySelectorAll('#antes-depois .ad-par').length, 2);
});
