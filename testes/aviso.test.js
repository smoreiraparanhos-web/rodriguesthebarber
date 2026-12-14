// Testes do aviso ao Tiago (supabase/functions/avisar-tiago/aviso.ts), com Meta e Resend imitados.
// O Node 22 lê o TypeScript direto, tirando os tipos.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avisar, variaveis, textoDoAviso, mesmoSegredo } from '../supabase/functions/avisar-tiago/aviso.ts';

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
  assert.deepEqual(await avisar(reserva, amb({ ...whats, ...email }), f), { enviado: 'whatsapp' });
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
