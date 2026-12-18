// Painel do Tiago: reservas novas, o "agora" (quem está na cadeira e um toque para ocupar),
// a semana, a agenda do dia, folgas e o tempo de cada serviço.
// Tudo o que vem do banco entra na tela como texto (textContent), nunca como HTML.
//
// Reserva do site já nasce marcada: o Tiago não precisa confirmar nada. O painel só destaca as
// que ele ainda não viu, e o aviso chega sozinho no celular (função avisar-tiago).

import * as api from './api.js?v=50';
import { feriado } from '../js/horario.js?v=42';
import { ligarAvisos } from './avisos.js?v=50';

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
const telefoneTexto = (t) => (t ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : '');
const primeiroNome = (nome) => nome.split(' ')[0];
const criar = (tag, classe, texto = '') => Object.assign(document.createElement(tag), { className: classe, textContent: texto });

// ---------- estado ----------
// dia aberto ao entrar: o de ?dia=AAAA-MM-DD (vem do toque no aviso de reserva), ou hoje
function diaDoEndereco() {
  const dia = new URLSearchParams(window.location.search).get('dia');
  return /^\d{4}-\d{2}-\d{2}$/.test(dia || '') && !Number.isNaN(Date.parse(dia)) ? dia : hoje();
}
const estado = {
  data: diaDoEndereco(), servicos: [], precos: new Map(), duracoes: new Map(), expediente: new Map(),
  reservas: [], bloqueios: [], novas: [], faltas: new Map(), relogio: null,
};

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
  ligarAvisos({ salvar: api.guardarCelular, apagar: api.apagarCelular, tratar });
}

// serviços: lidos da tabela de preços do próprio site, o mesmo lugar que o cliente vê
async function carregarServicos() {
  try {
    const html = await (await fetch('../servicos.html', { cache: 'no-cache' })).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const linhas = [...doc.querySelectorAll('#precos [data-servico]')];
    estado.servicos = [...new Set(linhas.map((a) => a.dataset.servico))];
    // preço de cada serviço, para a previsão do dia ("R$ 35" vira 35; sem preço fica de fora)
    estado.precos = new Map(linhas.map((a) => [a.dataset.servico, Number((a.textContent.match(/R\$\s*(\d+)/) || [])[1]) || 0]).filter(([, v]) => v));
  } catch { estado.servicos = []; estado.precos = new Map(); }
}

// ---------- abas ----------
for (const aba of document.querySelectorAll('.aba')) {
  aba.addEventListener('click', () => abrirAba(aba.dataset.aba));
}
function abrirAba(nome) {
  for (const a of document.querySelectorAll('.aba')) a.setAttribute('aria-pressed', String(a.dataset.aba === nome));
  for (const s of ['agenda', 'pedidos', 'bloqueios', 'servicos']) $(`aba-${s}`).hidden = s !== nome;
  erroEm($('erro-geral'), '');
  if (nome === 'agenda') carregarDia().catch(tratar);
  if (nome === 'pedidos') carregarPedidos().catch(tratar);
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
  const [reservas, bloqueios, novas, inicios] = await Promise.all([
    api.reservasDoDia(data, somarDias(data, 1)), api.bloqueiosEntre(data, somarDias(data, 1)),
    api.novas(inicio), api.iniciosEntre(inicio, somarDias(inicio, 7)),
  ]);
  // quem já faltou antes: um selo discreto, para o Tiago saber antes de o cliente chegar
  const faltas = await api.faltas([...reservas, ...novas].filter((r) => r.status === 'confirmado').map((r) => r.telefone)).catch(() => new Map());
  estado.faltas = faltas;
  estado.novas = novas;
  mostrarNovas(novas);
  mostrarSemana(inicio, inicios);
  if (data !== estado.data) return; // o Tiago já trocou de dia enquanto carregava
  estado.reservas = reservas;
  estado.bloqueios = bloqueios;
  mostrarDia(reservas, bloqueios);
  mostrarAgora();
}

// ---------- reservas novas do site ----------
function mostrarNovas(lista) {
  $('novas').hidden = !lista.length;
  $('titulo-novas').textContent = lista.length === 1 ? '1 reserva nova pelo site' : `${lista.length} reservas novas pelo site`;
  $('lista-novas').replaceChildren(...lista.map((r) => itemReserva(r, { comDia: true })));
}
$('vi-novas').addEventListener('click', (e) => ocupado(e.currentTarget, async () => {
  try { await api.marcarVistas(); await carregarDia(); } catch (falha) { tratar(falha); }
}));

