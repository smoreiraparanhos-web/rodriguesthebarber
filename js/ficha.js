// Ficha de agendamento: o cliente escolhe o serviço e, se quiser, o dia e o período de preferência.
// A ficha só monta a mensagem do botão do WhatsApp. Não pede dados pessoais, não envia nada ao site
// e não reserva horário: quem confirma é a barbearia, na conversa.

import { linkAgendamento } from './whatsapp.js?v=19';
import { proximosDias } from './horario.js?v=19';

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
// período: início e fim em minutos, e como ele entra na frase da mensagem
const PERIODOS = {
  manha: { inicio: 9 * 60, fim: 12 * 60, frase: 'de manhã' },
  tarde: { inicio: 12 * 60, fim: 18 * 60, frase: 'à tarde' },
  noite: { inicio: 18 * 60, fim: 20 * 60, frase: 'à noite' },
};

const criar = (tag, classe, texto) => Object.assign(document.createElement(tag), { className: classe, textContent: texto });

// as opções vêm da tabela de preços: um único lugar para manter nomes e valores
function preencherServicos(select) {
  for (const grupo of document.querySelectorAll('#precos .quadro-grupo')) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = grupo.querySelector('h3').textContent.trim();
    for (const link of grupo.querySelectorAll('a[data-servico]')) {
      const preco = link.querySelector('.servico-preco')?.textContent.trim();
      optgroup.append(new Option(`${link.dataset.servico} · ${preco}`, link.dataset.servico));
    }
    select.append(optgroup);
  }
  const ritual = document.querySelector('#precos .ritual[data-servico]');
  if (ritual) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = 'Completo';
    const preco = ritual.querySelector('.ritual-preco')?.textContent.replace('R$', 'R$ ').trim();
    optgroup.append(new Option(`${ritual.dataset.servico} · ${preco}`, ritual.dataset.servico));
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

  // dia "sábado, 5/12" (ou hoje/amanhã) e período "à tarde", juntos numa frase só
  function preferencia() {
    const partes = [];
    if (estado.dia) {
      const [, m, dd] = estado.dia.data.split('-').map(Number);
      partes.push(estado.dia.hoje ? 'hoje' : estado.dia.amanha ? `amanhã (${DIAS_NOME[estado.dia.semana]}, ${dd}/${m})` : `${DIAS_NOME[estado.dia.semana]}, ${dd}/${m}`);
    }
    if (estado.periodo) partes.push(PERIODOS[estado.periodo].frase);
    return partes.join(', ');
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

    const quando = preferencia();
    enviar.href = linkAgendamento(select.value, quando);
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
