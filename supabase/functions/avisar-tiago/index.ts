// Função que roda no Supabase (Edge Function, em Deno) a cada reserva nova e a cada vez que
// o cliente desmarca ou remarca pelo site. Quem chama são dois Database Webhooks do próprio
// Supabase na tabela agendamentos (avisar-tiago no INSERT, avisar-tiago-mudou no UPDATE),
// com o cabeçalho x-aviso-segredo. Passo a passo em docs/AGENDA.md.

import { avisar, chaveVapid, eventoDoWebhook, mesmoSegredo } from './aviso.ts';

const env = (nome: string) => Deno.env.get(nome);

Deno.serve(async (pedido) => {
  // GET devolve só a chave PÚBLICA dos avisos (é pública por natureza: vai no js/config.js).
  // Se o par ainda não existe, é criado aqui. A privada nunca sai da função.
  if (pedido.method === 'GET') {
    try {
      const { publica } = await chaveVapid(env);
      return Response.json({ publica }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      console.error('chave dos avisos', (e as Error).message);
      return Response.json({ erro: 'chave indisponível' }, { status: 500 });
    }
  }
  if (pedido.method !== 'POST') return new Response('Método não permitido', { status: 405 });
  if (!mesmoSegredo(pedido.headers.get('x-aviso-segredo') || '', env('AVISO_SEGREDO') || '')) {
    return new Response('Não autorizado', { status: 401 });
  }
  const corpo = await pedido.json().catch(() => null);
  const ocorrido = eventoDoWebhook(corpo);
  if (!ocorrido) return Response.json({ enviado: 'nada', motivo: 'evento ignorado' });
  try {
    const resultado = await avisar(ocorrido.reserva, env, fetch, ocorrido.evento);
    console.log('aviso', ocorrido.evento.tipo, corpo.record.codigo, resultado);
    return Response.json(resultado);
  } catch (e) {
    console.error('aviso falhou', corpo.record.codigo, (e as Error).message);
    return Response.json({ enviado: 'nada', erro: (e as Error).message }, { status: 502 });
  }
});
