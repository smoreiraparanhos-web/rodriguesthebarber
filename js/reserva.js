// Conversa com o banco da agenda. O site só usa estas funções do banco:
//   agenda_publica: o que está ocupado (sem nomes), a duração de cada serviço e o expediente;
//   reservar:       cria a reserva. O banco confere tudo de novo, porque qualquer um pode chamá-lo;
//   meus_horarios, desmarcar e remarcar: o cliente cuida do próprio horário, com o número de
//                   pedido (uuid) que só ficou guardado no aparelho dele;
//   achar_horario:  em outro aparelho, o WhatsApp e o número curto do pedido devolvem o pedido.
// Sem biblioteca: são pedidos HTTP simples, e o site continua sem código de terceiros.

import { SUPABASE } from './config.js?v=50';

const ESPERA = 8000; // ms: depois disso, o site desiste e oferece o WhatsApp

const bancoLigado = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE.url) && SUPABASE.chave.length > 20;
export const agendaOnline = () => bancoLigado() && SUPABASE.reservar === true;

// Histórico do painel (supabase/pedidos-site.sql): no toque em "Agendar pelo WhatsApp", anota
// serviço, dia e horário pedidos, sem nome nem telefone e sem ocupar horário. Não espera
// resposta nem mostra erro: o cliente segue para o WhatsApp de qualquer jeito. keepalive deixa
// o pedido terminar mesmo com a página saindo para o WhatsApp.
export function registrarPedido({ pedido, servico, data, min }) {
  if (!bancoLigado()) return;
  try {
    fetch(`${SUPABASE.url}/rest/v1/rpc/registrar_pedido`, {
      method: 'POST',
      headers: { apikey: SUPABASE.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_pedido: pedido, p_servico: servico, p_inicio: inicioTexto(data, min) }),
      keepalive: true,
      cache: 'no-store',
    }).catch(() => {});
  } catch { /* sem rede ou navegador antigo: o WhatsApp abre do mesmo jeito */ }
}

// erro com mensagem que pode ir para a tela: as do banco (código P0001) foram escritas para o cliente
export class ErroAgenda extends Error {
  constructor(mensagem, { paraCliente = false } = {}) { super(mensagem); this.paraCliente = paraCliente; }
}

async function chamar(funcao, corpo) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), ESPERA);
  try {
    const resposta = await fetch(`${SUPABASE.url}/rest/v1/rpc/${funcao}`, {
      method: 'POST',
      headers: { apikey: SUPABASE.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: controle.signal,
      cache: 'no-store',
    });
    const dados = await resposta.json().catch(() => null);
    if (resposta.ok) return dados;
    if (dados?.code === 'P0001' && typeof dados.message === 'string') throw new ErroAgenda(dados.message, { paraCliente: true });
    throw new ErroAgenda(`Agenda respondeu ${resposta.status}`);
  } catch (erro) {
    if (erro instanceof ErroAgenda) throw erro;
    throw new ErroAgenda(erro.name === 'AbortError' ? 'A agenda demorou para responder' : 'Sem conexão com a agenda');
  } finally {
    clearTimeout(relogio);
  }
}

// "2026-12-15T14:00:00" (hora de Brasília) → { data: '2026-12-15', min: 840 }
const separar = (texto) => ({ data: texto.slice(0, 10), min: Number(texto.slice(11, 13)) * 60 + Number(texto.slice(14, 16)) });

// Ocupados por dia: { '2026-12-15': [[840, 870], ...] }. Um intervalo que passa da meia-noite
// (bloqueio de vários dias) é quebrado em pedaços, um por dia.
function ocupadosPorDia(lista) {
  const dias = {};
  for (const { inicio, fim } of lista) {
    let a = separar(inicio);
    const b = separar(fim);
    while (a.data < b.data) {
      (dias[a.data] ||= []).push([a.min, 24 * 60]);
      const d = new Date(`${a.data}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      a = { data: d.toISOString().slice(0, 10), min: 0 };
    }
    if (b.min > a.min) (dias[a.data] ||= []).push([a.min, b.min]);
  }
  return dias;
}

export async function carregarAgenda() {
  const a = await chamar('agenda_publica', { p_dias: 15 });
  return { ocupados: ocupadosPorDia(a?.ocupados || []), duracoes: a?.duracoes || {} };
}

export function novoPedido() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Um pedido por tentativa de reserva: se a resposta se perder e o cliente tocar de novo,
// o banco reconhece o mesmo pedido e não cria uma segunda reserva.
const inicioTexto = (data, min) => `${data}T${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:00`;

// O pedido fica junto da função (reservar.pedido): é ele que o aparelho guarda para depois
// desmarcar ou remarcar.
export function criarReserva() {
  const pedido = novoPedido();
  const reservar = ({ nome, telefone, servico, data, min, isca }) => chamar('reservar', {
    p_pedido: pedido,
    p_nome: nome,
    p_telefone: telefone,
    p_servico: servico,
    p_inicio: inicioTexto(data, min),
    p_isca: isca,
  });
  reservar.pedido = pedido;
  return reservar;
}

// horários deste aparelho que ainda vão acontecer: [{ pedido, codigo, nome, servico, data, min, fimMin }]
const umHorario = (h) => {
  const a = separar(h.inicio);
  return { pedido: h.pedido, codigo: h.codigo, nome: h.nome, servico: h.servico, data: a.data, min: a.min, fimMin: separar(h.fim).min };
};
export async function meusHorarios(pedidos) {
  if (!pedidos.length) return [];
  const lista = await chamar('meus_horarios', { p_pedidos: pedidos });
  return (lista || []).map(umHorario);
}
// o banco responde { erro } em vez de falhar, para anotar a tentativa errada (veja agenda.sql)
export async function acharHorario(telefone, codigo) {
  const r = await chamar('achar_horario', { p_telefone: telefone, p_codigo: codigo });
  if (r?.erro) throw new ErroAgenda(r.erro, { paraCliente: true });
  return umHorario(r);
}
export const desmarcar = (pedido) => chamar('desmarcar', { p_pedido: pedido });
export const remarcar = (pedido, data, min) => chamar('remarcar', { p_pedido: pedido, p_inicio: inicioTexto(data, min) });
