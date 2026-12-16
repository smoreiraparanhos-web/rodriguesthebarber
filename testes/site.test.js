// Testes da agenda do site (js/agenda.js) num navegador simulado (jsdom), com o banco imitado.
// Conferem o caminho do cliente nos dois modos: só WhatsApp (sem js/config.js) e reserva online.
// Rodar: cd testes && npm install && npm test

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { SUPABASE } from '../js/config.js?v=47';
import { iniciarAgenda, navegacao } from '../js/agenda.js?v=42';

// o jsdom não navega: guarda para onde o site mandaria o cliente
const navegou = [];
navegacao.abrir = (url) => navegou.push(url);

const HTML = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const AGORA = Date.parse('2026-12-14T13:00:00Z'); // segunda, 10h em Brasília
const HOJE = '2026-12-14';

let chamadas; // pedidos que o site fez ao "banco"
let responder; // (funcao, corpo) => { status, json } | Error

function abrirPagina() {
  const dom = new JSDOM(HTML, { url: 'https://rodriguesthebarber.com.br/', pretendToBeVisual: true });
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: true });
  Object.assign(globalThis, {
    window: w, document: w.document, localStorage: w.localStorage, innerHeight: 800,
    matchMedia: w.matchMedia,
  });
  return w.document;
}

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: AGORA });
  chamadas = [];
  responder = (funcao) => funcao === 'agenda_publica'
    ? { status: 200, json: { ocupados: [], duracoes: {}, expediente: {} } }
    : { status: 200, json: { codigo: 4321 } };
  globalThis.fetch = async (url, opcoes) => {
    const funcao = url.split('/rpc/')[1];
    const corpo = JSON.parse(opcoes.body);
    chamadas.push({ url, funcao, corpo, headers: opcoes.headers });
    const r = responder(funcao, corpo);
    if (r instanceof Error) throw r;
    return { ok: r.status < 300, status: r.status, json: async () => r.json };
  };
  SUPABASE.url = 'https://abcdefgh.supabase.co';
  SUPABASE.chave = 'chave-publica-de-teste-bem-comprida';
});
afterEach(() => mock.timers.reset());

const $ = (id) => document.getElementById(id);
const visivel = (el) => !el.hidden;
const clicar = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
// horários como 'HH:MM', lidos do data-min de cada botão (o texto na tela é '14h', '14h30')
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const horasVisiveis = () => [...document.querySelectorAll('.hora-opcao:not([hidden])')].map((b) => hhmm(Number(b.dataset.min)));
const servico = (nome) => document.querySelector(`.linha-servico[data-servico="${nome}"]`);
const dia = (data) => document.querySelector(`.dia-opcao[data-data="${data}"]`);
const hora = (texto) => [...document.querySelectorAll('.hora-opcao')].find((b) => hhmm(Number(b.dataset.min)) === texto);
async function enviarFormulario({ nome = 'João da Silva', tel = '(51) 97777-1234' } = {}) {
  const form = $('agenda-form');
  form.elements.nome.value = nome;
  form.elements.telefone.value = tel;
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
}

test('sem config, a agenda é só WhatsApp e não chama banco nenhum', async () => {
  SUPABASE.url = '';
  abrirPagina();
  await iniciarAgenda();
  assert.equal(chamadas.length, 0);
  assert.ok(visivel($('agenda-enviar')));
  assert.ok($('agenda-form').hidden);
  assert.ok(visivel($('agenda-nota')));
});

test('online: some o botão do WhatsApp, aparece o formulário e só horários livres', async () => {
  responder = (f) => f === 'agenda_publica' && { status: 200, json: {
    ocupados: [{ inicio: `${HOJE}T10:30:00`, fim: `${HOJE}T11:00:00` }], duracoes: {}, expediente: {},
  } };
  abrirPagina();
  await iniciarAgenda();
  assert.equal(chamadas[0].funcao, 'agenda_publica');
  assert.equal(chamadas[0].headers.apikey, SUPABASE.chave);
  assert.ok($('agenda-enviar').hidden);
  assert.ok(visivel($('agenda-form')));
  assert.ok(visivel($('agenda-nota-online')));
  const horas = horasVisiveis();
  assert.equal(horas[0], '11:00'); // 10:30 está ocupado; antes disso, falta a antecedência
  assert.ok(!horas.includes('10:30'));
});