// ---------- agora: quem está na cadeira e até quando está livre ----------
// trechos ocupados de hoje (clientes marcados e bloqueios), em minutos do dia
function ocupadosDeHoje() {
  const data = hoje();
  const trecho = (i, f) => [i.slice(0, 10) < data ? 0 : minutos(i), f.slice(0, 10) > data ? 24 * 60 : minutos(f)];
  return [
    ...estado.reservas.filter((r) => r.status === 'confirmado').map((r) => ({ de: minutos(r.inicio), ate: minutos(r.fim), r })),
    ...estado.bloqueios.map((b) => { const [de, ate] = trecho(b.inicio, b.fim); return { de, ate, bloqueio: true }; }),
  ].sort((a, b) => a.de - b.de);
}
const cruza = (de, ate, ocupados) => ocupados.some((o) => de < o.ate && ate > o.de);

// cliente que chegou agora: começa na meia hora em curso (o banco só aceita :00 e :30) e,
// se já passou mais de 10 minutos dela, pega também a próxima, para cobrir o tempo de cadeira.
// Se o Tiago está com alguém, o novo entra logo depois.
function proximaVaga(agora, ocupados) {
  let de = Math.floor(agora / 30) * 30;
  for (let volta = 0; volta < 48 && cruza(de, de + 30, ocupados); volta++) {
    de = Math.max(de + 30, ...ocupados.filter((o) => de < o.ate && de + 30 > o.de).map((o) => Math.ceil(o.ate / 30) * 30));
  }
  const longo = de === Math.floor(agora / 30) * 30 && agora - de > 10 && !cruza(de, de + 60, ocupados);
  return { de, minutos: longo ? 60 : 30 };
}

function mostrarAgora() {
  const cartao = $('agora');
  const exp = estado.expediente.get(semana(hoje()));
  const agora = agoraMin();
  const abre = exp?.abre ? doRelogio(exp.abre) : null;
  const fecha = exp?.fecha ? doRelogio(exp.fecha) : null;
  // só no dia de hoje, com a casa aberta (ou quase: 30 min antes de abrir)
  cartao.hidden = estado.data !== hoje() || abre === null || feriado(hoje()) || agora < abre - 30 || agora >= fecha;
  if (cartao.hidden) return;
  const ocupados = ocupadosDeHoje();
  const naCadeira = ocupados.find((o) => o.r && o.de <= agora && agora < o.ate);
  const proximo = ocupados.find((o) => o.de > agora);
  if (naCadeira) {
    $('agora-texto').textContent = `${naCadeira.r.nome} até ${horaTexto(naCadeira.ate)}`;
  } else {
    const livreAte = proximo ? Math.min(proximo.de, fecha) : fecha;
    $('agora-texto').textContent = livreAte >= fecha ? 'Livre até fechar' : `Livre até ${horaTexto(livreAte)}`;
  }
  const seguinte = ocupados.find((o) => o.r && o.de > agora);
  $('agora-depois').textContent = seguinte ? `Próximo: ${seguinte.r.nome}, ${horaTexto(seguinte.de)} · ${seguinte.r.servico}` : 'Nenhum cliente marcado depois.';
  const vaga = proximaVaga(agora, ocupados);
  const botao = $('ocupar-agora');
  botao.hidden = vaga.de + vaga.minutos > fecha;
  botao.dataset.de = String(vaga.de);
  botao.dataset.minutos = String(vaga.minutos);
  botao.textContent = naCadeira || vaga.de > Math.floor(agora / 30) * 30
    ? `Ocupar ${horaTexto(vaga.de)} às ${horaTexto(vaga.de + vaga.minutos)}`
    : `Cliente chegou: ocupar até ${horaTexto(vaga.de + vaga.minutos)}`;
}
$('ocupar-agora').addEventListener('click', (e) => {
  const b = e.currentTarget;
  ocupado(b, async () => {
    try {
      await api.marcar({ inicio: `${hoje()}T${hhmm(Number(b.dataset.de))}:00`, minutos: Number(b.dataset.minutos) });
      await carregarDia();
    } catch (falha) { tratar(falha); }
  });
});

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
    ...reservas.filter((r) => r.status === 'confirmado').map((r) => trecho(r.inicio, r.fim)),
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
  // um toque: cliente que ligou ou mandou mensagem fica marcado e o horário some do site
  const ocupar = criar('button', 'botao pequeno', 'Ocupar 30 min');
  ocupar.type = 'button';
  ocupar.dataset.acao = 'ocupar-livre';
  ocupar.dataset.hora = hhmm(de);
  ocupar.setAttribute('aria-label', `Ocupar das ${horaTexto(de)} às ${horaTexto(de + 30)}`);
  const marcar = criar('button', 'botao-linha pequeno', 'Com nome');
  marcar.type = 'button';
  marcar.dataset.acao = 'marcar-livre';
  marcar.dataset.hora = hhmm(de);
  marcar.setAttribute('aria-label', `Marcar cliente com nome às ${horaTexto(de)}`);
  acoes.append(ocupar, marcar);
  li.append(hora, corpo, acoes);
  return li;
}

