// Painel do Tiago: a agenda do dia, folgas e a duração de cada serviço.
// Tudo o que vem do banco entra na tela como texto (textContent), nunca como HTML.

import * as api from './api.js?v=47';
import { feriado } from '../js/horario.js?v=42';

const $ = (id) => document.getElementById(id);
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DURACOES = [30, 60, 90, 120, 150, 180, 210, 240];
const ATUALIZAR_A_CADA = 60000; // a agenda do dia se atualiza sozinha a cada minuto

// ---------- datas, sempre no horário de Brasília ----------
function hoje() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const semana = (data) => new Date(`${data}T12:00:00Z`).getUTCDay();
const minutos = (texto) => Number(texto.slice(11, 13)) * 60 + Number(texto.slice(14, 16)); // "AAAA-MM-DDTHH:MM:SS"
const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const horaTexto = (min) => (min % 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min / 60}h`);
const horaDe = (texto) => horaTexto(minutos(texto));
const doRelogio = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); // "09:00:00" → 540
function nomeDoDia(data) {
  const [, m, d] = data.split('-').map(Number);
  const rotulo = data === hoje() ? 'Hoje' : data === somarDias(hoje(), 1) ? 'Amanhã' : DIAS[semana(data)].replace(/^./, (c) => c.toUpperCase());
  return `${rotulo}, ${d} de ${MESES[m - 1]}`;
}
const dataCurta = (data) => `${DIAS[semana(data)].slice(0, 3)}, ${Number(data.slice(8))}/${Number(data.slice(5, 7))}`; // "seg, 15/12"
const telefoneTexto = (t) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;
const criar = (tag, classe, texto = '') => Object.assign(document.createElement(tag), { className: classe, textContent: texto });

// ---------- estado ----------
const estado = { data: hoje(), servicos: [], duracoes: new Map(), expediente: new Map(), reservas: [], relogio: null };

function mostrarTela(id) {
  for (const t of ['sem-config', 'tela-entrar', 'tela-painel']) $(t).hidden = t !== id;
  $('sair').hidden = id !== 'tela-painel';
}
function erroEm(alvo, texto) { alvo.textContent = texto || ''; alvo.hidden = !texto; }
// erro de qualquer ação: se a sessão acabou, volta para o login
function tratar(e, alvo = $('erro-geral')) {
  if (e?.sairDaConta) { pararRelogio(); mostrarTela('tela-entrar'); erroEm($('erro-entrar'), e.message); return; }
  erroEm(alvo, e?.message || 'Algo deu errado. Tente de novo.');
}
// botão ocupado enquanto o banco responde: evita dois toques
async function ocupado(botao, tarefa) {
  if (botao.disabled) return;
  botao.disabled = true;
  try { await tarefa(); } finally { botao.disabled = false; }
}

// ---------- login ----------
$('form-entrar').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  ocupado(f.querySelector('button'), async () => {
    erroEm($('erro-entrar'), '');
    const email = f.elements.email.value.trim();
    if (!email || !f.elements.senha.value) { erroEm($('erro-entrar'), 'Preencha e-mail e senha.'); return; }
    try {
      await api.entrar(email, f.elements.senha.value);
      f.elements.senha.value = '';
      await abrirPainel();
    } catch (falha) { erroEm($('erro-entrar'), falha.message); }
  });
});

$('sair').addEventListener('click', async () => {
  pararRelogio();
  await api.sair();
  mostrarTela('tela-entrar');
});

async function abrirPainel() {
  if (!(await api.souAdmin())) {
    await api.sair();
    throw new api.ErroPainel('Esta conta não tem acesso ao painel.');
  }
  mostrarTela('tela-painel');
  api.limparAntigos().catch(() => {}); // apaga dados vencidos (veja privacidade.html#agenda)
  const [exp, dur] = await Promise.all([api.expediente(), api.duracoes(), carregarServicos()]);
  estado.expediente = new Map(exp.map((x) => [x.semana, x]));
  estado.duracoes = new Map(dur.map((x) => [x.servico, x.minutos]));
  await carregarDia();
  ligarRelogio();
}

// serviços: lidos da tabela de preços do próprio site, o mesmo lugar que o cliente vê
async function carregarServicos() {
  try {
    const html = await (await fetch('../index.html', { cache: 'no-cache' })).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    estado.servicos = [...new Set([...doc.querySelectorAll('#precos [data-servico]')].map((a) => a.dataset.servico))];
  } catch { estado.servicos = []; }
}

// ---------- abas ----------
for (const aba of document.querySelectorAll('.aba')) {
  aba.addEventListener('click', () => abrirAba(aba.dataset.aba));
}
function abrirAba(nome) {
  for (const a of document.querySelectorAll('.aba')) a.setAttribute('aria-pressed', String(a.dataset.aba === nome));
  for (const s of ['agenda', 'bloqueios', 'servicos']) $(`aba-${s}`).hidden = s !== nome;
  erroEm($('erro-geral'), '');
  if (nome === 'agenda') carregarDia().catch(tratar);
  if (nome === 'bloqueios') carregarBloqueios().catch(tratar);
  if (nome === 'servicos') mostrarServicos();
}

// ---------- agenda do dia ----------
const duracao = (servico) => estado.duracoes.get(servico) || 30;

async function carregarDia() {
  const data = estado.data;
  const [reservas, bloqueios] = await Promise.all([api.reservasDoDia(data, somarDias(data, 1)), api.bloqueiosEntre(data, somarDias(data, 1))]);
  if (data !== estado.data) return; // o Tiago já trocou de dia enquanto carregava
  estado.reservas = reservas;
  mostrarDia(reservas, bloqueios);
}

function mostrarDia(reservas, bloqueios) {
  const data = estado.data;
  $('titulo-dia').textContent = nomeDoDia(data);
  const ativas = reservas.filter((r) => r.status !== 'cancelado');
  const exp = estado.expediente.get(semana(data));
  const fechado = feriado(data) ? `feriado: ${feriado(data)}` : !exp?.abre ? 'casa fechada' : `aberto das ${horaTexto(doRelogio(exp.abre))} às ${horaTexto(doRelogio(exp.fecha))}`;
  $('resumo-dia').textContent = `${ativas.length} ${ativas.length === 1 ? 'cliente' : 'clientes'} · ${fechado}`;

  const itens = [
    ...reservas.map((r) => ({ inicio: r.inicio, ordem: r.status === 'cancelado' ? 1 : 0, el: itemReserva(r) })),
    ...bloqueios.map((b) => ({ inicio: b.inicio < `${data}T00:00:00` ? `${data}T00:00:00` : b.inicio, ordem: 0, el: itemBloqueio(b, data) })),
  ].sort((a, b) => a.ordem - b.ordem || a.inicio.localeCompare(b.inicio));
  const lista = $('lista-dia');
  lista.replaceChildren(...itens.map((i) => i.el));
  if (!itens.length) lista.append(criar('li', 'vazio', 'Nenhum cliente marcado neste dia.'));
}

function itemReserva(r) {
  const li = $('modelo-reserva').content.firstElementChild.cloneNode(true);
  li.dataset.id = r.id;
  li.classList.toggle('cancelado', r.status === 'cancelado');
  li.querySelector('.item-hora strong').textContent = horaDe(r.inicio);
  li.querySelector('.item-hora small').textContent = `até ${horaDe(r.fim)}`;
  li.querySelector('.item-nome').textContent = r.nome;
  li.querySelector('.item-servico').textContent = `${r.servico} · ${telefoneTexto(r.telefone)}`;
  const selos = li.querySelector('.item-selos');
  const selo = (texto, tipo) => selos.append(criar('span', `selo ${tipo}`, texto));
  if (r.status === 'reservado') selo('Novo, pelo site', 'novo');
  if (r.status === 'confirmado') selo('Confirmado', 'ok');
  if (r.status === 'cancelado') selo('Cancelado', 'cancelado');
  if (r.origem === 'painel') selo('Marcado por você', 'neutro');
  selo(`Pedido nº ${r.codigo}`, 'neutro');
  const primeiroNome = r.nome.split(' ')[0];
  li.querySelector('[data-acao="whats"]').href = `https://wa.me/55${r.telefone}?text=${encodeURIComponent(`Olá, ${primeiroNome}! Aqui é da Rodrigues TheBarber, sobre seu horário de ${nomeDoDia(r.inicio.slice(0, 10)).toLowerCase()} às ${horaDe(r.inicio)}.`)}`;
  li.querySelector('[data-acao="confirmar"]').hidden = r.status !== 'reservado';
  li.querySelector('[data-acao="cancelar"]').hidden = r.status === 'cancelado';
  li.querySelector('[data-acao="cancelar"]').setAttribute('aria-label', `Cancelar ${r.nome}, ${horaDe(r.inicio)}`);
  li.querySelector('[data-acao="confirmar"]').setAttribute('aria-label', `Confirmar ${r.nome}, ${horaDe(r.inicio)}`);
  return li;
}

