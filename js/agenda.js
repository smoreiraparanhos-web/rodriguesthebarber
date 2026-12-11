// Agendamento em três toques: serviço, dia e período, uma pergunta por vez.
// Cada toque já avança para a próxima pergunta; no fim aparece a mensagem pronta e o botão do WhatsApp.
// Não pede dados pessoais, não envia nada ao site e não reserva horário: quem confirma é a barbearia.
// Os serviços e preços são lidos da própria tabela de preços: um único lugar para manter.

import { linkAgendamento, mensagemAgendamento, precoDoLink } from './whatsapp.js?v=37';
import { proximosDias, feriado } from './horario.js?v=37';

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// período: início e fim em minutos, e como ele aparece na mensagem
const PERIODOS = {
  manha: { inicio: 9 * 60, fim: 12 * 60, frase: 'manhã, das 9h às 12h' },
  tarde: { inicio: 12 * 60, fim: 18 * 60, frase: 'tarde, das 12h às 18h' },
  noite: { inicio: 18 * 60, fim: 20 * 60, frase: 'noite, das 18h às 20h' },
};

// o último serviço enviado fica só no aparelho de quem agendou (veja privacidade.html#ultimo-servico);
// em janela anônima ou com o armazenamento bloqueado, o agendamento funciona igual, sem o atalho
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
// nos botões grandes, "Corte degradê (na 0 ou na 1)" vira "Corte degradê"; a lista completa
// e a mensagem levam o nome inteiro (senão as duas "Luzes" ficariam iguais)
const nomeCurto = (servico) => servico.replace(/\s*\(.*\)\s*$/, '');
const detalhe = (servico) => (servico.match(/\(([^)]*)\)\s*$/) || [])[1] || '';
// ícone de cada grupo da tabela, para os cartões do agendamento
const ICONE_GRUPO = { Cortes: 'tesoura', 'Barba e alinhamento': 'navalha', 'Pigmentação': 'pigmento', 'Luzes e cor': 'luz', Completo: 'bigode' };
const nomeFiltro = (grupo) => grupo.replace(' e alinhamento', '').replace(' e cor', '');
const semMovimento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// serviços da tabela, por grupo: [{ grupo, servicos: [{ servico, preco }] }]
function servicosDaTabela() {
  const grupos = [...document.querySelectorAll('#precos .grupo')].map((g) => ({
    grupo: g.querySelector('h3').textContent.trim(),
    servicos: [...g.querySelectorAll('a[data-servico]')].map((a) => ({ servico: a.dataset.servico, preco: precoDoLink(a) })),
  }));
  const ritual = document.querySelector('#precos .ritual[data-servico]');
  if (ritual) grupos.push({ grupo: 'Completo', servicos: [{ servico: ritual.dataset.servico, preco: precoDoLink(ritual) }] });
  return grupos;
}

function botaoServico(botao, { servico, preco }, nomeIcone = '') {
  botao.type = 'button';
  botao.dataset.servico = servico;
  botao.replaceChildren();
  if (nomeIcone) {
    botao.append(icone(nomeIcone));
    const nome = criar('span', 'opcao-nome', nomeCurto(servico));
    if (detalhe(servico)) nome.append(criar('small', '', detalhe(servico)));
    botao.append(nome, criar('span', 'opcao-preco', preco));
  } else {
    botao.append(criar('span', 'opcao-nome', servico), criar('span', 'opcao-preco', preco));
  }
  botao.setAttribute('aria-label', `${servico}, ${preco}`);
  return botao;
}

