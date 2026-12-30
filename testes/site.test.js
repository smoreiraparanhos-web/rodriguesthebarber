// Testes da agenda (js/agenda.js) num navegador simulado (jsdom), com o banco imitado.
// A agenda mora na página agendar.html, uma etapa de cada vez, e lê os serviços e preços da
// tabela do index.html. Conferem o caminho do cliente nos dois modos: só WhatsApp (sem
// js/config.js) e reserva online.
// Rodar: cd testes && npm install && npm test

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { SUPABASE } from '../js/config.js?v=50';
import { iniciarAgenda as iniciarAgendaDe } from '../js/agenda.js?v=42';

const HTML = await readFile(new URL('../agendar.html', import.meta.url), 'utf8');
const INDEX = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const SERVICOS = await readFile(new URL('../servicos.html', import.meta.url), 'utf8');
const SITE = new JSDOM(SERVICOS).window.document; // a tabela de preços, como a agenda busca da página Serviços
const INICIO = new JSDOM(INDEX).window.document; // a página inicial
const AGORA = Date.parse('2026-12-14T13:00:00Z'); // segunda, 10h em Brasília
const HOJE = '2026-12-14';

let chamadas; // pedidos que o site fez ao "banco"
let responder; // (funcao, corpo) => { status, json } | Error

function abrirPagina(endereco = 'https://rodriguesthebarber.com.br/agendar') {
  const dom = new JSDOM(HTML, { url: endereco, pretendToBeVisual: true });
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
  SUPABASE.reservar = true;
});
afterEach(() => mock.timers.reset());

const iniciarAgenda = () => iniciarAgendaDe({ fonte: SITE });
const $ = (id) => document.getElementById(id);
const visivel = (el) => !el.hidden;
// na tela: sem hidden e fora de etapa nenhuma escondida (a classe "fora" da etapa que não é a da vez)
const estaNaTela = (el) => { for (let e = el; e; e = e.parentElement) if (e.hidden || e.classList.contains('fora')) return false; return true; };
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

test('modo WhatsApp com o banco ligado: o toque em enviar segura o horário e anota o pedido, sem nome', async () => {
  SUPABASE.reservar = false;
  // outro visitante já pediu terça às 15h
  responder = (f) => (f === 'horarios_pedidos' ? { status: 200, json: [{ inicio: '2026-12-15T15:00:00', fim: '2026-12-15T15:30:00' }] }
    : { status: 200, json: { ocupados: [], duracoes: {}, expediente: {} } });
  abrirPagina();
  await iniciarAgenda();
  assert.deepEqual(chamadas.map((c) => c.funcao).sort(), ['agenda_publica', 'horarios_pedidos']);
  assert.ok(visivel($('agenda-enviar')));
  assert.ok($('agenda-form').hidden);
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  assert.ok(horasVisiveis().includes('14:00') && !horasVisiveis().includes('15:00'), 'o horário pedido por outro some');
  clicar(hora('14:00'));
  chamadas.length = 0;
  clicar($('agenda-enviar'));
  clicar($('agenda-enviar')); // tocou de novo: mesmo pedido, o banco não duplica
  await new Promise((r) => setImmediate(r));
  const pedidos = chamadas.filter((c) => c.funcao === 'pedir_horario');
  assert.equal(pedidos.length, 2);
  assert.deepEqual(Object.keys(pedidos[0].corpo).sort(), ['p_aparelho', 'p_inicio', 'p_minutos', 'p_pedido', 'p_servico']);
  assert.equal(pedidos[0].corpo.p_servico, 'Corte do jaca');
  assert.equal(pedidos[0].corpo.p_inicio, '2026-12-15T14:00:00');
  assert.equal(pedidos[0].corpo.p_minutos, 30);
  assert.equal(pedidos[0].corpo.p_pedido, pedidos[1].corpo.p_pedido);
  assert.match(decodeURIComponent($('agenda-enviar').href), /Serviço: Corte do jaca/);
});