function itemBloqueio(b, data) {
  const li = criar('li', 'item bloqueio');
  const de = b.inicio.slice(0, 10) < data ? 'desde antes' : horaDe(b.inicio);
  const ate = b.fim.slice(0, 10) > data ? 'o fim do dia' : horaDe(b.fim);
  const hora = criar('div', 'item-hora');
  hora.append(criar('strong', '', de), criar('small', '', `até ${ate}`));
  const corpo = criar('div', 'item-corpo');
  corpo.append(criar('p', 'item-nome', 'Bloqueado'), criar('p', 'item-servico', b.motivo || 'Sem motivo anotado'));
  li.append(hora, corpo);
  return li;
}

$('lista-dia').addEventListener('click', (e) => {
  const botao = e.target.closest('button[data-acao]');
  if (!botao) return;
  const r = estado.reservas.find((x) => String(x.id) === botao.closest('li').dataset.id);
  if (!r) return;
  if (botao.dataset.acao === 'cancelar' && !confirm(`Cancelar ${r.nome}, ${horaDe(r.inicio)}? O horário volta a ficar livre no site. Avise o cliente pelo WhatsApp.`)) return;
  ocupado(botao, async () => {
    try {
      await api.mudarStatus(r.id, botao.dataset.acao === 'cancelar' ? 'cancelado' : 'confirmado');
      await carregarDia();
    } catch (falha) { tratar(falha); }
  });
});