test('serviço mais longo só aparece onde cabe inteiro', async () => {
  const longo = 'Skin fade navalhado';
  responder = (f) => f === 'agenda_publica' && { status: 200, json: {
    ocupados: [{ inicio: `${HOJE}T12:00:00`, fim: `${HOJE}T12:30:00` }], duracoes: { [longo]: 90 }, expediente: {},
  } };
  abrirPagina();
  await iniciarAgenda();
  assert.ok(horasVisiveis().includes('11:00')); // com 30 min, 11h cabe
  clicar(servico(longo));
  const horas = horasVisiveis();
  assert.ok(horas.includes('10:30')); // 10h30 às 12h: termina antes do ocupado
  assert.ok(!horas.includes('11:00') && !horas.includes('11:30') && !horas.includes('12:00')); // cruzariam com 12h
  assert.ok(horas.includes('12:30'));
  assert.ok(!horas.includes('19:00') && horas.includes('18:30')); // termina até as 20h
});

test('reserva: um toque em Confirmar agendamento ocupa o horário e já abre a mensagem para o Tiago', async () => {
  navegou.length = 0;
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  clicar(hora('14:00'));
  assert.equal($('agenda-reservar').getAttribute('aria-disabled'), 'false');
  assert.equal($('agenda-reservar-txt').textContent, 'Confirmar agendamento');
  await enviarFormulario();
  const r = chamadas.find((c) => c.funcao === 'reservar');
  assert.equal(r.corpo.p_inicio, '2026-12-15T14:00:00');
  assert.equal(r.corpo.p_telefone, '51977771234');
  assert.equal(r.corpo.p_servico, 'Corte do jaca');
  assert.equal(r.corpo.p_nome, 'João da Silva');
  assert.equal(r.corpo.p_isca, '');
  assert.match(r.corpo.p_pedido, /^[0-9a-f-]{36}$/);
  assert.ok(visivel($('agenda-feito')) && $('agenda-form').hidden);
  // a escolha sai da tela e fica só o comprovante
  assert.ok($('agenda').classList.contains('reservada'));
  assert.equal($('feito-servico').textContent, 'Corte do jaca');
  assert.equal($('feito-dia').textContent, 'Amanhã, terça, 15/12');
  assert.equal($('feito-hora').textContent, '14h');
  assert.equal($('feito-codigo').textContent, 'nº 4321');
  // o mesmo toque abre o WhatsApp do cliente com a mensagem pronta para o número do Tiago
  assert.equal(navegou.length, 1);
  assert.equal(navegou[0], $('feito-tiago').href);
  const paraTiago = decodeURIComponent(navegou[0]);
  assert.match(paraTiago, /^https:\/\/api\.whatsapp\.com\/send\?phone=5551994659011&text=/);
  assert.match(paraTiago, /Olá, Tiago! 👋 Acabei de marcar pelo site\.\n\n🔖 Pedido nº 4321\n💈 Serviço: Corte do jaca/);
  assert.match(paraTiago, /🙋 Nome: João da Silva/);
  assert.match($('agenda-feito').textContent, /Enviar para o Tiago no WhatsApp/);
  assert.match($('agenda-feito').textContent, /Agendamento confirmado/);
  // e o comprovante já oferece remarcar ou desmarcar, com o pedido guardado neste aparelho
  assert.ok(visivel($('feito-mudar')));
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), [r.corpo.p_pedido]);
  assert.match($('feito-calendario').href, /^blob:/);
  // a agenda não é recarregada por baixo do comprovante (antes, o resumo voltava a "Escolha o horário")
  assert.equal(chamadas.filter((c) => c.funcao === 'agenda_publica').length, 1);
  clicar($('feito-outro'));
  assert.ok(!$('agenda').classList.contains('reservada') && visivel($('agenda-form')));
  assert.equal(chamadas.filter((c) => c.funcao === 'agenda_publica').length, 2);
});

test('quem já reservou neste aparelho encontra nome e WhatsApp preenchidos', async () => {
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(hora('14:00'));
  await enviarFormulario({ nome: 'João da Silva', tel: '51 97777-1234' });
  const guardado = localStorage.getItem('rodrigues-contato');
  assert.deepEqual(JSON.parse(guardado), { nome: 'João da Silva', telefone: '51977771234' });
  abrirPagina(); // cada página do jsdom tem o próprio armazenamento: leva o contato junto
  localStorage.setItem('rodrigues-contato', guardado);
  await iniciarAgenda();
  assert.equal($('agenda-form').elements.nome.value, 'João da Silva');
  assert.equal($('agenda-form').elements.telefone.value, '(51) 97777-1234');
});

