// Testes da página só de agendamento (agendar.html, js/agendar.js) num navegador simulado (jsdom).
// Conferem que ela monta a agenda a partir da tabela da página Serviços (servicos.html), sem repetir
// serviços nem preços, e que, se essa página não chegar, fica o botão do WhatsApp.
// Rodar: cd testes && npm install && npm test

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { SUPABASE } from '../js/config.js?v=50';

const ler = (arquivo) => readFile(new URL(`../${arquivo}`, import.meta.url), 'utf8');
const PAGINA = await ler('agendar.html');
const SITE = await ler('servicos.html'); // de onde a agenda tira serviços e preços
const INICIO = await ler('index.html');
const AGENDAR_JS = await ler('js/agendar.js');
const AGORA = Date.parse('2026-12-14T13:00:00Z'); // segunda, 10h em Brasília
const ENDERECO = 'https://rodriguesthebarber.com.br/agendar';

let buscas; // endereços que a página pediu
let responderSite; // () => { status, texto } | Error
let carregamento = 0;

async function abrirPagina({ esperar = true, busca = '', antes = () => {} } = {}) {
  const dom = new JSDOM(PAGINA, { url: ENDERECO + busca, pretendToBeVisual: true });
  const w = dom.window;
  antes(w);
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: true });
  Object.assign(globalThis, {
    window: w, document: w.document, localStorage: w.localStorage, location: w.location,
    DOMParser: w.DOMParser, innerHeight: 800, matchMedia: w.matchMedia,
  });
  // cada teste carrega o módulo de novo, como um visitante novo abrindo a página
  const { pronta } = await import(`../js/agendar.js?teste=${++carregamento}`);
  if (esperar) await pronta;
  else {
    // sem esperar a agenda do banco: só até a agenda aparecer na tela
    for (let i = 0; i < 200 && w.document.getElementById('agenda').hidden; i++) await new Promise((r) => setTimeout(r, 5));
  }
  return Object.assign(w.document, { pronta });
}

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: AGORA });
  mock.method(console, 'error', () => {});
  buscas = [];
  responderSite = () => ({ status: 200, texto: SITE });
  globalThis.fetch = async (url) => {
    buscas.push(String(url));
    const r = responderSite();
    if (r instanceof Error) throw r;
    return { ok: r.status < 300, status: r.status, text: async () => r.texto };
  };
  SUPABASE.url = '';
  SUPABASE.chave = '';
});
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

const $ = (id) => document.getElementById(id);
const clicar = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const servicosDoSite = [...new JSDOM(SITE).window.document.querySelectorAll('#precos [data-servico]')].map((a) => a.dataset.servico);

test('monta a agenda com os serviços e preços da página Serviços, sem repetir nada', async () => {
  await abrirPagina();
  assert.deepEqual(buscas, ['https://rodriguesthebarber.com.br/servicos']);
  assert.ok(!$('agenda').hidden, 'a agenda aparece');
  assert.ok($('agendar-direto').hidden, 'o botão de reserva sai quando a agenda aparece');
  assert.ok(!$('agendar-conversa').hidden, 'o link para só conversar aparece');
  const servicos = [...document.querySelectorAll('.linha-servico')].map((b) => b.dataset.servico);
  assert.deepEqual(servicos, servicosDoSite);
  // toda foto de serviço existe na pasta; o nome tem de bater com o da tabela para ela aparecer
  const fotos = [...document.querySelectorAll('.linha-servico img')].map((i) => i.getAttribute('src'));
  assert.equal(fotos.length, 12);
  for (const f of fotos) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
  // o HTML da página não traz nenhum serviço nem preço escrito à mão
  assert.doesNotMatch(PAGINA, /data-servico|R\$/);
});

