// Horário de funcionamento: placa "Aberto/Fechado", régua do dia, faixa da abertura
// e o dia de hoje marcado na tabela. Tudo no horário de Brasília, seja qual for o fuso de quem visita.

const FUSO = 'America/Sao_Paulo';

// Horário de cada dia da semana (0 = domingo), em minutos desde a meia-noite.
// Precisa bater com a tabela "Horário de atendimento" do index.html e com o JSON-LD do <head>.
const SEMANA = [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ abre: 9 * 60, fecha: dia === 0 ? 12 * 60 : 20 * 60 }));

// Dias de folga ou feriado em que a casa não abre, no formato 'AAAA-MM-DD'.
// Ex.: ['2026-12-25', '2027-01-01']. Sem isso, a placa diria "Aberto" num feriado.
const DIAS_FECHADOS = [];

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

// horário do dia, ou null se a casa não abre nessa data
function horasDoDia(data, semana) {
  return DIAS_FECHADOS.includes(data) ? null : SEMANA[semana];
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

  if (aberto) {
    const falta = hoje.fecha - agora.minuto;
    const h = Math.floor(falta / 60);
    const m = falta % 60;
    el.aberto.textContent = `Fecha em ${h ? `${h}h ` : ''}${m ? `${m}min` : ''}`.trim();
  } else {
    el.aberto.textContent = `Abre ${proxima}`;
  }
  el.aberto.classList.toggle('fechado', !aberto);

  el.faixa.textContent = aberto ? `Aberto agora, até as ${hh(hoje.fecha)}` : `Fechado, abre ${proxima}`;
  el.faixa.classList.toggle('aberto-agora', aberto);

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

  for (const tr of el.linhas) tr.classList.toggle('hoje', tr.dataset.semana.split(',').includes(String(agora.semana)));
}

export function iniciarHorario() {
  const $ = (id) => document.getElementById(id);
  const el = {
    aberto: $('aberto'), faixa: $('faixa-status'), placa: $('placa'), placaTxt: $('placa-txt'),
    placaSub: $('placa-sub'), barra: document.querySelector('.dia-barra'), marcas: $('dia-marcas'),
    linhas: document.querySelectorAll('.horas tr[data-semana]'),
  };
  if (Object.values(el).some((x) => !x)) return;
  atualizar(el);
  setInterval(() => atualizar(el), 30000);

  // passar o ponteiro ou tocar na placa faz ela balançar de novo
  const balancar = () => {
    el.placa.classList.remove('tocada');
    void el.placa.offsetWidth;
    el.placa.classList.add('tocada');
  };
  el.placa.addEventListener('pointerenter', balancar);
  el.placa.addEventListener('click', balancar);
}