test('modo WhatsApp: platinado não aparece em horário que não cabe até fechar', async () => {
  SUPABASE.reservar = false;
  responder = () => ({ status: 200, json: [] });
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Platinado'));
  clicar(dia('2026-12-15'));
  const horas = horasVisiveis();
  assert.equal(horas.at(-1), '18:00', 'platinado leva 2 h: termina às 20h, quando a casa fecha');
  clicar(servico('Luzes (cabelo até 5 cm)'));
  clicar(dia('2026-12-15'));
  assert.equal(horasVisiveis().at(-1), '19:00', 'luzes levam 1 h');
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  assert.equal(horasVisiveis().at(-1), '19:30');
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
  assert.ok(!estaNaTela($('bloco-hora')), 'as horas esperam o dia');
  clicar(dia(HOJE));
  const horas = horasVisiveis();
  assert.equal(horas[0], '11:00'); // 10:30 está ocupado; antes disso, falta a antecedência
  assert.ok(!horas.includes('10:30'));
});

test('serviço mais longo só aparece onde cabe inteiro', async () => {
  const longo = 'Degradê navalhado';
  responder = (f) => f === 'agenda_publica' && { status: 200, json: {
    ocupados: [{ inicio: `${HOJE}T12:00:00`, fim: `${HOJE}T12:30:00` }], duracoes: { [longo]: 90 }, expediente: {},
  } };
  abrirPagina();
  await iniciarAgenda();
  clicar(dia(HOJE));
  assert.ok(horasVisiveis().includes('11:00')); // com 30 min, 11h cabe
  clicar(servico(longo));
  const horas = horasVisiveis();
  assert.ok(horas.includes('10:30')); // 10h30 às 12h: termina antes do ocupado
  assert.ok(!horas.includes('11:00') && !horas.includes('11:30') && !horas.includes('12:00')); // cruzariam com 12h
  assert.ok(horas.includes('12:30'));
  assert.ok(!horas.includes('19:00') && horas.includes('18:30')); // termina até as 20h
});

