// Conversa do painel com o Supabase: login do Tiago e leitura/escrita da agenda.
//
// Por que sem a biblioteca oficial (supabase-js)? O painel usa só três coisas: entrar com
// e-mail e senha, renovar a sessão e fazer consultas. São pedidos HTTP simples, e assim o
// site continua sem código de terceiros (a CSP só deixa rodar scripts do próprio site).
//
// Quem protege os dados não é este arquivo: é o banco (RLS em supabase/agenda.sql).
// Mesmo que alguém mexa aqui pelo navegador, sem ser admin o banco não devolve nada.

import { SUPABASE } from '../js/config.js?v=50';

const CHAVE = 'rodrigues-painel-sessao';
const ESPERA = 10000;

export const configurado = () => /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SUPABASE.url) && SUPABASE.chave.length > 20;

// erro com mensagem para a tela; sairDaConta = a sessão acabou e é preciso entrar de novo
export class ErroPainel extends Error {
  constructor(mensagem, { sairDaConta = false } = {}) { super(mensagem); this.sairDaConta = sairDaConta; }
}

// ---------- sessão, guardada só neste aparelho ----------
const lerSessao = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || null; } catch { return null; } };
const guardarSessao = (s) => localStorage.setItem(CHAVE, JSON.stringify({
  access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, email: s.user?.email || s.email,
}));
const apagarSessao = () => localStorage.removeItem(CHAVE);
export const sessao = () => lerSessao();

