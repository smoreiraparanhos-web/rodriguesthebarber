// Agenda da barbearia: serviço, dia e horário na mesma tela, com um resumo que diz o que falta.
// Os serviços e preços são lidos da tabela de preços: um único lugar para manter.
//
// Dois modos:
//  - WHATSAPP (padrão, ou se o banco não responder): não pede dados pessoais nem reserva nada;
//    a escolha vai pronta na mensagem e a barbearia confirma na conversa;
//  - ONLINE (js/config.js preenchido e banco respondendo): só aparecem horários livres para a
//    duração do serviço escolhido, e o cliente reserva com nome e WhatsApp. Quem decide se o
//    horário está mesmo livre é o banco (supabase/agenda.sql), nunca este arquivo.
//
// O que a agenda já resolve sozinha, para o cliente não esbarrar em nada:
//  - o dia já vem marcado: o primeiro dia aberto (hoje, se ainda dá tempo);
//  - feriados, folgas e dias que já fecharam aparecem riscados;
//  - os horários seguem o funcionamento do dia (domingo só de manhã) e, hoje,
//    só aparecem a partir de 30 minutos depois de agora, para dar tempo de chegar;
//  - trocar de dia mantém o horário escolhido se ele existir no dia novo;
//  - o botão de enviar diz o que falta e, tocado antes da hora, leva até o que falta;
//  - quem já agendou encontra o último serviço marcado no topo, e o nome e o WhatsApp já preenchidos;
//  - reservou: o horário já está ocupado no site e o mesmo toque abre o WhatsApp do cliente com a
//    mensagem pronta para o número do Tiago; a tela vira um comprovante, com o botão de enviar.

import { linkAgendamento, linkRemarcar, linkReservaFeita, precoDoLink } from './whatsapp.js?v=60';
import { proximosDias, feriado } from './horario.js?v=42';
import { agendaOnline, carregarAgenda, criarReserva } from './reserva.js?v=47';
import { arquivoCalendario } from './calendario.js?v=49';

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const QUANTOS_DIAS = 14;
const INTERVALO = 30; // minutos entre um horário e o próximo
const ANTECEDENCIA = 30; // hoje, o primeiro horário oferecido é daqui a pelo menos 30 minutos
// a grade de horários é sempre a mesma (9h às 19h30); o que o dia não tem fica riscado,
// assim o quadro não muda de tamanho ao trocar de dia
const TURNOS = [
  { nome: 'Manhã', de: 9 * 60, ate: 12 * 60 },
  { nome: 'Tarde', de: 12 * 60, ate: 18 * 60 },
  { nome: 'Noite', de: 18 * 60, ate: 20 * 60 },
];

// o último serviço enviado fica só no aparelho de quem agendou (veja privacidade.html#ultimo-servico)
const CHAVE = 'rodrigues-ultimo-servico';
const lerUltimo = () => { try { return localStorage.getItem(CHAVE) || ''; } catch { return ''; } };
const guardarUltimo = (servico) => { try { localStorage.setItem(CHAVE, servico); } catch { /* sem armazenamento: segue sem o atalho */ } };
// quem já reservou não digita nome e WhatsApp de novo (também só no aparelho, veja privacidade.html#ultimo-servico)
const CHAVE_CONTATO = 'rodrigues-contato';
const lerContato = () => { try { return JSON.parse(localStorage.getItem(CHAVE_CONTATO)) || {}; } catch { return {}; } };
const guardarContato = (nome, telefone) => { try { localStorage.setItem(CHAVE_CONTATO, JSON.stringify({ nome, telefone })); } catch { /* segue sem lembrar */ } };
const telefoneTexto = (t) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;