test('escolha completa: a mensagem sai pronta no WhatsApp com serviço, valor, dia e horário', async () => {
  await abrirPagina();
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-15"]'));
  clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(14 * 60)));
  const link = new URL($('agenda-enviar').href);
  assert.equal(link.origin + link.pathname, 'https://api.whatsapp.com/send');
  assert.equal(link.searchParams.get('phone'), '5551994659011');
  const texto = link.searchParams.get('text');
  assert.match(texto, /Serviço: Degradê navalhado/);
  assert.match(texto, /Valor: R\$ 40/);
  assert.match(texto, /Dia: amanhã, terça, 15\/12/);
  assert.match(texto, /Horário: 14h/);
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'false');
  // o pagamento só entra na mensagem quando o cliente diz qual é
  const comPagamento = () => new URL($('agenda-enviar').href).searchParams.get('text');
  assert.doesNotMatch(texto, /Pagamento/);
  clicar(document.querySelector('.pagar-opcao[data-pagamento="Pix"]'));
  assert.match(comPagamento(), /💳 Pagamento: Pix/);
  clicar(document.querySelector('.pagar-opcao[data-pagamento=""]'));
  assert.doesNotMatch(comPagamento(), /Pagamento/);
});

test('página esquecida aberta: horário de hoje que já passou não vai para o WhatsApp', async () => {
  await abrirPagina();
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-14"]'));
  clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(11 * 60)));
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'false');
  mock.timers.setTime(AGORA + 3 * 3600 * 1000); // o cliente volta 3 horas depois: 13h
  const ev = new window.MouseEvent('click', { bubbles: true, cancelable: true });
  $('agenda-enviar').dispatchEvent(ev);
  assert.ok(ev.defaultPrevented, 'o WhatsApp não abre com um horário que já passou');
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'true', 'pede outro horário');
  const livres = [...document.querySelectorAll('.hora-opcao:not([hidden])')].map((b) => Number(b.dataset.min));
  assert.ok(livres.length && livres.every((m) => m >= 13 * 60), 'só sobram horários daqui para frente');
});

test('página aberta de um dia para o outro: recarrega antes de mandar', async () => {
  await abrirPagina();
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-15"]'));
  clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(14 * 60)));
  let recarregou = false;
  globalThis.location = { reload: () => { recarregou = true; } };
  mock.timers.setTime(AGORA + 24 * 3600 * 1000); // no dia seguinte, o "amanhã" da mensagem já seria hoje
  const ev = new window.MouseEvent('click', { bubbles: true, cancelable: true });
  $('agenda-enviar').dispatchEvent(ev);
  assert.ok(ev.defaultPrevented && recarregou);
  assert.equal(localStorage.getItem('rtb-ultimo-servico') ?? 'Degradê navalhado', 'Degradê navalhado');
});

test('ícones da agenda chegam da página Serviços, sem repetir os que a página já tem', async () => {
  await abrirPagina();
  const usados = new Set([...document.querySelectorAll('use')].map((u) => u.getAttribute('href').slice(1)));
  for (const id of usados) assert.ok(document.getElementById(id), `falta o ícone ${id}`);
  const ids = [...document.querySelectorAll('.sprite symbol')].map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length, 'nenhum ícone repetido');
});

test('página Serviços fora do ar: fica o botão do WhatsApp com a mensagem pronta', async () => {
  responderSite = () => ({ status: 503, texto: '' });
  await abrirPagina();
  assert.ok($('agenda').hidden, 'a agenda fica escondida, sem serviços para mostrar');
  assert.ok(!$('agendar-direto').hidden);
  assert.match($('agendar-direto').href, /^https:\/\/api\.whatsapp\.com\/send\?phone=5551994659011&text=/);
  assert.ok($('agendar-conversa').hidden);
});

test('sem rede: também fica o botão do WhatsApp', async () => {
  responderSite = () => new TypeError('Failed to fetch');
  await abrirPagina();
  assert.ok($('agenda').hidden);
  assert.ok(!$('agendar-direto').hidden);
});

