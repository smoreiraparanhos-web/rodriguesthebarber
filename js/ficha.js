// Ficha de agendamento: o cliente escolhe o serviço e, se quiser, o dia e o período de preferência.
// A ficha só monta a mensagem do botão do WhatsApp. Não pede dados pessoais, não envia nada ao site
// e não reserva horário: quem confirma é a barbearia, na conversa.

import { linkAgendamento, precoDoLink } from './whatsapp.js?v=23';
import { proximosDias } from './horario.js?v=23';

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// período: início e fim em minutos, e como ele aparece na mensagem
const PERIODOS = {
  manha: { inicio: 9 * 60, fim: 12 * 60, frase: 'manhã, das 9h às 12h' },
  tarde: { inicio: 12 * 60, fim: 18 * 60, frase: 'tarde, das 12h às 18h' },
  noite: { inicio: 18 * 60, fim: 20 * 60, frase: 'noite, das 18h às 20h' },
};

const criar = (tag, classe, texto) => Object.assign(document.createElement(tag), { className: classe, textContent: texto });

// as opções vêm da tabela de preços: um único lugar para manter nomes e valores
function opcao(link) {
  const preco = precoDoLink(link);
  const op = new Option(`${link.dataset.servico} · ${preco}`, link.dataset.servico);
  op.dataset.preco = preco;
  return op;
}
function preencherServicos(select) {
  const grupos = [...document.querySelectorAll('#precos .quadro-grupo')].map((g) => [g.querySelector('h3').textContent.trim(), g.querySelectorAll('a[data-servico]')]);
  const ritual = document.querySelectorAll('#precos .ritual[data-servico]');
  if (ritual.length) grupos.push(['Completo', ritual]);
  for (const [rotulo, links] of grupos) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = rotulo;
    for (const link of links) optgroup.append(opcao(link));
    select.append(optgroup);
  }
}

export function iniciarFicha() {
  const ficha = document.getElementById('ficha');
  if (!ficha) return;
  const select = document.getElementById('ficha-servico');
  const caixaDias = document.getElementById('ficha-dias');
  const mes = document.getElementById('ficha-mes');
  const periodos = [...ficha.querySelectorAll('[data-periodo]')];
  const resumo = document.getElementById('ficha-resumo');
  const enviar = document.getElementById('ficha-enviar');

  preencherServicos(select);

  const dias = proximosDias(7);
  const estado = { dia: null, periodo: null };
  const botoesDia = dias.map((d) => {
    const [, m, dd] = d.data.split('-').map(Number);
    const botao = criar('button', 'chip', '');
    botao.type = 'button';
    botao.dataset.data = d.data;
    botao.setAttribute('aria-pressed', 'false');
    const rotulo = d.hoje ? 'hoje' : d.amanha ? 'amanhã' : `${DIAS_NOME[d.semana]}, ${dd} de ${MESES[m - 1]}`;
    botao.setAttribute('aria-label', d.horas ? rotulo : `${rotulo}, fechado`);
    botao.append(criar('span', 'chip-sem', d.hoje ? 'hoje' : DIAS_CURTOS[d.semana]), criar('span', 'chip-dia', String(dd)));
    botao.disabled = !d.horas;
    if (!d.horas) botao.title = 'Fechado';
    caixaDias.append(botao);
    return botao;
  });
  const meses = [...new Set(dias.map((d) => MESES[Number(d.data.slice(5, 7)) - 1]))];
  mes.textContent = meses.join(' e ');

  // dia como aparece na mensagem: "hoje, sexta, 4/12", "amanhã, sábado, 5/12" ou "segunda, 7/12"
  function diaEscolhido() {
    const d = estado.dia;
    if (!d) return '';
    const [, m, dd] = d.data.split('-').map(Number);
    const data = `${DIAS_NOME[d.semana]}, ${dd}/${m}`;
    return d.hoje ? `hoje, ${data}` : d.amanha ? `amanhã, ${data}` : data;
  }

  function atualizar() {
    // um período só fica disponível se o dia escolhido abre nesse período (domingo fecha ao meio-dia)
    const horas = estado.dia?.horas;
    for (const b of periodos) {
      const p = PERIODOS[b.dataset.periodo];
      b.disabled = !!horas && (p.inicio >= horas.fecha || p.fim <= horas.abre);
      if (b.disabled && estado.periodo === b.dataset.periodo) estado.periodo = null;
      b.setAttribute('aria-pressed', String(estado.periodo === b.dataset.periodo));
    }
    for (const b of botoesDia) b.setAttribute('aria-pressed', String(estado.dia?.data === b.dataset.data));

    const dia = diaEscolhido();
    const periodo = estado.periodo ? PERIODOS[estado.periodo].frase : '';
    enviar.href = linkAgendamento({ servico: select.value, preco: select.selectedOptions[0]?.dataset.preco, dia, periodo });
    const quando = [dia, periodo].filter(Boolean).join(' · ');
    resumo.replaceChildren();
    if (select.value) {
      resumo.append(criar('strong', '', select.value));
      if (quando) resumo.append(document.createTextNode(` · ${quando}`));
    }
  }

  select.addEventListener('change', atualizar);
  // tocar de novo no dia ou no período já escolhido desfaz a escolha
  caixaDias.addEventListener('click', (e) => {
    const botao = e.target.closest('button[data-data]');
    if (!botao || botao.disabled) return;
    estado.dia = estado.dia?.data === botao.dataset.data ? null : dias.find((d) => d.data === botao.dataset.data);
    atualizar();
  });
  ficha.querySelector('.periodos').addEventListener('click', (e) => {
    const botao = e.target.closest('button[data-periodo]');
    if (!botao || botao.disabled) return;
    estado.periodo = estado.periodo === botao.dataset.periodo ? null : botao.dataset.periodo;
    atualizar();
  });

  atualizar();
  ficha.hidden = false;
  // com a ficha na tela, o botão genérico da seção seria repetido
  document.getElementById('hm-acoes')?.setAttribute('hidden', '');
}
