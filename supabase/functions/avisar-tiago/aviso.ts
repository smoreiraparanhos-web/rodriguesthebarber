// Monta e envia o aviso de reserva nova para o Tiago.
// Separado do index.ts para poder ser testado sem o Supabase (testes/aviso.test.js).

export type Reserva = {
  codigo: number;
  nome: string;
  telefone: string; // só dígitos, com DDD
  servico: string;
  inicio: string; // "2026-12-15T14:00:00", hora de Brasília
  origem: string;
};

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

export const telefoneTexto = (t: string) => `(${t.slice(0, 2)}) ${t.slice(2, -4)}-${t.slice(-4)}`;

// As variáveis do modelo aprovado na Meta, na ordem {{1}} a {{6}} (veja docs/AGENDA.md).
export function variaveis(r: Reserva) {
  const { dia, hora } = quando(r.inicio);
  // a Meta recusa variável com quebra de linha, tabulação ou mais de 4 espaços seguidos
  const limpo = (s: string) => s.replace(/[\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, 60);
  return [limpo(r.nome), limpo(r.servico), dia, hora, telefoneTexto(r.telefone), String(r.codigo)];
}

export function textoDoAviso(r: Reserva) {
  const [nome, servico, dia, hora, tel, codigo] = variaveis(r);
  return `Nova reserva pelo site: ${nome}, ${servico}, ${dia} às ${hora}. WhatsApp do cliente: ${tel}. Pedido nº ${codigo}.`;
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

async function porEmail(r: Reserva, env: Ambiente, f: Fetch) {
  const resposta = await f('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env('AVISO_EMAIL_DE'),
      to: [env('AVISO_EMAIL_PARA')],
      subject: `Reserva nova: ${quando(r.inicio).dia} às ${quando(r.inicio).hora}`,
      text: `${textoDoAviso(r)}\n\nVeja no painel: ${env('PAINEL_URL') || '(endereço do painel)'}`,
    }),
  });
  if (!resposta.ok) throw new Error(`E-mail respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
}

// Tenta o WhatsApp; se não estiver configurado ou falhar, manda e-mail.
// Devolve o que aconteceu, para aparecer nos registros (logs) da função.
export async function avisar(r: Reserva, env: Ambiente, f: Fetch = fetch) {
  if (r.origem !== 'site') return { enviado: 'nada', motivo: 'marcado pelo painel' };
  const temWhats = ['WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'TIAGO_WHATSAPP'].every((n) => env(n));
  const temEmail = ['RESEND_API_KEY', 'AVISO_EMAIL_DE', 'AVISO_EMAIL_PARA'].every((n) => env(n));
  const erros: string[] = [];
  if (temWhats) {
    try { await porWhatsapp(r, env, f); return { enviado: 'whatsapp' }; } catch (e) { erros.push(String((e as Error).message)); }
  }
  if (temEmail) {
    try { await porEmail(r, env, f); return { enviado: 'email', erros }; } catch (e) { erros.push(String((e as Error).message)); }
  }
  if (!temWhats && !temEmail) return { enviado: 'nada', motivo: 'nenhum aviso configurado' };
  throw new Error(erros.join(' | '));
}

// compara o segredo do webhook sem vazar, pelo tempo de resposta, quantos caracteres acertou
export function mesmoSegredo(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}
