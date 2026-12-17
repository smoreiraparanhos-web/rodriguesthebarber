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
//  - reservou: um toque e o horário já está ocupado no site; o Tiago recebe o aviso sozinho no
//    celular e a tela vira um comprovante;
//  - não vai poder ir: no topo da agenda (e no comprovante) aparece o horário marcado neste
//    aparelho, com Remarcar e Desmarcar. O banco muda na hora (o horário antigo volta para o
//    site e o painel mostra o que o cliente fez) e o Tiago recebe o aviso sozinho;
//  - trocou de celular ou de navegador: "Já marcou? Achar meu horário", embaixo do resumo, traz
//    o horário de volta com o WhatsApp e o número do pedido.

import { linkAgendamento, linkRemarcar, linkReservaFeita, precoDoLink } from './whatsapp.js?v=63';
import { proximosDias, feriado } from './horario.js?v=42';
import { agendaOnline, carregarAgenda, criarReserva, meusHorarios, desmarcar, remarcar, acharHorario } from './reserva.js?v=63';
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
  // horários deste aparelho: lista (os que vão acontecer), remarcando (o que está mudando),
  // confirmar (pedido à espera do "Sim, desmarcar"), desmarcados (avisos da visita), erro
  const meus = { lista: [], remarcando: null, confirmar: null, ocupado: null, desmarcados: [], erro: null, atual: null };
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
    // remarcando, o horário antigo do cliente conta como livre (ele pode só andar meia hora)
    const antigo = meus.remarcando;
    const ocupados = (online.ativo ? online.ocupados[d.data] || [] : [])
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
    reservarTxt.textContent = { servico: 'Escolha o serviço', dia: 'Escolha o dia', hora: 'Escolha o horário', '': meus.remarcando ? 'Remarcar para este horário' : 'Confirmar agendamento' }[faltando];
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
    $('agenda-achar').hidden = true;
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
    feito.scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
    feito.focus({ preventScroll: true });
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
    irPara('bloco-hora');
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
    $('agenda-meus').scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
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
    $('agenda-meus').scrollIntoView({ block: 'start', behavior: semMovimento() ? 'auto' : 'smooth' });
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
