// Testes dos vídeos da casa (js/videos.js) num navegador simulado (jsdom).
// Conferem: os arquivos existem e são leves, a página libera vídeo do próprio site na CSP,
// e o botão de tocar e pausar faz o que diz, sem tocar sozinho para quem pede menos movimento.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { iniciarVideos } from '../js/videos.js?v=1';

const raiz = new URL('../', import.meta.url);
const HTML = await readFile(new URL('index.html', raiz), 'utf8');
const HEADERS = await readFile(new URL('_headers', raiz), 'utf8');

// abre a página com play/pause de mentira (o jsdom não toca vídeo) e um "olho" controlável
function abrirPagina({ menosMovimento = false } = {}) {
  const dom = new JSDOM(HTML, { url: 'https://rodriguesthebarber.com.br/', pretendToBeVisual: true });
  const w = dom.window;
  const tocados = [];
  w.HTMLMediaElement.prototype.play = function () {
    tocados.push(this);
    Object.defineProperty(this, 'paused', { value: false, configurable: true });
    this.dispatchEvent(new w.Event('play'));
    return Promise.resolve();
  };
  w.HTMLMediaElement.prototype.pause = function () {
    Object.defineProperty(this, 'paused', { value: true, configurable: true });
    this.dispatchEvent(new w.Event('pause'));
  };
  let avisar = null;
  w.IntersectionObserver = class { constructor(fn) { avisar = fn; } observe() {} };
  w.matchMedia = (q) => ({ matches: menosMovimento && q.includes('reduce') });
  Object.assign(globalThis, {
    window: w, document: w.document, matchMedia: w.matchMedia,
    IntersectionObserver: w.IntersectionObserver,
    requestAnimationFrame: () => 0, cancelAnimationFrame: () => {},
  });
  const entrar = (video, dentro = true) => avisar([{ target: video, isIntersecting: dentro }]);
  return { doc: w.document, w, tocados, entrar };
}

test('o vídeo e o pôster existem, são leves e a CSP libera vídeo do próprio site', async () => {
  const dom = new JSDOM(HTML);
  const videos = [...dom.window.document.querySelectorAll('.rolo video')];
  assert.equal(videos.length, 2, 'os clientes e o corte de perto (o da casa tinha efeitos quebrados e marca d’água)');
  assert.doesNotMatch(HTML, /conheca-a-casa\.mp4/);
  for (const v of videos) {
    const arquivo = await stat(new URL(v.getAttribute('src'), raiz));
    assert.ok(arquivo.size < 4 * 1024 * 1024, `${v.getAttribute('src')} passa de 4 MB`);
    await stat(new URL(v.getAttribute('poster'), raiz));
    assert.ok(v.hasAttribute('muted') && v.hasAttribute('playsinline'), 'precisa de muted e playsinline para tocar no celular');
    assert.equal(v.getAttribute('preload'), 'none', 'não baixa o vídeo antes da hora');
    assert.ok(v.hasAttribute('controls'), 'sem JavaScript, o cliente ainda consegue tocar');
  }
  assert.match(HTML, /media-src 'self'/);
  assert.match(HEADERS, /media-src 'self'/);
});

test('com JavaScript: o botão da casa substitui os controles e o vídeo toca ao aparecer na tela', () => {
  const { doc, tocados, entrar } = abrirPagina();
  iniciarVideos();
  const [rolo] = doc.querySelectorAll('.rolo');
  const video = rolo.querySelector('video');
  const botao = rolo.querySelector('.rolo-botao');
  assert.equal(video.hasAttribute('controls'), false);
  assert.equal(botao.hidden, false);
  assert.equal(tocados.length, 0, 'nada toca antes de aparecer');

  entrar(video);
  assert.deepEqual(tocados, [video]);
  assert.ok(rolo.classList.contains('tocando'));
  assert.equal(botao.getAttribute('aria-label'), 'Pausar: Quem senta na cadeira');

  entrar(video, false);
  assert.equal(video.paused, true, 'para quando sai da tela');
  assert.equal(botao.getAttribute('aria-label'), 'Assistir: Quem senta na cadeira');
});

test('se o cliente pausou, o vídeo não volta a tocar sozinho ao rolar', () => {
  const { doc, tocados, entrar, w } = abrirPagina();
  iniciarVideos();
  const rolo = doc.querySelector('.rolo');
  const video = rolo.querySelector('video');
  entrar(video);
  rolo.querySelector('.rolo-botao').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(video.paused, true);
  entrar(video, false);
  entrar(video);
  assert.equal(tocados.length, 1, 'continua pausado');
  video.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(video.paused, false, 'um toque no vídeo volta a tocar');
});

test('quem pede menos movimento: nada toca sozinho, só no toque', () => {
  const { doc, tocados, w } = abrirPagina({ menosMovimento: true });
  iniciarVideos();
  const rolo = doc.querySelector('.rolo');
  assert.equal(tocados.length, 0);
  rolo.querySelector('.rolo-botao').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(tocados.length, 1);
});

test('alto-falante: começa mudo, um toque liga o som e cala os outros; saiu da tela, fica mudo de novo', () => {
  const { doc, tocados, entrar, w } = abrirPagina();
  iniciarVideos();
  const [clientes, corte] = [...doc.querySelectorAll('.rolo')];
  assert.equal(clientes.querySelector('.rolo-som'), null, 'o vídeo dos clientes não tem som');
  const som = corte.querySelector('.rolo-som');
  const video = corte.querySelector('video');
  assert.equal(som.hidden, false);
  assert.equal(video.muted, true);
  assert.equal(som.getAttribute('aria-pressed'), 'false');
  assert.equal(som.getAttribute('aria-label'), 'Ligar o som: O corte de perto');

  som.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  assert.equal(video.muted, false);
  assert.ok(tocados.includes(video), 'ligar o som também toca o vídeo');
  assert.equal(som.getAttribute('aria-pressed'), 'true');
  assert.equal(som.getAttribute('aria-label'), 'Desligar o som: O corte de perto');
  assert.equal(som.querySelector('use').getAttribute('href'), '#i-som');

  entrar(video, false);
  assert.equal(video.muted, true, 'longe da tela, o som não fica ligado escondido');
  assert.equal(som.getAttribute('aria-pressed'), 'false');
});