test('dados errados não chegam ao banco', async () => {
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(hora('14:00'));
  await enviarFormulario({ tel: '9999' });
  assert.match($('agenda-erro').textContent, /Confira o WhatsApp/);
  await enviarFormulario({ nome: ' ' });
  assert.match($('agenda-erro').textContent, /Escreva seu nome/);
  assert.ok(!chamadas.some((c) => c.funcao === 'reservar'));
});

test('horário tomado por outra pessoa: mostra a mensagem do banco e atualiza os horários', async () => {
  let tomado = false;
  responder = (f) => f === 'agenda_publica'
    ? { status: 200, json: { ocupados: tomado ? [{ inicio: '2026-12-15T14:00:00', fim: '2026-12-15T14:30:00' }] : [], duracoes: {}, expediente: {} } }
    : (tomado = true, { status: 400, json: { code: 'P0001', message: 'Alguém acabou de marcar esse horário. Escolha outro.' } });
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  clicar(hora('14:00'));
  await enviarFormulario();
  assert.match($('agenda-erro').textContent, /Alguém acabou de marcar/);
  assert.ok(hora('14:00').hidden);
  assert.equal($('agenda-reservar').getAttribute('aria-disabled'), 'true'); // pede outro horário
});

test('rede caiu na hora de reservar: tentar de novo usa o mesmo pedido', async () => {
  let falhar = true;
  responder = (f) => f === 'agenda_publica'
    ? { status: 200, json: { ocupados: [], duracoes: {}, expediente: {} } }
    : falhar ? new TypeError('Failed to fetch') : { status: 200, json: { codigo: 7 } };
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(hora('14:00'));
  await enviarFormulario();
  assert.match($('agenda-erro').textContent, /Não conseguimos falar com a agenda/);
  assert.ok(visivel($('agenda-enviar'))); // o WhatsApp volta como saída
  falhar = false;
  await enviarFormulario();
  const pedidos = chamadas.filter((c) => c.funcao === 'reservar').map((c) => c.corpo.p_pedido);
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[0], pedidos[1]);
  assert.ok(visivel($('agenda-feito')));
});

test('banco fora do ar ao abrir: a página segue pelo WhatsApp e explica', async () => {
  responder = () => new TypeError('Failed to fetch');
  abrirPagina();
  await iniciarAgenda();
  assert.ok(visivel($('agenda-enviar')));
  assert.ok($('agenda-form').hidden);
  assert.match(document.querySelector('#agenda .agenda-erro[role="alert"]').textContent, /não respondeu/);
});

test('dia lotado: a agenda já marca o próximo dia com horário', async () => {
  responder = (f) => f === 'agenda_publica' && { status: 200, json: {
    ocupados: [{ inicio: `${HOJE}T09:00:00`, fim: `${HOJE}T20:00:00` }], duracoes: {}, expediente: {},
  } };
  abrirPagina();
  await iniciarAgenda();
  assert.equal(document.querySelector('.dia-opcao[aria-pressed="true"]').dataset.data, '2026-12-15');
});

test('online: o botão do topo, a tabela de preços e o Ritual levam à agenda com o serviço marcado', async () => {
  abrirPagina();
  await iniciarAgenda();
  const linha = document.querySelector('#precos a[data-servico="Platinado"]');
  assert.equal(linha.getAttribute('href'), '#agendar');
  assert.equal(linha.getAttribute('target'), null);
  assert.equal(linha.querySelector('use').getAttribute('href'), '#i-calendario');
  clicar(linha);
  assert.equal(servico('Platinado').getAttribute('aria-pressed'), 'true');
  assert.equal($('res-servico').textContent, 'Platinado');
  assert.equal(document.activeElement, $('bloco-hora'));

  const topo = document.querySelector('.botao-topo');
  assert.equal(topo.getAttribute('href'), '#agendar');
  assert.equal(topo.querySelector('.ic-diagonal'), null);
  assert.equal(topo.querySelector('.sr').textContent, '');

  const ritual = document.querySelector('.ritual');
  assert.equal(ritual.getAttribute('href'), '#agendar');
  assert.equal(ritual.querySelector('[data-online]').textContent, 'Reservar o Ritual');
  clicar(ritual);
  assert.equal($('res-servico').textContent, 'Ritual Rodrigues');
});

