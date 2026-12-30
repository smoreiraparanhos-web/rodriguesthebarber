// Horário de funcionamento: placa "Aberto/Fechado", régua do dia, faixa da abertura
// e o dia de hoje marcado na tabela. Tudo no horário de Brasília, seja qual for o fuso de quem visita.

const FUSO = 'America/Sao_Paulo';

// Horário de cada dia da semana (0 = domingo), em minutos desde a meia-noite.
// Precisa bater com a tabela "Horário de atendimento" do index.html e com o JSON-LD do <head>.
const SEMANA = [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ abre: 9 * 60, fecha: dia === 0 ? 12 * 60 : 20 * 60 }));

// Feriados em que a casa fecha. As datas se repetem todo ano, então não precisam ser atualizadas.
// Pontos facultativos (Carnaval, Quarta-feira de Cinzas, Corpus Christi) ficam de fora: a casa abre.
const FERIADOS_FIXOS = {
  '01-01': 'Confraternização Universal',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência',
  '09-20': 'Revolução Farroupilha', // feriado estadual do RS
  '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '11-20': 'Consciência Negra',
  '12-25': 'Natal',
};

// Exceções escolhidas pelo Tiago, no formato 'AAAA-MM-DD':
// DIAS_FECHADOS para folgas ou um fechamento fora da lista acima;
// FERIADOS_ABERTOS para abrir num feriado específico, ex.: ['2027-04-21'].
const DIAS_FECHADOS = ['2026-12-31'];
const FERIADOS_ABERTOS = [];

const DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const hh = (min) => `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

function agoraEmBrasilia() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return {
    data: `${p.year}-${p.month}-${p.day}`,
    semana: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday),
    minuto: Number(p.hour) * 60 + Number(p.minute),
  };
}

function somarDias(data, n) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano), em UTC
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// nome do feriado em que a casa fecha nessa data ('AAAA-MM-DD'), ou null
export function feriado(data) {
  if (FERIADOS_ABERTOS.includes(data)) return null;
  if (data === somarDias(pascoa(Number(data.slice(0, 4))), -2)) return 'Sexta-feira Santa';
  return FERIADOS_FIXOS[data.slice(5)] || null;
}

// horário do dia, ou null se a casa não abre nessa data
function horasDoDia(data, semana) {
  return DIAS_FECHADOS.includes(data) || feriado(data) ? null : SEMANA[semana];
}

function proximaAbertura({ data, semana }) {
  for (let n = 1; n <= 7; n++) {
    const w = (semana + n) % 7;
    const h = horasDoDia(somarDias(data, n), w);
    if (h) return `${n === 1 ? 'amanhã' : DIAS_NOME[w]} às ${hh(h.abre)}`;
  }
  return 'em breve';
}

function atualizar(el) {
  const agora = agoraEmBrasilia();
  const hoje = horasDoDia(agora.data, agora.semana);
  const aberto = !!hoje && agora.minuto >= hoje.abre && agora.minuto < hoje.fecha;
  const proxima = hoje && agora.minuto < hoje.abre ? `hoje às ${hh(hoje.abre)}` : proximaAbertura(agora);

  if (el.aberto) {
    if (aberto) {
      const falta = hoje.fecha - agora.minuto;
      const h = Math.floor(falta / 60);
      const m = falta % 60;
      el.aberto.textContent = `Fecha em ${h ? `${h}h ` : ''}${m ? `${m}min` : ''}`.trim();
    } else {
      el.aberto.textContent = `Abre ${proxima}`;
    }
    el.aberto.classList.toggle('fechado', !aberto);
  }

  const feriadoHoje = feriado(agora.data);
  if (el.faixa) {
    el.faixa.textContent = aberto ? `Aberto agora, até as ${hh(hoje.fecha)}`
      : feriadoHoje ? `Fechado hoje (${feriadoHoje}), abre ${proxima}` : `Fechado, abre ${proxima}`;
    el.faixa.classList.toggle('aberto-agora', aberto);
  }
  // a placa da porta e a régua do dia só existem na página de contato
  if (!el.placa) return;

  el.placa.classList.toggle('aberta', aberto);
  el.placaTxt.textContent = aberto ? 'Aberto' : 'Fechado';
  el.placaSub.textContent = aberto ? `até as ${hh(hoje.fecha)}` : `abre ${proxima.replace(/^(hoje|amanhã) às /, 'às ')}`;

  const base = hoje || SEMANA[1];
  const progresso = hoje ? Math.min(1, Math.max(0, (agora.minuto - base.abre) / (base.fecha - base.abre))) : 0;
  el.barra.style.setProperty('--p', progresso.toFixed(4));
  el.barra.classList.toggle('fechada', !aberto);

  // marcas da régua: abertura, dois pontos intermediários e fechamento, em horas cheias
  const marcas = [...new Set([0, 1 / 3, 2 / 3, 1].map((f) => Math.round((base.abre + (base.fecha - base.abre) * f) / 60) * 60))];
  el.marcas.replaceChildren(...marcas.map((min) => Object.assign(document.createElement('span'), { textContent: hh(min) })));

  // marca a linha de hoje na tabela: a do feriado, se for feriado, ou a do dia da semana
  for (const tr of el.linhas) {
    const ehHoje = 'feriado' in tr.dataset ? !!feriadoHoje : !feriadoHoje && tr.dataset.semana.split(',').includes(String(agora.semana));
    tr.classList.toggle('hoje', ehHoje);
  }
}

// Próximos dias para o agendamento, a partir de hoje (horário de Brasília).
// Cada dia vem com o horário em que a casa abre, ou null se fecha (feriado, folga ou já passou da hora).
export function proximosDias(quantidade = 7) {
  const agora = agoraEmBrasilia();
  return Array.from({ length: quantidade }, (_, n) => {
    const data = somarDias(agora.data, n);
    const semana = (agora.semana + n) % 7;
    let horas = horasDoDia(data, semana);
    // hoje: conta só o que falta do dia, para o agendamento não oferecer um período que já passou
    if (n === 0 && horas) horas = agora.minuto >= horas.fecha ? null : { ...horas, abre: Math.max(horas.abre, agora.minuto) };
    return { data, semana, horas, hoje: n === 0, amanha: n === 1 };
  });
}

// Só a faixa "Aberto agora" / "Fechado" (página Agendar): ao abrir e ao voltar para a aba
export function mostrarStatus(faixa) {
  if (!faixa) return;
  atualizar({ faixa });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') atualizar({ faixa }); });
}

export function iniciarHorario() {
  const $ = (id) => document.getElementById(id);
  const el = {
    aberto: $('aberto'), faixa: $('faixa-status'), placa: $('placa'), placaTxt: $('placa-txt'),
    placaSub: $('placa-sub'), barra: document.querySelector('.dia-barra'), marcas: $('dia-marcas'),
    linhas: document.querySelectorAll('.horas tr[data-semana], .horas tr[data-feriado]'),
  };
  // cada página tem a sua parte: a faixa da abertura (início) ou a porta com placa e régua (contato)
  const porta = [el.aberto, el.placa, el.placaTxt, el.placaSub, el.barra, el.marcas];
  if (porta.some((x) => !x)) Object.assign(el, { aberto: null, placa: null });
  if (!el.faixa && !el.placa) return;
  atualizar(el);
  setInterval(() => atualizar(el), 30000);
  if (!el.placa) return;

  // passar o ponteiro ou tocar na placa faz ela balançar de novo
  const balancar = () => {
    el.placa.classList.remove('tocada');
    void el.placa.offsetWidth;
    el.placa.classList.add('tocada');
  };
  el.placa.addEventListener('pointerenter', balancar);
  el.placa.addEventListener('click', balancar);
}
