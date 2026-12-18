// Testes do painel do Tiago (painel/) num navegador simulado (jsdom), com o Supabase imitado.
// O que importa aqui é o caminho na tela; quem barra acesso indevido é o banco (agenda.test.js).

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { SUPABASE, AVISOS } from '../js/config.js?v=50';

const PAGINA = await readFile(new URL('../painel/index.html', import.meta.url), 'utf8');
const SITE = await readFile(new URL('../servicos.html', import.meta.url), 'utf8');
const AGORA = Date.parse('2026-12-14T13:00:00Z'); // segunda, 10h em Brasília
let vez = 0;

let pedidos; // { metodo, caminho, corpo }
let banco; // dados que o "Supabase" devolve

function abrir({ logado = false, url = 'https://rodriguesthebarber.com.br/painel/', antes } = {}) {
  const dom = new JSDOM(PAGINA, { url, pretendToBeVisual: true });
  const w = dom.window;
  w.confirm = () => true;
  antes?.(w);
  Object.assign(globalThis, {
    window: w, document: w.document, localStorage: w.localStorage, DOMParser: w.DOMParser, Option: w.Option,
    confirm: w.confirm,
  });
  // o Node já tem um navigator próprio, só de leitura: troca pelo da página
  Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true, writable: true });
  if (logado) localStorage.setItem('rodrigues-painel-sessao', JSON.stringify({ access_token: 'tk', refresh_token: 'rt', expires_at: Date.now() / 1000 + 3600, email: 'tiago@exemplo.com' }));
  return import(`../painel/painel.js?v=42&vez=${vez++}`).then(esperar);
}
const esperar = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const $ = (id) => document.getElementById(id);
const clicar = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
const enviar = (form) => form.dispatchEvent(new window.Event('submit', { cancelable: true }));
const resposta = (status, json) => ({ ok: status < 300, status, text: async () => (json === undefined ? '' : JSON.stringify(json)) });

