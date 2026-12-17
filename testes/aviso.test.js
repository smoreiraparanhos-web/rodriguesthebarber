// Testes do aviso ao Tiago (supabase/functions/avisar-tiago/aviso.ts), com Meta e Resend imitados.
// O Node 22 lê o TypeScript direto, tirando os tipos.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { avisar, variaveis, textoDoAviso, mesmoSegredo, dadosDaNotificacao, chaveVapid, eventoDoWebhook } from '../supabase/functions/avisar-tiago/aviso.ts';
import { cifrar, assinaturaVapid, paraB64u, deB64u } from '../supabase/functions/avisar-tiago/webpush.ts';

const reserva = { codigo: 427, nome: 'João\nPedro   da Silva', telefone: '51977771234', servico: 'Corte do jaca', inicio: '2026-12-15T14:30:00', origem: 'site' };
const whats = { WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_ID: '123', TIAGO_WHATSAPP: '5551994659011' };
const email = { RESEND_API_KEY: 'r', AVISO_EMAIL_DE: 'agenda@exemplo.com', AVISO_EMAIL_PARA: 'tiago@exemplo.com' };
const imitar = (status = 200) => {
  const chamadas = [];
  const f = async (url, op) => { chamadas.push({ url, corpo: JSON.parse(op.body), headers: op.headers }); return { ok: status < 300, status, text: async () => 'erro' }; };
  return { f, chamadas };
};
const amb = (o) => (n) => o[n];

test('variáveis do modelo saem limpas e na ordem', () => {
  assert.deepEqual(variaveis(reserva), ['João Pedro da Silva', 'Corte do jaca', 'terça, 15/12', '14h30', '(51) 97777-1234', '427']);
  assert.equal(textoDoAviso(reserva), 'Nova reserva pelo site: João Pedro da Silva, Corte do jaca, terça, 15/12 às 14h30. WhatsApp do cliente: (51) 97777-1234. Pedido nº 427.');
});

test('com WhatsApp configurado, manda o modelo para o número do Tiago', async () => {
  const { f, chamadas } = imitar();
  assert.deepEqual(await avisar(reserva, amb({ ...whats, ...email }), f), { celulares: 0, enviado: 'whatsapp', erros: [] });
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].url, 'https://graph.facebook.com/v24.0/123/messages');
  assert.equal(chamadas[0].corpo.to, '5551994659011');
  assert.equal(chamadas[0].corpo.template.name, 'nova_reserva');
  assert.equal(chamadas[0].corpo.template.components[0].parameters[3].text, '14h30');
});

test('WhatsApp falhou: cai para o e-mail', async () => {
  const chamadas = [];
  const f = async (url, op) => { chamadas.push(url); return url.includes('facebook') ? { ok: false, status: 400, text: async () => 'modelo pausado' } : { ok: true, status: 200, text: async () => '' }; };
  const r = await avisar(reserva, amb({ ...whats, ...email }), f);
  assert.equal(r.enviado, 'email');
  assert.match(r.erros[0], /modelo pausado/);
  assert.equal(chamadas[1], 'https://api.resend.com/emails');
});

test('reserva marcada pelo painel e falta de configuração não mandam nada', async () => {
  const { f, chamadas } = imitar();
  assert.equal((await avisar({ ...reserva, origem: 'painel' }, amb(whats), f)).enviado, 'nada');
  assert.equal((await avisar(reserva, amb({}), f)).motivo, 'nenhum aviso configurado');
  assert.equal(chamadas.length, 0);
});

test('tudo falhou: a função acusa erro para aparecer nos registros', async () => {
  const { f } = imitar(500);
  await assert.rejects(avisar(reserva, amb({ ...whats, ...email }), f), /WhatsApp respondeu 500.*E-mail respondeu 500/);
});

test('segredo do webhook', () => {
  assert.ok(mesmoSegredo('abc123', 'abc123'));
  assert.ok(!mesmoSegredo('abc124', 'abc123'));
  assert.ok(!mesmoSegredo('', ''));
  assert.ok(!mesmoSegredo('abc', 'abc123'));
});

// ---------- notificação no celular (Web Push) ----------

