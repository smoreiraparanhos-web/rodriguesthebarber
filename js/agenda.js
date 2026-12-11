// Agenda da barbearia: serviço, dia e horário na mesma tela, com um resumo que diz o que falta.
// Não pede dados pessoais, não envia nada ao site e não reserva horário: quem confirma é a barbearia,
// na conversa do WhatsApp. Os serviços e preços são lidos da tabela de preços: um único lugar para manter.
//
// O que a agenda já resolve sozinha, para o cliente não esbarrar em nada:
//  - o dia já vem marcado: o primeiro dia aberto (hoje, se ainda dá tempo);
//  - feriados, folgas e dias que já fecharam aparecem riscados;
//  - os horários seguem o funcionamento do dia (domingo só de manhã) e, hoje,
//    só aparecem a partir de 30 minutos depois de agora, para dar tempo de chegar;
//  - trocar de dia mantém o horário escolhido se ele existir no dia novo;
//  - o botão de enviar diz o que falta e, tocado antes da hora, leva até o que falta;
//  - quem já agendou encontra o último serviço marcado no topo.

import { linkAgendamento, precoDoLink } from './whatsapp.js?v=39';
import { proximosDias, feriado } from './horario.js?v=39';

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
function servicosDaTabela() {
  const grupos = [...document.querySelectorAll('#precos .grupo')].map((g) => ({
    grupo: g.querySelector('h3').textContent.trim(),
    servicos: [...g.querySelectorAll('a[data-servico]')].map((a) => ({ servico: a.dataset.servico, preco: precoDoLink(a) })),
  }));
  const ritual = document.querySelector('#precos .ritual[data-servico]');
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

export function iniciarAgenda() {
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

  // ---------- 1. serviço: abas por grupo e, em cada uma, as linhas do cardápio ----------
  const grupos = servicosDaTabela();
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

  // horários livres de um dia: dentro do funcionamento, com o último começando 30 min antes de fechar
  function horasDoDia(d) {
    if (!d?.horas) return new Set();
    const inicio = d.hoje ? Math.ceil((d.horas.abre + (d.horas.abre > 9 * 60 ? ANTECEDENCIA : 0)) / INTERVALO) * INTERVALO : d.horas.abre;
    const livres = new Set();
    for (let min = inicio; min <= d.horas.fecha - INTERVALO; min += INTERVALO) livres.add(min);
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
    if (s) { estado.servico = s.dataset.servico; atualizar(); if (estado.hora == null) irPara('bloco-hora'); return; }
    const d = e.target.closest('.dia-opcao');
    if (d && !d.disabled) { escolherDia(dias.find((x) => x.data === d.dataset.data)); atualizar(); return; }
    const h = e.target.closest('.hora-opcao');
    if (h && !h.disabled) { estado.hora = Number(h.dataset.min); atualizar(); if (!falta()) irPara('agenda-resumo'); }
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

  if (primeiroDia) escolherDia(primeiroDia, { manterHora: false });
  agenda.hidden = false;
  $('agendar-direto')?.setAttribute('hidden', '');
  atualizar();
}