function mostrarDia(reservas, bloqueios) {
  const data = estado.data;
  $('titulo-dia').textContent = nomeDoDia(data);
  const ativas = reservas.filter((r) => r.status === 'confirmado');
  const exp = estado.expediente.get(semana(data));
  const fechado = feriado(data) ? `feriado: ${feriado(data)}` : !exp?.abre ? 'casa fechada' : `aberto das ${horaTexto(doRelogio(exp.abre))} às ${horaTexto(doRelogio(exp.fecha))}`;
  $('resumo-dia').textContent = [`${ativas.length} ${ativas.length === 1 ? 'cliente' : 'clientes'}`, previsao(ativas), fechado].filter(Boolean).join(' · ');

  const itens = [
    ...reservas.map((r) => ({ inicio: r.inicio, ordem: r.status === 'confirmado' ? 0 : 1, el: itemReserva(r) })),
    ...bloqueios.map((b) => ({ inicio: b.inicio < `${data}T00:00:00` ? `${data}T00:00:00` : b.inicio, ordem: 0, el: itemBloqueio(b, data) })),
    ...livresDoDia(data, reservas, bloqueios).map((l) => ({ inicio: `${data}T${hhmm(l[0])}:00`, ordem: 0, el: itemLivre(l) })),
  ].sort((a, b) => a.ordem - b.ordem || a.inicio.localeCompare(b.inicio));
  const lista = $('lista-dia');
  lista.replaceChildren(...itens.map((i) => i.el));
  if (!itens.length) lista.append(criar('li', 'vazio', 'Nenhum cliente marcado neste dia.'));
}

// quanto o dia deve render pela tabela de preços do site. Serviço sem preço (ou cliente marcado
// sem serviço) não entra na conta, e o texto avisa quantos ficaram de fora.
export function previsao(ativas, precos = estado.precos) {
  if (!ativas.length || !precos.size) return '';
  const valores = ativas.map((r) => precos.get(r.servico) || 0);
  const total = valores.reduce((a, b) => a + b, 0);
  const fora = valores.filter((v) => !v).length;
  if (!total) return '';
  return `R$ ${total} previstos${fora ? ` (${fora} sem valor)` : ''}`;
}

// mensagem pronta para o cliente, conforme a situação da reserva
function mensagem(r) {
  const nome = primeiroNome(r.nome);
  const quando = `${nomeDoDia(r.inicio.slice(0, 10)).toLowerCase()} às ${horaDe(r.inicio)}`;
  if (r.status === 'confirmado') return `Olá, ${nome}! Aqui é o Tiago, da Rodrigues TheBarber, sobre seu horário: ${quando}, ${r.servico}.`;
  if (r.status === 'cancelado') return `Olá, ${nome}! Seu horário de ${quando} na Rodrigues TheBarber foi cancelado. Para marcar outro, é só responder aqui ou escolher em rodriguesthebarber.com.br/agendar`;
  return `Olá, ${nome}! Aqui é da Rodrigues TheBarber, sobre seu horário de ${quando}.`;
}
// abre o WhatsApp instalado NESTE celular: a mensagem sai do número que estiver nele
const linkWhats = (r) => `https://wa.me/55${r.telefone}?text=${encodeURIComponent(mensagem(r))}`;
// a reserva já começou (ou passou): é aí que "Não veio" faz sentido
const jaComecou = (r) => r.inicio.slice(0, 10) < hoje() || (r.inicio.slice(0, 10) === hoje() && minutos(r.inicio) <= agoraMin());