beforeEach(() => {
  mock.timers.enable({ apis: ['Date', 'setInterval'], now: AGORA });
  SUPABASE.url = 'https://abcdefgh.supabase.co';
  SUPABASE.chave = 'chave-publica-de-teste-bem-comprida';
  pedidos = [];
  banco = {
    admin: true,
    senhaCerta: 'segredo',
    reservas: [
      { id: 1, codigo: 1, nome: 'João Pedro', telefone: '51977771234', servico: 'Corte do jaca', inicio: '2026-12-14T14:00:00', fim: '2026-12-14T14:30:00', status: 'confirmado', origem: 'site', visto_em: null },
      { id: 2, codigo: 2, nome: 'Seu Antônio', telefone: '51988887777', servico: 'Barba aparada', inicio: '2026-12-14T11:00:00', fim: '2026-12-14T11:30:00', status: 'confirmado', origem: 'painel', visto_em: '2026-12-13T10:00:00Z' },
    ],
    bloqueios: [{ id: 9, inicio: '2026-12-14T12:00:00', fim: '2026-12-14T13:00:00', motivo: 'almoço' }],
    duracoes: [{ servico: 'Barba aparada', minutos: 60 }],
    faltas: [], // telefones de reservas antigas com status "faltou"
    celulares: [],
  };
  AVISOS.vapidPublica = '';
  globalThis.fetch = async (url, opcoes = {}) => {
    if (!url.startsWith('https://')) return { ok: true, status: 200, text: async () => SITE }; // ../servicos.html
    const u = new URL(url);
    const caminho = u.pathname + u.search;
    const corpo = opcoes.body ? JSON.parse(opcoes.body) : undefined;
    const metodo = opcoes.method || 'GET';
    pedidos.push({ metodo, caminho, corpo, auth: opcoes.headers.Authorization });
    if (u.pathname === '/auth/v1/token') {
      return corpo.password === banco.senhaCerta
        ? resposta(200, { access_token: 'tk', refresh_token: 'rt', expires_at: AGORA / 1000 + 3600, user: { email: corpo.email } })
        : resposta(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' });
    }
    if (u.pathname === '/auth/v1/logout') return resposta(204);
    const tabela = u.pathname.replace('/rest/v1/', '');
    if (tabela === 'admins') return resposta(200, banco.admin ? [{ nome: 'Tiago' }] : []);
    if (tabela === 'rpc/limpar_antigos') return resposta(200, 0);
    if (tabela === 'expediente') return resposta(200, [1, 2, 3, 4, 5, 6].map((s) => ({ semana: s, abre: '09:00:00', fecha: '20:00:00' })).concat({ semana: 0, abre: '09:00:00', fecha: '12:00:00' }));
    if (tabela === 'duracoes' && metodo === 'GET') return resposta(200, banco.duracoes);
    if (tabela === 'agendamentos' && metodo === 'GET') {
      // imita os filtros que o painel usa: período (inicio=gte./lt.), status e colunas
      let lista = [...banco.reservas].sort((a, b) => a.inicio.localeCompare(b.inicio));
      for (const f of u.searchParams.getAll('inicio')) {
        const [op, valor] = [f.slice(0, f.indexOf('.')), f.slice(f.indexOf('.') + 1)];
        lista = lista.filter((r) => (op === 'gte' ? r.inicio >= valor : r.inicio < valor));
      }
      const st = u.searchParams.get('status');
      if (st === 'eq.faltou') {
        const tels = u.searchParams.get('telefone').slice(4, -1).split(',');
        return resposta(200, banco.faltas.filter((t) => tels.includes(t)).map((telefone) => ({ telefone })));
      }
      if (st?.startsWith('eq.')) lista = lista.filter((r) => r.status === st.slice(3));
      if (st?.startsWith('neq.')) lista = lista.filter((r) => r.status !== st.slice(4));
      if (u.searchParams.get('visto_em') === 'is.null') lista = lista.filter((r) => !r.visto_em);
      if (u.searchParams.get('select') === 'inicio') lista = lista.map((r) => ({ inicio: r.inicio }));
      return resposta(200, lista);
    }
    if (tabela === 'agendamentos' && metodo === 'PATCH') {
      banco.reservas.find((r) => `id=eq.${r.id}` === u.search.slice(1)).status = corpo.status;
      return resposta(204);
    }
    if (tabela === 'bloqueios' && metodo === 'GET') return resposta(200, banco.bloqueios);
    if (tabela === 'pedidos_site') {
      return banco.pedidosSite ? resposta(200, banco.pedidosSite)
        : resposta(404, { code: 'PGRST205', message: "Could not find the table 'public.pedidos_site' in the schema cache" });
    }
    if (tabela === 'rpc/marcar_pelo_painel') {
      const inicio = corpo.p_inicio;
      const fim = new Date(Date.parse(`${inicio}Z`) + (corpo.p_minutos || 30) * 60000).toISOString().slice(0, 19);
      banco.reservas.push({ id: 30, codigo: 30, nome: corpo.p_nome || 'Cliente da casa', telefone: corpo.p_telefone || null, servico: corpo.p_servico || 'Atendimento', inicio, fim, status: 'confirmado', origem: 'painel', visto_em: 'x' });
      return resposta(200, { codigo: 30 });
    }
    if (tabela === 'rpc/marcar_vistas') { for (const r of banco.reservas) r.visto_em ||= 'x'; return resposta(200, 1); }
    if (tabela === 'avisos_celular' && metodo === 'POST') { banco.celulares.push(corpo); return resposta(201); }
    return resposta(204);
  };
});
afterEach(() => mock.timers.reset());

test('sem config, o painel explica que a agenda ainda não foi ligada', async () => {
  SUPABASE.url = '';
  await abrir();
  assert.ok(!$('sem-config').hidden);
  assert.equal(pedidos.length, 0);
});

test('senha errada mostra o erro; senha certa abre a agenda de hoje', async () => {
  await abrir();
  assert.ok(!$('tela-entrar').hidden);
  const f = $('form-entrar');
  f.elements.email.value = 'tiago@exemplo.com';
  f.elements.senha.value = 'errada';
  enviar(f);
  await esperar();
  assert.equal($('erro-entrar').textContent, 'E-mail ou senha não conferem.');
  f.elements.senha.value = 'segredo';
  enviar(f);
  await esperar();
  assert.ok(!$('tela-painel').hidden);
  assert.equal(f.elements.senha.value, ''); // a senha não fica no campo
  assert.match($('titulo-dia').textContent, /^Hoje, 14 de dezembro$/);
  assert.match($('resumo-dia').textContent, /^2 clientes · R\$ 80 previstos · aberto das 9h às 20h$/, 'a previsão do dia vem da tabela de preços do site');
  const linhas = [...document.querySelectorAll('#lista-dia > li:not(.livre)')].map((li) => li.querySelector('.item-hora strong').textContent);
  assert.deepEqual(linhas, ['11h', '12h', '14h']); // em ordem, com o almoço no meio
  assert.ok(pedidos.some((p) => p.caminho === '/rest/v1/rpc/limpar_antigos'));
  assert.ok(pedidos.filter((p) => p.caminho.startsWith('/rest/')).every((p) => p.auth === 'Bearer tk'));
});

test('conta que não é da barbearia não entra', async () => {
  banco.admin = false;
  await abrir({ logado: true });
  assert.ok(!$('tela-entrar').hidden);
  assert.match($('erro-entrar').textContent, /não tem acesso/);
  assert.equal(localStorage.getItem('rodrigues-painel-sessao'), null);
});

test('reserva do site já chega marcada: selo de nova, sem botão de confirmar; cancelar avisa o cliente', async () => {
  await abrir({ logado: true });
  const joao = document.querySelector('#lista-dia li[data-id="1"]');
  assert.match(joao.querySelector('.item-selos').textContent, /^NovaPelo site/);
  assert.equal(joao.querySelector('[data-acao="confirmar"]'), null);
  assert.match(joao.querySelector('[data-acao="whats"]').href, /^https:\/\/wa\.me\/5551977771234\?text=/);
  assert.ok(joao.querySelector('[data-acao="faltou"]').hidden); // ainda não chegou a hora
  clicar(joao.querySelector('[data-acao="cancelar"]'));
  await esperar();
  assert.deepEqual(pedidos.find((p) => p.metodo === 'PATCH').corpo, { status: 'cancelado' });
  // depois do banco cancelar, o recado ao cliente fica a um toque, com a mensagem pronta
  assert.ok(!$('avisar').hidden);
  assert.equal($('avisar-link').textContent, 'Avisar João pelo WhatsApp');
  assert.match($('avisar-texto').textContent, /WhatsApp deste celular/);
  assert.match(decodeURIComponent($('avisar-link').href), /foi cancelado\. Para marcar outro/);
  assert.ok(document.querySelector('#lista-dia li[data-id="1"]').classList.contains('cancelado'));
  assert.match($('resumo-dia').textContent, /^1 cliente ·/);
});

test('o que o cliente mudou pelo site aparece no painel: remarcada mostra o horário antigo, desmarcada mostra quem desmarcou', async () => {
  banco.reservas.push(
    { id: 5, codigo: 5, nome: 'Rafa', telefone: '51944443333', servico: 'Corte do jaca', inicio: '2026-12-14T16:00:00', fim: '2026-12-14T16:30:00', status: 'confirmado', origem: 'site', visto_em: null, remarcado_de: '2026-12-14T15:00:00' },
    { id: 6, codigo: 6, nome: 'Léo', telefone: '51933332222', servico: 'Corte do jaca', inicio: '2026-12-14T17:00:00', fim: '2026-12-14T17:30:00', status: 'cancelado', origem: 'site', visto_em: null, cancelado_por: 'cliente' });
  await abrir({ logado: true });
  const rafa = document.querySelector('#lista-dia li[data-id="5"]').querySelector('.item-selos').textContent;
  assert.match(rafa, /^Remarcada/);
  assert.match(rafa, /Era seg, 14\/12 às 15h/);
  const leo = document.querySelector('#lista-dia li[data-id="6"]').querySelector('.item-selos').textContent;
  assert.match(leo, /Cliente desmarcou/);
  assert.doesNotMatch(leo, /^Nova/);
});

test('marcar cliente: horários ocupados aparecem bloqueados e o pedido vai certo', async () => {
  await abrir({ logado: true });
  clicar($('abrir-marcar'));
  const f = $('form-marcar');
  assert.ok(!f.hidden);
  f.elements.servico.value = 'Barba aparada';
  f.elements.servico.dispatchEvent(new window.Event('change'));
  const ocupadas = [...f.elements.hora.options].filter((o) => o.disabled).map((o) => o.value);
  assert.deepEqual(ocupadas, ['10:30', '11:00', '13:30', '14:00']); // Barba aparada = 60 min
  f.elements.nome.value = 'Carlos';
  f.elements.telefone.value = '51 99999-0000';
  f.elements.hora.value = '16:00';
  enviar(f);
  await esperar();
  const p = pedidos.find((x) => x.caminho === '/rest/v1/rpc/marcar_pelo_painel');
  assert.deepEqual(p.corpo, { p_nome: 'Carlos', p_telefone: '51 99999-0000', p_servico: 'Barba aparada', p_inicio: '2026-12-14T16:00:00', p_minutos: null });
  assert.ok(f.hidden);
});

test('marcar com nome: só o horário é obrigatório, e dá para escolher o tempo na cadeira', async () => {
  await abrir({ logado: true });
  clicar($('abrir-marcar'));
  const f = $('form-marcar');
  assert.ok(!f.elements.nome.required && !f.elements.telefone.required);
  assert.equal(f.elements.servico.value, ''); // "Não sei ainda"
  f.elements.minutos.value = '90';
  f.elements.minutos.dispatchEvent(new window.Event('change'));
  // 90 min às 10h cruzaria com o Seu Antônio às 11h
  assert.ok(f.elements.hora.querySelector('option[value="10:00"]').disabled);
  f.elements.hora.value = '15:00';
  enviar(f);
  await esperar();
  const p = pedidos.find((x) => x.caminho === '/rest/v1/rpc/marcar_pelo_painel');
  assert.deepEqual(p.corpo, { p_nome: '', p_telefone: '', p_servico: '', p_inicio: '2026-12-14T15:00:00', p_minutos: 90 });
  // aparece na lista como cliente da casa, sem WhatsApp
  const novo = document.querySelector('#lista-dia li[data-id="30"]');
  assert.equal(novo.querySelector('.item-nome').textContent, 'Cliente da casa');
  assert.equal(novo.querySelector('.item-servico').textContent, 'Atendimento');
  assert.ok(novo.querySelector('[data-acao="whats"]').hidden);
});

test('folga de dia inteiro e duração de serviço', async () => {
  await abrir({ logado: true });
  clicar(document.querySelector('.aba[data-aba="bloqueios"]'));
  await esperar();
  const f = $('form-bloquear');
  f.elements.dia.value = '2026-12-20';
  f.elements.motivo.value = 'folga';
  enviar(f);
  await esperar();
  assert.deepEqual(pedidos.find((p) => p.metodo === 'POST' && p.caminho === '/rest/v1/bloqueios').corpo,
    { inicio: '2026-12-20T00:00:00', fim: '2026-12-21T00:00:00', motivo: 'folga' });

  clicar(document.querySelector('.aba[data-aba="servicos"]'));
  const linhas = [...document.querySelectorAll('#lista-servicos .item')];
  assert.ok(linhas.length > 5); // lidos da tabela de preços do site
  const barba = linhas.find((li) => li.querySelector('.item-nome').textContent === 'Barba aparada');
  assert.equal(barba.querySelector('select').value, '60');
  const jaca = linhas.find((li) => li.querySelector('.item-nome').textContent === 'Corte do jaca');
  jaca.querySelector('select').value = '90';
  jaca.querySelector('select').dispatchEvent(new window.Event('change'));
  await esperar();
  const salvo = pedidos.find((p) => p.caminho.startsWith('/rest/v1/duracoes?on_conflict'));
  assert.deepEqual(salvo.corpo, { servico: 'Corte do jaca', minutos: 90 });
  assert.equal(jaca.querySelector('.salvo').textContent, 'Salvo');
});

test('reservas novas de outros dias aparecem no topo e saem de lá com "Ok, vi"', async () => {
  banco.reservas.push({ id: 5, codigo: 5, nome: 'Marcos Lima', telefone: '51966665555', servico: 'Corte social', inicio: '2026-12-18T17:30:00', fim: '2026-12-18T18:00:00', status: 'confirmado', origem: 'site', visto_em: null });
  await abrir({ logado: true });
  assert.ok(!$('novas').hidden);
  assert.equal($('titulo-novas').textContent, '2 reservas novas pelo site');
  const marcos = document.querySelector('#lista-novas li[data-id="5"]');
  assert.equal(marcos.querySelector('.item-hora small').textContent, 'sex, 18/12'); // o dia aparece junto
  clicar($('vi-novas'));
  await esperar();
  assert.ok(pedidos.some((p) => p.caminho === '/rest/v1/rpc/marcar_vistas'));
  assert.ok($('novas').hidden);
  assert.doesNotMatch(document.querySelector('#lista-dia li[data-id="1"] .item-selos').textContent, /Nova/);
});

test('sem reserva nova, o bloco do topo some', async () => {
  for (const r of banco.reservas) r.visto_em = 'x';
  await abrir({ logado: true });
  assert.ok($('novas').hidden);
});

test('semana: 7 dias com clientes por dia, e um toque abre o dia', async () => {
  banco.reservas.push({ id: 6, codigo: 6, nome: 'Ana', telefone: '51955554444', servico: 'Corte do jaca', inicio: '2026-12-16T10:00:00', fim: '2026-12-16T10:30:00', status: 'confirmado', origem: 'site' },
    { id: 7, codigo: 7, nome: 'Bia', telefone: '51955554443', servico: 'Corte do jaca', inicio: '2026-12-16T11:00:00', fim: '2026-12-16T11:30:00', status: 'cancelado', origem: 'site' });
  await abrir({ logado: true });
  const dias = [...$('semana').children];
  assert.equal(dias.length, 7);
  assert.deepEqual(dias.map((b) => b.querySelector('.semana-nome').textContent), ['Hoje', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']);
  assert.deepEqual(dias.map((b) => b.querySelector('.semana-nota').textContent), ['2', '0', '1', '0', '0', '0', '0']); // cancelado não conta
  assert.equal(dias[0].getAttribute('aria-current'), 'date');
  clicar(dias[2]);
  await esperar();
  assert.match($('titulo-dia').textContent, /^Quarta, 16 de dezembro$/);
  assert.equal(dias[2].getAttribute('aria-current'), 'date');
  assert.equal(dias[0].getAttribute('aria-current'), null);
});

test('horários livres do dia aparecem entre os clientes e levam a marcar', async () => {
  await abrir({ logado: true }); // agora são 10h de segunda
  const livres = [...document.querySelectorAll('#lista-dia > li.livre')].map((li) => `${li.querySelector('.item-hora strong').textContent}-${li.querySelector('.item-hora small').textContent}`);
  assert.deepEqual(livres, ['10h-até 11h', '11h30-até 12h', '13h-até 14h', '14h30-até 20h']);
  clicar(document.querySelector('#lista-dia > li.livre [data-acao="marcar-livre"][data-hora="13:00"]'));
  assert.ok(!$('form-marcar').hidden);
  assert.equal($('form-marcar').elements.hora.value, '13:00');
});

test('horário livre: um toque em "Ocupar 30 min" marca na hora, sem nome', async () => {
  await abrir({ logado: true });
  clicar(document.querySelector('#lista-dia > li.livre [data-acao="ocupar-livre"][data-hora="13:00"]'));
  await esperar();
  const p = pedidos.find((x) => x.caminho === '/rest/v1/rpc/marcar_pelo_painel');
  assert.deepEqual(p.corpo, { p_nome: '', p_telefone: '', p_servico: '', p_inicio: '2026-12-14T13:00:00', p_minutos: 30 });
  const livres = [...document.querySelectorAll('#lista-dia > li.livre')].map((li) => li.querySelector('.item-hora strong').textContent);
  assert.ok(!livres.includes('13h'));
});

test('agora: livre até o próximo cliente, e "cliente chegou" ocupa a meia hora em curso', async () => {
  await abrir({ logado: true }); // 10h, Seu Antônio às 11h
  assert.ok(!$('agora').hidden);
  assert.equal($('agora-texto').textContent, 'Livre até 11h');
  assert.equal($('agora-depois').textContent, 'Próximo: Seu Antônio, 11h · Barba aparada');
  assert.equal($('ocupar-agora').textContent, 'Cliente chegou: ocupar até 10h30');
  clicar($('ocupar-agora'));
  await esperar();
  const p = pedidos.find((x) => x.caminho === '/rest/v1/rpc/marcar_pelo_painel');
  assert.deepEqual(p.corpo, { p_nome: '', p_telefone: '', p_servico: '', p_inicio: '2026-12-14T10:00:00', p_minutos: 30 });
  assert.equal($('agora-texto').textContent, 'Cliente da casa até 10h30');
});

test('agora: 20 minutos depois da meia hora, ocupa uma hora; com alguém na cadeira, entra logo depois', async () => {
  mock.timers.setTime(Date.parse('2026-12-14T13:50:00Z')); // 10h50
  await abrir({ logado: true });
  assert.equal($('ocupar-agora').textContent, 'Cliente chegou: ocupar até 11h'); // até 11h30 cruzaria com o Seu Antônio
  mock.timers.setTime(Date.parse('2026-12-14T13:15:00Z')); // 10h15: 10h às 11h cabe inteiro
  await abrir({ logado: true });
  assert.equal($('ocupar-agora').textContent, 'Cliente chegou: ocupar até 11h');
  mock.timers.setTime(Date.parse('2026-12-14T14:10:00Z')); // 11h10, Seu Antônio na cadeira
  await abrir({ logado: true });
  assert.equal($('agora-texto').textContent, 'Seu Antônio até 11h30');
  assert.equal($('ocupar-agora').textContent, 'Ocupar 11h30 às 12h');
});

test('agora só aparece no dia de hoje', async () => {
  await abrir({ logado: true });
  clicar($('dia-depois'));
  await esperar();
  assert.ok($('agora').hidden);
});

test('"Não veio" aparece depois da hora, fica anotado e marca o cliente na próxima vez', async () => {
  mock.timers.setTime(Date.parse('2026-12-14T17:10:00Z')); // 14h10: João era às 14h
  banco.faltas = ['51977771234'];
  await abrir({ logado: true });
  const joao = document.querySelector('#lista-dia li[data-id="1"]');
  assert.match(joao.querySelector('.item-selos').textContent, /Já faltou 1 vez/);
  assert.ok(joao.querySelector('[data-acao="cancelar"]').hidden);
  clicar(joao.querySelector('[data-acao="faltou"]'));
  await esperar();
  assert.deepEqual(pedidos.find((p) => p.metodo === 'PATCH').corpo, { status: 'faltou' });
  assert.ok($('avisar').hidden); // não manda recado para quem faltou
  const depois = document.querySelector('#lista-dia li[data-id="1"]');
  assert.ok(depois.classList.contains('faltou'));
  assert.match(depois.querySelector('.item-selos').textContent, /Não veio/);
});

test('o toque no aviso abre o dia da reserva (?dia=)', async () => {
  await abrir({ logado: true, url: 'https://rodriguesthebarber.com.br/painel/?dia=2026-12-16' });
  assert.match($('titulo-dia').textContent, /^Quarta, 16 de dezembro$/);
  assert.equal(document.querySelector('#semana [aria-current="date"]').dataset.dia, '2026-12-16');
});

test('aviso no celular: sem a chave VAPID no config, o cartão não aparece', async () => {
  await abrir({ logado: true });
  assert.ok($('celular').hidden);
});

test('aviso no celular: liga, grava o aparelho no banco e mostra como ligado', async () => {
  AVISOS.vapidPublica = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
  let inscrita = null;
  const inscricao = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe: async () => true };
  const pushManager = { getSubscription: async () => inscrita, subscribe: async (o) => { assert.equal(o.applicationServerKey.length, 65); inscrita = inscricao; return inscricao; } };
  const registro = { pushManager };
  await abrir({
    logado: true,
    antes: (w) => {
      Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: async (url) => { assert.equal(url, 'sw.js?v=49'); return registro; }, ready: Promise.resolve(registro) } });
      w.PushManager = function PushManager() {};
      w.Notification = { permission: 'default', requestPermission: async () => { w.Notification.permission = 'granted'; return 'granted'; } };
      globalThis.Notification = w.Notification;
    },
  });
  assert.ok(!$('celular').hidden);
  assert.ok(!$('celular-ligar').hidden);
  clicar($('celular-ligar'));
  await esperar();
  assert.deepEqual(banco.celulares, [{ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', p256dh: 'p'.repeat(87), auth: 'a'.repeat(22), aparelho: 'Celular, Safari' }]);
  assert.ok(pedidos.some((p) => p.caminho === '/rest/v1/avisos_celular?on_conflict=endpoint'));
  assert.ok($('celular-ligar').hidden && !$('celular-desligar').hidden);
  assert.match($('celular-texto').textContent, /^Avisos ligados neste celular/);
  delete globalThis.Notification;
});

test('dia que já passou não mostra horário livre', async () => {
  await abrir({ logado: true });
  clicar($('dia-antes'));
  await esperar();
  assert.equal(document.querySelectorAll('#lista-dia > li.livre').length, 0);
});

test('folgas: o dia começa vazio e os próximos feriados aparecem', async () => {
  await abrir({ logado: true });
  clicar(document.querySelector('.aba[data-aba="bloqueios"]'));
  await esperar();
  const f = $('form-bloquear');
  assert.equal(f.elements.dia.value, '');
  enviar(f);
  await esperar();
  assert.equal(f.querySelector('.erro').textContent, 'Escolha o dia.');
  assert.ok(!pedidos.some((p) => p.metodo === 'POST' && p.caminho === '/rest/v1/bloqueios'));
  const feriados = [...$('lista-feriados').children].map((li) => li.textContent);
  assert.deepEqual(feriados.slice(0, 3), ['sex, 25/12 · Natal', 'sex, 1/1 · Confraternização Universal', 'sex, 26/3 · Sexta-feira Santa']);
});

test('tempo salvo de serviço que saiu da tabela: aviso na aba e botão para apagar', async () => {
  banco.duracoes.push({ servico: 'Corte antigo', minutos: 90 });
  await abrir({ logado: true });
  const aba = document.querySelector('.aba[data-aba="servicos"]');
  assert.ok(aba.classList.contains('alerta'));
  clicar(aba);
  assert.ok(!$('sem-tabela').hidden);
  const item = $('lista-sem-tabela').querySelector('li');
  assert.equal(item.querySelector('.item-nome').textContent, 'Corte antigo (1h30)');
  clicar(item.querySelector('button'));
  await esperar();
  assert.ok(pedidos.some((p) => p.metodo === 'DELETE' && p.caminho === `/rest/v1/duracoes?servico=eq.${encodeURIComponent('Corte antigo')}`));
  assert.ok($('sem-tabela').hidden);
  assert.ok(!aba.classList.contains('alerta'));
});

test('previsão do dia: soma os preços da tabela e avisa quem ficou sem valor', async () => {
  await abrir();
  const { previsao } = await import(`../painel/painel.js?v=42&vez=${vez - 1}`);
  const precos = new Map([['Corte do jaca', 45], ['Barba aparada', 35]]);
  assert.equal(previsao([{ servico: 'Corte do jaca' }, { servico: 'Barba aparada' }], precos), 'R$ 80 previstos');
  assert.equal(previsao([{ servico: 'Corte do jaca' }, { servico: 'Atendimento' }], precos), 'R$ 45 previstos (1 sem valor)');
  assert.equal(previsao([{ servico: 'Atendimento' }], precos), '', 'sem nenhum valor, não mostra conta');
  assert.equal(previsao([], precos), '');
});

test('aba Pedidos: histórico do site, do mais novo para o mais antigo, na hora de Brasília', async () => {
  banco.pedidosSite = [
    { id: 2, servico: 'Corte do jaca', inicio: '2026-12-16T15:00:00', criado_em: '2026-12-14T12:05:00+00:00' },
    { id: 1, servico: 'Barba aparada', inicio: '2026-12-15T09:30:00', criado_em: '2026-12-13T22:40:00+00:00' },
  ];
  await abrir({ logado: true });
  clicar(document.querySelector('.aba[data-aba="pedidos"]'));
  await esperar();
  assert.ok(!$('aba-pedidos').hidden && $('aba-agenda').hidden);
  const itens = [...$('lista-pedidos').children].map((li) => li.textContent);
  assert.equal(itens.length, 2);
  assert.match(itens[0], /15h.*qua, 16\/12.*Corte do jaca.*pedido seg, 14\/12 às 9h05/);
  assert.match(itens[1], /9h30.*ter, 15\/12.*Barba aparada.*pedido dom, 13\/12 às 19h40/);
  assert.ok($('pedidos-vazio').hidden);
  // só lê: nenhum botão de confirmar ou recusar
  assert.equal($('lista-pedidos').querySelectorAll('button').length, 0);
  const pedido = pedidos.find((p) => p.caminho.startsWith('/rest/v1/pedidos_site'));
  assert.match(decodeURIComponent(pedido.caminho), /criado_em=gte\.2026-11-14T13:00:00/);
});

test('aba Pedidos sem a tabela no banco: explica o que falta, sem erro vermelho', async () => {
  await abrir({ logado: true });
  clicar(document.querySelector('.aba[data-aba="pedidos"]'));
  await esperar();
  assert.match($('pedidos-vazio').textContent, /ainda não foi ligado/);
  assert.ok(!$('pedidos-vazio').hidden);
  assert.ok($('erro-geral').hidden);
});