test('com a agenda ligada ao banco, a página reserva como a página inicial', async () => {
  SUPABASE.url = 'https://abcdefgh.supabase.co';
  SUPABASE.chave = 'chave-publica-de-teste-bem-comprida';
  SUPABASE.reservar = true;
  globalThis.fetch = async (url) => {
    buscas.push(String(url));
    if (String(url).includes('/rpc/agenda_publica')) return { ok: true, status: 200, json: async () => ({ ocupados: [], duracoes: {}, expediente: {} }) };
    return { ok: true, status: 200, text: async () => SITE };
  };
  await abrirPagina();
  assert.ok(!$('agenda-form').hidden, 'aparece o formulário de reserva');
  assert.ok($('agenda-enviar').hidden, 'some o botão do WhatsApp da agenda');
  assert.match($('ag-texto').textContent, /marcado na hora/);
});

test('o HTML da página segue as regras do site', () => {
  const doc = new JSDOM(PAGINA).window.document;
  // nenhum script na própria página: a CSP só aceita arquivos do site
  assert.equal(doc.querySelectorAll('script:not([src])').length, 0);
  const csp = doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self' https:\/\/[a-z0-9]+\.supabase\.co;/);
  assert.equal(doc.querySelector('link[rel="canonical"]').href, ENDERECO);
  // sem JavaScript, os ícones da página existem (os da agenda chegam da página Serviços junto com a tabela)
  for (const u of doc.querySelectorAll('use:not(#agenda use)')) assert.ok(doc.getElementById(u.getAttribute('href').slice(1)), u.getAttribute('href'));
  // o mesmo ?v= do CSS na página inicial e nesta, e do módulo da agenda no aviso antecipado
  // (modulepreload) e no import do js/agendar.js: quem aumentar num lugar aumenta no outro
  const versao = (texto, arquivo) => texto.match(new RegExp(`${arquivo.replace(/[./]/g, '\\$&')}\\?v=(\\d+)`))[1];
  assert.equal(versao(PAGINA, 'css/style.css'), versao(SITE, 'css/style.css'));
  assert.equal(versao(PAGINA, 'js/agenda.js'), versao(AGENDAR_JS, 'agenda.js'));
});

test('horário e endereço da página batem com os do index.html', () => {
  const ld = JSON.parse(new JSDOM(INICIO).window.document.querySelector('script[type="application/ld+json"]').textContent);
  const semana = ld.openingHoursSpecification.find((h) => Array.isArray(h.dayOfWeek));
  const domingo = ld.openingHoursSpecification.find((h) => h.dayOfWeek === 'Sunday');
  const h = (hhmm) => `${Number(hhmm.slice(0, 2))}h`;
  assert.match(PAGINA, new RegExp(`Segunda a sábado, das ${h(semana.opens)} às ${h(semana.closes)}`));
  assert.match(PAGINA, new RegExp(`Domingo, das ${h(domingo.opens)} às ${h(domingo.closes)}`));
  assert.ok(PAGINA.includes(ld.address.streetAddress.split(' - ')[0]), 'mesma rua e número');
});

// enquanto a agenda do banco não chega, a página não pode oferecer horário (pode já estar ocupado)
// nem o botão do WhatsApp (o cliente sairia sem reservar e o horário ficaria vago no site)
function ligarBanco(responderAgenda) {
  SUPABASE.url = 'https://abcdefgh.supabase.co';
  SUPABASE.chave = 'chave-publica-de-teste-bem-comprida';
  SUPABASE.reservar = true;
  globalThis.fetch = async (url) => {
    buscas.push(String(url));
    if (String(url).includes('/rpc/agenda_publica')) return responderAgenda();
    return { ok: true, status: 200, text: async () => SITE };
  };
}
const horasNaTela = () => [...document.querySelectorAll('.hora-opcao')].filter((b) => !b.hidden);

test('o horário pedido pelo WhatsApp fica à vista neste aparelho, sem dizer que está confirmado', async () => {
  await abrirPagina();
  assert.ok($('agenda-pedido').hidden, 'sem pedido, nada aparece');
  // escolher e enviar mostra o pedido
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-15"]'));
  clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(14 * 60)));
  clicar($('agenda-enviar'));
  assert.ok(!$('agenda-pedido').hidden);
  assert.equal($('pedido-servico').textContent, 'Degradê navalhado');
  assert.match($('pedido-quando').textContent, /15\/12 às 14h/);
  assert.match($('agenda-pedido').textContent, /Vale depois que a barbearia confirmar/);
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedido-whatsapp')).data, '2026-12-15');
});

