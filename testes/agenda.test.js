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
  create role service_role nologin bypassrls;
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
  // histórico dos pedidos do site: também pode rodar duas vezes
  await db.exec(await readFile(new URL('../supabase/pedidos-site.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/pedidos-site.sql', import.meta.url), 'utf8'));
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
  // entra já confirmada (ninguém precisa confirmar de novo) e aparece como nova para o Tiago
  const [linha] = (await db.query('select status, visto_em from agendamentos where codigo = $1', [r.codigo])).rows;
  assert.deepEqual(linha, { status: 'confirmado', visto_em: null });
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
  for (const t of ['agendamentos', 'bloqueios', 'admins', 'duracoes', 'expediente', 'avisos_celular']) {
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

test('balcão: o Tiago ocupa um horário só com a hora, e ele some do site na hora', async () => {
  const ocupar = (sql, params) => como('authenticated', TIAGO, sql, params).then((x) => x.rows[0].r);
  const r = await ocupar("select public.marcar_pelo_painel('', '', '', '2026-12-26 10:00') as r");
  const [linha] = (await db.query('select nome, telefone, servico, fim, visto_em is not null as visto from agendamentos where id = $1', [r.id])).rows;
  assert.deepEqual(linha, { nome: 'Cliente da casa', telefone: null, servico: 'Atendimento', fim: new Date('2026-12-26T10:30:00'), visto: true });
  // tempo escolhido na hora vale mais que o da tabela
  await ocupar("select public.marcar_pelo_painel('Zé', null, 'Corte infantil', '2026-12-26 11:00', 90) as r");
  const { rows } = await como('anon', null, 'select public.agenda_publica() as a');
  const dia26 = rows[0].a.ocupados.filter((o) => o.inicio.startsWith('2026-12-26')).map((o) => `${o.inicio.slice(11, 16)}-${o.fim.slice(11, 16)}`);
  assert.ok(dia26.includes('10:00-10:30') && dia26.includes('11:00-12:30'));
  await falha(reservar('2026-12-26 12:00'), /não está livre|acabou de marcar/);
  // quem acabou de sentar: horário que já começou também vale
  await ocupar("select public.marcar_pelo_painel('', '', '', '2026-12-14 09:30') as r");
  await falha(ocupar("select public.marcar_pelo_painel('', '', '', '2026-12-26 10:00') as r"), /Já tem cliente/);
  await falha(ocupar("select public.marcar_pelo_painel('', '', '', '2026-12-17 10:00', 45) as r"), /meia em meia hora/);
  await falha(ocupar("select public.marcar_pelo_painel('', '519', '', '2026-12-17 10:00') as r"), /Confira o WhatsApp/);
});

test('cliente que faltou libera o horário e o status fica registrado', async () => {
  const r = await reservar('2026-12-17 16:00', { tel: '51933334444' });
  await como('authenticated', TIAGO, `update agendamentos set status = 'faltou' where codigo = $1`, [r.codigo]);
  const outra = await reservar('2026-12-17 16:00', { tel: '51922223333' });
  assert.ok(outra.codigo > 0);
  await falha(como('authenticated', TIAGO, `update agendamentos set status = 'reservado' where codigo = $1`, [r.codigo]), /check constraint/);
});

test('"Ok, vi" tira o selo de novo, e só o Tiago pode', async () => {
  await reservar('2026-12-18 10:00', { tel: '51911110000' });
  const novas = async () => (await db.query('select count(*)::int as n from agendamentos where visto_em is null')).rows[0].n;
  assert.ok((await novas()) > 0);
  await falha(como('anon', null, 'select public.marcar_vistas()'), /permission denied/);
  await falha(como('authenticated', ESTRANHO, 'select public.marcar_vistas()'), /Só a barbearia/);
  await como('authenticated', TIAGO, 'select public.marcar_vistas()');
  assert.equal(await novas(), 0);
  await falha(como('authenticated', TIAGO, `update agendamentos set visto_em = null`), /permission denied/);
});

test('celular do Tiago se inscreve nos avisos; ninguém mais grava ou lê', async () => {
  const linha = ['https://fcm.googleapis.com/fcm/send/abc', 'B'.repeat(87), 'a'.repeat(22)];
  const inserir = (papel, usuario) => como(papel, usuario, 'insert into avisos_celular (endpoint, p256dh, auth, aparelho) values ($1, $2, $3, $4)', [...linha, 'Android']);
  await falha(inserir('anon', null), /permission denied/);
  await falha(inserir('authenticated', ESTRANHO), /row-level security/);
  await inserir('authenticated', TIAGO);
  assert.equal((await como('authenticated', TIAGO, 'select user_id from avisos_celular')).rows[0].user_id, TIAGO);
  assert.equal((await como('authenticated', ESTRANHO, 'select * from avisos_celular')).rows.length, 0);
  await falha(como('authenticated', TIAGO, "insert into avisos_celular (endpoint, p256dh, auth) values ('http://x', $1, $2)", [linha[1], linha[2]]), /check constraint/);
});

test('atualização de um banco antigo: pedidos esperando viram confirmados e nada some', async () => {
  // a tabela e a função como estavam no ar até dez/2026 (antes desta atualização)
  const velho = new PGlite();
  await velho.exec(IMITACAO_SUPABASE);
  await velho.exec(`
    create table public.agendamentos (
      id bigint generated always as identity primary key,
      codigo int generated always as (id % 10000) stored,
      pedido uuid not null unique,
      nome text not null check (length(nome) between 2 and 60),
      telefone text not null check (telefone ~ '^[0-9]{10,11}$'),
      servico text not null check (length(servico) between 1 and 80),
      inicio timestamp not null,
      fim timestamp not null,
      status text not null default 'reservado' check (status in ('reservado', 'confirmado', 'cancelado')),
      origem text not null default 'site' check (origem in ('site', 'painel')),
      criado_em timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      check (inicio < fim),
      constraint sem_conflito exclude using gist (tsrange(inicio, fim) with &&) where (status <> 'cancelado')
    );
    create function public.marcar_pelo_painel(p_nome text, p_telefone text, p_servico text, p_inicio timestamp)
      returns json language sql as $$ select null::json $$;
  `);
  await velho.exec(`
    insert into agendamentos (pedido, nome, telefone, servico, inicio, fim) values
      (gen_random_uuid(), 'Esperando', '51911112222', 'Barba', '2026-12-20 10:00', '2026-12-20 10:30');
    insert into agendamentos (pedido, nome, telefone, servico, inicio, fim, status) values
      (gen_random_uuid(), 'Cancelado', '51911112222', 'Barba', '2026-12-20 10:00', '2026-12-20 10:30', 'cancelado');
  `);
  await velho.exec(await readFile(new URL('../supabase/agenda.sql', import.meta.url), 'utf8'));
  await velho.exec(await readFile(new URL('../supabase/agenda.sql', import.meta.url), 'utf8'));
  const { rows } = await velho.query('select nome, status, visto_em is not null as visto from agendamentos order by nome');
  assert.deepEqual(rows, [{ nome: 'Cancelado', status: 'cancelado', visto: true }, { nome: 'Esperando', status: 'confirmado', visto: true }]);
  await velho.exec("insert into agendamentos (pedido, nome, servico, inicio, fim) values (gen_random_uuid(), 'Sem tel', 'x', '2026-12-21 10:00', '2026-12-21 10:30')");
  const funcoes = (await velho.query("select count(*)::int as n from pg_proc where proname = 'marcar_pelo_painel'")).rows[0].n;
  assert.equal(funcoes, 1); // a versão antiga, de 4 campos, saiu
  await velho.close();
});

// ---------- o cliente cuida do próprio horário pelo site ----------
const meus = (pedidos) => como('anon', null, 'select public.meus_horarios($1::uuid[]) as r', [pedidos]).then((x) => x.rows[0].r);
const desmarcar = (pedido) => como('anon', null, 'select public.desmarcar($1) as r', [pedido]).then((x) => x.rows[0].r);
const remarcar = (pedido, inicio) => como('anon', null, 'select public.remarcar($1, $2::timestamp) as r', [pedido, inicio]).then((x) => x.rows[0].r);

test('o aparelho que marcou vê o próprio horário; quem não tem o pedido não vê nada', async () => {
  const pedido = randomUUID();
  const r = await reservar('2026-12-22 09:00', { pedido, tel: '51955550001', nome: 'Carlos Lima' });
  const lista = await meus([pedido, randomUUID()]);
  assert.equal(lista.length, 1);
  assert.deepEqual(lista[0], { pedido, codigo: r.codigo, nome: 'Carlos Lima', servico: 'Corte infantil', inicio: '2026-12-22T09:00:00', fim: '2026-12-22T09:30:00' });
  assert.deepEqual(await meus([randomUUID()]), []);
});

test('cliente desmarca: o horário volta para o site e o painel sabe que foi ele', async () => {
  const pedido = randomUUID();
  await reservar('2026-12-22 10:00', { pedido, tel: '51955550002' });
  const d = await desmarcar(pedido);
  assert.equal(d.status, 'cancelado');
  assert.equal(d.pelo_cliente, true);
  const [linha] = (await db.query('select status, cancelado_por from agendamentos where pedido = $1', [pedido])).rows;
  assert.deepEqual(linha, { status: 'cancelado', cancelado_por: 'cliente' });
  assert.deepEqual(await meus([pedido]), []);
  // o horário ficou livre: outra pessoa marca
  await reservar('2026-12-22 10:00', { tel: '51955550003' });
  // desmarcar de novo (resposta perdida no celular) não dá erro nem muda nada
  assert.equal((await desmarcar(pedido)).status, 'cancelado');
  await falha(desmarcar(randomUUID()), /Não encontramos/);
});

test('cliente remarca para um horário livre, com o mesmo pedido, e o Tiago vê como novo', async () => {
  const pedido = randomUUID();
  const r = await reservar('2026-12-22 11:00', { pedido, tel: '51955550004' });
  await db.query('update agendamentos set visto_em = now() where pedido = $1', [pedido]);
  const n = await remarcar(pedido, '2026-12-23 15:30');
  assert.deepEqual(n, { codigo: r.codigo, inicio: '2026-12-23T15:30:00', fim: '2026-12-23T16:00:00', antes: '2026-12-22T11:00:00' });
  const [linha] = (await db.query('select status, inicio, remarcado_de, visto_em from agendamentos where pedido = $1', [pedido])).rows;
  assert.equal(linha.status, 'confirmado');
  assert.equal(linha.visto_em, null);
  assert.equal(new Date(linha.remarcado_de).toISOString().slice(0, 16), '2026-12-22T11:00');
  // o horário antigo ficou livre
  await reservar('2026-12-22 11:00', { tel: '51955550005' });
  // meia hora para frente, cruzando com o próprio horário, também pode
  assert.equal((await remarcar(pedido, '2026-12-23 16:00')).inicio, '2026-12-23T16:00:00');
});

test('remarcar segue as regras de reservar e não toma horário de ninguém', async () => {
  const pedido = randomUUID();
  await reservar('2026-12-22 13:00', { pedido, tel: '51955550006' });
  await reservar('2026-12-22 14:00', { tel: '51955550007' });
  await falha(remarcar(pedido, '2026-12-22 14:00'), /acabou de marcar/);
  await falha(remarcar(pedido, '2026-12-22 14:15'), /horário da lista/);
  await falha(remarcar(pedido, '2026-12-14 10:00'), /já passou/);
  await falha(remarcar(pedido, '2026-12-25 10:00'), /não atende/); // Natal
  await falha(remarcar(randomUUID(), '2026-12-22 15:00'), /Não encontramos/);
  // continua no horário de antes
  assert.equal((await meus([pedido]))[0].inicio, '2026-12-22T13:00:00');
  await desmarcar(pedido);
  await falha(remarcar(pedido, '2026-12-22 15:00'), /foi cancelado/);
});

test('horário que já começou não se desmarca nem remarca pelo site', async () => {
  const pedido = randomUUID();
  await reservar('2026-12-15 09:00', { pedido, tel: '51955550008' });
  await db.exec(`create or replace function public.agora_local() returns timestamp language sql stable as $$ select '2026-12-15 09:10'::timestamp $$;`);
  try {
    await falha(desmarcar(pedido), /já começou/);
    await falha(remarcar(pedido, '2026-12-16 15:00'), /já começou/);
  } finally {
    await db.exec(`create or replace function public.agora_local() returns timestamp language sql stable as $$ select '${AGORA}'::timestamp $$;`);
  }
});

test('o painel continua sem poder mudar o horário, mesmo com o remarcar existindo', async () => {
  const pedido = randomUUID();
  // direto no banco: o site já chegou ao limite de reservas por hora nestes testes
  await db.query(`insert into agendamentos (pedido, nome, telefone, servico, inicio, fim) values ($1, 'Ana Souza', '51955550009', 'Corte infantil', '2026-12-22 16:00', '2026-12-22 16:30')`, [pedido]);
  await falha(como('authenticated', TIAGO, `update agendamentos set inicio = '2026-12-22 17:00' where pedido = $1`, [pedido]), /permission denied|Só o status/);
  // e quem não é a função remarcar não liga a chave por fora
  await falha(db.query(`update agendamentos set inicio = '2026-12-22 17:00', fim = '2026-12-22 17:30' where pedido = $1`, [pedido]), /Só o status/);
});

test('achar o horário em outro aparelho: WhatsApp e número do pedido juntos devolvem o pedido', async () => {
  // marcadas direto no banco: o limite de 20 reservas por hora do site já foi usado pelos outros testes
  const marcar = async (inicio, fim, tel, nome = 'Rui Prado') => {
    const pedido = randomUUID();
    const { rows } = await db.query("insert into agendamentos (pedido, nome, telefone, servico, inicio, fim) values ($1, $2, $3, 'Corte', $4, $5) returning codigo", [pedido, nome, tel, inicio, fim]);
    return { pedido, codigo: rows[0].codigo };
  };
  const { pedido, codigo } = await marcar('2026-12-24 09:00', '2026-12-24 09:30', '51955550031');
  const r = { codigo };
  const achar = (tel, codigo) => como('anon', null, 'select public.achar_horario($1, $2) as r', [tel, codigo]).then((x) => x.rows[0].r);
  const achado = await achar('+55 (51) 95555-0031', r.codigo);
  assert.equal(achado.pedido, pedido);
  assert.equal(achado.nome, 'Rui Prado');
  // telefone certo e número errado, ou o contrário: nada
  assert.match((await achar('51955550031', r.codigo + 1)).erro, /Não achamos/);
  assert.match((await achar('51955550099', r.codigo)).erro, /Não achamos/);
  // desmarcado não volta
  await desmarcar(pedido);
  assert.match((await achar('51955550031', r.codigo)).erro, /Não achamos/);
  // quem fica chutando é barrado por um tempo, mesmo acertando depois
  const outro = await marcar('2026-12-24 10:00', '2026-12-24 10:30', '51955550032', 'Ana');
  for (let i = 0; i < 10; i += 1) await achar('51900000000', i);
  assert.match((await achar('51955550032', outro.codigo)).erro, /Muitas buscas/);
  await db.exec('delete from achar_tentativas');
  assert.ok((await achar('51955550032', outro.codigo)).pedido);
  // a tabela de tentativas não é visível para o site
  await falha(como('anon', null, 'select * from public.achar_tentativas'), /permission denied/);
});

test('pedido pelo site segura o horário para os outros, e o mesmo aparelho pode trocar', async () => {
  const pedir = (aparelho, inicio, servico = 'Corte do jaca', minutos = 30) =>
    como('anon', null, 'select public.pedir_horario($1, $2, $3, $4::timestamp, $5)', [aparelho, randomUUID(), servico, inicio, minutos]);
  const vistos = (aparelho = null) => como('anon', null, 'select public.horarios_pedidos($1) as h', [aparelho]).then((x) => x.rows[0].h);
  const joao = randomUUID();
  const ana = randomUUID();
  await pedir(joao, '2026-12-17 14:00');
  let h = await vistos(ana);
  assert.deepEqual(h.map((x) => [x.inicio, x.fim]), [['2026-12-17T14:00:00', '2026-12-17T14:30:00']]);
  assert.deepEqual(Object.keys(h[0]).sort(), ['fim', 'inicio'], 'só o horário, sem serviço nem nada do cliente');
  assert.equal((await vistos(joao)).length, 0, 'quem pediu continua vendo o próprio horário');
  // João trocou de ideia: o das 14h volta, o das 16h passa a contar
  await pedir(joao, '2026-12-17 16:00');
  h = await vistos(ana);
  assert.deepEqual(h.map((x) => x.inicio), ['2026-12-17T16:00:00']);
  // serviço longo segura o tempo todo
  await pedir(ana, '2026-12-18 10:00', 'Platinado', 90);
  assert.ok((await vistos()).some((x) => x.inicio === '2026-12-18T10:00:00' && x.fim === '2026-12-18T11:30:00'));
  // o histórico do Tiago guarda os dois pedidos do João
  const { rows } = await como('authenticated', TIAGO, "select count(*)::int as n from public.pedidos_site where aparelho = $1", [joao]);
  assert.equal(rows[0].n, 2);
  await falha(pedir(null, '2026-12-17 15:00'), /Pedido incompleto/);
  await falha(pedir(joao, '2027-03-01 10:00'), /Dia fora da agenda/);
});

test('pedido do site: cancelar devolve o horário, voltar atrás segura de novo e trote não some com a agenda', async () => {
  await db.exec('delete from public.pedidos_site');
  const pedir = (aparelho, inicio, { pedido = randomUUID(), minutos = 30 } = {}) =>
    como('anon', null, 'select public.pedir_horario($1, $2, $3, $4::timestamp, $5)', [aparelho, pedido, 'Corte', inicio, minutos]);
  const cancelar = (aparelho) => como('anon', null, 'select public.cancelar_pedido($1)', [aparelho]);
  const vistos = () => como('anon', null, 'select public.horarios_pedidos(null) as h').then((x) => x.rows[0].h.map((o) => o.inicio));
  const joao = randomUUID();
  const duas = randomUUID();
  await pedir(joao, '2026-12-17 14:00', { pedido: duas });
  await pedir(joao, '2026-12-17 16:00');
  await pedir(joao, '2026-12-17 14:00', { pedido: duas });
  assert.deepEqual(await vistos(), ['2026-12-17T14:00:00'], 'voltou para as 14h: é ela que fica segurada');
  // outro aparelho, ou nenhum, não cancela o pedido do João
  await cancelar(randomUUID());
  await cancelar(null);
  assert.equal((await vistos()).length, 1);
  await cancelar(joao);
  assert.deepEqual(await vistos(), []);
  // trote: um pedido não segura mais de 2 h, e depois de 20 numa hora o site para de esconder horários
  await pedir(randomUUID(), '2026-12-18 09:00', { minutos: 600 });
  const { rows } = await db.query("select minutos from public.pedidos_site where inicio = '2026-12-18 09:00'");
  assert.equal(rows[0].minutos, 120);
  for (let i = 0; i < 40; i += 1) await pedir(randomUUID(), `2026-12-${19 + (i % 5)} ${10 + (i % 8)}:00`);
  assert.equal((await db.query('select count(*)::int as n from public.pedidos_site')).rows[0].n, 20);
  await db.exec('delete from public.pedidos_site');
});

test('pedido pelo site: fica no histórico do Tiago, sem ocupar horário e sem dado pessoal', async () => {
  const registrar = (pedido, servico, inicio) =>
    como('anon', null, 'select public.registrar_pedido($1, $2, $3::timestamp)', [pedido, servico, inicio]);
  const pedido = randomUUID();
  await registrar(pedido, 'Corte degradê (na 0 ou na 1)', '2026-12-16 15:00');
  await registrar(pedido, 'Corte degradê (na 0 ou na 1)', '2026-12-16 15:00'); // tocou duas vezes
  const { rows } = await como('authenticated', TIAGO, 'select servico, inicio from public.pedidos_site where pedido = $1', [pedido]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].servico, 'Corte degradê (na 0 ou na 1)');
  // o horário continua livre para o site
  const livre = await como('anon', null, 'select public.agenda_publica(14) as a').then((x) => x.rows[0].a);
  assert.ok(!livre.ocupados.some((o) => o.inicio.startsWith('2026-12-16T15:00')));
  // visitante não lê o histórico; outro usuário logado não vê nada
  await falha(como('anon', null, 'select * from public.pedidos_site'), /permission denied/);
  const estranho = await como('authenticated', ESTRANHO, 'select * from public.pedidos_site');
  assert.equal(estranho.rows.length, 0);
  // dia muito no passado ou longe demais, ou serviço vazio: recusado
  await falha(registrar(randomUUID(), 'Corte', '2026-12-01 10:00'), /Dia fora da agenda/);
  await falha(registrar(randomUUID(), 'Corte', '2027-03-01 10:00'), /Dia fora da agenda/);
  await falha(registrar(randomUUID(), '  ', '2026-12-16 10:00'), /Pedido incompleto/);
  // o visitante não escreve direto na tabela
  await falha(como('anon', null, "insert into public.pedidos_site (pedido, servico, inicio) values (gen_random_uuid(), 'x', '2026-12-16 10:00')"), /permission denied/);
});
