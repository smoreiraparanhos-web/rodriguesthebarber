// Monta e envia o aviso para o Tiago: reserva nova, cliente desmarcou ou cliente remarcou.
// Separado do index.ts para poder ser testado sem o Supabase (testes/aviso.test.js).
//
// Três caminhos, nesta ordem de importância:
//  1. notificação no celular (Web Push), em cada celular em que o Tiago ligou os avisos
//     no painel. É o principal: chega na hora, de graça, e um toque abre o painel no dia;
//  2. WhatsApp pela API oficial da Meta, se um dia for configurado;
//  3. e-mail pelo Resend, como registro e reserva caso o celular falhe.

import { enviarPush, gerarVapid, type Inscricao, type Vapid } from './webpush.ts';

export type Reserva = {
  codigo: number;
  nome: string;
  telefone: string | null; // só dígitos, com DDD (vazio só no que o Tiago marca no balcão)
  servico: string;
  inicio: string; // "2026-12-15T14:00:00", hora de Brasília
  origem: string;
};

// O que aconteceu com a reserva. "antes" é o horário anterior de uma remarcação.
export type Evento = { tipo: 'nova' } | { tipo: 'desmarcou' } | { tipo: 'remarcou'; antes: string };
const NOVA: Evento = { tipo: 'nova' };

// O webhook do banco manda INSERT (reserva nova) e UPDATE (o cliente desmarcou ou remarcou pelo
// site). Qualquer outra mudança, como o Tiago cancelando no painel, não vira aviso.
export function eventoDoWebhook(corpo: any): { reserva: Reserva; evento: Evento } | null {
  if (corpo?.table !== 'agendamentos' || !corpo.record) return null;
  const r = corpo.record;
  if (corpo.type === 'INSERT') return { reserva: r, evento: NOVA };
  const antes = corpo.old_record;
  if (corpo.type !== 'UPDATE' || !antes || antes.status !== 'confirmado') return null;
  if (r.status === 'cancelado' && r.cancelado_por === 'cliente') return { reserva: r, evento: { tipo: 'desmarcou' } };
  if (r.status === 'confirmado' && r.inicio !== antes.inicio) return { reserva: r, evento: { tipo: 'remarcou', antes: antes.inicio } };
  return null;
}

export type Ambiente = (nome: string) => string | undefined;
type Fetch = typeof fetch;

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// "2026-12-15T14:30:00" → { dia: "terça, 15/12", hora: "14h30" }
export function quando(inicio: string) {
  const [a, m, d] = inicio.slice(0, 10).split('-').map(Number);
  const semana = new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay();
  const h = Number(inicio.slice(11, 13));
  const min = inicio.slice(14, 16);
  return { dia: `${DIAS[semana]}, ${d}/${m}`, hora: min === '00' ? `${h}h` : `${h}h${min}` };
}

export const telefoneTexto = (t: string | null) => (t ? `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}` : 'sem telefone');

