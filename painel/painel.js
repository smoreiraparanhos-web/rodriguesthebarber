// Painel do Tiago: pedidos para confirmar, a semana, a agenda do dia, folgas e o tempo de cada serviço.
// Tudo o que vem do banco entra na tela como texto (textContent), nunca como HTML.

import * as api from './api.js?v=48';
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
function agoraMin() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute);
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
const tempoTexto = (min) => (min < 60 ? `${min} min` : horaTexto(min));
const telefoneTexto = (t) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;
const criar = (tag, classe, texto = '') => Object.assign(document.createElement(tag), { className: classe, textContent: texto });

// ---------- estado ----------
const estado = { data: hoje(), servicos: [], duracoes: new Map(), expediente: new Map(), reservas: [], pendentes: [], relogio: null };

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
  marcarAbaTempos();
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
// serviços com tempo salvo que não estão mais na tabela de preços (ex.: o nome mudou)
const semTabela = () => (estado.servicos.length ? [...estado.duracoes.keys()].filter((s) => !estado.servicos.includes(s)) : []);
function marcarAbaTempos() {
  const aba = document.querySelector('.aba[data-aba="servicos"]');
  const alerta = semTabela().length > 0;
  aba.classList.toggle('alerta', alerta);
  aba.setAttribute('aria-label', alerta ? 'Tempos, precisa de atenção' : 'Tempos');
}

// ---------- agenda do dia ----------
const duracao = (servico) => estado.duracoes.get(servico) || 30;

async function carregarDia() {
  const data = estado.data;
  const inicio = hoje();
  const [reservas, bloqueios, pendentes, inicios] = await Promise.all([
    api.reservasDoDia(data, somarDias(data, 1)), api.bloqueiosEntre(data, somarDias(data, 1)),
    api.pendentes(inicio), api.iniciosEntre(inicio, somarDias(inicio, 7)),
  ]);
  estado.pendentes = pendentes;
  mostrarPendentes(pendentes);
  mostrarSemana(inicio, inicios);
  if (data !== estado.data) return; // o Tiago já trocou de dia enquanto carregava
  estado.reservas = reservas;
  mostrarDia(reservas, bloqueios);
}

// ---------- pedidos que esperam confirmação ----------
function mostrarPendentes(lista) {
  $('pendentes').hidden = !lista.length;
  $('titulo-pendentes').textContent = lista.length === 1 ? '1 pedido esperando você confirmar' : `${lista.length} pedidos esperando você confirmar`;
  $('lista-pendentes').replaceChildren(...lista.map((r) => itemReserva(r, { comDia: true })));
}

// ---------- os próximos 7 dias ----------
function mostrarSemana(inicio, inicios) {
  const conta = new Map();
  for (const { inicio: i } of inicios) conta.set(i.slice(0, 10), (conta.get(i.slice(0, 10)) || 0) + 1);
  $('semana').replaceChildren(...Array.from({ length: 7 }, (_, n) => {
    const dia = somarDias(inicio, n);
    const qtd = conta.get(dia) || 0;
    const fechado = feriado(dia) ? 'feriado' : !estado.expediente.get(semana(dia))?.abre ? 'fechado' : '';
    const nota = qtd || !fechado ? String(qtd) : fechado;
    const b = criar('button', `semana-dia${qtd ? ' tem' : ''}${fechado && !qtd ? ' fechado' : ''}`);
    b.type = 'button';
    b.dataset.dia = dia;
    b.append(criar('span', 'semana-nome', n === 0 ? 'Hoje' : DIAS[semana(dia)].slice(0, 3)),
      criar('strong', 'semana-num', String(Number(dia.slice(8)))), criar('span', 'semana-nota', nota));
    b.setAttribute('aria-label', `${nomeDoDia(dia)}: ${qtd ? `${qtd} ${qtd === 1 ? 'cliente' : 'clientes'}` : fechado || 'nenhum cliente'}`);
    if (dia === estado.data) b.setAttribute('aria-current', 'date');
    return b;
  }));
}
$('semana').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-dia]');
  if (b) irParaDia(b.dataset.dia);
});

// ---------- horários livres do dia ----------
// trechos de pelo menos 30 min sem cliente nem bloqueio, dentro do expediente; hoje, só do agora em diante
function livresDoDia(data, reservas, bloqueios) {
  const exp = estado.expediente.get(semana(data));
  if (data < hoje() || feriado(data) || !exp?.abre) return [];
  const fecha = doRelogio(exp.fecha);
  let t = doRelogio(exp.abre);
  if (data === hoje()) t = Math.max(t, Math.ceil(agoraMin() / 30) * 30);
  const trecho = (i, f) => [i.slice(0, 10) < data ? 0 : minutos(i), f.slice(0, 10) > data ? 24 * 60 : minutos(f)];
  const ocupados = [
    ...reservas.filter((r) => r.status !== 'cancelado').map((r) => trecho(r.inicio, r.fim)),
    ...bloqueios.map((b) => trecho(b.inicio, b.fim)),
  ].sort((a, b) => a[0] - b[0]);
  const livres = [];
  for (const [a, b] of ocupados) {
    if (Math.min(a, fecha) - t >= 30) livres.push([t, Math.min(a, fecha)]);
    t = Math.max(t, b);
  }
  if (fecha - t >= 30) livres.push([t, fecha]);
  return livres;
}

