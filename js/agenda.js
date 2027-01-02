// Agenda da barbearia, na página /agendar. Duas telas: a lista de serviços e a "Fazer reserva", onde
// cada escolha faz aparecer a próxima logo embaixo (dia, hora, pagamento e resumo). O botão fica no
// pé da tela e diz o que falta. O X e o voltar do celular levam de volta à lista. Os serviços e
// preços são lidos da tabela da página Serviços: um único lugar para manter.
//
// Dois modos:
//  - WHATSAPP (padrão, ou se o banco não responder): não pede dados pessoais nem reserva nada;
//    a escolha vai pronta na mensagem e a barbearia confirma na conversa;
//  - ONLINE (js/config.js preenchido e banco respondendo): só aparecem horários livres para a
//    duração do serviço escolhido, e o cliente reserva com nome e WhatsApp. Quem decide se o
//    horário está mesmo livre é o banco (supabase/agenda.sql), nunca este arquivo.
//
// O que a agenda já resolve sozinha, para o cliente não esbarrar em nada:
//  - as horas só aparecem depois do dia, e dia sem hora livre diz o porquê;
//  - se outra pessoa pede o horário antes, ou o serviço novo não cabe nele, a tela avisa;
//  - feriados, folgas e dias que já fecharam aparecem riscados;
//  - os horários seguem o funcionamento do dia (domingo só de manhã) e, hoje,
//    só aparecem a partir de 30 minutos depois de agora, para dar tempo de chegar;
//  - trocar de dia mantém o horário escolhido se ele existir no dia novo;
//  - vindo da tabela de preços (agendar?servico=...), o serviço já vem marcado e a agenda abre
//    direto no dia e horário;
//  - o botão de enviar diz o que falta e, tocado antes da hora, leva até o que falta;
//  - quem já agendou encontra o último serviço destacado, e o nome e o WhatsApp já preenchidos;
//  - reservou: um toque e o horário já está ocupado no site; o Tiago recebe o aviso sozinho no
//    celular e a tela vira um comprovante;
//  - não vai poder ir: no começo da agenda (e no comprovante) aparece o horário marcado neste
//    aparelho, com Remarcar e Desmarcar. O banco muda na hora (o horário antigo volta para o
//    site e o painel mostra o que o cliente fez) e o Tiago recebe o aviso sozinho;
//  - modo WhatsApp com o banco configurado: o toque em enviar anota serviço, dia e horário no
//    histórico do painel (aba Pedidos), sem ocupar horário e sem nome ou telefone;
//  - trocou de celular ou de navegador: "Já marcou? Achar meu horário", embaixo dos serviços, traz
//    o horário de volta com o WhatsApp e o número do pedido.

import { linkAgendamento, linkCancelarPedido, linkRemarcar, linkReservaFeita, precoDoLink } from './whatsapp.js?v=66';
import { proximosDias, feriado } from './horario.js?v=45';
import { agendaOnline, bancoLigado, carregarPedidos, carregarAgenda, criarReserva, meusHorarios, desmarcar, remarcar, acharHorario, registrarPedido, cancelarPedido, novoPedido } from './reserva.js?v=67';
import { arquivoCalendario, horaDeBrasilia } from './calendario.js?v=50';

const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const QUANTOS_DIAS = 14;
const INTERVALO = 30; // minutos entre um horário e o próximo
// Quanto cada serviço ocupa no modo WhatsApp. Corte, barba e sobrancelha juntos cabem em 30 min
// (medido na casa). Platinado leva 2 h e luzes 1 h (tempos do Tiago); o Ritual usa 1h30 como margem
// até ele passar o tempo real. Assim o site não oferece platinado às 19h30 com a casa fechando às 20h.
const DURACAO_SITE = { Platinado: 120, 'Luzes (cabelo até 5 cm)': 60, 'Luzes (cabelo até 10 cm)': 60, 'Ritual Rodrigues': 90 };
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
const lerUltimo = () => { try { return nomeAtual(localStorage.getItem(CHAVE) || ''); } catch { return ''; } };
const guardarUltimo = (servico) => { try { localStorage.setItem(CHAVE, servico); } catch { /* sem armazenamento: segue sem o atalho */ } };
// quem já reservou não digita nome e WhatsApp de novo (também só no aparelho, veja privacidade.html#ultimo-servico)
const CHAVE_CONTATO = 'rodrigues-contato';
const lerContato = () => { try { return JSON.parse(localStorage.getItem(CHAVE_CONTATO)) || {}; } catch { return {}; } };
const guardarContato = (nome, telefone) => { try { localStorage.setItem(CHAVE_CONTATO, JSON.stringify({ nome, telefone })); } catch { /* segue sem lembrar */ } };
// os pedidos (uuid) dos horários marcados neste aparelho: só com eles dá para desmarcar ou
// remarcar pelo site (veja privacidade.html#ultimo-servico). Ficam os 10 mais recentes.
const CHAVE_PEDIDOS = 'rodrigues-pedidos';
const lerPedidos = () => {
  try {
    const lista = JSON.parse(localStorage.getItem(CHAVE_PEDIDOS));
    return Array.isArray(lista) ? lista.filter((p) => /^[0-9a-f-]{36}$/.test(p)).slice(-10) : [];
  } catch { return []; }
};
const guardarPedidos = (lista) => { try { localStorage.setItem(CHAVE_PEDIDOS, JSON.stringify(lista.slice(-10))); } catch { /* segue sem lembrar */ } };
// modo WhatsApp: o último horário pedido, só neste aparelho (veja privacidade.html#ultimo-servico)
const CHAVE_WHATS = 'rodrigues-pedido-whatsapp';
const lerPedidoWhats = () => {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE_WHATS));
    return p && typeof p.servico === 'string' && /^\d{4}-\d\d-\d\d$/.test(p.data) && Number.isInteger(p.min) && Number.isInteger(p.fimMin) ? { ...p, servico: nomeAtual(p.servico) } : null;
  } catch { return null; }
};
const guardarPedidoWhats = (p) => { try { localStorage.setItem(CHAVE_WHATS, JSON.stringify(p)); } catch { /* segue sem lembrar */ } };
const telefoneTexto = (t) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;