function itemReserva(r, { comDia = false } = {}) {
  const li = $('modelo-reserva').content.firstElementChild.cloneNode(true);
  li.dataset.id = r.id;
  li.classList.toggle('cancelado', r.status === 'cancelado');
  li.querySelector('.item-hora strong').textContent = horaDe(r.inicio);
  li.querySelector('.item-hora small').textContent = comDia ? dataCurta(r.inicio.slice(0, 10)) : `até ${horaDe(r.fim)}`;
  li.classList.toggle('faltou', r.status === 'faltou');
  li.querySelector('.item-nome').textContent = r.nome;
  li.querySelector('.item-servico').textContent = [r.servico, telefoneTexto(r.telefone)].filter(Boolean).join(' · ');
  const selos = li.querySelector('.item-selos');
  const selo = (texto, tipo) => selos.append(criar('span', `selo ${tipo}`, texto));
  if (r.status === 'confirmado' && !r.visto_em) selo(r.remarcado_de ? 'Remarcada' : 'Nova', 'novo');
  // o cliente mudou pelo site: o Tiago sabe sem precisar perguntar
  if (r.status === 'confirmado' && r.remarcado_de) selo(`Era ${dataCurta(r.remarcado_de.slice(0, 10))} às ${horaDe(r.remarcado_de)}`, 'neutro');
  if (r.status === 'cancelado') selo(r.cancelado_por === 'cliente' ? 'Cliente desmarcou' : 'Cancelado', 'cancelado');
  if (r.status === 'faltou') selo('Não veio', 'cancelado');
  const vezes = r.status === 'confirmado' ? estado.faltas.get(r.telefone) || 0 : 0;
  if (vezes) selo(vezes === 1 ? 'Já faltou 1 vez' : `Já faltou ${vezes} vezes`, 'alerta');
  selo(r.origem === 'painel' ? 'Marcado por você' : 'Pelo site', 'neutro');
  selo(`Pedido nº ${r.codigo}`, 'neutro');
  const whats = li.querySelector('[data-acao="whats"]');
  whats.hidden = !r.telefone;
  if (r.telefone) {
    whats.href = linkWhats(r);
    whats.setAttribute('aria-label', `Abrir conversa com ${r.nome} no WhatsApp deste celular`);
  }
  const ativa = r.status === 'confirmado';
  const faltou = li.querySelector('[data-acao="faltou"]');
  faltou.hidden = !ativa || !jaComecou(r);
  faltou.setAttribute('aria-label', `${r.nome} não veio, ${horaDe(r.inicio)}`);
  const cancelar = li.querySelector('[data-acao="cancelar"]');
  cancelar.hidden = !ativa || jaComecou(r);
  cancelar.setAttribute('aria-label', `Cancelar ${r.nome}, ${horaDe(r.inicio)}`);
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
  if (botao.dataset.acao === 'ocupar-livre') {
    ocupado(botao, async () => {
      try { await api.marcar({ inicio: `${estado.data}T${botao.dataset.hora}:00`, minutos: 30 }); await carregarDia(); } catch (falha) { tratar(falha); }
    });
    return;
  }
  const id = botao.closest('li').dataset.id;
  const r = [...estado.novas, ...estado.reservas].find((x) => String(x.id) === id);
  if (!r) return;
  const status = botao.dataset.acao === 'cancelar' ? 'cancelado' : 'faltou';
  const pergunta = status === 'cancelado'
    ? `Cancelar ${r.nome}, ${dataCurta(r.inicio.slice(0, 10))} às ${horaDe(r.inicio)}? O horário volta a ficar livre no site.`
    : `${r.nome} não veio às ${horaDe(r.inicio)}? Fica anotado, e o resto do horário volta a ficar livre.`;
  if (!confirm(pergunta)) return;
  ocupado(botao, async () => {
    try {
      await api.mudarStatus(r.id, status);
      if (status === 'cancelado' && r.telefone) mostrarAviso({ ...r, status });
      await carregarDia();
    } catch (falha) { tratar(falha); }
  });
}
$('lista-dia').addEventListener('click', aoTocar);
$('lista-novas').addEventListener('click', aoTocar);

// depois de cancelar, o recado ao cliente fica a um toque, com a mensagem pronta.
// O navegador não deixa abrir o WhatsApp sozinho depois de esperar o banco.
function mostrarAviso(r) {
  const quando = `${dataCurta(r.inicio.slice(0, 10))} às ${horaDe(r.inicio)}`;
  $('avisar-texto').textContent = `${r.nome}, ${quando}, foi cancelado. O horário já está livre no site. Quer avisar o cliente? Abre o WhatsApp deste celular: confira se é o número da barbearia antes de enviar.`;
  $('avisar-link').href = linkWhats(r);
  $('avisar-link').textContent = `Avisar ${primeiroNome(r.nome)} pelo WhatsApp`;
  $('avisar').hidden = false;
  $('avisar-link').focus();
}
const fecharAviso = () => { $('avisar').hidden = true; };
$('avisar-link').addEventListener('click', fecharAviso);
$('avisar-fechar').addEventListener('click', fecharAviso);