function itemLivre([de, ate]) {
  const li = criar('li', 'item livre');
  const hora = criar('div', 'item-hora');
  hora.append(criar('strong', '', horaTexto(de)), criar('small', '', `até ${horaTexto(ate)}`));
  const corpo = criar('div', 'item-corpo');
  corpo.append(criar('p', 'item-nome', 'Livre'), criar('p', 'item-servico', `${tempoTexto(ate - de)} sem cliente`));
  const acoes = criar('div', 'item-acoes');
  const marcar = criar('button', 'botao-linha pequeno', 'Marcar aqui');
  marcar.type = 'button';
  marcar.dataset.acao = 'marcar-livre';
  marcar.dataset.hora = hhmm(de);
  marcar.setAttribute('aria-label', `Marcar cliente às ${horaTexto(de)}`);
  acoes.append(marcar);
  li.append(hora, corpo, acoes);
  return li;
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
    ...livresDoDia(data, reservas, bloqueios).map((l) => ({ inicio: `${data}T${hhmm(l[0])}:00`, ordem: 0, el: itemLivre(l) })),
  ].sort((a, b) => a.ordem - b.ordem || a.inicio.localeCompare(b.inicio));
  const lista = $('lista-dia');
  lista.replaceChildren(...itens.map((i) => i.el));
  if (!itens.length) lista.append(criar('li', 'vazio', 'Nenhum cliente marcado neste dia.'));
}

// mensagem pronta para o cliente, conforme a situação da reserva
function mensagem(r) {
  const nome = r.nome.split(' ')[0];
  const quando = `${nomeDoDia(r.inicio.slice(0, 10)).toLowerCase()} às ${horaDe(r.inicio)}`;
  if (r.status === 'confirmado') return `Olá, ${nome}! Seu horário na Rodrigues TheBarber está confirmado: ${quando}, ${r.servico}. Até lá!`;
  if (r.status === 'cancelado') return `Olá, ${nome}! Seu horário de ${quando} na Rodrigues TheBarber foi cancelado. Para marcar outro, é só responder aqui ou escolher em rodriguesthebarber.com.br/agendar`;
  return `Olá, ${nome}! Aqui é da Rodrigues TheBarber, sobre seu horário de ${quando}.`;
}
const linkWhats = (r) => `https://wa.me/55${r.telefone}?text=${encodeURIComponent(mensagem(r))}`;

