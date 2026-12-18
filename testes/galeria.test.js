// Testes da foto ampliada da galeria (js/galeria.js) num navegador simulado (jsdom).
// Conferem que a legenda só troca junto com a foto, depois que a foto nova carregou.
// Rodar: cd testes && npm install && npm test

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { iniciarGaleria } from '../js/galeria.js?v=45';

const HTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const CSS_TEXTO = await readFile(new URL('../css/style.css', import.meta.url), 'utf8');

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
    cancelAnimationFrame: () => {},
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
  clicar(botao('corte-09'));
  await liberar('corte-09-900.webp');
  assert.deepEqual(tela(), { foto: 'img/corte-09-900.webp', legenda: botao('corte-09').dataset.legenda, escondida: false });

  $('foto-grande').close();
  clicar(botao('corte-06')); // degradê com franja, internet lenta
  await esperar();
  const meio = tela();
  assert.equal(meio.escondida, true, 'a foto da barba tem que sumir enquanto a nova carrega');
  assert.notEqual(meio.legenda, botao('corte-06').dataset.legenda, 'a legenda não pode trocar antes da foto');

  await liberar('corte-06-900.webp');
  assert.deepEqual(tela(), { foto: 'img/corte-06-900.webp', legenda: botao('corte-06').dataset.legenda, escondida: false });
});

test('passando rápido pelas setas, vale a última foto pedida', async () => {
  clicar(botao('corte-08'));
  await liberar('corte-08-900.webp');
  clicar($('foto-grande').querySelector('.seta-prox')); // corte-07
  clicar($('foto-grande').querySelector('.seta-prox')); // corte-09
  await liberar('corte-09-900.webp');
  await liberar('corte-07-900.webp'); // a do meio chega por último e não pode tomar a tela
  assert.deepEqual(tela(), { foto: 'img/corte-09-900.webp', legenda: botao('corte-09').dataset.legenda, escondida: false });
  assert.equal(document.querySelector('.foto-conta').textContent, '3 de 11');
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

test('a galeria conta 11 fotos, só da barbearia, e não repete as do antes e depois', () => {
  // na página Trabalhos a galeria já mostra as 11, sem o botão "Ver todas"
  assert.equal($('galeria-toda'), null);
  assert.ok(!$('galeria').classList.contains('recolhida'));
  const botoes = [...document.querySelectorAll('#galeria button[data-foto]')];
  const nomes = botoes.map((b) => b.dataset.foto);
  assert.equal(new Set(nomes).size, 11);
  assert.ok(!nomes.includes('corte-01') && !nomes.includes('corte-10'));
  // fotos feitas fora da barbearia do Tiago (outra sala, outro espelho): não entram
  for (const fora of ['corte-02', 'corte-04', 'corte-05']) assert.ok(!nomes.includes(fora), `${fora} não é da barbearia`);
  assert.deepEqual(botoes.map((b) => Number(b.dataset.indice)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'índices em ordem, sem pular');
  assert.doesNotMatch(document.querySelector('#trabalhos .cabeca-texto').textContent, /freestyle|infantil/i);
});

test('as 3 primeiras fotos da galeria são as de destaque (maiores na tela)', () => {
  const tamanhos = [...document.querySelectorAll('#galeria img')].map((i) => i.getAttribute('sizes'));
  assert.ok(tamanhos.slice(0, 3).every((t) => t.includes('33vw')), 'as 3 primeiras pedem a foto maior');
  assert.ok(tamanhos[0].endsWith('92vw'), 'no celular a primeira ocupa a largura toda');
  assert.ok(tamanhos.slice(3).every((t) => t.includes('25vw')), 'as outras seguem em 4 por fileira');
});

test('antes e depois: o que mudou vem numa ficha ao lado da foto, com ícone pequeno, sem números, e fecha com o botão', () => {
  const css = CSS_TEXTO;
  const esperado = {
    'antes-depois': [['Linha da testa', 'i-navalha'], ['Topo', 'i-pente'], ['Laterais', 'i-maquina'], ['Barba', 'i-barba']],
    'antes-depois-barba': [['Cabelo', 'i-tesoura'], ['Laterais', 'i-maquina'], ['Barba', 'i-barba'], ['Rosto', 'i-espelho']],
  };
  for (const [id, fichas] of Object.entries(esperado)) {
    const bloco = $(id);
    assert.equal(bloco.querySelector('.ad-num'), null, `${id}: sem os números 01 a 04`);
    const itens = [...bloco.querySelectorAll('.ad-detalhes > li')];
    assert.deepEqual(itens.map((li) => [li.querySelector('h3').textContent, li.querySelector('.ad-ic use').getAttribute('href').slice(1)]), fichas);
    for (const [, icone] of fichas) assert.ok(document.getElementById(icone), `${icone} existe no sprite`);
    assert.ok(itens.every((li) => li.querySelector('.ad-ic').getAttribute('aria-hidden') === 'true'), 'ícone é enfeite');
    const fecho = bloco.querySelector('.ad-fecho');
    assert.ok(fecho.querySelector('.ad-frase'), `${id}: frase no fecho`);
    assert.equal(fecho.querySelector('.botao'), null, `${id}: sem botão de reservar no meio dos trabalhos`);
  }
  // a ficha fica num bloco só, junto do fecho; sem caixas nem medalhões em volta do ícone
  for (const id of Object.keys(esperado)) assert.ok($(id).querySelector('.ad-ficha > .ad-detalhes + .ad-fecho'), `${id}: ficha e fecho juntos`);
  assert.doesNotMatch(css, /\.ad-detalhes li::after|\.ad-detalhes li:nth-child/, 'sem fios até a foto nem fichas espalhadas em volta dela');
  assert.doesNotMatch(css, /\.ad-num|\.ad-corpo/, 'sem sobras do desenho antigo');
});

test('sem JavaScript o HTML já mostra os dois pares (botões escondidos)', () => {
  const cru = new JSDOM(HTML).window.document;
  assert.equal(cru.querySelector('#antes-depois .ad-vistas').hidden, true);
  assert.equal(cru.querySelectorAll('#antes-depois .ad-par').length, 2);
});

// ---------- comparador do antes e depois (linha de arrastar) ----------
const palco = () => document.querySelector('#antes-depois .ad-palco');
const regua = () => palco().querySelector('.ad-regua');
const corte = () => palco().style.getPropertyValue('--corte');
function ponteiro(tipo, x, { tipoPonteiro = 'mouse', id = 1 } = {}) {
  const e = new window.MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: x, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: id });
  Object.defineProperty(e, 'pointerType', { value: tipoPonteiro });
  palco().dispatchEvent(e);
}
function medirPalco() { palco().getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 500 }); }