test('sem banco, ou com o banco fora do ar, esses botões seguem no WhatsApp', async () => {
  for (const preparar of [() => { SUPABASE.url = ''; }, () => { responder = () => new TypeError('Failed to fetch'); }]) {
    preparar();
    abrirPagina();
    await iniciarAgenda();
    for (const link of document.querySelectorAll('.botao-topo, #precos a[data-agendar], .ritual')) {
      assert.match(link.getAttribute('href'), /^https:\/\/wa\.me\//);
      assert.equal(link.getAttribute('target'), '_blank');
    }
  }
});

test('textos pedidos pelo Tiago: tolerância à vista antes do botão, sem "crina" e sem frase repetida', () => {
  const doc = abrirPagina();
  const aviso = doc.querySelector('#agenda-resumo .agenda-tolerancia');
  assert.ok(aviso, 'o aviso de tolerância fica no resumo da agenda');
  assert.match(aviso.textContent, /Tolerância de atraso de 5 minutos\. Passado esse tempo, o horário é cancelado e liberado para o próximo cliente\./);
  // vem antes dos dois botões de marcar (WhatsApp e reserva online)
  const posicao = aviso.compareDocumentPosition(doc.getElementById('agenda-enviar'));
  assert.ok(posicao & doc.defaultView.Node.DOCUMENT_POSITION_FOLLOWING);
  const texto = doc.body.textContent;
  assert.doesNotMatch(texto, /crina/i);
  assert.equal(texto.match(/surpresa/gi)?.length, 1, '"surpresa" só na abertura da tabela de preços');
  assert.match(doc.querySelector('.recado-grito').textContent, /Tá na hora de alinhar o visual\./);
  assert.match(doc.querySelector('.cafe-desc').textContent, /café com canela/);
});


// ---------- o cliente cuida do próprio horário ----------
const PEDIDO = '0f1e2d3c-4b5a-4968-8776-655443322110';
const MEU = { pedido: PEDIDO, codigo: 12, nome: 'João da Silva', servico: 'Corte do jaca', inicio: '2026-12-15T14:00:00', fim: '2026-12-15T14:30:00' };
function comMeuHorario(extra = () => null) {
  responder = (f, corpo) => extra(f, corpo) || (f === 'agenda_publica'
    ? { status: 200, json: { ocupados: [{ inicio: MEU.inicio, fim: MEU.fim }], duracoes: {}, expediente: {} } }
    : f === 'meus_horarios' ? { status: 200, json: [MEU] }
    : { status: 200, json: {} });
  abrirPagina();
  localStorage.setItem('rodrigues-pedidos', JSON.stringify([PEDIDO]));
}
const botaoMeu = (acao) => document.querySelector(`#agenda-meus [data-meu-acao="${acao}"]`);

test('quem marcou neste aparelho vê o horário no topo da agenda, com Remarcar e Desmarcar', async () => {
  comMeuHorario();
  await iniciarAgenda();
  const pedido = chamadas.find((c) => c.funcao === 'meus_horarios');
  assert.deepEqual(pedido.corpo, { p_pedidos: [PEDIDO] });
  assert.ok(visivel($('agenda-meus')));
  assert.match($('agenda-meus').textContent, /Seu horário marcado/);
  assert.match($('agenda-meus').textContent, /Corte do jaca.*amanhã, terça, 15\/12 às 14h.*Pedido nº 12/);
  assert.ok(botaoMeu('remarcar') && botaoMeu('desmarcar'));
});

test('sem horário guardado no aparelho, o quadro não aparece e o banco nem é consultado', async () => {
  abrirPagina();
  await iniciarAgenda();
  assert.ok($('agenda-meus').hidden);
  assert.ok(!chamadas.some((c) => c.funcao === 'meus_horarios'));
});

test('desmarcar: pergunta uma vez, libera o horário e abre o aviso para o Tiago', async () => {
  comMeuHorario((f) => f === 'desmarcar' && { status: 200, json: { codigo: 12, status: 'cancelado', pelo_cliente: true } });
  navegou.length = 0;
  await iniciarAgenda();
  clicar(botaoMeu('desmarcar'));
  assert.ok(!chamadas.some((c) => c.funcao === 'desmarcar')); // ainda não: falta o "Sim"
  assert.match($('agenda-meus').textContent, /Desmarcar mesmo\?/);
  clicar(botaoMeu('voltar'));
  assert.ok(botaoMeu('desmarcar'));
  clicar(botaoMeu('desmarcar'));
  clicar(botaoMeu('sim'));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(chamadas.find((c) => c.funcao === 'desmarcar').corpo, { p_pedido: PEDIDO });
  assert.equal(navegou.length, 1);
  const aviso = decodeURIComponent(navegou[0]);
  assert.match(aviso, /^https:\/\/api\.whatsapp\.com\/send\?phone=5551994659011&text=/);
  assert.match(aviso, /Precisei desmarcar meu horário pelo site\. Ele já está livre na agenda\.\n\n🔖 Pedido nº 12\n💈 Serviço: Corte do jaca\n📅 Dia: amanhã, terça, 15\/12 às 14h/);
  assert.match($('agenda-meus').textContent, /Horário desmarcado/);
  assert.equal(document.querySelector('#agenda-meus .agenda-enviar').href, navegou[0]);
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), []);
  assert.equal(chamadas.filter((c) => c.funcao === 'agenda_publica').length, 2); // a agenda recarrega com o horário livre
});