function itemReserva(r, { comDia = false } = {}) {
  const li = $('modelo-reserva').content.firstElementChild.cloneNode(true);
  li.dataset.id = r.id;
  li.classList.toggle('cancelado', r.status === 'cancelado');
  li.querySelector('.item-hora strong').textContent = horaDe(r.inicio);
  li.querySelector('.item-hora small').textContent = comDia ? dataCurta(r.inicio.slice(0, 10)) : `até ${horaDe(r.fim)}`;
  li.querySelector('.item-nome').textContent = r.nome;
  li.querySelector('.item-servico').textContent = `${r.servico} · ${telefoneTexto(r.telefone)}`;
  const selos = li.querySelector('.item-selos');
  const selo = (texto, tipo) => selos.append(criar('span', `selo ${tipo}`, texto));
  if (r.status === 'reservado') selo('Esperando confirmar', 'novo');
  if (r.status === 'confirmado') selo('Confirmado', 'ok');
  if (r.status === 'cancelado') selo('Cancelado', 'cancelado');
  if (r.origem === 'painel') selo('Marcado por você', 'neutro');
  selo(`Pedido nº ${r.codigo}`, 'neutro');
  li.querySelector('[data-acao="whats"]').href = linkWhats(r);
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

function aoTocar(e) {
  const botao = e.target.closest('button[data-acao]');
  if (!botao) return;
  if (botao.dataset.acao === 'marcar-livre') { abrirMarcar(botao.dataset.hora); return; }
  const id = botao.closest('li').dataset.id;
  const r = [...estado.pendentes, ...estado.reservas].find((x) => String(x.id) === id);
  if (!r) return;
  const status = botao.dataset.acao === 'cancelar' ? 'cancelado' : 'confirmado';
  if (status === 'cancelado' && !confirm(`Cancelar ${r.nome}, ${dataCurta(r.inicio.slice(0, 10))} às ${horaDe(r.inicio)}? O horário volta a ficar livre no site.`)) return;
  ocupado(botao, async () => {
    try {
      await api.mudarStatus(r.id, status);
      mostrarAviso({ ...r, status });
      await carregarDia();
    } catch (falha) { tratar(falha); }
  });
}
$('lista-dia').addEventListener('click', aoTocar);
$('lista-pendentes').addEventListener('click', aoTocar);

// o navegador não deixa abrir o WhatsApp sozinho depois de esperar o banco, então fica a um toque,
// com a mensagem pronta, e só depois que o banco confirmou a mudança
function mostrarAviso(r) {
  const quando = `${dataCurta(r.inicio.slice(0, 10))} às ${horaDe(r.inicio)}`;
  $('avisar-texto').textContent = r.status === 'confirmado' ? `${r.nome} está confirmado para ${quando}.` : `${r.nome}, ${quando}, foi cancelado. O horário já está livre no site.`;
  $('avisar-link').href = linkWhats(r);
  $('avisar-link').textContent = `Avisar ${r.nome.split(' ')[0]} no WhatsApp`;
  $('avisar').hidden = false;
  $('avisar-link').focus();
}
const fecharAviso = () => { $('avisar').hidden = true; };
$('avisar-link').addEventListener('click', fecharAviso);
$('avisar-fechar').addEventListener('click', fecharAviso);

function irParaDia(data) {
  estado.data = data;
  for (const b of $('semana').children) {
    if (b.dataset.dia === data) b.setAttribute('aria-current', 'date'); else b.removeAttribute('aria-current');
  }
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
function abrirMarcar(hora) {
  const f = $('form-marcar');
  f.elements.servico.replaceChildren(...estado.servicos.map((s) => new Option(s, s)));
  preencherHoras();
  const escolhida = [...f.elements.hora.options].find((o) => o.value === hora && !o.disabled);
  if (escolhida) escolhida.selected = true;
  erroEm(f.querySelector('.erro'), '');
  f.hidden = false;
  f.scrollIntoView?.({ block: 'start' });
  f.elements.nome.focus();
}
$('abrir-marcar').addEventListener('click', () => abrirMarcar());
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
// o dia começa vazio de propósito: um toque sem querer em Bloquear não fecha a agenda de hoje
const formBloq = $('form-bloquear');
formBloq.elements.inteiro.addEventListener('change', () => { $('horas-bloqueio').hidden = formBloq.elements.inteiro.checked; });

// próximos feriados em que o site já fecha (js/horario.js), para o Tiago não bloquear à toa
function mostrarFeriados() {
  const itens = [];
  for (let n = 0; n < 366 && itens.length < 6; n++) {
    const dia = somarDias(hoje(), n);
    if (feriado(dia)) itens.push(criar('li', 'feriado', `${dataCurta(dia)} · ${feriado(dia)}`));
  }
  $('lista-feriados').replaceChildren(...itens);
}

async function carregarBloqueios() {
  mostrarFeriados();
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
      f.elements.dia.value = '';
      await carregarBloqueios();
    } catch (falha) { tratar(falha, erro); }
  });
});

// ---------- tempo de cada serviço ----------
function mostrarSemTabela() {
  const orfaos = semTabela();
  $('sem-tabela').hidden = !orfaos.length;
  $('lista-sem-tabela').replaceChildren(...orfaos.map((s) => {
    const li = criar('li', 'item servico');
    const linha = criar('div', 'servico-linha');
    const apagar = criar('button', 'botao-linha pequeno perigo', 'Apagar');
    apagar.type = 'button';
    apagar.setAttribute('aria-label', `Apagar o tempo salvo de ${s}`);
    apagar.addEventListener('click', () => ocupado(apagar, async () => {
      try { await api.salvarDuracao(s, 30); estado.duracoes.delete(s); mostrarServicos(); marcarAbaTempos(); } catch (falha) { tratar(falha); }
    }));
    linha.append(criar('span', 'item-nome', `${s} (${tempoTexto(estado.duracoes.get(s))})`), apagar);
    li.append(linha);
    return li;
  }));
}

function mostrarServicos() {
  mostrarSemTabela();
  const ol = $('lista-servicos');
  if (!estado.servicos.length) { ol.replaceChildren(criar('li', 'vazio', 'Não consegui ler a tabela de preços do site.')); return; }
  ol.replaceChildren(...estado.servicos.map((s) => {
    const li = criar('li', 'item servico');
    const rotulo = criar('label', 'servico-linha');
    const nome = criar('span', 'item-nome', s);
    const sel = document.createElement('select');
    sel.replaceChildren(...DURACOES.map((m) => new Option(tempoTexto(m), String(m))));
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
