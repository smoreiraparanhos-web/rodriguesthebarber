// Testes das páginas do site (início, Serviços, Trabalhos, Sobre e Contato) e do menu do celular.
// Conferem que as partes comuns (topo, menu, rodapé, ícones, versões ?v=) estão iguais em todas,
// que cada página tem o próprio título, descrição e endereço para o Google, que os links levam a
// páginas e trechos que existem, e que o menu do celular abre, fecha e guia o teclado.
// Rodar: cd testes && npm install && npm test

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { PAGINAS, PARTES, parte, montar } from '../tools/paginas.mjs';

const raiz = new URL('../', import.meta.url);
const ler = (arquivo) => readFile(new URL(arquivo, raiz), 'utf8');
const existe = (arquivo) => access(new URL(arquivo, raiz)).then(() => true, () => false);
const SITE = 'https://rodriguesthebarber.com.br/';

const TODAS = ['index.html', ...PAGINAS];
const html = Object.fromEntries(await Promise.all(TODAS.map(async (a) => [a, await ler(a)])));
const doc = Object.fromEntries(TODAS.map((a) => [a, new JSDOM(html[a]).window.document]));
// endereço limpo de cada página (o Cloudflare serve /servicos a partir de servicos.html)
const limpo = (arquivo) => (arquivo === 'index.html' ? '' : arquivo.replace(/\.html$/, ''));

test('as partes comuns de todas as páginas estão iguais às do index.html', () => {
  for (const arquivo of PAGINAS) {
    for (const nome of PARTES) assert.ok(parte(html[arquivo], nome), `${arquivo} sem comum:${nome}`);
    assert.equal(montar(html['index.html'], html[arquivo]), html[arquivo], `${arquivo}: rode node tools/paginas.mjs`);
  }
});

test('cada página tem título, descrição, endereço e um h1 só seus', () => {
  const vistos = { title: new Set(), description: new Set() };
  for (const arquivo of TODAS) {
    const d = doc[arquivo];
    const titulo = d.title.trim();
    const descricao = d.querySelector('meta[name="description"]').content.trim();
    assert.ok(titulo && !vistos.title.has(titulo), `${arquivo}: título vazio ou repetido`);
    assert.ok(descricao.length > 60 && !vistos.description.has(descricao), `${arquivo}: descrição curta ou repetida`);
    vistos.title.add(titulo);
    vistos.description.add(descricao);
    assert.equal(d.querySelector('link[rel="canonical"]').href, SITE + limpo(arquivo), `${arquivo}: canonical`);
    assert.equal(d.querySelector('meta[property="og:url"]')?.content, SITE + limpo(arquivo), `${arquivo}: og:url`);
    assert.equal(d.querySelectorAll('h1').length, 1, `${arquivo}: um h1`);
    assert.equal(d.querySelectorAll('main#conteudo').length, 1, `${arquivo}: conteúdo principal`);
  }
});

test('o sitemap lista todas as páginas pelo endereço limpo', async () => {
  const mapa = await ler('sitemap.xml');
  for (const arquivo of [...TODAS, 'agendar.html']) assert.match(mapa, new RegExp(`<loc>${SITE}${limpo(arquivo)}</loc>`), arquivo);
});

test('o menu e o rodapé marcam só a página atual', () => {
  for (const arquivo of TODAS) {
    const d = doc[arquivo];
    const pagina = d.body.dataset.pagina;
    const atuais = [...d.querySelectorAll('a[aria-current="page"]')];
    assert.ok(atuais.length >= 1, `${arquivo}: nenhum link marcado`);
    for (const a of atuais) assert.equal(a.dataset.pagina, pagina, `${arquivo}: marcou ${a.dataset.pagina}`);
    // todas as páginas no menu, na mesma ordem
    assert.deepEqual([...d.querySelectorAll('#menu .menu-lista a')].map((a) => a.getAttribute('href')), ['./', 'servicos', 'trabalhos', 'sobre', 'contato']);
  }
});

test('os links internos levam a páginas e trechos que existem', async () => {
  for (const arquivo of TODAS) {
    for (const a of doc[arquivo].querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (/^(https?:|mailto:|tel:)/.test(href)) continue;
      const [caminho, ancora] = href.split('#');
      const nome = caminho.split('?')[0];
      const destino = nome === '' ? arquivo : nome === './' ? 'index.html' : nome.endsWith('.html') ? nome : `${nome}.html`;
      assert.ok(await existe(destino), `${arquivo}: ${href} leva a uma página que não existe`);
      if (ancora && destino in doc) assert.ok(doc[destino].getElementById(ancora), `${arquivo}: ${href} sem o trecho #${ancora}`);
    }
    // ícones: todo <use> tem o seu desenho na página
    for (const u of doc[arquivo].querySelectorAll('use')) assert.ok(doc[arquivo].getElementById(u.getAttribute('href').slice(1)), `${arquivo}: falta ${u.getAttribute('href')}`);
  }
});

