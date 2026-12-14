// Testes do banco da agenda (supabase/agenda.sql) num Postgres de verdade, rodando dentro do Node.
// Como rodar: cd supabase/testes && npm install && npm test
//
// O Supabase tem coisas que um Postgres puro não tem (o schema auth, os papéis anon e
// authenticated). Aqui criamos imitações mínimas delas, só o necessário para testar as regras.

import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { feriado } from '../js/horario.js';

const TIAGO = '11111111-1111-1111-1111-111111111111';
const ESTRANHO = '22222222-2222-2222-2222-222222222222';
// "agora" fixo para os testes: segunda-feira, 14/12/2026, 10h em Brasília
const AGORA = '2026-12-14 10:00';

let db;

const IMITACAO_SUPABASE = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  -- o Supabase dá todas as permissões nas tabelas novas a esses papéis; o agenda.sql precisa tirá-las
  alter default privileges in schema public grant all on tables to anon, authenticated;
`;

before(async () => {
  db = new PGlite();
  await db.exec(IMITACAO_SUPABASE);
  await db.exec(await readFile(new URL('../supabase/agenda.sql', import.meta.url), 'utf8'));
  // rodar de novo não pode quebrar nem apagar nada
  await db.exec(await readFile(new URL('../supabase/agenda.sql', import.meta.url), 'utf8'));
  await db.exec(`
    create or replace function public.agora_local() returns timestamp language sql stable as $$ select '${AGORA}'::timestamp $$;
    insert into auth.users values ('${TIAGO}'), ('${ESTRANHO}');
    insert into public.admins (user_id, nome) values ('${TIAGO}', 'Tiago');
  `);
});

// executa como um papel do Supabase: 'anon' (visitante) ou 'authenticated' com um usuário
async function como(papel, usuario, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${usuario || ''}', false); set role ${papel};`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role'); }
}
const reservar = (inicio, { tel = '51999990000', servico = 'Corte infantil', nome = 'João Pedro', pedido = randomUUID(), isca = '' } = {}) =>
  como('anon', null, 'select public.reservar($1, $2, $3, $4, $5::timestamp, $6) as r', [pedido, nome, tel, servico, inicio, isca])
    .then((x) => x.rows[0].r);
const falha = (promessa, trecho) => assert.rejects(promessa, (e) => { assert.match(e.message, trecho); return true; });

test('visitante reserva um horário livre e recebe o código', async () => {
  const r = await reservar('2026-12-15 14:00');
  assert.ok(r.codigo > 0);
  assert.equal(r.fim, '2026-12-15T14:30:00');
});

test('o mesmo horário não pode ser marcado duas vezes', async () => {
  await falha(reservar('2026-12-15 14:00', { tel: '51988887777' }), /acabou de marcar/);
});

test('serviço mais longo ocupa vários horários', async () => {
  await db.exec(`insert into public.duracoes values ('Platinado', 120, now())`);
  const r = await reservar('2026-12-16 10:00', { servico: 'Platinado', tel: '51911112222' });
  assert.equal(r.fim, '2026-12-16T12:00:00');
  await falha(reservar('2026-12-16 11:30', { tel: '51933334444' }), /acabou de marcar/);
  // e não pode passar do fechamento: 19h + 2h = 21h
  await falha(reservar('2026-12-17 19:00', { servico: 'Platinado', tel: '51933334444' }), /não atende/);
});

test('tocar duas vezes no botão não cria duas reservas', async () => {
  const pedido = randomUUID();
  const a = await reservar('2026-12-18 09:00', { pedido, tel: '51955556666' });
  const b = await reservar('2026-12-18 09:00', { pedido, tel: '51955556666' });
  assert.equal(a.codigo, b.codigo);
});

test('regras de dia e horário', async () => {
  await falha(reservar('2026-12-14 10:00'), /já passou/); // agora mesmo: menos de 30 min
  await falha(reservar('2026-12-15 14:15'), /da lista/); // fora da grade de 30 min
  await falha(reservar('2026-12-29 10:00'), /14 dias/);
  await falha(reservar('2026-12-20 13:00'), /não atende/); // domingo à tarde
  await falha(reservar('2026-12-25 10:00'), /não atende/); // Natal
  await falha(reservar('2026-12-15 08:30'), /não atende/);
});

test('dados do cliente são conferidos no servidor', async () => {
  await falha(reservar('2026-12-19 09:00', { nome: 'J' }), /nome/);
  await falha(reservar('2026-12-19 09:00', { tel: '123' }), /WhatsApp/);
  const r = await reservar('2026-12-19 09:00', { tel: '+55 (51) 97777-1234' });
  const { rows } = await db.query(`select telefone from agendamentos where codigo = $1`, [r.codigo]);
  assert.equal(rows[0].telefone, '51977771234');
});

test('no máximo dois horários futuros por telefone', async () => {
  await reservar('2026-12-21 09:00', { tel: '51900001111' });
  await reservar('2026-12-21 10:00', { tel: '51900001111' });
  await falha(reservar('2026-12-21 11:00', { tel: '51900001111' }), /dois horários/);
});

test('campo-isca: robô recebe "ok" e nada é gravado', async () => {
  const antes = (await db.query('select count(*)::int n from agendamentos')).rows[0].n;
  await reservar('2026-12-22 09:00', { isca: 'http://spam' });
  const depois = (await db.query('select count(*)::int n from agendamentos')).rows[0].n;
  assert.equal(antes, depois);
});

test('bloqueio do painel tira o horário do site', async () => {
  await como('authenticated', TIAGO, `insert into bloqueios (inicio, fim, motivo) values ('2026-12-22 12:00', '2026-12-22 13:00', 'almoço')`);
  await falha(reservar('2026-12-22 12:30', { tel: '51922223333' }), /não está livre/);
});