test('cifragem igual ao exemplo oficial da RFC 8291 (apêndice A)', async () => {
  const asPub = deB64u('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const jwk = { kty: 'EC', crv: 'P-256', x: paraB64u(asPub.slice(1, 33)), y: paraB64u(asPub.slice(33)) };
  const local = {
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []),
  };
  const corpo = await cifrar(new TextEncoder().encode('When I grow up, I want to be a watermelon'),
    { endpoint: 'https://push.exemplo', p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
    { sal: deB64u('DGv6ra1nlYgDCS1FRnbzlw'), local });
  assert.equal(paraB64u(corpo), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

// par de chaves VAPID novo, no formato dos segredos (pública e privada em base64url)
async function novoVapid() {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publica = paraB64u(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)));
  const { d } = await crypto.subtle.exportKey('jwk', par.privateKey);
  return { publica, privada: d, contato: 'mailto:agenda@exemplo.com', jwk: await crypto.subtle.exportKey('jwk', par.publicKey) };
}

test('assinatura VAPID: JWT ES256 válido, só para o serviço do endereço e por 12 horas', async () => {
  const vapid = await novoVapid();
  const cab = await assinaturaVapid('https://fcm.googleapis.com/fcm/send/abc', vapid, 1_800_000_000);
  const [, t, k] = cab.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, vapid.publica);
  const [h, c, a] = t.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(c, 'base64url')), { aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 43200, sub: 'mailto:agenda@exemplo.com' });
  const chave = createPublicKey({ key: vapid.jwk, format: 'jwk' });
  assert.ok(verify('sha256', Buffer.from(`${h}.${c}`), { key: chave, dsaEncoding: 'ieee-p1363' }, Buffer.from(a, 'base64url')));
});

test('reserva nova vai para cada celular inscrito; inscrição morta sai da lista', async () => {
  const vapid = await novoVapid();
  const celular = async () => {
    const par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    return { p256dh: paraB64u(new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey))), auth: paraB64u(crypto.getRandomValues(new Uint8Array(16))) };
  };
  const vivo = { endpoint: 'https://fcm.googleapis.com/fcm/send/vivo', ...(await celular()) };
  const morto = { endpoint: 'https://web.push.apple.com/morto', ...(await celular()) };
  const chamadas = [];
  const f = async (url, op = {}) => {
    chamadas.push({ url, op });
    if (url.startsWith('https://proj.supabase.co/rest/v1/avisos_celular?select=')) return { ok: true, status: 200, text: async () => JSON.stringify([vivo, morto]) };
    if (url === vivo.endpoint) return { ok: true, status: 201, text: async () => '' };
    if (url === morto.endpoint) return { ok: false, status: 410, text: async () => 'gone' };
    return { ok: true, status: 200, text: async () => '' };
  };
  const env = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_x' }), VAPID_PUBLICA: vapid.publica, VAPID_PRIVADA: vapid.privada, ...email };
  const r = await avisar(reserva, amb(env), f);
  assert.equal(r.celulares, 1);
  assert.equal(r.enviado, 'email'); // o e-mail continua indo, como registro
  assert.equal(chamadas[0].op.headers.apikey, 'sb_secret_x');
  const push = chamadas.find((c) => c.url === vivo.endpoint).op;
  assert.equal(push.headers['Content-Encoding'], 'aes128gcm');
  assert.equal(push.headers.Urgency, 'high');
  assert.match(push.headers.Authorization, /^vapid t=.+, k=/);
  assert.ok(!new TextDecoder().decode(push.body).includes('João')); // vai cifrado
  const apagar = chamadas.find((c) => c.op.method === 'DELETE');
  assert.equal(apagar.url, `https://proj.supabase.co/rest/v1/avisos_celular?endpoint=eq.${encodeURIComponent(morto.endpoint)}`);
});

test('texto da notificação e o dia que ela abre no painel', () => {
  assert.deepEqual(dadosDaNotificacao(reserva), {
    titulo: 'Reserva nova: terça, 15/12 às 14h30', texto: 'João Pedro da Silva · Corte do jaca', url: '/painel/?dia=2026-12-15', tag: 'reserva-427',
  });
});

test('nenhum celular inscrito e nada mais configurado: erro nos registros', async () => {
  const vapid = await novoVapid();
  const f = async () => ({ ok: true, status: 200, text: async () => '[]' });
  const env = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'antiga', VAPID_PUBLICA: vapid.publica, VAPID_PRIVADA: vapid.privada };
  await assert.rejects(avisar(reserva, amb(env), f), /nenhum celular com avisos ligados/);
});

