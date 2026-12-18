// Confere que o endereço do banco em js/config.js é o mesmo liberado na CSP de todas as páginas.
// Se um dia o projeto do Supabase mudar, este teste lembra de trocar nos quatro lugares.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ler = (arquivo) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
const config = ler('js/config.js');
const url = config.match(/url:\s*'([^']*)'/)[1];
const chave = config.match(/chave:\s*'([^']*)'/)[1];

test('config.js aponta para um projeto do Supabase com chave pública', () => {
  assert.match(url, /^https:\/\/[a-z0-9]{20}\.supabase\.co$/);
  // só a chave pública: a secreta (sb_secret_ ou service_role) passaria por cima das regras do banco
  assert.ok(chave === '' || chave.startsWith('sb_publishable_') || chave.split('.').length === 3, 'chave em formato inesperado');
  assert.doesNotMatch(chave, /^sb_secret_/);
  if (chave.split('.').length === 3) {
    const corpo = JSON.parse(Buffer.from(chave.split('.')[1], 'base64url').toString());
    assert.equal(corpo.role, 'anon', 'a chave antiga (JWT) precisa ser a anon, nunca a service_role');
  }
});

test('config.js tem url e chave preenchidas (o painel depende delas) e reservaPeloSite explícito', () => {
  assert.notEqual(url, '', 'sem url o painel mostra "agenda ainda não foi ligada"');
  assert.notEqual(chave, '');
  assert.match(config, /reservaPeloSite:\s*(true|false),/);
});

for (const arquivo of ['index.html', 'agendar.html', 'painel/index.html', '_headers']) {
  test(`${arquivo}: a CSP libera só o endereço do config.js`, () => {
    const texto = ler(arquivo);
    const fontes = texto.match(/connect-src ('self'[^;)]*);/)[1].trim().split(/\s+/);
    assert.deepEqual(fontes, ["'self'", url]);
  });
}