// Serviços que mudaram de nome (30/12/2026): links antigos e o que ficou guardado no celular do
// cliente (último serviço e horário pedido) continuam valendo.
const NOMES_ANTIGOS = {
  'Corte degradê (na 0 ou na 1)': 'Degradê na máquina (0 ou 1)',
  'Low, mid ou high fade': 'Degradê baixo, médio ou alto',
  'Skin fade navalhado': 'Degradê navalhado',
  'Executivo ou pente corrido': 'Corte social (executivo ou pente corrido)',
  'Contorno desenhado (pezinho)': 'Pezinho (contorno)',
  'Barba feita na navalha': 'Barba na navalha',
  'Freestyle e desenho': 'Desenho no cabelo (freestyle)',
};
const nomeAtual = (servico) => NOMES_ANTIGOS[servico] || servico;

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
// "Degradê na máquina (0 ou 1)" vira nome "Degradê na máquina" e detalhe "0 ou 1"
const nomeCurto = (servico) => servico.replace(/\s*\(.*\)\s*$/, '');
const detalhe = (servico) => (servico.match(/\(([^)]*)\)\s*$/) || [])[1] || '';
const nomeFiltro = (grupo) => ({ 'Luzes e cor': 'Luzes', Completo: 'Ritual' }[grupo] || grupo);

// serviços da tabela, por grupo: [{ grupo, servicos: [{ servico, preco }] }]
// fonte: o documento que tem a tabela de preços (#precos). Na página inicial é ela mesma;
// a página de agendamento (agendar.html) passa o index.html que acabou de buscar.
// o destaque que a tabela já dá ao serviço ("o mais pedido"); o detalhe entre parênteses não é destaque
function seloDoLink(a) {
  if (!a.classList.contains('favorito') || detalhe(a.dataset.servico)) return '';
  return a.querySelector('.servico-nome small')?.textContent.trim() || '';
}
function servicosDaTabela(fonte) {
  const grupos = [...fonte.querySelectorAll('#precos .grupo')].map((g) => ({
    grupo: g.querySelector('h3').textContent.trim(),
    servicos: [...g.querySelectorAll('a[data-servico]')].map((a) => ({ servico: a.dataset.servico, preco: precoDoLink(a), selo: seloDoLink(a) })),
  }));
  const ritual = fonte.querySelector('#precos .ritual[data-servico]');
  if (ritual) grupos.push({ grupo: 'Completo', servicos: [{ servico: ritual.dataset.servico, preco: precoDoLink(ritual), descricao: ritual.querySelector('.ritual-desc')?.textContent.trim() }] });
  return grupos.filter((g) => g.servicos.length);
}