function irParaDia(data) {
  estado.data = data;
  $('form-marcar').hidden = true;
  erroEm($('erro-geral'), '');
  $('lista-dia').replaceChildren(criar('li', 'vazio', 'Carregando…'));
  $('titulo-dia').textContent = nomeDoDia(data);
  carregarDia().catch(tratar);
}
$('dia-antes').addEventListener('click', () => irParaDia(somarDias(estado.data, -1)));
$('dia-depois').addEventListener('click', () => irParaDia(somarDias(estado.data, 1)));
$('ir-hoje').addEventListener('click', () => irParaDia(hoje()));

// ---------- marcar um cliente pelo painel ----------
$('abrir-marcar').addEventListener('click', () => {
  const f = $('form-marcar');
  f.elements.servico.replaceChildren(...estado.servicos.map((s) => new Option(s, s)));
  preencherHoras();
  erroEm(f.querySelector('.erro'), '');
  f.hidden = false;
  f.elements.nome.focus();
});
$('form-marcar').elements.servico.addEventListener('change', preencherHoras);
$('form-marcar').querySelector('[data-fechar]').addEventListener('click', () => { $('form-marcar').hidden = true; });

// horários de 30 em 30 minutos no expediente do dia; os que cruzam com outra reserva aparecem como ocupados
function preencherHoras() {
  const f = $('form-marcar');
  const exp = estado.expediente.get(semana(estado.data));
  // dia fechado ou feriado: o Tiago ainda pode marcar, na grade de sempre (9h às 20h)
  const abre = exp?.abre ? doRelogio(exp.abre) : 9 * 60;
  const fecha = exp?.fecha ? doRelogio(exp.fecha) : 20 * 60;
  const dur = duracao(f.elements.servico.value);
  const ocupados = estado.reservas.filter((r) => r.status !== 'cancelado').map((r) => [minutos(r.inicio), minutos(r.fim)]);
  const opcoes = [];
  for (let m = abre; m + dur <= fecha; m += 30) {
    const cruza = ocupados.some(([a, b]) => m < b && m + dur > a);
    const o = new Option(`${horaTexto(m)}${cruza ? ' (ocupado)' : ''}`, hhmm(m));
    o.disabled = cruza;
    opcoes.push(o);
  }
  f.elements.hora.replaceChildren(...opcoes);
  const livre = opcoes.find((o) => !o.disabled);
  if (livre) livre.selected = true;
}

$('form-marcar').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  const erro = f.querySelector('.erro');
  ocupado(f.querySelector('button[type="submit"]'), async () => {
    erroEm(erro, '');
    if (!f.elements.hora.value) { erroEm(erro, 'Não há horário livre para esse serviço neste dia.'); return; }
    try {
      await api.marcar({
        nome: f.elements.nome.value, telefone: f.elements.telefone.value, servico: f.elements.servico.value,
        inicio: `${estado.data}T${f.elements.hora.value}:00`,
      });
      f.reset();
      f.hidden = true;
      await carregarDia();
    } catch (falha) { tratar(falha, erro); }
  });
});

// ---------- folgas e bloqueios ----------
const formBloq = $('form-bloquear');
formBloq.elements.dia.value = hoje();
formBloq.elements.inteiro.addEventListener('change', () => { $('horas-bloqueio').hidden = formBloq.elements.inteiro.checked; });