test('reserva: um toque em Confirmar agendamento ocupa o horário e pronto; o Tiago é avisado pelo banco', async () => {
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
  // nada de mandar mensagem: o comprovante diz que o Tiago já sabe, e o WhatsApp fica só para dúvida
  assert.match($('feito-sub').textContent, /o Tiago já foi avisado\. Não precisa mandar mensagem\./);
  assert.doesNotMatch($('agenda-feito').textContent, /Enviar para o Tiago/);
  assert.equal($('feito-tiago').textContent, 'Alguma dúvida? Fale com o Tiago no WhatsApp');
  const paraTiago = decodeURIComponent($('feito-tiago').href);
  assert.match(paraTiago, /^https:\/\/api\.whatsapp\.com\/send\?phone=5551994659011&text=/);
  assert.match(paraTiago, /🔖 Pedido nº 4321\n💈 Serviço: Corte do jaca/);
  assert.match($('agenda-feito').textContent, /Agendamento confirmado/);
  // o lembrete fica a um toque: agenda do celular com alarme 1 hora antes
  assert.match($('feito-calendario').textContent, /Lembrar 1 hora antes/);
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
  clicar(dia('2026-12-15'));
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
  clicar(dia('2026-12-15'));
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
  clicar(dia('2026-12-15'));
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

test('dia lotado: diz que não há mais horário, nos dois modos, em vez de deixar a tela vazia', async () => {
  responder = (f) => f === 'agenda_publica' && { status: 200, json: {
    ocupados: [{ inicio: `${HOJE}T09:00:00`, fim: `${HOJE}T20:00:00` }], duracoes: {}, expediente: {},
  } };
  for (const reservar of [true, false]) {
    SUPABASE.reservar = reservar;
    abrirPagina();
    await iniciarAgenda();
    clicar(servico('Corte do jaca'));
    clicar(dia(HOJE));
    assert.deepEqual(horasVisiveis(), []);
    assert.match($('bloco-hora').textContent, /já está lotado\. Escolha outro/);
  }
});

test('WhatsApp: serviço mais longo não fica com a hora antiga em que não cabe, e a tela explica', async () => {
  SUPABASE.reservar = false;
  responder = () => ({ status: 200, json: [] });
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  clicar(hora('19:30'));
  clicar($('agenda-voltar'));
  await new Promise((r) => setTimeout(r, 30));
  clicar(servico('Platinado'));
  assert.equal($('agenda').dataset.passo, 'horario');
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'true');
  assert.match($('agenda-perdeu').textContent, /não cabe no horário de antes/);
  clicar(hora('14:00'));
  assert.ok($('agenda-perdeu').hidden);
});

test('WhatsApp: outra pessoa pediu o mesmo horário antes: ele sai da tela e o cliente é avisado', async () => {
  SUPABASE.reservar = false;
  let tomado = false;
  responder = (f) => ({ status: 200, json: f === 'horarios_pedidos' && tomado ? [{ inicio: '2026-12-15T14:00:00', fim: '2026-12-15T14:30:00' }] : f === 'agenda_publica' ? { ocupados: [] } : [] });
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  clicar(dia('2026-12-15'));
  tomado = true;
  clicar(hora('14:00'));
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(hora('14:00').hidden);
  assert.equal($('agenda-enviar').getAttribute('aria-disabled'), 'true');
  assert.match($('agenda-perdeu').textContent, /pedido por outra pessoa/);
});

test('todo botão de agendar leva para /agendar, e os da tabela de Serviços com o serviço no endereço', () => {
  // vale com e sem banco: quem cai no WhatsApp, se a agenda não abrir, é a própria página /agendar
  const linha = SITE.querySelector('#precos a[data-servico="Platinado"]');
  assert.equal(linha.getAttribute('href'), 'agendar?servico=Platinado');
  assert.equal(linha.getAttribute('target'), null);
  assert.equal(linha.querySelector('use').getAttribute('href'), '#i-calendario');
  for (const link of SITE.querySelectorAll('#precos a[data-servico], .ritual')) {
    assert.equal(new URL(link.getAttribute('href'), 'https://x.br/').searchParams.get('servico'), link.dataset.servico);
  }
  assert.equal(INICIO.querySelector('.botao-topo').getAttribute('href'), 'agendar');
  assert.equal(INICIO.querySelector('.barra-wpp').getAttribute('href'), 'agendar');
  assert.equal(INICIO.querySelector('.agendar-chamada .botao').getAttribute('href'), 'agendar');
  // nem a página inicial nem a de Serviços têm a agenda: ela mora em /agendar
  assert.equal(SITE.getElementById('agenda'), null);
  assert.equal(INICIO.getElementById('agenda'), null);
  assert.equal(INICIO.querySelector('a[href="#agendar"]'), null);
  // o único caminho direto para o WhatsApp ali é o "Prefere conversar?"
  const conversa = INICIO.querySelector('.agendar-chamada a[data-conversa]');
  assert.match(conversa.getAttribute('href'), /^https:\/\/wa\.me\/5551994659011/);
});

test('vindo da tabela (agendar?servico=...), a agenda abre já no dia e horário com o serviço marcado', async () => {
  abrirPagina('https://rodriguesthebarber.com.br/agendar?servico=Platinado');
  await iniciarAgenda();
  assert.equal(servico('Platinado').getAttribute('aria-pressed'), 'true');
  assert.equal($('res-servico').textContent, 'Platinado');
  assert.equal($('agenda').dataset.passo, 'horario');
  assert.ok(estaNaTela($('bloco-dia')) && !estaNaTela($('bloco-hora')));
  assert.ok(!estaNaTela($('bloco-servico')));
  // serviço que não existe na tabela: começa do começo, sem nada marcado
  abrirPagina('https://rodriguesthebarber.com.br/agendar?servico=Inventado');
  await iniciarAgenda();
  assert.equal($('agenda').dataset.passo, 'servico');
  assert.equal(document.querySelector('.linha-servico[aria-pressed="true"]'), null);
});

test('duas telas: a lista de serviços e a reserva, onde cada escolha traz a próxima; o X volta', async () => {
  abrirPagina();
  await iniciarAgenda();
  const agenda = $('agenda');
  // 1. serviço: só a lista na tela, sem Voltar
  assert.equal(agenda.dataset.passo, 'servico');
  assert.ok(estaNaTela($('bloco-servico')));
  assert.ok(!estaNaTela($('bloco-dia')) && !estaNaTela($('bloco-hora')) && !estaNaTela($('agenda-resumo')));
  assert.ok($('agenda-voltar').hidden);
  assert.ok(!estaNaTela($('agenda-barra')));
  // 2. escolheu o serviço: vai sozinho para o dia e o horário
  clicar(servico('Corte do jaca'));
  assert.equal(agenda.dataset.passo, 'horario');
  assert.ok(!estaNaTela($('bloco-servico')) && estaNaTela($('bloco-dia')) && !estaNaTela($('bloco-hora')));
  assert.match($('topo-servico').textContent, /^Corte do jaca · R\$\s\d/);
  assert.ok(!$('agenda-voltar').hidden);
  // 3. escolheu o dia, aparecem as horas; escolheu a hora, vai para confirmar, com o resumo e o nome
  clicar(dia('2026-12-15'));
  clicar(hora('14:00'));
  assert.equal(agenda.dataset.passo, 'confirmar');
  assert.ok(estaNaTela($('agenda-resumo')) && estaNaTela($('agenda-form')));
  // o dia e a hora continuam à vista, com o resumo embaixo: dá para trocar sem voltar
  assert.ok(estaNaTela($('bloco-dia')) && estaNaTela($('bloco-hora')));
  assert.equal($('res-servico').textContent, 'Corte do jaca');
  // o X volta para a lista, com o serviço destacado; reservar de novo já cai com tudo escolhido
  clicar($('agenda-voltar'));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(agenda.dataset.passo, 'servico');
  assert.equal(servico('Corte do jaca').getAttribute('aria-pressed'), 'true');
});

test('o botão voltar do celular volta uma etapa, não sai da página', async () => {
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Corte do jaca'));
  assert.equal($('agenda').dataset.passo, 'horario');
  window.history.back();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal($('agenda').dataset.passo, 'servico');
});

test('sem "valor a combinar": serviço sem preço fixo não mostra linha de valor', async () => {
  abrirPagina();
  await iniciarAgenda();
  clicar(servico('Desenho no cabelo (freestyle)'));
  assert.ok($('res-valor').hidden);
  assert.doesNotMatch($('agenda').textContent, /a combinar/i);
  assert.equal(servico('Desenho no cabelo (freestyle)').getAttribute('aria-label'), 'Desenho no cabelo (freestyle)');
  clicar(servico('Platinado'));
  assert.ok(!$('res-valor').hidden);
  assert.match($('res-valor').textContent, /^R\$ \d/);
});

test('textos pedidos pelo Tiago: tolerância à vista antes do botão, sem "crina" e sem frase repetida', () => {
  const doc = abrirPagina();
  const aviso = doc.querySelector('#agenda-resumo .agenda-tolerancia');
  assert.ok(aviso, 'o aviso de tolerância fica no resumo da agenda');
  assert.match(aviso.textContent, /Tolerância de atraso de 5 minutos\. Passado esse tempo, o horário é cancelado e liberado para o próximo cliente\./);
  // vem antes dos dois botões de marcar (WhatsApp e reserva online)
  const posicao = aviso.compareDocumentPosition(doc.getElementById('agenda-enviar'));
  assert.ok(posicao & doc.defaultView.Node.DOCUMENT_POSITION_FOLLOWING);
  const texto = SITE.body.textContent + INICIO.body.textContent;
  assert.doesNotMatch(texto + doc.body.textContent, /crina/i);
  assert.equal(texto.match(/surpresa/gi)?.length, 1, '"surpresa" só na abertura da tabela de preços');
  assert.match(INICIO.querySelector('.recado-grito').textContent, /Tá na hora de alinhar o visual\./);
  assert.match(INICIO.querySelector('.cafe-rota').textContent, /café com canela/);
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

test('desmarcar: pergunta uma vez, libera o horário e o Tiago é avisado pelo banco', async () => {
  comMeuHorario((f) => f === 'desmarcar' && { status: 200, json: { codigo: 12, status: 'cancelado', pelo_cliente: true } });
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
  assert.match($('agenda-meus').textContent, /Horário desmarcado: Corte do jaca, amanhã, terça, 15\/12 às 14h\. Ele já está livre na agenda e o Tiago já foi avisado\./);
  assert.equal(document.querySelector('#agenda-meus a'), null); // sem botão de mandar mensagem
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), []);
  assert.equal(chamadas.filter((c) => c.funcao === 'agenda_publica').length, 2); // a agenda recarrega com o horário livre
});

test('desmarcar sem conexão: avisa e oferece falar com o Tiago, sem tirar o horário da tela', async () => {
  comMeuHorario((f) => f === 'desmarcar' && new Error('sem rede'));
  await iniciarAgenda();
  clicar(botaoMeu('desmarcar'));
  clicar(botaoMeu('sim'));
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match($('agenda-meus').textContent, /Não conseguimos falar com a agenda agora/);
  assert.match(decodeURIComponent(document.querySelector('#agenda-meus .agenda-erro a').href), /preciso remarcar ou cancelar/);
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), [PEDIDO]);
});