// As variáveis do modelo aprovado na Meta, na ordem {{1}} a {{6}} (veja docs/AGENDA.md).
export function variaveis(r: Reserva) {
  const { dia, hora } = quando(r.inicio);
  // a Meta recusa variável com quebra de linha, tabulação ou mais de 4 espaços seguidos
  const limpo = (s: string) => s.replace(/[\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 60);
  return [limpo(r.nome), limpo(r.servico), dia, hora, telefoneTexto(r.telefone), String(r.codigo)];
}

export function textoDoAviso(r: Reserva, e: Evento = NOVA) {
  const [nome, servico, dia, hora, tel, codigo] = variaveis(r);
  if (e.tipo === 'desmarcou') return `${nome} desmarcou pelo site: ${servico}, ${dia} às ${hora}. O horário já está livre na agenda. Pedido nº ${codigo}.`;
  if (e.tipo === 'remarcou') {
    const era = quando(e.antes);
    return `${nome} remarcou pelo site: agora ${dia} às ${hora} (era ${era.dia} às ${era.hora}), ${servico}. WhatsApp do cliente: ${tel}. Pedido nº ${codigo}.`;
  }
  return `Nova reserva pelo site: ${nome}, ${servico}, ${dia} às ${hora}. WhatsApp do cliente: ${tel}. Pedido nº ${codigo}.`;
}

function assuntoDoAviso(r: Reserva, e: Evento) {
  const { dia, hora } = quando(r.inicio);
  if (e.tipo === 'desmarcou') return `Cliente desmarcou: ${dia} às ${hora}`;
  if (e.tipo === 'remarcou') return `Cliente remarcou: agora ${dia} às ${hora}`;
  return `Reserva nova: ${dia} às ${hora}`;
}

async function porWhatsapp(r: Reserva, env: Ambiente, f: Fetch) {
  const versao = env('WHATSAPP_API_VERSAO') || 'v24.0';
  const resposta = await f(`https://graph.facebook.com/${versao}/${env('WHATSAPP_PHONE_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: env('TIAGO_WHATSAPP'),
      type: 'template',
      template: {
        name: env('WHATSAPP_TEMPLATE') || 'nova_reserva',
        language: { code: 'pt_BR' },
        components: [{ type: 'body', parameters: variaveis(r).map((text) => ({ type: 'text', text })) }],
      },
    }),
  });
  if (!resposta.ok) throw new Error(`WhatsApp respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
}

async function porEmail(r: Reserva, env: Ambiente, f: Fetch, e: Evento) {
  const resposta = await f('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env('AVISO_EMAIL_DE'),
      to: [env('AVISO_EMAIL_PARA')],
      subject: assuntoDoAviso(r, e),
      text: `${textoDoAviso(r, e)}\n\nVeja no painel: ${env('PAINEL_URL') || '(endereço do painel)'}`,
    }),
  });
  if (!resposta.ok) throw new Error(`E-mail respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
}

// ---------- celulares inscritos (tabela avisos_celular) ----------
// A tabela só abre com a chave secreta do servidor, que o Supabase já entrega à função:
// SUPABASE_SECRET_KEYS (chaves novas, vai no cabeçalho apikey) ou, em projeto antigo,
// SUPABASE_SERVICE_ROLE_KEY (vai também como Bearer).
function cabecalhoSecreto(env: Ambiente): Record<string, string> | null {
  try {
    const chave = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default;
    if (chave) return { apikey: chave };
  } catch { /* segue para a chave antiga */ }
  const antiga = env('SUPABASE_SERVICE_ROLE_KEY');
  return antiga ? { apikey: antiga, Authorization: `Bearer ${antiga}` } : null;
}

export function dadosDaNotificacao(r: Reserva, e: Evento = NOVA) {
  const [nome, servico] = variaveis(r);
  let texto = `${nome} · ${servico}`;
  if (e.tipo === 'desmarcou') texto += ' · horário livre de novo';
  if (e.tipo === 'remarcou') { const era = quando(e.antes); texto += ` · era ${era.dia} às ${era.hora}`; }
  return {
    titulo: assuntoDoAviso(r, e),
    texto,
    // um toque abre o painel já no dia da reserva
    url: `/painel/?dia=${r.inicio.slice(0, 10)}`,
    // a mesma tag faz o aviso novo de um pedido substituir o anterior, em vez de empilhar
    tag: `reserva-${r.codigo}`,
  };
}

// O par VAPID mora na tabela chave_aviso, que só o servidor lê. Na primeira vez a função
// cria o par e guarda; se duas chamadas criarem ao mesmo tempo, fica a primeira gravada e
// as duas leem a mesma. VAPID_PUBLICA e VAPID_PRIVADA, se existirem como segredos, valem antes.
export async function chaveVapid(env: Ambiente, f: Fetch = fetch): Promise<Vapid> {
  const contato = env('VAPID_CONTATO') || 'https://rodriguesthebarber.com.br';
  if (env('VAPID_PUBLICA') && env('VAPID_PRIVADA')) return { publica: env('VAPID_PUBLICA')!, privada: env('VAPID_PRIVADA')!, contato };
  const base = env('SUPABASE_URL');
  const cabecalho = cabecalhoSecreto(env);
  if (!base || !cabecalho) throw new Error('sem SUPABASE_URL ou chave secreta para ler a chave dos avisos');
  const tabela = `${base}/rest/v1/chave_aviso`;
  const ler = async () => {
    const resposta = await f(`${tabela}?select=publica,privada&id=eq.1`, { headers: cabecalho });
    if (!resposta.ok) throw new Error(`Chave dos avisos respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 200)}`);
    return (JSON.parse(await resposta.text()) as { publica: string; privada: string }[])[0];
  };
  let par = await ler();
  if (!par) {
    const novo = await gerarVapid();
    const gravar = await f(tabela, {
      method: 'POST',
      headers: { ...cabecalho, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ id: 1, ...novo }),
    });
    if (!gravar.ok) throw new Error(`Gravar a chave dos avisos respondeu ${gravar.status}: ${(await gravar.text()).slice(0, 200)}`);
    par = await ler();
    if (!par) throw new Error('a chave dos avisos não ficou gravada');
  }
  return { ...par, contato };
}

async function porCelular(r: Reserva, env: Ambiente, f: Fetch, e: Evento) {
  const base = env('SUPABASE_URL');
  const cabecalho = cabecalhoSecreto(env);
  if (!base || !cabecalho) throw new Error('sem SUPABASE_URL ou chave secreta para ler os celulares');
  const tabela = `${base}/rest/v1/avisos_celular`;
  const resposta = await f(`${tabela}?select=endpoint,p256dh,auth`, { headers: cabecalho });
  if (!resposta.ok) throw new Error(`Lista de celulares respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 200)}`);
  const celulares = JSON.parse(await resposta.text()) as Inscricao[];
  if (!celulares.length) return { entregues: 0, erros: ['nenhum celular com avisos ligados'] };
  const vapid = await chaveVapid(env, f);
  const dados = dadosDaNotificacao(r, e);
  let entregues = 0;
  const erros: string[] = [];
  for (const c of celulares) {
    try {
      const status = await enviarPush(c, dados, vapid, f);
      if (status >= 200 && status < 300) entregues++;
      else if (status === 404 || status === 410) {
        // o celular desligou os avisos ou o navegador foi reinstalado: a inscrição não volta mais
        await f(`${tabela}?endpoint=eq.${encodeURIComponent(c.endpoint)}`, { method: 'DELETE', headers: cabecalho });
        erros.push(`celular sem inscrição (${status}), apagado da lista`);
      } else erros.push(`celular respondeu ${status}`);
    } catch (e) { erros.push(`celular: ${(e as Error).message}`); }
  }
  return { entregues, erros };
}

// Manda por todos os caminhos configurados. Só acusa erro (para aparecer nos registros da
// função) quando nenhum aviso chegou a lugar nenhum.
export async function avisar(r: Reserva, env: Ambiente, f: Fetch = fetch, e: Evento = NOVA) {
  if (r.origem !== 'site') return { enviado: 'nada', motivo: 'marcado pelo painel' };
  // no Supabase a função sempre tem SUPABASE_URL e a chave secreta: dá para avisar no celular
  const temCelular = Boolean(env('SUPABASE_URL') && cabecalhoSecreto(env));
  const temWhats = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'TIAGO_WHATSAPP'].every((n) => env(n));
  const temEmail = ['RESEND_API_KEY', 'AVISO_EMAIL_DE', 'AVISO_EMAIL_PARA'].every((n) => env(n));
  if (!temCelular && !temWhats && !temEmail) return { enviado: 'nada', motivo: 'nenhum aviso configurado' };
  const erros: string[] = [];
  let celulares = 0;
  if (temCelular) {
    try {
      const x = await porCelular(r, env, f, e);
      celulares = x.entregues;
      erros.push(...x.erros);
    } catch (e) { erros.push(String((e as Error).message)); }
  }
  let enviado = 'nada';
  // o modelo aprovado na Meta é o de reserva nova; desmarcar e remarcar vão por celular e e-mail
  if (temWhats && e.tipo === 'nova') {
    try { await porWhatsapp(r, env, f); enviado = 'whatsapp'; } catch (e) { erros.push(String((e as Error).message)); }
  }
  if (enviado === 'nada' && temEmail) {
    try { await porEmail(r, env, f, e); enviado = 'email'; } catch (e) { erros.push(String((e as Error).message)); }
  }
  if (!celulares && enviado === 'nada') throw new Error(erros.join(' | '));
  return { celulares, enviado, erros };
}

// compara o segredo do webhook sem vazar, pelo tempo de resposta, quantos caracteres acertou
export function mesmoSegredo(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}