test('antes e depois: a linha começa no meio e é um controle de verdade para teclado e leitor de tela', () => {
  assert.ok($('antes-depois').classList.contains('com-comparador'));
  const r = regua();
  assert.equal(r.type, 'range');
  assert.equal(r.value, '50');
  assert.equal(corte(), '50%');
  assert.equal(r.getAttribute('aria-label'), 'Comparar antes e depois da prótese, de frente');
  assert.equal(r.getAttribute('aria-valuetext'), '50% antes, 50% depois');

  r.value = '20';
  r.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(corte(), '20%');
  assert.equal(r.getAttribute('aria-valuetext'), '20% antes, 80% depois');
  assert.ok($('antes-depois').classList.contains('tocado'), 'a dica "Arraste" some depois do primeiro uso');

  r.value = '0';
  r.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(r.getAttribute('aria-valuetext'), 'Só o depois');
  assert.ok(palco().classList.contains('so-depois'), 'o selo "Antes" some quando a foto de antes está toda escondida');

  clicar(document.querySelectorAll('#antes-depois .ad-vista')[1]);
  assert.equal(r.getAttribute('aria-label'), 'Comparar antes e depois da prótese, de lado');
  assert.equal(corte(), '0%', 'trocar a vista mantém a linha onde estava');
});

test('antes e depois: com o mouse a linha vai para onde clicou e acompanha o arrasto', () => {
  medirPalco();
  ponteiro('pointerdown', 200);
  assert.equal(corte(), '25%');
  ponteiro('pointermove', 400);
  assert.equal(corte(), '75%');
  ponteiro('pointermove', 900); // passou da foto: para na borda
  assert.equal(corte(), '100%');
  ponteiro('pointerup', 900);
  ponteiro('pointermove', 150); // soltou: mover o mouse não mexe mais
  assert.equal(corte(), '100%');
});

test('antes e depois: no celular, rolar a página por cima da foto não mexe na linha; um toque rápido mexe', () => {
  medirPalco();
  ponteiro('pointerdown', 200, { tipoPonteiro: 'touch' });
  assert.equal(corte(), '50%', 'só encostar o dedo não move a linha');
  ponteiro('pointercancel', 200, { tipoPonteiro: 'touch' }); // o navegador assumiu a rolagem
  assert.equal(corte(), '50%');

  ponteiro('pointerdown', 200, { tipoPonteiro: 'touch', id: 2 });
  ponteiro('pointerup', 200, { tipoPonteiro: 'touch', id: 2 });
  assert.equal(corte(), '25%', 'toque rápido leva a linha até o dedo');

  ponteiro('pointerdown', 200, { tipoPonteiro: 'touch', id: 3 });
  ponteiro('pointermove', 420, { tipoPonteiro: 'touch', id: 3 });
  assert.equal(corte(), '80%', 'arrastar de lado move a linha');
  ponteiro('pointerup', 420, { tipoPonteiro: 'touch', id: 3 });
});

// ---------- segundo antes e depois: cabelo e barba (uma vista só) ----------
test('cabelo e barba: um par só, fotos que existem, e comparador próprio sem botões de vista', async () => {
  const bloco = $('antes-depois-barba');
  const pares = bloco.querySelectorAll('.ad-par');
  assert.equal(pares.length, 1);
  assert.deepEqual([...pares[0].querySelectorAll('.ad-selo')].map((s) => s.textContent), ['Antes', 'Depois']);
  for (const img of pares[0].querySelectorAll('img')) {
    assert.ok(img.alt.length > 20, 'foto sem descrição');
    for (const arquivo of img.getAttribute('srcset').split(', ').map((x) => x.split(' ')[0])) {
      await access(new URL(`../${arquivo}`, import.meta.url));
    }
  }
  assert.ok(bloco.classList.contains('com-comparador'));
  assert.ok(!bloco.classList.contains('com-vistas'));
  assert.equal(bloco.querySelector('.ad-vista'), null);
  assert.equal(bloco.querySelectorAll('.ad-regua').length, 1);
  assert.equal(bloco.querySelector('.ad-regua').getAttribute('aria-label'), 'Comparar antes e depois do cabelo e da barba');
});

test('cada antes e depois mexe só na própria linha', () => {
  const barba = $('antes-depois-barba');
  const r = barba.querySelector('.ad-regua');
  r.value = '30';
  r.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(barba.querySelector('.ad-palco').style.getPropertyValue('--corte'), '30%');
  assert.ok(barba.classList.contains('tocado'));
  assert.equal(corte(), '50%', 'a linha da prótese não se mexe');
  assert.ok(!$('antes-depois').classList.contains('tocado'));
});