async function pedir(caminho, { method = 'GET', body, token, prefer } = {}) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), ESPERA);
  const headers = { apikey: SUPABASE.chave, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  try {
    const r = await fetch(`${SUPABASE.url}${caminho}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controle.signal, cache: 'no-store',
    });
    const texto = await r.text();
    const dados = texto ? JSON.parse(texto) : null;
    if (r.ok) return dados;
    if (r.status === 401) throw new ErroPainel('Sua sessão terminou. Entre de novo.', { sairDaConta: true });
    if (dados?.code === 'P0001' && dados.message) throw new ErroPainel(dados.message);
    if (dados?.code === '42501') throw new ErroPainel('Esta conta não tem acesso ao painel.', { sairDaConta: true });
    throw new ErroPainel(dados?.error_description || dados?.msg || dados?.message || `Erro ${r.status}`);
  } catch (e) {
    if (e instanceof ErroPainel) throw e;
    throw new ErroPainel(e.name === 'AbortError' ? 'A agenda demorou para responder. Tente de novo.' : 'Sem conexão com a agenda.');
  } finally {
    clearTimeout(relogio);
  }
}

// ---------- login ----------
export async function entrar(email, senha) {
  try {
    guardarSessao(await pedir('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: senha } }));
  } catch (e) {
    // o Supabase responde 400 para e-mail ou senha errados
    throw new ErroPainel(/invalid/i.test(e.message) ? 'E-mail ou senha não conferem.' : e.message);
  }
}

export async function sair() {
  const s = lerSessao();
  apagarSessao();
  if (s) await pedir('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {});
}

// token válido: renova um minuto antes de vencer, e só uma renovação por vez
let renovando = null;
async function token() {
  const s = lerSessao();
  if (!s) throw new ErroPainel('Entre para ver a agenda.', { sairDaConta: true });
  if (s.expires_at * 1000 - Date.now() > 60000) return s.access_token;
  renovando ||= pedir('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })
    .then((nova) => { guardarSessao(nova); return nova.access_token; })
    .catch(() => { apagarSessao(); throw new ErroPainel('Sua sessão terminou. Entre de novo.', { sairDaConta: true }); })
    .finally(() => { renovando = null; });
  return renovando;
}

// ---------- dados (PostgREST) ----------
async function rest(caminho, opcoes = {}) {
  try {
    return await pedir(`/rest/v1/${caminho}`, { ...opcoes, token: await token() });
  } catch (e) {
    if (e.sairDaConta) apagarSessao();
    throw e;
  }
}
const rpc = (funcao, corpo = {}) => rest(`rpc/${funcao}`, { method: 'POST', body: corpo });
const q = encodeURIComponent;

export const souAdmin = async () => (await rest('admins?select=nome')).length > 0;
export const expediente = () => rest('expediente?select=semana,abre,fecha');
export const duracoes = () => rest('duracoes?select=servico,minutos');
export const limparAntigos = () => rpc('limpar_antigos');
// histórico dos pedidos feitos pelo site (supabase/pedidos-site.sql), do mais novo para o mais antigo
export const pedidosSite = (desde) =>
  rest(`pedidos_site?select=id,servico,inicio,criado_em&criado_em=gte.${q(desde)}&order=criado_em.desc&limit=200`);

const COLUNAS = 'id,codigo,nome,telefone,servico,inicio,fim,status,origem,criado_em,visto_em,cancelado_por,remarcado_de';

// reservas e bloqueios que tocam um dia (de 00:00 a 24:00, hora de Brasília)
export function reservasDoDia(data, dataSeguinte) {
  return rest(`agendamentos?select=${COLUNAS}&inicio=gte.${data}T00:00:00&inicio=lt.${dataSeguinte}T00:00:00&order=inicio`);
}
// reservas feitas pelo site que o Tiago ainda não viu no painel, de hoje em diante.
// Elas já estão marcadas: o "Ok, vi" só tira o destaque, não confirma nada.
export function novas(desde) {
  return rest(`agendamentos?select=${COLUNAS}&visto_em=is.null&status=eq.confirmado&inicio=gte.${desde}T00:00:00&order=inicio`);
}
export const marcarVistas = () => rpc('marcar_vistas');
// só o início das reservas marcadas num período, para contar clientes por dia
export function iniciosEntre(de, ate) {
  return rest(`agendamentos?select=inicio&status=eq.confirmado&inicio=gte.${de}T00:00:00&inicio=lt.${ate}T00:00:00`);
}
// quantas vezes cada telefone já deixou de vir (para o Tiago saber antes de o cliente chegar)
export async function faltas(telefones) {
  const lista = [...new Set(telefones.filter((t) => /^[0-9]{10,11}$/.test(t || '')))];
  if (!lista.length) return new Map();
  const linhas = await rest(`agendamentos?select=telefone&status=eq.faltou&telefone=in.(${lista.join(',')})`);
  const conta = new Map();
  for (const { telefone } of linhas) conta.set(telefone, (conta.get(telefone) || 0) + 1);
  return conta;
}
export function bloqueiosEntre(de, ate) {
  return rest(`bloqueios?select=id,inicio,fim,motivo&inicio=lt.${ate}T00:00:00&fim=gt.${de}T00:00:00&order=inicio`);
}

export const mudarStatus = (id, status) =>
  rest(`agendamentos?id=eq.${Number(id)}`, { method: 'PATCH', body: { status }, prefer: 'return=minimal' });

// cliente que ligou, mandou mensagem ou chegou na hora. Nome, telefone e serviço podem ficar em
// branco (o banco anota "Cliente da casa"); minutos em branco = o tempo do serviço.
export const marcar = ({ nome = '', telefone = '', servico = '', inicio, minutos = null }) =>
  rpc('marcar_pelo_painel', { p_nome: nome, p_telefone: telefone, p_servico: servico, p_inicio: inicio, p_minutos: minutos });

export const bloquear = ({ inicio, fim, motivo }) =>
  rest('bloqueios', { method: 'POST', body: { inicio, fim, motivo: (motivo || '').trim() }, prefer: 'return=minimal' });
export const desbloquear = (id) => rest(`bloqueios?id=eq.${Number(id)}`, { method: 'DELETE', prefer: 'return=minimal' });

// duração de um serviço: 30 min é o padrão, então 30 apaga a linha
export const salvarDuracao = (servico, minutos) => minutos === 30
  ? rest(`duracoes?servico=eq.${q(servico)}`, { method: 'DELETE', prefer: 'return=minimal' })
  : rest('duracoes?on_conflict=servico', { method: 'POST', body: { servico, minutos }, prefer: 'resolution=merge-duplicates,return=minimal' });

// ---------- aviso de reserva nova neste celular (Web Push) ----------
// A linha só guarda o endereço de entrega do aparelho e as chaves públicas da cifra.
export const guardarCelular = ({ endpoint, p256dh, auth, aparelho }) =>
  rest('avisos_celular?on_conflict=endpoint', {
    method: 'POST', body: { endpoint, p256dh, auth, aparelho }, prefer: 'resolution=merge-duplicates,return=minimal',
  });
export const apagarCelular = (endpoint) =>
  rest(`avisos_celular?endpoint=eq.${q(endpoint)}`, { method: 'DELETE', prefer: 'return=minimal' });