async function carregarBloqueios() {
  const lista = await api.bloqueiosEntre(hoje(), somarDias(hoje(), 120));
  const ol = $('lista-bloqueios');
  ol.replaceChildren(...lista.map((b) => {
    const li = criar('li', 'item bloqueio');
    const dia = b.inicio.slice(0, 10);
    const inteiro = b.inicio.endsWith('00:00:00') && b.fim === `${somarDias(dia, 1)}T00:00:00`;
    const hora = criar('div', 'item-hora');
    hora.append(criar('strong', '', dataCurta(dia)),
      criar('small', '', inteiro ? 'dia inteiro' : `${horaDe(b.inicio)} às ${horaDe(b.fim)}`));
    const corpo = criar('div', 'item-corpo');
    corpo.append(criar('p', 'item-servico', b.motivo || 'Sem motivo anotado'));
    const acoes = criar('div', 'item-acoes');
    const remover = criar('button', 'botao-linha pequeno perigo', 'Tirar');
    remover.type = 'button';
    remover.setAttribute('aria-label', `Tirar bloqueio de ${nomeDoDia(dia)}`);
    remover.addEventListener('click', () => ocupado(remover, async () => {
      try { await api.desbloquear(b.id); await carregarBloqueios(); } catch (falha) { tratar(falha); }
    }));
    acoes.append(remover);
    li.append(hora, corpo, acoes);
    return li;
  }));
  if (!lista.length) ol.append(criar('li', 'vazio', 'Nenhum bloqueio marcado.'));
}

formBloq.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = formBloq;
  const erro = f.querySelector('.erro');
  ocupado(f.querySelector('button[type="submit"]'), async () => {
    erroEm(erro, '');
    const dia = f.elements.dia.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) { erroEm(erro, 'Escolha o dia.'); return; }
    const [de, ate] = f.elements.inteiro.checked ? ['00:00', null] : [f.elements.de.value, f.elements.ate.value];
    if (!f.elements.inteiro.checked && !(de && ate && de < ate)) { erroEm(erro, 'O fim precisa ser depois do começo.'); return; }
    try {
      await api.bloquear({ inicio: `${dia}T${de}:00`, fim: ate ? `${dia}T${ate}:00` : `${somarDias(dia, 1)}T00:00:00`, motivo: f.elements.motivo.value });
      f.elements.motivo.value = '';
      await carregarBloqueios();
    } catch (falha) { tratar(falha, erro); }
  });
});

// ---------- duração dos serviços ----------
function mostrarServicos() {
  const ol = $('lista-servicos');
  if (!estado.servicos.length) { ol.replaceChildren(criar('li', 'vazio', 'Não consegui ler a tabela de preços do site.')); return; }
  ol.replaceChildren(...estado.servicos.map((s) => {
    const li = criar('li', 'item servico');
    const rotulo = criar('label', 'servico-linha');
    const nome = criar('span', 'item-nome', s);
    const sel = document.createElement('select');
    sel.replaceChildren(...DURACOES.map((m) => new Option(m < 60 ? `${m} min` : `${horaTexto(m)}`, String(m))));
    sel.value = String(duracao(s));
    const ok = criar('span', 'salvo', '');
    ok.setAttribute('aria-live', 'polite');
    sel.addEventListener('change', async () => {
      sel.disabled = true;
      ok.textContent = '';
      try {
        await api.salvarDuracao(s, Number(sel.value));
        if (Number(sel.value) === 30) estado.duracoes.delete(s); else estado.duracoes.set(s, Number(sel.value));
        ok.textContent = 'Salvo';
      } catch (falha) { sel.value = String(duracao(s)); tratar(falha); } finally { sel.disabled = false; }
    });
    rotulo.append(nome, sel);
    li.append(rotulo, ok);
    return li;
  }));
}

// ---------- atualização automática ----------
function ligarRelogio() {
  pararRelogio();
  estado.relogio = setInterval(() => {
    if (document.hidden || $('aba-agenda').hidden || !$('form-marcar').hidden) return;
    carregarDia().catch(tratar);
  }, ATUALIZAR_A_CADA);
}
function pararRelogio() { clearInterval(estado.relogio); estado.relogio = null; }
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !$('tela-painel').hidden && !$('aba-agenda').hidden) carregarDia().catch(tratar);
});

// ---------- início ----------
async function iniciar() {
  if (!api.configurado()) { mostrarTela('sem-config'); return; }
  if (!api.sessao()) { mostrarTela('tela-entrar'); return; }
  try { await abrirPainel(); } catch (falha) { mostrarTela('tela-entrar'); erroEm($('erro-entrar'), falha.sairDaConta ? '' : falha.message); }
}
iniciar();