// cartão do serviço: foto (ou ícone), nome com detalhe, preço e o convite para reservar
// Fotos inteiras da galeria, todas em 4:5. Sem foto (ou com foto só de menor de idade), o cartão
// leva o ícone do grupo sobre a estampa de ferramentas.
const FOTOS = {
  'Degradê na máquina (0 ou 1)': 'degrade-depois-480',
  'Degradê baixo, médio ou alto': 'corte-11-480',
  'Degradê navalhado': 'corte-14-480',
  'Corte do jaca': 'corte-12-480',
  'Corte social (executivo ou pente corrido)': 'corte-13-480',
  'Pezinho (contorno)': 'corte-12-480',
  'Barba aparada': 'barba-depois-480',
  'Barba na navalha': 'corte-09-480',
  Sobrancelha: 'degrade-depois-480',
  'Luzes (cabelo até 5 cm)': 'video-corte',
  'Luzes (cabelo até 10 cm)': 'corte-08-480',
  Platinado: 'platinado-depois-480',
};
const ICONE_GRUPO = { Cortes: 'tesoura', 'Barba e sobrancelha': 'navalha', 'Pigmentação': 'pigmento', 'Luzes e cor': 'luz', Completo: 'cadeira' };
function fotoServico(servico, grupo) {
  const foto = FOTOS[servico];
  const caixa = criar('span', 'linha-foto');
  const semFoto = () => {
    caixa.classList.add('sem-foto');
    caixa.replaceChildren(icone(servico === 'Desenho no cabelo (freestyle)' ? 'navalha' : ICONE_GRUPO[grupo] || 'tesoura'));
  };
  if (foto) {
    const img = document.createElement('img');
    Object.assign(img, { alt: '', width: 480, height: 600, loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', semFoto); // foto que não chegou não deixa um quadro quebrado
    img.src = `img/${foto}.webp`;
    caixa.append(img);
  } else {
    semFoto();
  }
  return caixa;
}

function linhaServico({ servico, preco, descricao, selo }, grupo) {
  const b = criar('button', descricao ? 'linha-servico com-texto' : 'linha-servico');
  b.type = 'button';
  b.dataset.servico = servico;
  b.setAttribute('aria-pressed', 'false');
  const nome = criar('span', 'linha-nome', nomeCurto(servico));
  if (detalhe(servico) || descricao) nome.append(criar('small', '', detalhe(servico) || descricao));
  if (selo) nome.append(criar('span', 'linha-selo', selo));
  const seta = criar('span', 'linha-seta');
  seta.append(icone('seta'));
  b.append(fotoServico(servico, grupo), nome, criar('span', 'linha-preco', preco), seta);
  b.setAttribute('aria-label', preco ? `${servico}, ${preco}` : servico);
  return b;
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
  const blocoHora = $('bloco-hora');
  const res = { servico: $('res-servico'), dia: $('res-dia'), hora: $('res-hora'), valor: $('res-valor') };

  const estado = { servico: '', dia: null, hora: null, pagamento: '' };
  // modo online: ocupados por dia ({ 'AAAA-MM-DD': [[início, fim], ...] } em minutos) e duração de cada serviço
  // carregando: a agenda do banco ainda não chegou; nenhum horário aparece para não oferecer um que já está ocupado
  const online = { ativo: false, carregando: false, ocupados: {}, duracoes: {} };
  // horários deste aparelho: lista (os que vão acontecer), remarcando (o que está mudando),
  // confirmar (pedido à espera do "Sim, desmarcar"), desmarcados (avisos da visita), erro
  const meus = { lista: [], remarcando: null, confirmar: null, ocupado: null, desmarcados: [], erro: null, atual: null };
  const duracao = () => (online.ativo ? online.duracoes[estado.servico] : DURACAO_SITE[estado.servico]) || INTERVALO;
  let trocando = ''; // remarcando no modo WhatsApp: o dia e a hora que vão sair, para a mensagem
  // modo WhatsApp: horários já pedidos por outros visitantes (e bloqueios do Tiago), por dia
  const jaPedidos = { ocupados: {} };

  // ---------- 1. serviço: abas por grupo e, em cada uma, as linhas do cardápio ----------
  const grupos = servicosDaTabela(fonte);
  const precos = new Map(grupos.flatMap((g) => g.servicos.map((s) => [s.servico, s.preco])));
  const grupoDe = new Map(grupos.flatMap((g, i) => g.servicos.map((s) => [s.servico, i])));
  const paineis = grupos.map(({ grupo, servicos }, i) => {
    const painel = criar('div', 'agenda-painel');
    painel.id = `agenda-painel-${i}`;
    painel.setAttribute('role', 'group');
    painel.setAttribute('aria-label', grupo);
    for (const s of servicos) painel.append(linhaServico(s, grupo));
    caixaServicos.append(painel);
    return painel;
  });
  const abas = grupos.map(({ grupo }, i) => {
    const b = criar('button', 'agenda-filtro');
    b.append(icone(ICONE_GRUPO[grupo] || 'tesoura'), nomeFiltro(grupo));
    b.type = 'button';
    b.setAttribute('aria-controls', paineis[i].id);
    b.addEventListener('click', () => abrirGrupo(i));
    filtros.append(b);
    return b;
  });
  // a galeria fica na página inicial
  const galeria = criar('a', 'agenda-filtro');
  galeria.append(icone('foto'), 'Galeria');
  galeria.href = './#trabalhos';
  filtros.append(galeria);
  function abrirGrupo(i) {
    // a aba escolhida vem para o meio da faixa, sem mexer na rolagem da página
    filtros.scrollLeft = abas[i].offsetLeft - (filtros.clientWidth - abas[i].offsetWidth) / 2;
    paineis.forEach((p, j) => { p.classList.toggle('ativo', i === j); p.inert = i !== j; p.setAttribute('aria-hidden', String(i !== j)); });
    abas.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  }

  // quem volta encontra o último serviço destacado
  const ultimo = lerUltimo();
  if (precos.has(ultimo)) {
    estado.servico = ultimo;
  }
  abrirGrupo(precos.has(ultimo) ? grupoDe.get(ultimo) : 0);

  // ---------- 2. dia: os próximos 14 ----------
  const dias = proximosDias(QUANTOS_DIAS);
  const botoesDia = dias.map((d) => {
    const [, m, dd] = d.data.split('-').map(Number);
    const b = criar('button', 'dia-opcao');
    b.type = 'button';
    b.dataset.data = d.data;
    const nomeDia = d.hoje ? 'hoje' : d.amanha ? 'amanhã' : `${DIAS_NOME[d.semana]}, ${dd} de ${MESES[m - 1]}`;
    const fechadoPor = feriado(d.data) ? 'feriado' : 'fechado';
    b.setAttribute('aria-label', d.horas ? nomeDia : `${nomeDia}, ${fechadoPor}`);
    b.append(criar('span', 'dia-sem', d.hoje ? 'hoje' : DIAS_NOME[d.semana]), criar('span', 'dia-num', String(dd)));
    if (!d.horas) b.append(criar('span', 'dia-fechado', fechadoPor));
    b.disabled = !d.horas;
    caixaDias.append(b);
    return b;
  });

  // a faixa pode passar de um mês para o outro: "Dezembro e janeiro"
  mes.textContent = [...new Set(dias.map((d) => MESES[Number(d.data.slice(5, 7)) - 1]))].join(' e ');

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
    if (!d?.horas || online.carregando) return new Set();
    // online, a antecedência vale sempre (o banco exige 30 min); no WhatsApp, antes de abrir já dá para pedir as 9h
    const folga = online.ativo || d.horas.abre > 9 * 60 ? ANTECEDENCIA : 0;
    const inicio = d.hoje ? Math.ceil((d.horas.abre + folga) / INTERVALO) * INTERVALO : d.horas.abre;
    const dur = duracao();
    // remarcando, o horário antigo do cliente conta como livre (ele pode só andar meia hora)
    const antigo = meus.remarcando;
    const ocupados = ((online.ativo ? online.ocupados : jaPedidos.ocupados)[d.data] || [])
      .filter(([a, b]) => !(antigo && antigo.data === d.data && antigo.min === a && antigo.fimMin === b));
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
    // avisos que explicam por que o dia tem menos horários
    const avisos = [];
    if (online.carregando && d.horas) avisos.push('Buscando os horários livres…');
    if (!online.carregando && d.horas && !livres.size) avisos.push(estado.servico && duracao() > INTERVALO ? 'Neste dia não cabe mais esse serviço. Escolha outro dia.' : 'Este dia já está lotado. Escolha outro.');
    if (d.hoje && livres.size) avisos.push(`Hoje, a partir das ${horaTexto(Math.min(...livres))}.`);
    if (d.semana === 0) avisos.push('Domingo a casa abre só de manhã.');
    avisoHora.replaceChildren();
    if (avisos.length) avisoHora.append(icone('relogio'), document.createTextNode(avisos.join(' ')));
    avisoHora.hidden = !avisos.length;
  }

  // Modo WhatsApp: o primeiro dia com vaga já vem escolhido, e os horários aparecem sem mais um toque.
  // Vale até o cliente tocar em um dia; antes disso, se o dia lotar ou o serviço não couber, passa ao próximo.
  let diaDoCliente = false;
  function sugerirDia() {
    if (agendaOnline() || diaDoCliente || !estado.servico) return;
    if (estado.dia && horasDoDia(estado.dia).size) return;
    const livre = dias.find((d) => horasDoDia(d).size);
    if (livre) escolherDia(livre);
  }

  // se hoje já não dá, um aviso explica por que o dia vem riscado
  if (!dias[0].horas || !horasDoDia(dias[0]).size) {
    const nomeFeriado = feriado(dias[0].data);
    const aviso = criar('p', 'agenda-aviso');
    aviso.append(icone('relogio'), document.createTextNode(nomeFeriado
      ? `Hoje é feriado (${nomeFeriado}) e a casa está fechada.`
      : dias[0].horas ? 'Hoje não há mais horário.' : 'Hoje a casa já fechou.'));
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
    // valor só para serviço com preço fixo; serviço sem preço não mostra valor
    const preco = precos.get(estado.servico) || '';
    res.valor.textContent = preco;
    res.valor.hidden = !preco;
    $('res-pagamento').textContent = estado.pagamento || 'Decido lá';
    $('resumo-pagamento').hidden = pagar.hidden;
    blocoHora.hidden = !estado.dia;

    const faltando = falta();
    enviarTxt.textContent = { servico: 'Escolha o serviço', dia: 'Escolha o dia', hora: 'Escolha o horário', '': 'Agendar pelo WhatsApp' }[faltando];
    enviar.setAttribute('aria-disabled', String(!!faltando));
    enviar.classList.toggle('pronto', !faltando);
    reservarTxt.textContent = { servico: 'Escolha o serviço', dia: 'Escolha o dia', hora: 'Escolha o horário', '': meus.remarcando ? 'Remarcar para este horário' : 'Confirmar agendamento' }[faltando];
    reservarBtn.setAttribute('aria-disabled', String(!!faltando));
    reservarBtn.classList.toggle('pronto', !faltando);
    // o serviço da vez, no alto da reserva
    $('topo-servico').textContent = [nomeCurto(estado.servico), detalhe(estado.servico), preco.replace(' ', '\u00a0')].filter(Boolean).join(' · ');
    enviar.href = linkAgendamento({
      servico: estado.servico,
      preco,
      dia: estado.dia ? diaNaMensagem(estado.dia) : '',
      horario: estado.hora != null ? horaTexto(estado.hora) : '',
      pagamento: estado.pagamento,
      noLugarDe: trocando,
    });
  }

  // ---------- uma etapa de cada vez ----------
  // Cada bloco diz em data-etapa a(s) etapa(s) em que aparece; os outros saem da tela (classe
  // "fora"). Horário e confirmar são a mesma tela ("Fazer reserva"): escolhida a hora, o pagamento e o
  // resumo aparecem embaixo do dia e da hora, que continuam à vista para trocar. Por isso as duas ocupam
  // um lugar só no histórico do navegador: o voltar do celular leva de volta aos serviços.
  const ANTERIOR = { horario: 'servico', confirmar: 'servico' };
  const MESMA_TELA = ['horario', 'confirmar'];
  const voltar = $('agenda-voltar');
  const historico = window.history;
  let passo = '';
  let empilhados = 0; // etapas que a agenda pôs no histórico (só essas o Voltar desfaz com history.back)

  function podeIr(p) {
    if (p === 'servico') return !meus.remarcando;
    if (p === 'horario') return !!estado.servico;
    if (p === 'confirmar') return !falta();
    return p === 'feito';
  }
  const etapaDaFalta = () => (falta() === 'servico' ? 'servico' : 'horario');

  function mostrarPasso(p, { noHistorico = 'empilhar', focar = true } = {}) {
    if (!podeIr(p)) p = meus.remarcando ? 'horario' : etapaDaFalta();
    const mudou = p !== passo;
    const mesmaTela = mudou && MESMA_TELA.includes(p) && MESMA_TELA.includes(passo);
    if (mesmaTela && noHistorico === 'empilhar') noHistorico = 'trocar';
    passo = p;
    agenda.dataset.passo = p;
    for (const el of agenda.querySelectorAll('[data-etapa]')) {
      // remarcando, o aviso "Remarcando..." fica à vista junto do dia e do horário
      const aqui = el.dataset.etapa.split(' ').includes(p) || (el.id === 'agenda-meus' && meus.remarcando && p === 'horario');
      el.classList.toggle('fora', !aqui);
    }
    voltar.hidden = !ANTERIOR[p] || !!meus.remarcando;
    if (mudou && noHistorico !== 'nada' && historico?.pushState) {
      if (noHistorico === 'empilhar') { historico.pushState({ agendaPasso: p }, ''); empilhados++; }
      else historico.replaceState({ agendaPasso: p }, '');
    }
    if (mudou && focar) {
      // a etapa nova começa do alto da agenda, com o foco no título dela (leitor de tela e teclado)
      const r = agenda.getBoundingClientRect();
      if (mesmaTela) {
        // só desce até o que acabou de aparecer (ou volta ao dia), sem perder a escolha de vista
        const bloco = p === 'horario' ? $('bloco-dia') : pagar.hidden ? $('agenda-resumo') : pagar;
        bloco.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
        const titulo = bloco.querySelector('.agenda-titulo');
        if (!titulo.hasAttribute('tabindex')) titulo.tabIndex = -1;
        titulo.focus({ preventScroll: true });
        return;
      }
      if (r.top < 0 || r.top > innerHeight * 0.45) agenda.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
      const alvo = p === 'feito' ? feito : agenda.querySelector(`[data-etapa~="${p}"]:not(.fora):not([hidden]) .agenda-titulo, [data-etapa~="${p}"]:not(.fora):not([hidden]).agenda-meus .meus-titulo`);
      if (alvo) { if (!alvo.hasAttribute('tabindex')) alvo.tabIndex = -1; alvo.focus({ preventScroll: true }); }
    }
  }

  voltar.addEventListener('click', () => {
    if (empilhados > 0 && historico.state?.agendaPasso === passo) historico.back();
    else mostrarPasso(ANTERIOR[passo], { noHistorico: 'trocar' });
  });
  // voltar do celular (ou do navegador): volta uma etapa
  // quem leva a tela até a etapa é mostrarPasso; sem isto o navegador a devolve a um ponto antigo
  if (historico) historico.scrollRestoration = 'manual';
  window.addEventListener('popstate', (e) => {
    const p = e.state?.agendaPasso;
    if (!p) return;
    empilhados = Math.max(0, empilhados - 1);
    if (passo === 'feito') {
      // depois de marcado, voltar não reabre o formulário: começa um horário novo
      sairDoComprovante();
      estado.hora = null;
      novaTentativa();
      mostrarMeus();
      recarregarAgenda();
      mostrarPasso('servico', { noHistorico: 'trocar' });
      return;
    }
    if (meus.remarcando && p === 'servico') sairRemarcar();
    mostrarPasso(p, { noHistorico: 'nada' });
  });

  // leva o cliente até o próximo bloco, só se o começo dele estiver fora da tela (no celular)
  function irPara(id) {
    const bloco = $(id);
    const r = bloco.getBoundingClientRect();
    if (r.top < 70 || r.top > innerHeight - 260) bloco.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
  }
  function destacar(id) {
    const bloco = $(id);
    bloco.classList.remove('chamar');
    void bloco.offsetWidth;
    bloco.classList.add('chamar');
  }

  // o horário escolhido deixou de valer: diz por quê, no alto da tela, até o cliente escolher outro
  const perdeu = $('agenda-perdeu');
  function avisarPerda(texto) { perdeu.textContent = texto; perdeu.hidden = !texto; }

  // como vai pagar: só um aviso para a barbearia, nada é cobrado pelo site
  const pagar = $('bloco-pagar');
  pagar.addEventListener('click', (e) => {
    const b = e.target.closest('.pagar-opcao');
    if (!b) return;
    estado.pagamento = b.dataset.pagamento;
    for (const o of pagar.querySelectorAll('.pagar-opcao')) o.setAttribute('aria-pressed', String(o === b));
    atualizar();
  });

  agenda.addEventListener('click', (e) => {
    const s = e.target.closest('.linha-servico');
    if (s) {
      estado.servico = s.dataset.servico;
      // cada serviço tem sua duração: os horários livres mudam junto, e o de antes pode não caber
      const tinha = estado.hora;
      if (estado.dia) escolherDia(estado.dia);
      sugerirDia();
      novaTentativa();
      avisarPerda(tinha !== null && estado.hora === null ? 'Esse serviço não cabe no horário de antes. Escolha outro.' : '');
      atualizar();
      atualizarPedidos();
      // com dia e horário já escolhidos (veio do "Trocar"), volta direto para confirmar
      mostrarPasso(falta() ? 'horario' : 'confirmar');
      return;
    }
    const d = e.target.closest('.dia-opcao');
    if (d && !d.disabled) { diaDoCliente = true; escolherDia(dias.find((x) => x.data === d.dataset.data)); novaTentativa(); atualizar(); if (falta() && passo === 'confirmar') mostrarPasso('horario', { focar: false }); irPara('bloco-hora'); return; }
    const h = e.target.closest('.hora-opcao');
    if (h && !h.disabled) { estado.hora = Number(h.dataset.min); avisarPerda(''); novaTentativa(); atualizar(); atualizarPedidos(); if (!falta()) mostrarPasso('confirmar'); }
  });

  // a página pode ficar aberta horas (aba esquecida no celular, app do Instagram): antes de mandar
  // e ao voltar para ela, confere se o dia e o horário escolhidos ainda existem.
  // virou o dia: recarrega (o serviço escolhido fica guardado); o horário de hoje passou: pede outro.
  function conferirRelogio() {
    const agora = proximosDias(1)[0];
    if (agora.data !== dias[0].data) { guardarUltimo(estado.servico); location.reload(); return 'recarregando'; }
    if (JSON.stringify(agora.horas) === JSON.stringify(dias[0].horas)) return '';
    dias[0].horas = agora.horas;
    if (!agora.horas) { botoesDia[0].disabled = true; botoesDia[0].append(criar('span', 'dia-fechado', 'fechado')); }
    if (estado.dia === dias[0]) {
      const tinha = estado.hora;
      escolherDia(dias[0]);
      if (!agora.horas) estado.dia = null;
      atualizar();
      if (tinha !== null && estado.hora === null) { avisarPerda('O horário que você escolheu já passou. Escolha outro.'); return 'passou'; }
    }
    return '';
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (conferirRelogio() === 'passou') irParaFalta(falta());
    else atualizarPedidos();
  });
  // modo WhatsApp com banco: esconde o que outro visitante acabou de pedir. Não trava nada enquanto
  // carrega; se o horário escolhido sumir, pede outro.
  async function atualizarPedidos() {
    if (agendaOnline() || !bancoLigado()) return;
    try { jaPedidos.ocupados = await carregarPedidos(); } catch { return; }
    if (!estado.dia) return;
    const tinha = estado.hora;
    escolherDia(estado.dia);
    if (tinha === null) sugerirDia();
    atualizar();
    if (tinha !== null && estado.hora === null) { avisarPerda('Esse horário acabou de ser pedido por outra pessoa. Escolha outro.'); irParaFalta('hora'); }
  }

  enviar.addEventListener('click', (e) => {
    const relogio = conferirRelogio();
    if (relogio) {
      e.preventDefault();
      if (relogio === 'passou') irParaFalta(falta());
      return;
    }
    const faltando = falta();
    if (faltando) {
      e.preventDefault();
      irParaFalta(faltando);
      return;
    }
    guardarUltimo(estado.servico);
    // anota o pedido no histórico do painel; tocar de novo na mesma escolha não duplica
    const chave = `${estado.servico}|${estado.dia.data}|${estado.hora}`;
    if (!anotados.has(chave)) anotados.set(chave, novoPedido());
    registrarPedido({ pedido: anotados.get(chave), servico: estado.servico, data: estado.dia.data, min: estado.hora, minutos: duracao() });
    guardarPedidoWhats({ servico: estado.servico, data: estado.dia.data, min: estado.hora, fimMin: estado.hora + duracao() });
    trocando = '';
    mostrarPedidoWhats();
    $('agenda-lembrete').hidden = $('pedido-lembrete').hidden;
    $('agenda-nota').textContent = 'Já enviou no WhatsApp? A barbearia confirma por lá. Se a conversa não abriu, toque de novo.';
  });
  const anotados = new Map();
  let linkLembrete = '';

  // modo WhatsApp: o horário que este aparelho pediu fica à vista no começo, até passar.
  // O site não sabe se a barbearia confirmou, então só diz que foi pedido.
  function mostrarPedidoWhats() {
    const caixa = $('agenda-pedido');
    const p = agendaOnline() ? null : lerPedidoWhats();
    const d = p && dias.find((x) => x.data === p.data);
    const passou = d?.hoje && (!d.horas || p.fimMin <= d.horas.abre);
    caixa.hidden = !d || passou || !precos.has(p.servico);
    if (caixa.hidden) return;
    const quandoPedido = { servico: p.servico, dia: diaNaMensagem(d), horario: horaTexto(p.min) };
    $('pedido-servico').textContent = nomeCurto(p.servico);
    $('pedido-quando').textContent = `${quandoPedido.dia} às ${quandoPedido.horario}. `;
    $('pedido-mes').textContent = MESES[Number(p.data.slice(5, 7)) - 1].slice(0, 3);
    $('pedido-dia').textContent = String(Number(p.data.slice(8)));
    $('pedido-hora').textContent = quandoPedido.horario;
    $('pedido-sim').href = linkCancelarPedido(quandoPedido);
    perguntarCancelar(false);
    // lembrete na agenda do celular, só se ainda falta mais de 1 hora (o alarme toca 1 hora antes)
    const daTempo = horaDeBrasilia(p.data, p.min) - Date.now() > 3600000;
    $('pedido-lembrete').hidden = !daTempo;
    if (linkLembrete) URL.revokeObjectURL(linkLembrete);
    linkLembrete = daTempo ? URL.createObjectURL(new Blob([arquivoCalendario({ servico: nomeCurto(p.servico), data: p.data, min: p.min, duracao: p.fimMin - p.min })], { type: 'text/calendar;charset=utf-8' })) : '';
    for (const id of ['pedido-lembrete', 'agenda-lembrete']) {
      if (linkLembrete) $(id).href = linkLembrete;
      else $(id).removeAttribute('href');
    }
  }


  // Remarcar: escolhe o dia e a hora novos aqui mesmo. A mensagem diz qual horário sai, e o banco
  // solta o antigo no envio (pedir_horario).
  $('pedido-mudar').addEventListener('click', () => {
    const p = lerPedidoWhats();
    const linha = p && [...agenda.querySelectorAll('.linha-servico')].find((l) => l.dataset.servico === p.servico);
    if (!linha) return;
    trocando = `${$('pedido-quando').textContent.trim().replace(/\.$/, '')}`;
    estado.hora = null;
    linha.click();
  });

  // Cancelar: pergunta antes. No sim, o WhatsApp abre avisando a barbearia e o horário volta para o site.
  function perguntarCancelar(sim) {
    $('pedido-acoes').hidden = sim;
    $('pedido-certeza').hidden = !sim;
  }
  $('pedido-cancelar').addEventListener('click', () => { perguntarCancelar(true); $('pedido-manter').focus(); });
  $('pedido-manter').addEventListener('click', () => { perguntarCancelar(false); $('pedido-cancelar').focus(); });
  $('pedido-sim').addEventListener('click', () => {
    cancelarPedido();
    try { localStorage.removeItem(CHAVE_WHATS); } catch { /* segue sem lembrar */ }
    trocando = '';
    anotados.clear();
    // só some depois do toque terminar: esconder o link antes pode impedir o WhatsApp de abrir
    setTimeout(() => { mostrarPedidoWhats(); atualizar(); document.querySelector('#bloco-servico .agenda-titulo').focus({ preventScroll: true }); }, 0);
  });

  // ---------- reserva online ----------
  const form = $('agenda-form');
  const reservarBtn = $('agenda-reservar');
  const reservarTxt = $('agenda-reservar-txt');
  const erro = $('agenda-erro');
  const feito = $('agenda-feito');
  let tentativa = null; // uma por escolha: tocar de novo depois de uma falha de rede não duplica a reserva
  function novaTentativa() { tentativa = null; mostrarErro(''); $('agenda-lembrete').hidden = true; } // mudou a escolha: o lembrete era do pedido anterior
  function mostrarErro(texto) { erro.textContent = texto; erro.hidden = !texto; }

  function irParaFalta(faltando) {
    mostrarPasso(faltando === 'servico' ? 'servico' : 'horario');
    destacar({ servico: 'bloco-servico', dia: 'bloco-dia', hora: 'bloco-hora' }[faltando]);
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
    pagar.hidden = false;
    $('agenda-nota').hidden = false;
    $('agenda-nota-online').hidden = true;
    $('agenda-achar').hidden = true;
    if (estado.dia) escolherDia(estado.dia);
    atualizar();
    if (mensagem) {
      // logo abaixo do título, para ser lido em qualquer tela
      const aviso = criar('p', 'agenda-erro agenda-erro-topo', mensagem);
      aviso.setAttribute('role', 'alert');
      agenda.querySelector('.agenda-topo').after(aviso);
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (form.classList.contains('enviando')) return;
    const faltando = falta();
    if (faltando) { irParaFalta(faltando); return; }
    if (meus.remarcando) { await enviarRemarcacao(); return; }
    const nome = form.elements.nome;
    const tel = form.elements.telefone;
    const digitos = tel.value.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
    if (nome.value.trim().length < 2) { mostrarErro('Escreva seu nome.'); nome.focus(); return; }
    if (!/^[1-9]\d\d{8,9}$/.test(digitos)) { mostrarErro('Confira o WhatsApp, com DDD. Por exemplo: (51) 99999-9999.'); tel.focus(); return; }

    mostrarErro('');
    form.classList.add('enviando');
    reservarTxt.textContent = 'Marcando...';
    tentativa ||= criarReserva();
    const reserva = tentativa;
    const pedido = { servico: estado.servico, dia: estado.dia, hora: estado.hora };
    try {
      const r = await reserva({ nome: nome.value.trim(), telefone: digitos, servico: pedido.servico, data: pedido.dia.data, min: pedido.hora, isca: form.elements.site.value });
      guardarUltimo(pedido.servico);
      guardarContato(nome.value.trim(), digitos);
      // guarda o pedido para o cliente poder desmarcar ou remarcar depois (o robô da isca recebe código 0)
      if (r.codigo) {
        guardarPedidos([...lerPedidos().filter((x) => x !== reserva.pedido), reserva.pedido]);
        meus.lista = [...meus.lista, { pedido: reserva.pedido, codigo: r.codigo, nome: nome.value.trim(), servico: pedido.servico, data: pedido.dia.data, min: pedido.hora, fimMin: pedido.hora + duracao() }]
          .sort((a, b) => a.data.localeCompare(b.data) || a.min - b.min);
        meus.atual = meus.lista.find((h) => h.pedido === reserva.pedido);
      }
      // Um toque e pronto: o banco avisa o Tiago sozinho (notificação no celular dele e
      // e-mail), sem o cliente precisar mandar mensagem nenhuma.
      mostrarComprovante({ ...pedido, codigo: r.codigo, nome: nome.value.trim(), duracao: duracao() });
      tentativa = null;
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
    $('feito-titulo').textContent = p.antes ? 'Horário remarcado' : 'Agendamento confirmado';
    $('feito-sub').textContent = p.antes
      ? `Pronto, seu horário mudou, o de antes (${p.antes}) já está livre e o Tiago já foi avisado.`
      : 'Pronto, a cadeira é sua e o Tiago já foi avisado. Não precisa mandar mensagem.';
    $('feito-servico').textContent = nomeCurto(p.servico);
    $('feito-dia').textContent = dia.replace(/^./, (c) => c.toUpperCase());
    $('feito-hora').textContent = horario;
    $('feito-codigo').textContent = `nº ${p.codigo}`;
    const dados = { codigo: p.codigo, servico: p.servico, dia, horario, nome: p.nome };
    // só para quem quiser conversar: o aviso ao Tiago já foi sozinho
    $('feito-tiago').href = linkReservaFeita(dados);
    $('feito-mudar').hidden = !meus.atual;
    if (linkCalendario) URL.revokeObjectURL(linkCalendario);
    linkCalendario = URL.createObjectURL(new Blob([arquivoCalendario({ codigo: p.codigo, servico: nomeCurto(p.servico), data: p.dia.data, min: p.hora, duracao: p.duracao })], { type: 'text/calendar;charset=utf-8' }));
    $('feito-calendario').href = linkCalendario;
    agenda.classList.add('reservada');
    form.hidden = true;
    feito.hidden = false;
    // o comprovante toma o lugar da etapa de confirmar no histórico: voltar não reabre o formulário
    mostrarPasso('feito', { noHistorico: 'trocar' });
  }

  function sairDoComprovante() {
    agenda.classList.remove('reservada');
    feito.hidden = true;
    form.hidden = false;
  }
  $('feito-outro').addEventListener('click', () => {
    sairDoComprovante();
    estado.hora = null;
    novaTentativa();
    mostrarMeus();
    recarregarAgenda();
    mostrarPasso('servico');
  });
  $('feito-remarcar').addEventListener('click', () => {
    const h = meus.atual;
    sairDoComprovante();
    if (h) entrarRemarcar(h);
  });
  $('feito-desmarcar').addEventListener('click', () => {
    const h = meus.atual;
    sairDoComprovante();
    estado.hora = null;
    recarregarAgenda();
    if (h) { meus.confirmar = h.pedido; mostrarMeus(); }
    mostrarPasso('servico');
    $('agenda-meus').querySelector('[data-meu-acao="voltar"]')?.focus({ preventScroll: true });
  });

  // ---------- o horário que este aparelho marcou: remarcar e desmarcar ----------
  const caixaMeus = $('agenda-meus');
  const diaPorData = (data) => dias.find((d) => d.data === data) || { data, semana: new Date(`${data}T12:00:00Z`).getUTCDay() };
  const quando = (h) => `${diaNaMensagem(diaPorData(h.data))} às ${horaTexto(h.min)}`;
  const dadosAviso = (h) => ({ codigo: h.codigo, servico: h.servico, dia: quando(h), nome: h.nome });
  const botaoMeu = (texto, acao, pedido, classe = 'botao-mudar') => {
    const b = criar('button', classe, texto);
    b.type = 'button';
    b.dataset.meuAcao = acao;
    b.dataset.pedido = pedido;
    return b;
  };

  function itemMeu(h) {
    const li = criar('li', 'meu');
    const linha = criar('p', 'meu-linha');
    linha.append(criar('strong', '', nomeCurto(h.servico)), criar('span', 'meu-quando', quando(h)), criar('small', '', `Pedido nº ${h.codigo}`));
    li.append(linha);
    const acoes = criar('div', 'meu-acoes');
    if (meus.confirmar === h.pedido) {
      acoes.classList.add('confirmar');
      acoes.append(
        criar('p', 'meu-pergunta', 'Desmarcar mesmo? O horário volta a ficar livre no site.'),
        botaoMeu(meus.ocupado === h.pedido ? 'Desmarcando...' : 'Sim, desmarcar', 'sim', h.pedido, 'botao-mudar perigo'),
        botaoMeu('Voltar', 'voltar', h.pedido),
      );
    } else {
      acoes.append(botaoMeu('Remarcar', 'remarcar', h.pedido), botaoMeu('Desmarcar', 'desmarcar', h.pedido));
    }
    li.append(acoes);
    if (meus.erro?.pedido === h.pedido) {
      const erroMeu = criar('p', 'agenda-erro', `${meus.erro.texto} `);
      erroMeu.setAttribute('role', 'alert');
      const falar = criar('a', 'link-ouro', 'Fale com o Tiago no WhatsApp');
      falar.href = linkRemarcar(dadosAviso(h));
      erroMeu.append(falar);
      li.append(erroMeu);
    }
    return li;
  }

  function itemDesmarcado({ h, peloCliente }) {
    const li = criar('li', 'meu desmarcado');
    li.append(criar('p', 'meu-linha', peloCliente
      ? `Horário desmarcado: ${nomeCurto(h.servico)}, ${quando(h)}. Ele já está livre na agenda e o Tiago já foi avisado.`
      : `Esse horário (${nomeCurto(h.servico)}, ${quando(h)}) já tinha sido cancelado pela barbearia.`));
    return li;
  }

  function mostrarMeus() {
    const lista = $('meus-lista');
    if (meus.remarcando) {
      const h = meus.remarcando;
      const li = criar('li', 'meu remarcando');
      li.append(criar('p', 'meu-linha', `Remarcando ${nomeCurto(h.servico)}, que está para ${quando(h)}. Escolha o novo dia e horário abaixo.`));
      const acoes = criar('div', 'meu-acoes');
      acoes.append(botaoMeu('Desistir de remarcar', 'desistir', h.pedido));
      li.append(acoes);
      lista.replaceChildren(li);
      $('meus-titulo').textContent = 'Remarcar horário';
    } else {
      lista.replaceChildren(...meus.desmarcados.map(itemDesmarcado), ...meus.lista.map(itemMeu));
      $('meus-titulo').textContent = meus.lista.length > 1 ? 'Seus horários marcados' : meus.lista.length ? 'Seu horário marcado' : 'Seu horário';
    }
    caixaMeus.hidden = !lista.children.length;
  }

  // ---------- achar o horário em outro aparelho: WhatsApp + número do pedido ----------
  const achar = $('agenda-achar');
  const acharForm = $('achar-form');
  const acharErro = $('achar-erro');
  const acharBotao = $('achar-botao');
  const mostrarErroAchar = (texto) => { acharErro.textContent = texto; acharErro.hidden = !texto; };
  acharForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (acharBotao.disabled) return;
    let tel = acharForm.elements.telefone.value.replace(/\D/g, '');
    if (/^55\d{10,11}$/.test(tel)) tel = tel.slice(2);
    const codigo = acharForm.elements.codigo.value.replace(/\D/g, '');
    if (!/^\d{10,11}$/.test(tel)) { mostrarErroAchar('Confira o WhatsApp, com DDD. Por exemplo: (51) 99999-9999.'); acharForm.elements.telefone.focus(); return; }
    if (!codigo) { mostrarErroAchar('Escreva o número do pedido.'); acharForm.elements.codigo.focus(); return; }
    mostrarErroAchar('');
    acharBotao.disabled = true;
    acharBotao.textContent = 'Procurando...';
    try {
      const h = await acharHorario(tel, Number(codigo));
      guardarPedidos([...lerPedidos().filter((x) => x !== h.pedido), h.pedido]);
      meus.lista = [...meus.lista.filter((x) => x.pedido !== h.pedido), h].sort((a, b) => a.data.localeCompare(b.data) || a.min - b.min);
      meus.desmarcados = [];
      meus.erro = null;
      acharForm.elements.codigo.value = '';
      achar.open = false;
      mostrarMeus();
      caixaMeus.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
      $('meus-titulo').setAttribute('tabindex', '-1');
      $('meus-titulo').focus({ preventScroll: true });
    } catch (falha) {
      mostrarErroAchar(falha.paraCliente ? falha.message : 'Não conseguimos falar com a agenda agora. Tente de novo em instantes.');
    } finally {
      acharBotao.disabled = false;
      acharBotao.textContent = 'Achar meu horário';
    }
  });

  function entrarRemarcar(h) {
    meus.remarcando = h;
    meus.confirmar = null;
    meus.erro = null;
    agenda.classList.add('remarcando');
    // o serviço continua o mesmo: só o dia e o horário mudam
    estado.servico = h.servico;
    if (grupoDe.has(h.servico)) abrirGrupo(grupoDe.get(h.servico));
    caixaServicos.inert = filtros.inert = true;
    estado.hora = null;
    novaTentativa();
    mostrarMeus();
    escolherDia(diaPorData(h.data).horas ? diaPorData(h.data) : estado.dia || primeiroDia, { manterHora: false });
    atualizar();
    mostrarPasso('horario');
  }

  function sairRemarcar() {
    meus.remarcando = null;
    agenda.classList.remove('remarcando');
    caixaServicos.inert = filtros.inert = false;
    estado.hora = null;
    novaTentativa();
    mostrarMeus();
    if (estado.dia) escolherDia(estado.dia);
    atualizar();
    mostrarPasso('servico', { noHistorico: 'trocar' });
  }

  async function enviarRemarcacao() {
    const h = meus.remarcando;
    mostrarErro('');
    form.classList.add('enviando');
    reservarTxt.textContent = 'Remarcando...';
    const novo = { dia: estado.dia, hora: estado.hora };
    try {
      const r = await remarcar(h.pedido, novo.dia.data, novo.hora);
      const antes = quando(h);
      const atualizado = { ...h, data: novo.dia.data, min: novo.hora, fimMin: novo.hora + duracao() };
      meus.lista = meus.lista.map((x) => (x.pedido === h.pedido ? atualizado : x));
      meus.atual = atualizado;
      meus.remarcando = null;
      agenda.classList.remove('remarcando');
      caixaServicos.inert = filtros.inert = false;
      mostrarMeus();
      mostrarComprovante({ servico: h.servico, dia: novo.dia, hora: novo.hora, codigo: r.codigo, nome: h.nome, duracao: duracao(), antes });
    } catch (falha) {
      if (falha.paraCliente) {
        mostrarErro(falha.message);
        if (/horário|marcar|livre|passou/i.test(falha.message)) await recarregarAgenda();
      } else {
        mostrarErro('Não conseguimos falar com a agenda agora. Tente de novo em instantes.');
      }
    } finally {
      form.classList.remove('enviando');
      atualizar();
    }
  }

  async function confirmarDesmarcar(h) {
    if (meus.ocupado) return;
    meus.ocupado = h.pedido;
    meus.erro = null;
    mostrarMeus();
    try {
      const r = await desmarcar(h.pedido);
      const peloCliente = r?.pelo_cliente !== false;
      meus.lista = meus.lista.filter((x) => x.pedido !== h.pedido);
      guardarPedidos(lerPedidos().filter((x) => x !== h.pedido));
      meus.desmarcados.push({ h, peloCliente });
      meus.confirmar = null;
      if (meus.atual?.pedido === h.pedido) meus.atual = null;
      recarregarAgenda();
    } catch (falha) {
      meus.erro = { pedido: h.pedido, texto: falha.paraCliente ? falha.message : 'Não conseguimos falar com a agenda agora. Tente de novo em instantes.' };
    } finally {
      meus.ocupado = null;
      mostrarMeus();
    }
  }

  caixaMeus.addEventListener('click', (e) => {
    const b = e.target.closest('[data-meu-acao]');
    if (!b) return;
    const h = meus.lista.find((x) => x.pedido === b.dataset.pedido) || meus.remarcando;
    if (!h) return;
    const acao = b.dataset.meuAcao;
    if (acao === 'remarcar') entrarRemarcar(h);
    else if (acao === 'desistir') sairRemarcar();
    else if (acao === 'desmarcar') { meus.confirmar = h.pedido; meus.erro = null; mostrarMeus(); caixaMeus.querySelector('[data-meu-acao="voltar"]')?.focus(); }
    else if (acao === 'voltar') { meus.confirmar = null; mostrarMeus(); }
    else if (acao === 'sim') confirmarDesmarcar(h);
  });

  // ---------- serviço escolhido na página inicial: agendar?servico=Nome ----------
  const servicoDaUrl = nomeAtual(new URLSearchParams(window.location.search).get('servico') || '');
  const veioComServico = !!servicoDaUrl && precos.has(servicoDaUrl);
  if (veioComServico) {
    estado.servico = servicoDaUrl;
    abrirGrupo(grupoDe.get(servicoDaUrl));
    sugerirDia();
  }

  agenda.hidden = false;
  $('agendar-direto')?.setAttribute('hidden', '');
  atualizar();
  mostrarPedidoWhats();
  mostrarPasso(veioComServico ? 'horario' : 'servico', { noHistorico: 'trocar', focar: false });

  // Liga o modo online só depois que a agenda do banco chegou. Até lá (ou se não chegar),
  // tudo funciona como antes, pelo WhatsApp.
  if (!agendaOnline()) { await atualizarPedidos(); return; }
  // Enquanto a agenda do banco não chega: o texto já fala do jeito online, o botão do WhatsApp some
  // e os horários esperam. Assim ninguém escolhe um horário já ocupado nem sai pelo WhatsApp sem
  // reservar. Se o banco falhar, voltarAoWhatsapp devolve tudo.
  const texto = $('ag-texto');
  const textoWhatsapp = texto?.textContent || '';
  if (texto?.dataset.online) texto.textContent = texto.dataset.online;
  enviar.hidden = true;
  pagar.hidden = true;
  online.carregando = true;
  agenda.setAttribute('aria-busy', 'true');
  if (estado.dia) escolherDia(estado.dia);
  atualizar();
  try {
    Object.assign(online, await carregarAgenda(), { ativo: true });
  } catch {
    online.carregando = false;
    agenda.removeAttribute('aria-busy');
    if (texto) texto.textContent = textoWhatsapp;
    voltarAoWhatsapp('A agenda online não respondeu agora. Você ainda pode agendar pelo WhatsApp.');
    return;
  }
  online.carregando = false;
  agenda.removeAttribute('aria-busy');
  form.hidden = false;
  const contato = lerContato();
  if (contato.nome && !form.elements.nome.value) form.elements.nome.value = String(contato.nome).slice(0, 60);
  if (/^\d{10,11}$/.test(contato.telefone || '') && !form.elements.telefone.value) form.elements.telefone.value = telefoneTexto(contato.telefone);
  $('agenda-nota').hidden = true;
  $('agenda-nota-online').hidden = false;
  $('agenda-achar').hidden = false;
  if (/^\d{10,11}$/.test(contato.telefone || '')) $('achar-tel').value = telefoneTexto(contato.telefone);
  const pedidos = lerPedidos();
  if (pedidos.length) {
    try {
      meus.lista = await meusHorarios(pedidos);
      // o que já passou ou foi cancelado sai da lista do aparelho
      guardarPedidos(pedidos.filter((p) => meus.lista.some((h) => h.pedido === p)));
    } catch { /* sem a lista, segue só com a agenda */ }
    mostrarMeus();
  }
  // agendar#achar: chega com o "Achar meu horário" aberto
  if (window.location.hash === '#achar') achar.open = true;
  if (estado.dia) escolherDia(estado.dia);
  atualizar();
  mostrarPasso(passo, { noHistorico: 'nada', focar: false });
}