test('remarcar: mesmo serviço, sem pedir nome de novo, e o comprovante diz que o Tiago já sabe', async () => {
  comMeuHorario((f) => f === 'remarcar' && { status: 200, json: { codigo: 12, inicio: '2026-12-15T14:30:00', fim: '2026-12-15T15:00:00', antes: MEU.inicio } });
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
  assert.match($('feito-sub').textContent, /de antes \(amanhã, terça, 15\/12 às 14h\) já está livre e o Tiago já foi avisado/);
  assert.equal($('feito-hora').textContent, '14h30');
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

test('achar o horário em outro aparelho: fica fechado e, com WhatsApp e número do pedido, traz o cartão de volta', async () => {
  let respostaAchar = { status: 200, json: { erro: 'Não achamos horário marcado com esse WhatsApp e esse número de pedido. Confira os dois.' } };
  responder = (f) => (f === 'agenda_publica'
    ? { status: 200, json: { ocupados: [{ inicio: MEU.inicio, fim: MEU.fim }], duracoes: {}, expediente: {} } }
    : f === 'achar_horario' ? respostaAchar : { status: 200, json: {} });
  abrirPagina();
  await iniciarAgenda();
  const achar = $('agenda-achar');
  assert.ok(visivel(achar));
  assert.equal(achar.open, false); // fechado: a agenda continua limpa
  assert.ok($('agenda-meus').hidden);
  const form = $('achar-form');
  const tentar = async (tel, codigo) => {
    form.elements.telefone.value = tel;
    form.elements.codigo.value = codigo;
    form.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  };
  // telefone incompleto não chega ao banco
  await tentar('9999', '12');
  assert.ok(!chamadas.some((c) => c.funcao === 'achar_horario'));
  assert.match($('achar-erro').textContent, /Confira o WhatsApp/);
  // número errado: o banco explica
  await tentar('+55 (51) 97777-1234', '13');
  assert.deepEqual(chamadas.find((c) => c.funcao === 'achar_horario').corpo, { p_telefone: '51977771234', p_codigo: 13 });
  assert.match($('achar-erro').textContent, /Não achamos/);
  // certo: o cartão aparece com Remarcar e Desmarcar e fica guardado neste aparelho
  respostaAchar = { status: 200, json: MEU };
  await tentar('(51) 97777-1234', '12');
  assert.ok($('achar-erro').hidden);
  assert.equal(achar.open, false);
  assert.ok(visivel($('agenda-meus')));
  assert.match($('agenda-meus').textContent, /Corte do jaca.*amanhã, terça, 15\/12 às 14h.*Pedido nº 12/);
  assert.ok(botaoMeu('remarcar') && botaoMeu('desmarcar'));
  assert.deepEqual(JSON.parse(localStorage.getItem('rodrigues-pedidos')), [PEDIDO]);
});

test('sem banco, o "Achar meu horário" nem aparece', async () => {
  SUPABASE.url = '';
  abrirPagina();
  await iniciarAgenda();
  assert.ok($('agenda-achar').hidden);
});

test('tabela de preços sem "a combinar": o Freestyle aparece sem preço', () => {
  assert.doesNotMatch(SERVICOS, /a combinar/i);
  const freestyle = SITE.querySelector('.servico[data-servico="Desenho no cabelo (freestyle)"]');
  assert.ok(freestyle);
  assert.equal(freestyle.querySelector('.servico-preco'), null);
});

test('barra do celular: só o botão de agendar (os preços ficam no menu, na página Serviços)', async () => {
  for (const arquivo of ['index.html', 'servicos.html']) {
    const doc = new JSDOM(await readFile(new URL(`../${arquivo}`, import.meta.url), 'utf8')).window.document;
    const links = [...doc.querySelectorAll('#barra-agendar a')];
    assert.deepEqual(links.map((a) => a.getAttribute('href')), ['agendar'], arquivo);
    // e a tabela de preços está no menu, com essa explicação
    const servicos = doc.querySelector('#menu a[href="servicos"]');
    assert.ok(servicos, `${arquivo}: menu sem Serviços`);
    assert.match(servicos.textContent, /preço/i);
  }
});

test('seções altas também aparecem: a revelação não exige uma porcentagem da seção na tela', async () => {
  const { REVELAR } = await import('../js/efeitos.js');
  assert.equal(REVELAR.threshold, 0);
});