test('remarcar e cancelar o pedido do WhatsApp: a mensagem diz o que sai e o horário volta para o site', async () => {
  await abrirPagina();
  const escolher = (data, min) => {
    clicar(document.querySelector(`.dia-opcao[data-data="${data}"]`));
    clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(min)));
  };
  const mensagem = (id) => new URL($(id).href).searchParams.get('text');
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  escolher('2026-12-15', 14 * 60);
  assert.doesNotMatch(mensagem('agenda-enviar'), /No lugar de/);
  clicar($('agenda-enviar'));
  // remarcar: o serviço já vem escolhido, e a mensagem diz qual horário sai
  clicar($('pedido-mudar'));
  assert.equal($('agenda').dataset.passo, 'horario');
  escolher('2026-12-16', 10 * 60);
  assert.match(mensagem('agenda-enviar'), /preciso remarcar[\s\S]*Degradê navalhado[\s\S]*10h[\s\S]*No lugar de: .*15\/12 às 14h/);
  clicar($('agenda-enviar'));
  assert.match($('pedido-quando').textContent, /16\/12 às 10h/);
  // cancelar pergunta antes; manter não muda nada
  clicar($('pedido-cancelar'));
  assert.ok(!$('pedido-certeza').hidden);
  clicar($('pedido-manter'));
  assert.ok($('pedido-certeza').hidden);
  assert.ok(localStorage.getItem('rodrigues-pedido-whatsapp'));
  clicar($('pedido-cancelar'));
  assert.match(mensagem('pedido-sim'), /preciso cancelar[\s\S]*16\/12[\s\S]*10h/);
  clicar($('pedido-sim'));
  await new Promise((r) => setTimeout(r, 10));
  assert.ok($('agenda-pedido').hidden);
  assert.equal(localStorage.getItem('rodrigues-pedido-whatsapp'), null);
});

test('enquanto a agenda do banco carrega: nenhum horário, nenhuma saída pelo WhatsApp, texto certo', async () => {
  let soltar;
  const espera = new Promise((r) => { soltar = r; });
  ligarBanco(async () => { await espera; return { ok: true, status: 200, json: async () => ({ ocupados: [], duracoes: {}, expediente: {} }) }; });
  const doc = await abrirPagina({ esperar: false });
  await new Promise((r) => setTimeout(r, 30));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-15"]'));
  assert.equal(horasNaTela().length, 0, 'nenhum horário antes de saber o que está livre');
  assert.ok($('agenda-enviar').hidden, 'sem o botão do WhatsApp enquanto carrega');
  assert.match($('ag-texto').textContent, /marcado na hora/);
  assert.doesNotMatch($('ag-texto').textContent, /WhatsApp/);
  assert.match($('agenda').textContent, /Buscando os horários livres/);
  soltar();
  await doc.pronta;
  assert.ok(horasNaTela().length > 0, 'com a agenda carregada, os horários livres aparecem');
  assert.doesNotMatch($('agenda').textContent, /Buscando os horários livres/);
  assert.ok(!$('agenda-form').hidden);
});

test('se a agenda do banco falhar ao carregar, volta tudo para o WhatsApp', async () => {
  ligarBanco(async () => { throw new TypeError('Failed to fetch'); });
  await abrirPagina();
  assert.ok(!$('agenda-enviar').hidden, 'o botão do WhatsApp volta');
  assert.ok($('agenda-form').hidden);
  assert.match($('ag-texto').textContent, /WhatsApp/);
  assert.ok(horasNaTela().length > 0, 'os horários voltam para pedir pelo WhatsApp');
});