const criar = (tag, classe, texto = '') => Object.assign(document.createElement(tag), { className: classe, textContent: texto });
const icone = (nome) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${nome}`);
  svg.append(use);
  return svg;
};
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const horaTexto = (min) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;
// "Corte degradê (na 0 ou na 1)" vira nome "Corte degradê" e detalhe "na 0 ou na 1"
const nomeCurto = (servico) => servico.replace(/\s*\(.*\)\s*$/, '');
const detalhe = (servico) => (servico.match(/\(([^)]*)\)\s*$/) || [])[1] || '';
const nomeFiltro = (grupo) => ({ 'Barba e alinhamento': 'Barba', 'Luzes e cor': 'Luzes', Completo: 'Ritual' }[grupo] || grupo);

// serviços da tabela, por grupo: [{ grupo, servicos: [{ servico, preco }] }]
// fonte: o documento que tem a tabela de preços (#precos). Na página inicial é ela mesma;
// a página de agendamento (agendar.html) passa o index.html que acabou de buscar.
function servicosDaTabela(fonte) {
  const grupos = [...fonte.querySelectorAll('#precos .grupo')].map((g) => ({
    grupo: g.querySelector('h3').textContent.trim(),
    servicos: [...g.querySelectorAll('a[data-servico]')].map((a) => ({ servico: a.dataset.servico, preco: precoDoLink(a) })),
  }));
  const ritual = fonte.querySelector('#precos .ritual[data-servico]');
  if (ritual) grupos.push({ grupo: 'Completo', servicos: [{ servico: ritual.dataset.servico, preco: precoDoLink(ritual) }] });
  return grupos.filter((g) => g.servicos.length);
}

// linha do cardápio: marcador, nome com detalhe, pontilhado e preço
function linhaServico({ servico, preco }) {
  const b = criar('button', 'linha-servico');
  b.type = 'button';
  b.dataset.servico = servico;
  b.setAttribute('aria-pressed', 'false');
  const nome = criar('span', 'linha-nome', nomeCurto(servico));
  if (detalhe(servico)) nome.append(criar('small', '', detalhe(servico)));
  b.append(criar('span', 'linha-marca'), nome, criar('span', 'linha-pontos'), criar('span', 'linha-preco', preco));
  b.setAttribute('aria-label', `${servico}, ${preco}`);
  return b;
}

// separado para os testes trocarem (o jsdom não navega)
export const navegacao = { abrir: (url) => window.location.assign(url) };
function abrirWhatsapp(url) {
  try { navegacao.abrir(url); } catch { /* o botão do comprovante resolve */ }
}

export async function iniciarAgenda({ fonte = document } = {}) {
  const agenda = document.getElementById('agenda');
  if (!agenda) return;
  const $ = (id) => document.getElementById(id);
  const filtros = $('agenda-filtros');
  const caixaServicos = $('agenda-servicos');
  const caixaDias = $('agenda-dias');
  const caixaHoras = $('agenda-horas');
  const mes = $('agenda-mes');
  const enviar = $('agenda-enviar');
  const enviarTxt = $('agenda-enviar-txt');
  const res = { servico: $('res-servico'), dia: $('res-dia'), hora: $('res-hora'), valor: $('res-valor') };

  const estado = { servico: '', dia: null, hora: null };
  // modo online: ocupados por dia ({ 'AAAA-MM-DD': [[início, fim], ...] } em minutos) e duração de cada serviço
  const online = { ativo: false, ocupados: {}, duracoes: {} };
  const duracao = () => (online.ativo && online.duracoes[estado.servico]) || INTERVALO;

  // ---------- 1. serviço: abas por grupo e, em cada uma, as linhas do cardápio ----------
  const grupos = servicosDaTabela(fonte);
  const precos = new Map(grupos.flatMap((g) => g.servicos.map((s) => [s.servico, s.preco])));
  const grupoDe = new Map(grupos.flatMap((g, i) => g.servicos.map((s) => [s.servico, i])));
  const paineis = grupos.map(({ grupo, servicos }, i) => {
    const painel = criar('div', 'agenda-painel');
    painel.id = `agenda-painel-${i}`;
    painel.setAttribute('role', 'group');
    painel.setAttribute('aria-label', grupo);
    for (const s of servicos) painel.append(linhaServico(s));
    caixaServicos.append(painel);
    return painel;
  });
  const abas = grupos.map(({ grupo }, i) => {
    const b = criar('button', 'agenda-filtro', nomeFiltro(grupo));
    b.type = 'button';
    b.setAttribute('aria-controls', paineis[i].id);
    b.addEventListener('click', () => abrirGrupo(i));
    filtros.append(b);
    return b;
  });
  function abrirGrupo(i) {
    paineis.forEach((p, j) => { p.classList.toggle('ativo', i === j); p.inert = i !== j; p.setAttribute('aria-hidden', String(i !== j)); });
    abas.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  }

  // quem volta encontra o último serviço já marcado
  const ultimo = lerUltimo();
  if (precos.has(ultimo)) {
    const aviso = criar('p', 'agenda-ultimo');
    aviso.append(icone('relogio'), document.createTextNode('Seu último serviço já está marcado. É só trocar, se quiser.'));
    filtros.before(aviso);
    estado.servico = ultimo;
  }
  abrirGrupo(precos.has(ultimo) ? grupoDe.get(ultimo) : 0);

  // ---------- 2. dia: os próximos 14, com o primeiro dia aberto já marcado ----------
  const dias = proximosDias(QUANTOS_DIAS);
  const botoesDia = dias.map((d) => {
    const [, m, dd] = d.data.split('-').map(Number);
    const b = criar('button', 'dia-opcao');
    b.type = 'button';
    b.dataset.data = d.data;
    const nomeDia = d.hoje ? 'hoje' : d.amanha ? 'amanhã' : `${DIAS_NOME[d.semana]}, ${dd} de ${MESES[m - 1]}`;
    const fechadoPor = feriado(d.data) ? 'feriado' : 'fechado';
    b.setAttribute('aria-label', d.horas ? nomeDia : `${nomeDia}, ${fechadoPor}`);
    b.append(criar('span', 'dia-sem', d.hoje ? 'hoje' : DIAS_CURTOS[d.semana]), criar('span', 'dia-num', String(dd)));
    if (!d.horas) b.append(criar('span', 'dia-fechado', fechadoPor));
    b.disabled = !d.horas;
    caixaDias.append(b);
    return b;
  });

  // ---------- 3. horário: grade fixa de 30 em 30 minutos, por turno ----------
  const botoesHora = [];
  for (const t of TURNOS) {
    const turno = criar('div', 'turno');
    const nome = criar('p', 'turno-nome', t.nome);
    nome.append(criar('span', 'turno-conta'));
    turno.append(nome);
    const grade = criar('div', 'turno-grade');
    grade.setAttribute('role', 'group');
    grade.setAttribute('aria-label', t.nome);
    for (let min = t.de; min < t.ate; min += INTERVALO) {
      const b = criar('button', 'hora-opcao', horaTexto(min));
      b.type = 'button';
      b.dataset.min = String(min);
      grade.append(b);
      botoesHora.push(b);
    }
    turno.append(grade);
    caixaHoras.append(turno);
  }
  const avisoHora = criar('p', 'agenda-aviso');
  avisoHora.hidden = true;
  caixaHoras.before(avisoHora);

  // horários livres de um dia: dentro do funcionamento, terminando até a hora de fechar e,
  // no modo online, sem cruzar com nada ocupado (o serviço inteiro precisa caber)
  function horasDoDia(d) {
    if (!d?.horas) return new Set();
    // online, a antecedência vale sempre (o banco exige 30 min); no WhatsApp, antes de abrir já dá para pedir as 9h
    const folga = online.ativo || d.horas.abre > 9 * 60 ? ANTECEDENCIA : 0;
    const inicio = d.hoje ? Math.ceil((d.horas.abre + folga) / INTERVALO) * INTERVALO : d.horas.abre;
    const dur = duracao();
    const ocupados = online.ativo ? online.ocupados[d.data] || [] : [];
    const livres = new Set();
    for (let min = inicio; min + dur <= d.horas.fecha; min += INTERVALO) {
      if (!ocupados.some(([a, b]) => min < b && min + dur > a)) livres.add(min);
    }
    return livres;
  }
  // primeiro dia que ainda tem horário (hoje pode ter "aberto" mas sem tempo para mais um corte)
  const primeiroDia = dias.find((d) => horasDoDia(d).size) || null;

  function escolherDia(d, { manterHora = true } = {}) {
    estado.dia = d;
    const livres = horasDoDia(d);
    // só aparecem os horários que existem nesse dia: nada de grade riscada
    for (const b of botoesHora) b.hidden = b.disabled = !livres.has(Number(b.dataset.min));
    for (const t of caixaHoras.querySelectorAll('.turno')) {
      const n = t.querySelectorAll('.hora-opcao:not([hidden])').length;
      t.hidden = !n;
      t.querySelector('.turno-conta').textContent = `${n} ${n === 1 ? 'horário' : 'horários'}`;
    }
    if (!manterHora || !livres.has(estado.hora)) estado.hora = null;
    const [, m] = d.data.split('-').map(Number);
    mes.textContent = MESES[m - 1];
    // avisos que explicam por que o dia tem menos horários
    const avisos = [];
    if (online.ativo && d.horas && !livres.size) avisos.push(estado.servico && duracao() > INTERVALO ? 'Neste dia não cabe mais esse serviço. Escolha outro dia.' : 'Este dia já está lotado. Escolha outro.');
    if (d.hoje && livres.size) avisos.push(`Hoje, a partir das ${horaTexto(Math.min(...livres))}.`);
    if (d.semana === 0) avisos.push('Domingo a casa abre só de manhã.');
    avisoHora.replaceChildren();
    if (avisos.length) avisoHora.append(icone('relogio'), document.createTextNode(avisos.join(' ')));
    avisoHora.hidden = !avisos.length;
  }

  // se hoje já não dá, um aviso explica por que o dia vem riscado
  if (!dias[0].horas || !horasDoDia(dias[0]).size) {
    const nomeFeriado = feriado(dias[0].data);
    const aviso = criar('p', 'agenda-aviso');
    aviso.append(icone('relogio'), document.createTextNode(nomeFeriado
      ? `Hoje é feriado (${nomeFeriado}) e a casa está fechada.`
      : dias[0].horas ? 'Hoje não há mais horário. Já marcamos o próximo dia aberto.' : 'Hoje a casa já fechou. Já marcamos o próximo dia aberto.'));
    caixaDias.after(aviso);
    if (dias[0].horas) botoesDia[0].disabled = true;
  }

  // ---------- resumo e botão ----------
  function diaNaMensagem(d) {
    const [, m, dd] = d.data.split('-').map(Number);
    const data = `${DIAS_NOME[d.semana]}, ${dd}/${m}`;
    return d.hoje ? `hoje, ${data}` : d.amanha ? `amanhã, ${data}` : data;
  }
  function falta() {
    if (!estado.servico) return 'servico';
    if (!estado.dia) return 'dia';
    if (estado.hora == null) return 'hora';
    return '';
  }

  function atualizar() {
    for (const b of caixaServicos.querySelectorAll('.linha-servico')) b.setAttribute('aria-pressed', String(b.dataset.servico === estado.servico));
    for (const b of botoesDia) b.setAttribute('aria-pressed', String(estado.dia?.data === b.dataset.data));
    for (const b of botoesHora) b.setAttribute('aria-pressed', String(Number(b.dataset.min) === estado.hora));

    res.servico.textContent = estado.servico ? nomeCurto(estado.servico) + (detalhe(estado.servico) ? ` · ${detalhe(estado.servico)}` : '') : 'Escolha o serviço';
    res.dia.textContent = estado.dia ? diaNaMensagem(estado.dia) : 'Escolha o dia';
    res.hora.textContent = estado.hora != null ? horaTexto(estado.hora) : 'Escolha o horário';
    res.valor.textContent = precos.get(estado.servico) || '—';
    for (const [chave, dd] of Object.entries(res)) dd.classList.toggle('vazio', chave !== 'valor' && /^Escolha/.test(dd.textContent));

    const faltando = falta();
    enviarTxt.textContent = { servico: 'Escolha o serviço', dia: 'Escolha o dia', hora: 'Escolha o horário', '': 'Agendar pelo WhatsApp' }[faltando];
    enviar.setAttribute('aria-disabled', String(!!faltando));
    enviar.classList.toggle('pronto', !faltando);
    reservarTxt.textContent = { servico: 'Escolha o serviço', dia: 'Escolha o dia', hora: 'Escolha o horário', '': 'Confirmar agendamento' }[faltando];
    reservarBtn.setAttribute('aria-disabled', String(!!faltando));
    reservarBtn.classList.toggle('pronto', !faltando);
    enviar.href = linkAgendamento({
      servico: estado.servico,
      preco: precos.get(estado.servico) || '',
      dia: estado.dia ? diaNaMensagem(estado.dia) : '',
      horario: estado.hora != null ? horaTexto(estado.hora) : '',
    });
  }

  // leva o cliente até o próximo bloco, só se ele estiver fora da tela (no celular)
  function irPara(id) {
    const bloco = $(id);
    const r = bloco.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight) bloco.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
  }
  function destacar(id) {
    const bloco = $(id);
    bloco.classList.remove('chamar');
    void bloco.offsetWidth;
    bloco.classList.add('chamar');
  }

  agenda.addEventListener('click', (e) => {
    const s = e.target.closest('.linha-servico');
    if (s) {
      estado.servico = s.dataset.servico;
      // online, cada serviço tem sua duração: os horários livres mudam junto
      if (online.ativo && estado.dia) escolherDia(estado.dia);
      novaTentativa();
      atualizar();
      if (estado.hora == null) irPara('bloco-hora');
      return;
    }
    const d = e.target.closest('.dia-opcao');
    if (d && !d.disabled) { escolherDia(dias.find((x) => x.data === d.dataset.data)); novaTentativa(); atualizar(); return; }
    const h = e.target.closest('.hora-opcao');
    if (h && !h.disabled) { estado.hora = Number(h.dataset.min); novaTentativa(); atualizar(); if (!falta()) irPara('agenda-resumo'); }
  });

  enviar.addEventListener('click', (e) => {
    const faltando = falta();
    if (faltando) {
      e.preventDefault();
      const id = { servico: 'bloco-servico', dia: 'bloco-dia', hora: 'bloco-hora' }[faltando];
      $(id).scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
      destacar(id);
      return;
    }
    guardarUltimo(estado.servico);
  });

  // ---------- reserva online ----------
  const form = $('agenda-form');
  const reservarBtn = $('agenda-reservar');
  const reservarTxt = $('agenda-reservar-txt');
  const erro = $('agenda-erro');
  const feito = $('agenda-feito');
  let tentativa = null; // uma por escolha: tocar de novo depois de uma falha de rede não duplica a reserva
  function novaTentativa() { tentativa = null; mostrarErro(''); }
  function mostrarErro(texto) { erro.textContent = texto; erro.hidden = !texto; }

  function irParaFalta(faltando) {
    const id = { servico: 'bloco-servico', dia: 'bloco-dia', hora: 'bloco-hora' }[faltando];
    $(id).scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
    destacar(id);
  }

  async function recarregarAgenda() {
    try { Object.assign(online, await carregarAgenda()); } catch { /* mantém o que já tinha */ }
    if (estado.dia) escolherDia(estado.dia);
    atualizar();
  }

  // sem banco, ou banco fora do ar: volta ao modo WhatsApp e explica
  function voltarAoWhatsapp(mensagem) {
    online.ativo = false;
    form.hidden = true;
    enviar.hidden = false;
    $('agenda-nota').hidden = false;
    $('agenda-nota-online').hidden = true;
    if (estado.dia) escolherDia(estado.dia);
    atualizar();
    if (mensagem) {
      const aviso = criar('p', 'agenda-erro', mensagem);
      aviso.setAttribute('role', 'alert');
      enviar.before(aviso);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.classList.contains('enviando')) return;
    const faltando = falta();
    if (faltando) { irParaFalta(faltando); return; }
    const nome = form.elements.nome;
    const tel = form.elements.telefone;
    const digitos = tel.value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    if (nome.value.trim().length < 2) { mostrarErro('Escreva seu nome.'); nome.focus(); return; }
    if (!/^[1-9]\d\d{8,9}$/.test(digitos)) { mostrarErro('Confira o WhatsApp, com DDD. Por exemplo: (51) 99999-9999.'); tel.focus(); return; }

    mostrarErro('');
    form.classList.add('enviando');
    reservarTxt.textContent = 'Marcando...';
    tentativa ||= criarReserva();
    const pedido = { servico: estado.servico, dia: estado.dia, hora: estado.hora };
    try {
      const r = await tentativa({ nome: nome.value.trim(), telefone: digitos, servico: pedido.servico, data: pedido.dia.data, min: pedido.hora, isca: form.elements.site.value });
      guardarUltimo(pedido.servico);
      guardarContato(nome.value.trim(), digitos);
      const link = mostrarComprovante({ ...pedido, codigo: r.codigo, nome: nome.value.trim(), duracao: duracao() });
      tentativa = null;
      // O mesmo toque que marcou abre o WhatsApp com a mensagem pronta para o Tiago. Ir na
      // mesma aba (e não em janela nova) evita o bloqueio de pop-up dos celulares; ao voltar,
      // o comprovante continua lá, com o botão para enviar de novo se o WhatsApp não abriu.
      abrirWhatsapp(link);
    } catch (falha) {
      if (falha.paraCliente) {
        // horário tomado ou dado recusado pelo banco: a mensagem dele já foi escrita para o cliente
        mostrarErro(falha.message);
        if (/horário|marcar|livre|passou/i.test(falha.message)) { tentativa = null; await recarregarAgenda(); }
      } else {
        mostrarErro('Não conseguimos falar com a agenda agora. Tente de novo ou agende pelo WhatsApp.');
        enviar.hidden = false;
      }
    } finally {
      form.classList.remove('enviando');
      atualizar();
    }
  });

  // Comprovante: a escolha some e fica só o que foi marcado, para não parecer que falta
  // algum passo. A agenda só é recarregada quando o cliente quer marcar outro horário.
  let linkCalendario = '';
  function mostrarComprovante(p) {
    const dia = diaNaMensagem(p.dia);
    const horario = horaTexto(p.hora);
    $('feito-servico').textContent = nomeCurto(p.servico);
    $('feito-dia').textContent = dia.replace(/^./, (c) => c.toUpperCase());
    $('feito-hora').textContent = horario;
    $('feito-codigo').textContent = `nº ${p.codigo}`;
    const dados = { codigo: p.codigo, servico: p.servico, dia, horario, nome: p.nome };
    const paraTiago = linkReservaFeita(dados);
    $('feito-tiago').href = paraTiago;
    $('feito-whats').href = linkRemarcar(dados);
    if (linkCalendario) URL.revokeObjectURL(linkCalendario);
    linkCalendario = URL.createObjectURL(new Blob([arquivoCalendario({ codigo: p.codigo, servico: nomeCurto(p.servico), data: p.dia.data, min: p.hora, duracao: p.duracao })], { type: 'text/calendar;charset=utf-8' }));
    $('feito-calendario').href = linkCalendario;
    agenda.classList.add('reservada');
    form.hidden = true;
    feito.hidden = false;
    feito.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
    feito.focus({ preventScroll: true });
    return paraTiago;
  }

  $('feito-outro').addEventListener('click', () => {
    agenda.classList.remove('reservada');
    feito.hidden = true;
    form.hidden = false;
    estado.hora = null;
    novaTentativa();
    recarregarAgenda();
    irPara('bloco-hora');
  });

  // ---------- atalhos do resto da página ----------
  // Com a reserva online no ar, os botões de agendar fora da agenda (o do topo, cada linha da
  // tabela de preços e o Ritual) trazem o cliente para cá, com o serviço já marcado, em vez de
  // abrir o WhatsApp. Sem banco, ou com o banco fora do ar, eles seguem no WhatsApp.
  // Link com data-conversa ("Chame no WhatsApp") fica sempre no WhatsApp.
  function ligarAtalhos() {
    for (const link of document.querySelectorAll('a[data-agendar]:not([data-conversa])')) {
      if (agenda.contains(link) || link.id === 'agendar-direto') continue;
      link.href = '#agendar';
      link.removeAttribute('target');
      link.removeAttribute('rel');
      link.querySelector('use[href="#i-wpp"]')?.setAttribute('href', '#i-calendario');
      link.querySelector('.ic-diagonal')?.remove(); // a seta de "abre outro app" não vale mais
      for (const el of link.querySelectorAll('[data-online]')) el.textContent = el.dataset.online;
      const sr = link.querySelector('.sr');
      if (sr) sr.textContent = link.dataset.servico ? ', reservar horário' : '';
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const s = link.dataset.servico;
        if (precos.has(s)) {
          estado.servico = s;
          abrirGrupo(grupoDe.get(s));
          if (estado.dia) escolherDia(estado.dia);
          novaTentativa();
          atualizar();
        }
        // com o serviço marcado, o próximo passo é o horário (o dia já vem escolhido)
        const alvo = $(estado.servico ? 'bloco-hora' : 'bloco-servico');
        alvo.tabIndex = -1;
        alvo.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
        alvo.focus({ preventScroll: true });
        destacar(alvo.id);
      });
    }
  }

  if (primeiroDia) escolherDia(primeiroDia, { manterHora: false });
  agenda.hidden = false;
  $('agendar-direto')?.setAttribute('hidden', '');
  atualizar();

  // Liga o modo online só depois que a agenda do banco chegou. Até lá (ou se não chegar),
  // tudo funciona como antes, pelo WhatsApp.
  if (!agendaOnline()) return;
  try {
    Object.assign(online, await carregarAgenda(), { ativo: true });
  } catch {
    voltarAoWhatsapp('A agenda online não respondeu agora. Você ainda pode agendar pelo WhatsApp.');
    return;
  }
  enviar.hidden = true;
  form.hidden = false;
  const contato = lerContato();
  if (contato.nome && !form.elements.nome.value) form.elements.nome.value = String(contato.nome).slice(0, 60);
  if (/^\d{10,11}$/.test(contato.telefone || '') && !form.elements.telefone.value) form.elements.telefone.value = telefoneTexto(contato.telefone);
  $('agenda-nota').hidden = true;
  $('agenda-nota-online').hidden = false;
  const texto = $('ag-texto');
  if (texto?.dataset.online) texto.textContent = texto.dataset.online;
  ligarAtalhos();
  if (estado.dia) escolherDia(estado.dia);
  // se o dia marcado ficou sem horário (lotado), marca o próximo que tem
  if (!horasDoDia(estado.dia).size) {
    const outro = dias.find((d) => horasDoDia(d).size);
    if (outro) escolherDia(outro, { manterHora: false });
  }
  atualizar();
}