export function iniciarAgenda() {
  const agenda = document.getElementById('agenda');
  if (!agenda) return;
  const telas = [...agenda.querySelectorAll('.agenda-tela')];
  const trilha = [...agenda.querySelectorAll('#agenda-trilha li')];
  const filtros = document.getElementById('agenda-filtros');
  const caixaServicos = document.getElementById('agenda-servicos');
  const rapidos = caixaServicos.querySelector('.agenda-painel');
  const caixaDias = document.getElementById('agenda-dias');
  const mes = document.getElementById('agenda-mes');
  const periodos = [...agenda.querySelectorAll('[data-periodo]')];
  const balao = document.getElementById('agenda-balao');
  const enviar = document.getElementById('agenda-enviar');
  const voltar = document.getElementById('agenda-voltar');
  const recomecar = document.getElementById('agenda-recomecar');

  // serviços: um filtro por grupo da tabela ("Mais pedidos" primeiro). Cada grupo vira um painel
  // de cartões; só um aparece por vez, com troca suave e sem mudar a altura do quadro
  const grupos = servicosDaTabela();
  const precos = new Map(grupos.flatMap((g) => g.servicos.map((s) => [s.servico, s.preco])));
  for (const b of [...rapidos.querySelectorAll('.opcao')]) {
    if (!precos.has(b.dataset.servico)) { b.remove(); continue; }
    botaoServico(b, { servico: b.dataset.servico, preco: precos.get(b.dataset.servico) }, b.dataset.icone);
  }
  for (const { grupo, servicos } of grupos) {
    if (grupo === 'Completo') continue; // o Ritual já está em "Mais pedidos"
    const painel = criar('div', 'agenda-painel');
    painel.dataset.painel = nomeFiltro(grupo);
    painel.setAttribute('role', 'group');
    painel.setAttribute('aria-label', grupo);
    for (const s of servicos) painel.append(botaoServico(criar('button', 'opcao'), s, ICONE_GRUPO[grupo] || 'tesoura'));
    caixaServicos.append(painel);
  }
  const paineis = [...caixaServicos.querySelectorAll('.agenda-painel')];
  const botoesFiltro = paineis.map((painel, i) => {
    const b = criar('button', 'agenda-filtro', painel.dataset.painel);
    b.type = 'button';
    b.setAttribute('aria-controls', painel.id = `agenda-painel-${i}`);
    b.addEventListener('click', () => escolherFiltro(i));
    filtros.append(b);
    return b;
  });
  function escolherFiltro(i) {
    paineis.forEach((p, j) => {
      const ativo = i === j;
      p.classList.toggle('ativo', ativo);
      p.inert = !ativo;
      p.setAttribute('aria-hidden', String(!ativo));
    });
    botoesFiltro.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    botoesFiltro[i].scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: semMovimento() ? 'auto' : 'smooth' });
  }
  escolherFiltro(0);

  // atalho para quem volta: o último serviço enviado, se ainda estiver na tabela
  const ultimo = lerUltimo();
  if (precos.has(ultimo)) {
    const repetir = botaoServico(criar('button', 'opcao opcao-lista opcao-repetir'), { servico: ultimo, preco: precos.get(ultimo) });
    const nome = repetir.querySelector('.opcao-nome');
    nome.replaceChildren(icone('relogio'), criar('span', '', nomeCurto(ultimo)), criar('small', '', 'Repetir o último'));
    repetir.setAttribute('aria-label', `Repetir o último serviço: ${ultimo}, ${precos.get(ultimo)}`);
    filtros.before(repetir);
  }

  // dias: os próximos 7, com os fechados (feriado, folga, já passou da hora) desativados
  const dias = proximosDias(7);
  const botoesDia = dias.map((d) => {
    const [, m, dd] = d.data.split('-').map(Number);
    const b = criar('button', 'dia-opcao');
    b.type = 'button';
    b.dataset.data = d.data;
    const rotulo = d.hoje ? 'hoje' : d.amanha ? 'amanhã' : `${DIAS_NOME[d.semana]}, ${dd} de ${MESES[m - 1]}`;
    b.setAttribute('aria-label', d.horas ? rotulo : `${rotulo}, fechado`);
    b.append(criar('span', 'dia-sem', d.hoje ? 'hoje' : d.amanha ? 'amanhã' : DIAS_CURTOS[d.semana]), criar('span', 'dia-num', String(dd)));
    b.disabled = !d.horas;
    caixaDias.append(b);
    return b;
  });
  mes.textContent = [...new Set(dias.map((d) => MESES[Number(d.data.slice(5, 7)) - 1]))].join(' e ');

  // aviso quando hoje não dá mais: feriado, folga ou já passou do horário
  if (!dias[0].horas) {
    const nomeFeriado = feriado(dias[0].data);
    const aviso = criar('p', 'agenda-aviso');
    aviso.append(icone('relogio'), document.createTextNode(nomeFeriado
      ? `Hoje é feriado (${nomeFeriado}) e a casa está fechada. Escolha outro dia.`
      : 'Hoje a casa já fechou. Escolha outro dia.'));
    mes.after(aviso);
  }

  const estado = { tela: 1, servico: '', dia: null, periodo: '' };
  const historico = [];

  function diaNaMensagem() {
    const d = estado.dia;
    if (!d) return '';
    const [, m, dd] = d.data.split('-').map(Number);
    const data = `${DIAS_NOME[d.semana]}, ${dd}/${m}`;
    return d.hoje ? `hoje, ${data}` : d.amanha ? `amanhã, ${data}` : data;
  }

  function dados() {
    return {
      servico: estado.servico,
      preco: precos.get(estado.servico) || '',
      dia: diaNaMensagem(),
      periodo: estado.periodo ? PERIODOS[estado.periodo].frase : '',
    };
  }

  // a altura do quadro acompanha a tela nova numa transição curta, em vez de saltar
  function animarAltura(antes) {
    const depois = agenda.offsetHeight;
    if (semMovimento() || Math.abs(depois - antes) < 4 || !agenda.animate) return;
    agenda.style.setProperty('overflow', 'hidden');
    const a = agenda.animate([{ height: `${antes}px` }, { height: `${depois}px` }], { duration: 320, easing: 'cubic-bezier(.22, .8, .24, 1)' });
    a.onfinish = a.oncancel = () => agenda.style.removeProperty('overflow');
  }

  function mostrar(n, { focar = true, voltando = false } = {}) {
    const alturaAntes = agenda.offsetHeight;
    estado.tela = n;
    agenda.classList.toggle('voltando', voltando);
    telas.forEach((t) => { t.hidden = Number(t.dataset.tela) !== n; });
    trilha.forEach((li) => {
      const p = Number(li.dataset.passo);
      li.classList.toggle('feito', p < n);
      li.classList.toggle('atual', p === n);
      if (p === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    voltar.hidden = n === 1;
    recomecar.hidden = n !== 4;

    // períodos: só os que cabem no dia escolhido (domingo fecha ao meio-dia; hoje, só o que falta)
    const horas = estado.dia?.horas;
    for (const b of periodos) {
      const p = PERIODOS[b.dataset.periodo];
      b.disabled = !!horas && (p.inicio >= horas.fecha || p.fim <= horas.abre);
    }
    for (const b of [...agenda.querySelectorAll('[data-servico]')]) b.setAttribute('aria-pressed', String(b.dataset.servico === estado.servico));
    for (const b of botoesDia) b.setAttribute('aria-pressed', String(estado.dia?.data === b.dataset.data));
    for (const b of periodos) b.setAttribute('aria-pressed', String(estado.periodo === b.dataset.periodo));

    if (n === 4) {
      balao.textContent = mensagemAgendamento(dados());
      enviar.href = linkAgendamento(dados());
    }
    if (!agenda.hidden && alturaAntes) animarAltura(alturaAntes);
    if (focar) {
      const titulo = telas[n - 1].querySelector('.agenda-pergunta');
      titulo.focus({ preventScroll: true });
      // no celular, a pergunta nova pode ficar abaixo da tela
      const caixa = agenda.getBoundingClientRect();
      if (caixa.top < 70 || caixa.top > innerHeight * .5) agenda.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
    }
  }

  function avancar(n) {
    historico.push(estado.tela);
    mostrar(n);
  }

  agenda.addEventListener('click', (e) => {
    const servico = e.target.closest('button[data-servico]');
    if (servico) { estado.servico = servico.dataset.servico; avancar(2); return; }

    const dia = e.target.closest('button[data-data]');
    if (dia && !dia.disabled) {
      estado.dia = dias.find((d) => d.data === dia.dataset.data);
      // se o período escolhido antes não cabe no dia novo, ele sai
      if (estado.periodo) {
        const p = PERIODOS[estado.periodo];
        const h = estado.dia.horas;
        if (p.inicio >= h.fecha || p.fim <= h.abre) estado.periodo = '';
      }
      avancar(3);
      return;
    }

    const periodo = e.target.closest('button[data-periodo]');
    if (periodo && !periodo.disabled) { estado.periodo = periodo.dataset.periodo; avancar(4); return; }

    const tanto = e.target.closest('button[data-tanto]');
    if (tanto) {
      if (tanto.dataset.tanto === 'dia') { estado.dia = null; avancar(3); } else { estado.periodo = ''; avancar(4); }
    }
  });

  voltar.addEventListener('click', () => mostrar(historico.pop() || 1, { voltando: true }));
  enviar.addEventListener('click', () => guardarUltimo(estado.servico));
  recomecar.addEventListener('click', () => {
    Object.assign(estado, { servico: '', dia: null, periodo: '' });
    historico.length = 0;
    escolherFiltro(0);
    mostrar(1, { voltando: true });
  });

  // com o agendamento na tela, o botão genérico ao lado seria repetido
  agenda.hidden = false;
  document.getElementById('agendar-direto')?.setAttribute('hidden', '');
  mostrar(1, { focar: false });
}