test('a segurança é a mesma em todas: sem estilo nem script escrito na página', () => {
  const politica = (d) => d.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  for (const arquivo of TODAS) {
    assert.equal(doc[arquivo].querySelectorAll('[style]').length, 0, `${arquivo}: atributo style`);
    assert.equal(politica(doc[arquivo]), politica(doc['index.html']), `${arquivo}: CSP diferente`);
  }
});

// ---- menu do celular ----

async function abrirMenu(arquivo = 'servicos.html', { estreito = true } = {}) {
  const dom = new JSDOM(html[arquivo], { url: SITE + limpo(arquivo), pretendToBeVisual: true });
  const w = dom.window;
  const ouvintes = [];
  w.matchMedia = () => ({ matches: estreito, addEventListener: (_, f) => ouvintes.push(f) });
  Object.assign(globalThis, { window: w, document: w.document, matchMedia: w.matchMedia, addEventListener: w.addEventListener.bind(w) });
  const { iniciarMenu } = await import(`../js/menu.js?teste=${Math.random()}`);
  iniciarMenu();
  return { w, d: w.document, virarComputador: () => ouvintes.forEach((f) => f({ matches: false })) };
}

test('menu do celular: o botão aparece, abre e fecha com o rótulo certo', async () => {
  const { w, d } = await abrirMenu();
  const botao = d.querySelector('.menu-abrir');
  assert.equal(botao.hidden, false, 'sem JavaScript o botão fica escondido; com ele, aparece');
  assert.equal(botao.getAttribute('aria-controls'), 'menu');
  botao.click();
  assert.ok(d.documentElement.classList.contains('menu-aberto'));
  assert.equal(botao.getAttribute('aria-expanded'), 'true');
  assert.equal(botao.querySelector('.menu-rotulo').textContent, 'Fechar');
  assert.equal(d.activeElement, d.querySelector('#menu a[aria-current="page"]'), 'o foco vai para a página atual');
  assert.ok(d.querySelector('main').inert, 'o resto da página sai do alcance');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  w.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.ok(!d.documentElement.classList.contains('menu-aberto'), 'Esc fecha');
  assert.equal(botao.getAttribute('aria-expanded'), 'false');
  assert.equal(botao.querySelector('.menu-rotulo').textContent, 'Menu');
  assert.equal(d.activeElement, botao, 'o foco volta ao botão');
  assert.ok(!d.querySelector('main').inert);
});

test('menu do celular: tocar num link ou virar computador fecha', async () => {
  const { d, virarComputador } = await abrirMenu('contato.html');
  const botao = d.querySelector('.menu-abrir');
  botao.click();
  const link = d.querySelector('#menu a[href="servicos"]');
  link.addEventListener('click', (e) => e.preventDefault()); // o jsdom não troca de página
  link.click();
  assert.ok(!d.documentElement.classList.contains('menu-aberto'));
  botao.click();
  virarComputador();
  assert.ok(!d.documentElement.classList.contains('menu-aberto'));
});

test('menu: os links das páginas e o agendamento aparecem no menu, com descrição', () => {
  const d = doc['index.html'];
  const itens = [...d.querySelectorAll('#menu .menu-lista a')];
  for (const a of itens.slice(1)) assert.ok(a.querySelector('.menu-desc')?.textContent.trim(), `${a.getAttribute('href')} sem descrição`);
  assert.equal(d.querySelector('#menu .menu-extra a.botao').getAttribute('href'), 'agendar');
  mock.restoreAll();
});

test('página inicial: mostra o trabalho da casa e deixa a tabela e a agenda nas páginas delas', () => {
  const d = doc['index.html'];
  // o que o cliente quer ver de cara: fotos, antes e depois, vídeos, avaliações e onde fica
  for (const seletor of ['#galeria', '#protese-titulo', '#barba-titulo', '.rolos video', '#avaliacoes', '#sobre .passos', '#endereco', '.aviso-casa']) {
    assert.ok(d.querySelector(seletor), `falta ${seletor} na página inicial`);
  }
  // a tabela de preços e a agenda ficam fora, com um link para cada página
  assert.equal(d.querySelector('.tabela, #precos, .agendar, #agenda'), null);
  assert.ok(!d.querySelector('.portal, .portas'));
  assert.ok(d.querySelector('header a[href="servicos"]'));
  assert.ok(d.querySelector('main a[href="agendar"]'));
  // títulos em ordem: um h1 e nenhum salto de nível
  const niveis = [...d.querySelectorAll('main :is(h1, h2, h3, h4)')].map((h) => Number(h.tagName[1]));
  assert.equal(niveis.filter((n) => n === 1).length, 1);
  niveis.reduce((antes, n) => { assert.ok(n <= antes + 1, `título pula de h${antes} para h${n}`); return n; });
  // os ids não se repetem
  const ids = [...d.querySelectorAll('[id]')].map((e) => e.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
