// Agendamento em três toques: serviço, dia e período, uma pergunta por vez.
// Cada toque já avança para a próxima pergunta; no fim aparece a mensagem pronta e o botão do WhatsApp.
// Não pede dados pessoais, não envia nada ao site e não reserva horário: quem confirma é a barbearia.
// Os serviços e preços são lidos da própria tabela de preços: um único lugar para manter.

import { linkAgendamento, mensagemAgendamento, precoDoLink } from './whatsapp.js?v=30';
import { proximosDias, feriado } from './horario.js?v=30';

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
  if (nomeIcone) botao.append(icone(nomeIcone));
  botao.append(criar('span', 'opcao-nome', nomeIcone ? nomeCurto(servico) : servico), criar('span', 'opcao-preco', preco));
  botao.setAttribute('aria-label', `${servico}, ${preco}`);
  return botao;
}

export function iniciarAgenda() {
  const agenda = document.getElementById('agenda');
  if (!agenda) return;
  const telas = [...agenda.querySelectorAll('.agenda-tela')];
  const trilha = [...agenda.querySelectorAll('#agenda-trilha li')];
  const rapidos = document.getElementById('agenda-rapidos');
  const mais = document.getElementById('agenda-mais');
  const todos = document.getElementById('agenda-todos');
  const caixaDias = document.getElementById('agenda-dias');
  const mes = document.getElementById('agenda-mes');
  const periodos = [...agenda.querySelectorAll('[data-periodo]')];
  const balao = document.getElementById('agenda-balao');
  const enviar = document.getElementById('agenda-enviar');
  const voltar = document.getElementById('agenda-voltar');
  const recomecar = document.getElementById('agenda-recomecar');

  // serviços: os mais pedidos ficam à vista; a lista completa abre num toque
  const grupos = servicosDaTabela();
  const precos = new Map(grupos.flatMap((g) => g.servicos.map((s) => [s.servico, s.preco])));
  for (const b of [...rapidos.querySelectorAll('.opcao')]) {
    if (!precos.has(b.dataset.servico)) { b.remove(); continue; }
    botaoServico(b, { servico: b.dataset.servico, preco: precos.get(b.dataset.servico) }, b.dataset.icone);
  }
  for (const { grupo, servicos } of grupos) {
    const bloco = criar('div', 'agenda-grupo');
    bloco.append(criar('p', 'agenda-grupo-nome', grupo));
    for (const s of servicos) bloco.append(botaoServico(criar('button', 'opcao opcao-lista'), s));
    todos.append(bloco);
  }
  // atalho para quem volta: o último serviço enviado, se ainda estiver na tabela
  const ultimo = lerUltimo();
  if (precos.has(ultimo)) {
    const repetir = botaoServico(criar('button', 'opcao opcao-lista opcao-repetir'), { servico: ultimo, preco: precos.get(ultimo) });
    const nome = repetir.querySelector('.opcao-nome');
    nome.replaceChildren(icone('relogio'), criar('span', '', nomeCurto(ultimo)), criar('small', '', 'Repetir o último'));
    repetir.setAttribute('aria-label', `Repetir o último serviço: ${ultimo}, ${precos.get(ultimo)}`);
    rapidos.before(repetir);
  }

  mais.addEventListener('click', () => {
    const abrir = todos.hidden;
    todos.hidden = !abrir;
    mais.setAttribute('aria-expanded', String(abrir));
    mais.lastChild.textContent = abrir ? 'Ver só os mais pedidos' : 'Ver todos os serviços';
  });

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

  function mostrar(n, { focar = true, voltando = false } = {}) {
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
    if (focar) {
      const titulo = telas[n - 1].querySelector('.agenda-pergunta');
      titulo.focus({ preventScroll: true });
      // no celular, a pergunta nova pode ficar abaixo da tela
      const caixa = agenda.getBoundingClientRect();
      if (caixa.top < 70 || caixa.top > innerHeight * .5) agenda.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
    mostrar(1, { voltando: true });
  });

  // com o agendamento na tela, o botão genérico ao lado seria repetido
  agenda.hidden = false;
  document.getElementById('agendar-direto')?.setAttribute('hidden', '');
  mostrar(1, { focar: false });
}
