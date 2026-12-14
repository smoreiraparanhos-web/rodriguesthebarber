// Testes do painel do Tiago (painel/) num navegador simulado (jsdom), com o Supabase imitado.
// O que importa aqui é o caminho na tela; quem barra acesso indevido é o banco (agenda.test.js).

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { SUPABASE } from '../js/config.js?v=47';

const PAGINA = await readFile(new URL('../painel/index.html', import.meta.url), 'utf8');
const SITE = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const AGORA = Date.parse('2026-12-14T13:00:00Z'); // segunda, 10h em Brasília
let vez = 0;

let pedidos; // { metodo, caminho, corpo }
let banco; // dados que o "Supabase" devolve

function abrir({ logado = false } = {}) {
  const dom = new JSDOM(PAGINA, { url: 'https://rodriguesthebarber.com.br/painel/', pretendToBeVisual: true });
  const w = dom.window;
  w.confirm = () => true;
  Object.assign(globalThis, {
    window: w, document: w.document, localStorage: w.localStorage, DOMParser: w.DOMParser, Option: w.Option,
    confirm: w.confirm,
  });
  if (logado) localStorage.setItem('rodrigues-painel-sessao', JSON.stringify({ access_token: 'tk', refresh_token: 'rt', expires_at: AGORA / 1000 + 3600, email: 'tiago@exemplo.com' }));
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
      { id: 1, codigo: 1, nome: 'João Pedro', telefone: '51977771234', servico: 'Corte do jaca', inicio: '2026-12-14T14:00:00', fim: '2026-12-14T14:30:00', status: 'reservado', origem: 'site' },
      { id: 2, codigo: 2, nome: 'Seu Antônio', telefone: '51988887777', servico: 'Barba aparada', inicio: '2026-12-14T11:00:00', fim: '2026-12-14T11:30:00', status: 'confirmado', origem: 'painel' },
    ],
    bloqueios: [{ id: 9, inicio: '2026-12-14T12:00:00', fim: '2026-12-14T13:00:00', motivo: 'almoço' }],
    duracoes: [{ servico: 'Barba aparada', minutos: 60 }],
  };
  globalThis.fetch = async (url, opcoes = {}) => {
    if (!url.startsWith('https://')) return { ok: true, status: 200, text: async () => SITE }; // ../index.html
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
      if (st?.startsWith('eq.')) lista = lista.filter((r) => r.status === st.slice(3));
      if (st?.startsWith('neq.')) lista = lista.filter((r) => r.status !== st.slice(4));
      if (u.searchParams.get('select') === 'inicio') lista = lista.map((r) => ({ inicio: r.inicio }));
      return resposta(200, lista);
    }
    if (tabela === 'agendamentos' && metodo === 'PATCH') {
      banco.reservas.find((r) => `id=eq.${r.id}` === u.search.slice(1)).status = corpo.status;
      return resposta(204);
    }
    if (tabela === 'bloqueios' && metodo === 'GET') return resposta(200, banco.bloqueios);
    if (tabela === 'rpc/marcar_pelo_painel') return resposta(200, { codigo: 3 });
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
  assert.match($('resumo-dia').textContent, /^2 clientes · aberto das 9h às 20h$/);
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

test('reserva nova do site: confirmar, cancelar e falar com o cliente', async () => {
  await abrir({ logado: true });
  const joao = document.querySelector('#lista-dia li[data-id="1"]');
  assert.match(joao.querySelector('.item-selos').textContent, /Esperando confirmar/);
  assert.match(joao.querySelector('[data-acao="whats"]').href, /^https:\/\/wa\.me\/5551977771234\?text=/);
  clicar(joao.querySelector('[data-acao="confirmar"]'));
  await esperar();
  assert.deepEqual(pedidos.find((p) => p.metodo === 'PATCH').corpo, { status: 'confirmado' });
  // depois do banco confirmar, o aviso ao cliente fica a um toque, com a mensagem pronta
  assert.ok(!$('avisar').hidden);
  assert.equal($('avisar-link').textContent, 'Avisar João no WhatsApp');
  assert.match(decodeURIComponent($('avisar-link').href), /está confirmado: hoje, 14 de dezembro às 14h, Corte do jaca/);
  const depois = document.querySelector('#lista-dia li[data-id="1"]');
  assert.ok(depois.querySelector('[data-acao="confirmar"]').hidden);
  clicar(depois.querySelector('[data-acao="cancelar"]'));
  await esperar();
  assert.match(decodeURIComponent($('avisar-link').href), /foi cancelado\. Para marcar outro/);
  assert.ok(document.querySelector('#lista-dia li[data-id="1"]').classList.contains('cancelado'));
  assert.match($('resumo-dia').textContent, /^1 cliente ·/);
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
  assert.deepEqual(p.corpo, { p_nome: 'Carlos', p_telefone: '51 99999-0000', p_servico: 'Barba aparada', p_inicio: '2026-12-14T16:00:00' });
  assert.ok(f.hidden);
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

test('pedidos de outros dias aparecem no topo e saem de lá ao confirmar', async () => {
  banco.reservas.push({ id: 5, codigo: 5, nome: 'Marcos Lima', telefone: '51966665555', servico: 'Corte social', inicio: '2026-12-18T17:30:00', fim: '2026-12-18T18:00:00', status: 'reservado', origem: 'site' });
  await abrir({ logado: true });
  assert.ok(!$('pendentes').hidden);
  assert.equal($('titulo-pendentes').textContent, '2 pedidos esperando você confirmar');
  const marcos = document.querySelector('#lista-pendentes li[data-id="5"]');
  assert.equal(marcos.querySelector('.item-hora small').textContent, 'sex, 18/12'); // o dia aparece junto
  clicar(marcos.querySelector('[data-acao="confirmar"]'));
  await esperar();
  assert.equal($('titulo-pendentes').textContent, '1 pedido esperando você confirmar');
  assert.equal($('avisar-texto').textContent, 'Marcos Lima está confirmado para sex, 18/12 às 17h30.');
  assert.match($('avisar-link').href, /^https:\/\/wa\.me\/5551966665555\?text=/);
});

test('sem pedidos esperando, o bloco do topo some', async () => {
  banco.reservas = banco.reservas.filter((r) => r.status !== 'reservado');
  await abrir({ logado: true });
  assert.ok($('pendentes').hidden);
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
  clicar(document.querySelector('#lista-dia > li.livre [data-hora="13:00"]'));
  assert.ok(!$('form-marcar').hidden);
  assert.equal($('form-marcar').elements.hora.value, '13:00');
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