test('escolheu o serviço: o primeiro dia com vaga já vem marcado e os horários aparecem', async () => {
  await abrirPagina();
  assert.equal(document.querySelectorAll('.dia-opcao[aria-pressed="true"]').length, 0, 'sem serviço, nenhum dia marcado');
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  assert.equal(document.querySelector('.dia-opcao[aria-pressed="true"]').dataset.data, '2026-12-14');
  assert.ok(!$('bloco-hora').hidden);
  assert.equal($('agenda-enviar-txt').textContent, 'Escolha o horário');
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'true', 'o horário continua sendo escolha do cliente');
});

test('hoje sem tempo para o serviço: a agenda sugere o dia seguinte, e não troca o dia que o cliente tocou', async () => {
  mock.timers.setTime(Date.parse('2026-12-14T21:30:00Z')); // 18h30: platinado (2 h) não cabe mais hoje
  await abrirPagina();
  clicar(document.querySelector('.linha-servico[data-servico="Platinado"]'));
  assert.equal(document.querySelector('.dia-opcao[aria-pressed="true"]').dataset.data, '2026-12-15');
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-17"]'));
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  assert.equal(document.querySelector('.dia-opcao[aria-pressed="true"]').dataset.data, '2026-12-17');
});

test('depois de pedir no WhatsApp: aparece o lembrete, que some se a escolha mudar', async () => {
  await abrirPagina();
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar(document.querySelector('.dia-opcao[data-data="2026-12-15"]'));
  const hora = (h) => [...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(h * 60));
  clicar(hora(14));
  assert.ok($('agenda-lembrete').hidden, 'antes de pedir, nada de lembrete');
  clicar($('agenda-enviar'));
  assert.ok(!$('agenda-lembrete').hidden);
  assert.ok(!$('pedido-lembrete').hidden);
  assert.match($('agenda-lembrete').href, /^blob:/);
  clicar(hora(15));
  assert.ok($('agenda-lembrete').hidden, 'o lembrete era do horário anterior');
});

test('horário a menos de 1 hora: sem lembrete, porque o alarme já teria passado', async () => {
  await abrirPagina(); // 10h
  clicar(document.querySelector('.linha-servico[data-servico="Degradê navalhado"]'));
  clicar([...document.querySelectorAll('.hora-opcao')].find((b) => b.dataset.min === String(10 * 60 + 30)));
  clicar($('agenda-enviar'));
  assert.ok($('agenda-lembrete').hidden);
  assert.ok($('pedido-lembrete').hidden);
});

test('nome antigo guardado no celular: o horário pedido continua à vista, com o nome novo', async () => {
  await abrirPagina({ antes: (w) => {
    w.localStorage.setItem('rodrigues-ultimo-servico', 'Skin fade navalhado');
    w.localStorage.setItem('rodrigues-pedido-whatsapp', JSON.stringify({ servico: 'Skin fade navalhado', data: '2026-12-15', min: 840, fimMin: 870 }));
  } });
  assert.ok(!$('agenda-pedido').hidden);
  assert.equal($('pedido-servico').textContent, 'Degradê navalhado');
  assert.equal(document.querySelector('.linha-servico[aria-pressed="true"]').dataset.servico, 'Degradê navalhado');
});

test('link antigo com o nome de antes abre o serviço certo', async () => {
  await abrirPagina({ busca: '?servico=Freestyle%20e%20desenho' });
  assert.equal($('agenda').dataset.passo, 'horario');
  assert.equal($('topo-servico').textContent, 'Desenho no cabelo · freestyle');
});

test('31/12/2026: a casa não abre, e o dia aparece fechado na agenda', async () => {
  mock.timers.setTime(Date.parse('2026-12-30T13:30:00Z')); // quarta, 10h30
  await abrirPagina();
  const dia = (d) => document.querySelector(`.dia-opcao[data-data="${d}"]`);
  assert.ok(dia('2026-12-31').disabled);
  assert.match(dia('2026-12-31').getAttribute('aria-label'), /fechado/);
  assert.ok(dia('2027-01-01').disabled);
  assert.ok(!dia('2027-01-02').disabled, 'sábado, 2 de janeiro, volta ao normal');
});