function irParaDia(data) {
  estado.data = data;
  window.history.replaceState(null, '', data === hoje() ? window.location.pathname : `?dia=${data}`);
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
  f.elements.servico.replaceChildren(new Option('Não sei ainda', ''), ...estado.servicos.map((s) => new Option(s, s)));
  f.elements.minutos.replaceChildren(new Option('O tempo do serviço', ''), ...DURACOES.map((m) => new Option(tempoTexto(m), String(m))));
  preencherHoras();
  const escolhida = [...f.elements.hora.options].find((o) => o.value === hora && !o.disabled);
  if (escolhida) escolhida.selected = true;
  erroEm(f.querySelector('.erro'), '');
  f.hidden = false;
  f.scrollIntoView?.({ block: 'start' });
  f.elements.hora.focus();
}
$('abrir-marcar').addEventListener('click', () => abrirMarcar());
$('form-marcar').elements.servico.addEventListener('change', preencherHoras);
$('form-marcar').elements.minutos.addEventListener('change', preencherHoras);
$('form-marcar').querySelector('[data-fechar]').addEventListener('click', () => { $('form-marcar').hidden = true; });

// horários de 30 em 30 minutos no expediente do dia; os que cruzam com outra reserva aparecem como ocupados
function preencherHoras() {
  const f = $('form-marcar');
  const exp = estado.expediente.get(semana(estado.data));
  // dia fechado ou feriado: o Tiago ainda pode marcar, na grade de sempre (9h às 20h)
  const abre = exp?.abre ? doRelogio(exp.abre) : 9 * 60;
  const fecha = exp?.fecha ? doRelogio(exp.fecha) : 20 * 60;
  const antes = f.elements.hora.value;
  const dur = Number(f.elements.minutos.value) || duracao(f.elements.servico.value);
  const ocupados = estado.reservas.filter((r) => r.status === 'confirmado').map((r) => [minutos(r.inicio), minutos(r.fim)]);
  const opcoes = [];
  for (let m = abre; m + dur <= fecha; m += 30) {
    const cruza = ocupados.some(([a, b]) => m < b && m + dur > a);
    const o = new Option(`${horaTexto(m)}${cruza ? ' (ocupado)' : ''}`, hhmm(m));
    o.disabled = cruza;
    opcoes.push(o);
  }
  f.elements.hora.replaceChildren(...opcoes);
  // mantém o horário que o Tiago já tinha escolhido, se ainda couber
  const livre = opcoes.find((o) => o.value === antes && !o.disabled) || opcoes.find((o) => !o.disabled);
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
        inicio: `${estado.data}T${f.elements.hora.value}:00`, minutos: Number(f.elements.minutos.value) || null,
      });
      f.reset();
      f.hidden = true;
      await carregarDia();
    } catch (falha) { tratar(falha, erro); }
  });
});

// ---------- folgas e bloqueios ----------
// o dia começa vazio de propósito: um toque sem querer em Bloquear não fecha a agenda de hoje
// ---------- pedidos pelo site (só histórico) ----------
// "pedido qui, 18/12 às 14h05", na hora de Brasília
const quandoPediu = (criado) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(criado)).map((x) => [x.type, x.value]));
  return `pedido ${dataCurta(`${p.year}-${p.month}-${p.day}`)} às ${horaTexto(Number(p.hour) * 60 + Number(p.minute))}`;
};
async function carregarPedidos() {
  let lista;
  try {
    lista = await api.pedidosSite(new Date(Date.now() - 30 * 864e5).toISOString());
  } catch (falha) {
    // tabela ainda não criada no banco (supabase/pedidos-site.sql não foi aplicado)
    if (/pedidos_site|schema cache|404/i.test(falha.message)) {
      $('lista-pedidos').replaceChildren();
      erroEm($('pedidos-vazio'), 'O histórico ainda não foi ligado no banco. Veja docs/AGENDA.md, parte "Histórico de pedidos".');
      return;
    }
    throw falha;
  }
  erroEm($('pedidos-vazio'), lista.length ? '' : 'Nenhum pedido pelo site nos últimos 30 dias.');
  $('lista-pedidos').replaceChildren(...lista.map((p) => {
    const li = criar('li', 'item pedido');
    const dia = p.inicio.slice(0, 10);
    const hora = criar('div', 'item-hora');
    hora.append(criar('strong', '', horaDe(p.inicio)), criar('small', '', dataCurta(dia)));
    const corpo = criar('div', 'item-corpo');
    corpo.append(criar('p', 'item-servico', p.servico), criar('p', 'item-selos', quandoPediu(p.criado_em)));
    li.append(hora, corpo);
    return li;
  }));
}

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