test('sem chave guardada, a função cria o par uma vez, grava na tabela fechada e usa o que ficou gravado', async () => {
  let guardada = null;
  const chamadas = [];
  const f = async (url, op = {}) => {
    chamadas.push({ url, op });
    if (url === 'https://proj.supabase.co/rest/v1/chave_aviso?select=publica,privada&id=eq.1') {
      return { ok: true, status: 200, text: async () => JSON.stringify(guardada ? [guardada] : []) };
    }
    if (url === 'https://proj.supabase.co/rest/v1/chave_aviso' && op.method === 'POST') {
      const { id, publica, privada } = JSON.parse(op.body);
      if (!guardada) guardada = { publica, privada }; // ignore-duplicates: a primeira fica
      assert.equal(id, 1);
      return { ok: true, status: 201, text: async () => '' };
    }
    throw new Error(`chamada inesperada ${url}`);
  };
  const env = amb({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_x' }) });
  const primeira = await chaveVapid(env, f);
  assert.equal(primeira.publica.length, 87);
  assert.equal(primeira.privada.length, 43);
  assert.equal(primeira.contato, 'https://rodriguesthebarber.com.br');
  const post = chamadas.find((c) => c.op.method === 'POST').op;
  assert.equal(post.headers.apikey, 'sb_secret_x');
  assert.match(post.headers.Prefer, /resolution=ignore-duplicates/);
  // a chave criada assina de verdade
  const cab = await assinaturaVapid('https://web.push.apple.com/x', primeira);
  assert.match(cab, new RegExp(`k=${primeira.publica}$`));
  // segunda vez: só lê, não cria outra
  const antes = chamadas.length;
  const segunda = await chaveVapid(env, f);
  assert.deepEqual([segunda.publica, segunda.privada], [primeira.publica, primeira.privada]);
  assert.equal(chamadas.length, antes + 1);
});

test('sem celular inscrito, nem mexe na chave; o e-mail segue indo', async () => {
  const chamadas = [];
  const f = async (url, op = {}) => {
    chamadas.push(url);
    if (url.includes('/avisos_celular?select=')) return { ok: true, status: 200, text: async () => '[]' };
    return { ok: true, status: 200, text: async () => '' };
  };
  const env = { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'k' }), ...email };
  const r = await avisar(reserva, amb(env), f);
  assert.equal(r.enviado, 'email');
  assert.equal(r.celulares, 0);
  assert.ok(!chamadas.some((u) => u.includes('chave_aviso')));
});

test('o webhook vira aviso só quando é reserva nova ou quando o próprio cliente desmarca ou remarca', () => {
  const linha = { ...reserva, status: 'confirmado', cancelado_por: null };
  assert.deepEqual(eventoDoWebhook({ type: 'INSERT', table: 'agendamentos', record: linha }).evento, { tipo: 'nova' });
  const desmarcou = eventoDoWebhook({ type: 'UPDATE', table: 'agendamentos', old_record: linha, record: { ...linha, status: 'cancelado', cancelado_por: 'cliente' } });
  assert.deepEqual(desmarcou.evento, { tipo: 'desmarcou' });
  const remarcou = eventoDoWebhook({ type: 'UPDATE', table: 'agendamentos', old_record: linha, record: { ...linha, inicio: '2026-12-16T10:00:00', remarcado_de: linha.inicio } });
  assert.deepEqual(remarcou.evento, { tipo: 'remarcou', antes: '2026-12-15T14:30:00' });
  // o Tiago cancelando ou marcando "não veio" no painel, ou só abrindo a reserva: nada de aviso
  assert.equal(eventoDoWebhook({ type: 'UPDATE', table: 'agendamentos', old_record: linha, record: { ...linha, status: 'cancelado' } }), null);
  assert.equal(eventoDoWebhook({ type: 'UPDATE', table: 'agendamentos', old_record: linha, record: { ...linha, status: 'faltou' } }), null);
  assert.equal(eventoDoWebhook({ type: 'UPDATE', table: 'agendamentos', old_record: linha, record: { ...linha, visto_em: '2026-12-14T10:00:00Z' } }), null);
  assert.equal(eventoDoWebhook({ type: 'DELETE', table: 'agendamentos', old_record: linha }), null);
  assert.equal(eventoDoWebhook({ type: 'INSERT', table: 'outra', record: linha }), null);
});

test('desmarcou e remarcou: o celular e o e-mail dizem o que mudou; o modelo da Meta é só para reserva nova', async () => {
  assert.deepEqual(dadosDaNotificacao(reserva, { tipo: 'desmarcou' }), {
    titulo: 'Cliente desmarcou: terça, 15/12 às 14h30', texto: 'João Pedro da Silva · Corte do jaca · horário livre de novo', url: '/painel/?dia=2026-12-15', tag: 'reserva-427',
  });
  const nova = { ...reserva, inicio: '2026-12-16T10:00:00' };
  assert.deepEqual(dadosDaNotificacao(nova, { tipo: 'remarcou', antes: reserva.inicio }), {
    titulo: 'Cliente remarcou: agora quarta, 16/12 às 10h', texto: 'João Pedro da Silva · Corte do jaca · era terça, 15/12 às 14h30', url: '/painel/?dia=2026-12-16', tag: 'reserva-427',
  });
  assert.equal(textoDoAviso(reserva, { tipo: 'desmarcou' }), 'João Pedro da Silva desmarcou pelo site: Corte do jaca, terça, 15/12 às 14h30. O horário já está livre na agenda. Pedido nº 427.');
  const { f, chamadas } = imitar();
  const r = await avisar(nova, amb({ ...whats, ...email }), f, { tipo: 'remarcou', antes: reserva.inicio });
  assert.equal(r.enviado, 'email');
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].url, 'https://api.resend.com/emails');
  assert.equal(chamadas[0].corpo.subject, 'Cliente remarcou: agora quarta, 16/12 às 10h');
  assert.match(chamadas[0].corpo.text, /^João Pedro da Silva remarcou pelo site: agora quarta, 16\/12 às 10h \(era terça, 15\/12 às 14h30\), Corte do jaca\./);
});