test('agenda pública mostra o ocupado, sem nomes nem telefones', async () => {
  const { rows } = await como('anon', null, 'select public.agenda_publica() as a');
  const a = rows[0].a;
  assert.ok(a.ocupados.length >= 3);
  assert.deepEqual(Object.keys(a.ocupados[0]).sort(), ['fim', 'inicio']);
  assert.equal(a.duracoes.Platinado, 120);
  assert.deepEqual(a.expediente['0'], [540, 720]);
  assert.doesNotMatch(JSON.stringify(a), /João|5199/);
});

test('visitante não lê nem grava nenhuma tabela', async () => {
  for (const t of ['agendamentos', 'bloqueios', 'admins', 'duracoes', 'expediente']) {
    await falha(como('anon', null, `select * from public.${t}`), /permission denied/);
  }
  await falha(como('anon', null, `insert into public.agendamentos (pedido, nome, telefone, servico, inicio, fim)
    values (gen_random_uuid(), 'Ze', '51999999999', 'x', '2026-12-23 09:00', '2026-12-23 09:30')`), /permission denied/);
});

test('usuário logado que não é admin não vê nada', async () => {
  const { rows } = await como('authenticated', ESTRANHO, 'select * from public.agendamentos');
  assert.equal(rows.length, 0);
  await falha(como('authenticated', ESTRANHO, `insert into bloqueios (inicio, fim) values ('2026-12-23 09:00', '2026-12-23 10:00')`), /row-level security/);
});

test('Tiago vê as reservas e só consegue mudar o status', async () => {
  const { rows } = await como('authenticated', TIAGO, `select id, nome from agendamentos order by inicio`);
  assert.ok(rows.length >= 5);
  await como('authenticated', TIAGO, `update agendamentos set status = 'cancelado' where id = $1`, [rows[0].id]);
  await falha(como('authenticated', TIAGO, `update agendamentos set nome = 'outro' where id = $1`, [rows[0].id]), /permission denied/);
});

test('cancelar libera o horário', async () => {
  const r = await reservar('2026-12-23 15:00', { tel: '51944445555' });
  await falha(reservar('2026-12-23 15:00', { tel: '51966667777' }), /acabou de marcar/);
  await como('authenticated', TIAGO, `update agendamentos set status = 'cancelado' where codigo = $1`, [r.codigo]);
  await reservar('2026-12-23 15:00', { tel: '51966667777' });
});

test('feriados do banco batem com os de js/horario.js', async () => {
  const diferentes = [];
  for (let ano = 2026; ano <= 2040; ano++) {
    for (let d = new Date(Date.UTC(ano, 0, 1)); d.getUTCFullYear() === ano; d.setUTCDate(d.getUTCDate() + 1)) {
      const data = d.toISOString().slice(0, 10);
      const { rows } = await db.query('select public.eh_feriado($1::date) as f', [data]);
      if (rows[0].f !== !!feriado(data)) diferentes.push(data);
    }
  }
  assert.deepEqual(diferentes, []);
});

test('Tiago marca pelo painel; visitante e usuário comum não conseguem', async () => {
  const marcar = (papel, usuario, inicio) => como(papel, usuario,
    "select public.marcar_pelo_painel('Seu Antônio', '(51) 98888-7777', 'Barba', $1::timestamp) as r", [inicio]);
  const r = (await marcar('authenticated', TIAGO, '2027-01-20 15:00')).rows[0].r; // fora da janela de 14 dias: ele pode
  assert.ok(r.codigo > 0);
  const [linha] = (await db.query("select status, origem, telefone from agendamentos where inicio = '2027-01-20 15:00'")).rows;
  assert.deepEqual(linha, { status: 'confirmado', origem: 'painel', telefone: '51988887777' });
  await falha(marcar('authenticated', TIAGO, '2027-01-20 15:00'), /Já tem cliente nesse horário/);
  await falha(marcar('authenticated', ESTRANHO, '2027-01-21 15:00'), /Só a barbearia/);
  await falha(marcar('anon', null, '2027-01-21 15:00'), /permission denied/);
});

test('dados antigos somem: reservas 6 meses depois, bloqueios 1 mês depois', async () => {
  await db.exec(`
    insert into agendamentos (pedido, nome, telefone, servico, inicio, fim)
      values (gen_random_uuid(), 'Antigo', '51911112222', 'Barba', '2026-05-01 10:00', '2026-05-01 10:30'),
             (gen_random_uuid(), 'Recente', '51911112222', 'Barba', '2026-07-01 10:00', '2026-07-01 10:30');
    insert into bloqueios (inicio, fim, motivo) values ('2026-10-01 09:00', '2026-10-01 20:00', 'férias'),
                                                      ('2026-12-01 09:00', '2026-12-01 20:00', 'curso');
  `);
  await falha(como('anon', null, 'select public.limpar_antigos()'), /permission denied/);
  await falha(como('authenticated', ESTRANHO, 'select public.limpar_antigos()'), /Só a barbearia/);
  const r = await como('authenticated', TIAGO, 'select public.limpar_antigos() as n');
  assert.equal(r.rows[0].n, 1);
  const nomes = (await db.query("select nome from agendamentos where nome in ('Antigo', 'Recente')")).rows.map((x) => x.nome);
  assert.deepEqual(nomes, ['Recente']);
  const motivos = (await db.query('select motivo from bloqueios order by inicio')).rows.map((x) => x.motivo);
  assert.ok(!motivos.includes('férias') && motivos.includes('curso'));
});