test('desmarcar sem conexão: avisa e oferece falar com o Tiago, sem tirar o horário da tela', async () => {
  comMeuHorario((f) => f === 'desmarcar' && new Error('sem rede'));
  navegou.length = 0;
  await iniciarAgenda();
  clicar(botaoMeu('desmarcar'));
  clicar(botaoMeu('sim'));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(navegou.length, 0);
  assert.match($('agenda-meus').textContent, /Não conseguimos falar com a agenda agora/);
  assert.match(decodeURIComponent(document.querySelector('#agenda-meus .agenda-erro a').href), /preciso remarcar ou cancelar/);
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), [PEDIDO]);
});

test('remarcar: mesmo serviço, sem pedir nome de novo, e o aviso diz o horário de antes e o novo', async () => {
  comMeuHorario((f) => f === 'remarcar' && { status: 200, json: { codigo: 12, inicio: '2026-12-15T14:30:00', fim: '2026-12-15T15:00:00', antes: MEU.inicio } });
  navegou.length = 0;
  await iniciarAgenda();
  clicar(botaoMeu('remarcar'));
  assert.ok($('agenda').classList.contains('remarcando'));
  assert.match($('agenda-meus').textContent, /Remarcando Corte do jaca/);
  // o dia do horário já vem marcado, e o horário dele mesmo conta como livre
  assert.equal(document.querySelector('.dia-opcao[aria-pressed="true"]').dataset.data, '2026-12-15');
  assert.ok(horasVisiveis().includes('14:00'));
  assert.equal($('agenda-reservar-txt').textContent, 'Escolha o horário');
  clicar(hora('14:30'));
  assert.equal($('agenda-reservar-txt').textContent, 'Remarcar para este horário');
  const form = $('agenda-form');
  form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(chamadas.find((c) => c.funcao === 'remarcar').corpo, { p_pedido: PEDIDO, p_inicio: '2026-12-15T14:30:00' });
  assert.ok(!chamadas.some((c) => c.funcao === 'reservar'));
  assert.ok(visivel($('agenda-feito')));
  assert.equal($('feito-titulo').textContent, 'Horário remarcado');
  assert.match($('feito-sub').textContent, /de antes \(amanhã, terça, 15\/12 às 14h\) já está livre/);
  assert.equal($('feito-hora').textContent, '14h30');
  assert.equal(navegou.length, 1);
  const aviso = decodeURIComponent(navegou[0]);
  assert.match(aviso, /Remarquei meu horário pelo site\.\n\n🔖 Pedido nº 12\n💈 Serviço: Corte do jaca\n↩️ Antes: amanhã, terça, 15\/12 às 14h\n📅 Agora: amanhã, terça, 15\/12 às 14h30\n🙋 Nome: João da Silva/);
  assert.ok(!$('agenda').classList.contains('remarcando'));
});

test('desistir de remarcar volta a agenda ao normal', async () => {
  comMeuHorario();
  await iniciarAgenda();
  clicar(botaoMeu('remarcar'));
  clicar(botaoMeu('desistir'));
  assert.ok(!$('agenda').classList.contains('remarcando'));
  assert.ok(!$('agenda-servicos').inert);
  assert.ok(!horasVisiveis().includes('14:00')); // o horário dele volta a contar como ocupado
  assert.match($('agenda-meus').textContent, /Seu horário marcado/);
});
