-- =====================================================================
-- Rodrigues TheBarber · banco da agenda (Supabase / Postgres)
--
-- Como instalar: no Supabase, abra SQL Editor > New query, cole este
-- arquivo inteiro e clique em Run. Pode rodar de novo numa atualização:
-- nada é apagado.
--
-- Ideia central (leia antes de mexer):
--   * O SITE não lê nem grava tabela nenhuma. Ele só chama duas funções,
--     agenda_publica (o que está ocupado, sem nomes) e reservar (cria a
--     reserva). As duas validam tudo aqui no servidor, porque qualquer
--     pessoa pode chamar a API com a chave pública do navegador.
--   * O PAINEL lê e muda os dados direto nas tabelas, e quem decide se
--     pode é o próprio banco, pelas regras de RLS (Row Level Security):
--     só quem está na tabela "admins" passa.
--   * Dois horários nunca se sobrepõem: quem garante é a restrição
--     "sem_conflito", não o JavaScript. Nem dois cliques ao mesmo tempo
--     conseguem marcar a mesma cadeira.
--   * Serviços e preços continuam só no index.html (Tabela da casa).
--     Aqui fica apenas quanto tempo cada serviço ocupa a cadeira.
-- =====================================================================

-- Horários são guardados como hora local de Brasília (timestamp sem fuso),
-- porque é assim que a barbearia pensa: "sábado às 14h30".
create or replace function public.agora_local() returns timestamp
language sql stable set search_path = public as $$
  select (now() at time zone 'America/Sao_Paulo')
$$;

-- ---------- quem entra no painel ----------
-- Guarda o id do usuário criado em Authentication > Users. Login por
-- e-mail e senha: sem Google, sem cliente OAuth para manter.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 60),
  criado_em timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid())
$$;

-- ---------- horário de funcionamento (0 = domingo) ----------
-- Precisa bater com SEMANA em js/horario.js. null = fechado no dia.
create table if not exists public.expediente (
  semana int primary key check (semana between 0 and 6),
  abre time,
  fecha time,
  check ((abre is null) = (fecha is null) and (abre is null or abre < fecha))
);
alter table public.expediente enable row level security;
insert into public.expediente (semana, abre, fecha) values
  (0, '09:00', '12:00'), (1, '09:00', '20:00'), (2, '09:00', '20:00'), (3, '09:00', '20:00'),
  (4, '09:00', '20:00'), (5, '09:00', '20:00'), (6, '09:00', '20:00')
on conflict (semana) do nothing;

-- ---------- quanto tempo cada serviço ocupa a cadeira ----------
-- O nome é o mesmo do data-servico do index.html. Serviço sem linha aqui
-- ocupa 30 minutos. O Tiago ajusta pelo painel, na aba Serviços.
create table if not exists public.duracoes (
  servico text primary key check (length(servico) between 1 and 80),
  minutos int not null check (minutos in (30, 60, 90, 120, 150, 180, 210, 240)),
  atualizado_em timestamptz not null default now()
);
alter table public.duracoes enable row level security;

-- ---------- feriados em que a casa fecha ----------
-- Espelho de FERIADOS_FIXOS e da Sexta-feira Santa em js/horario.js.
-- Mudou lá, mude aqui (o teste em supabase/testes compara os dois).
create or replace function public.pascoa(ano int) returns date
language plpgsql immutable set search_path = public as $$
declare a int; b int; c int; d int; e int; f int; g int; h int; i int; k int; l int; m int;
begin
  a := ano % 19; b := ano / 100; c := ano % 100; d := b / 4; e := b % 4;
  f := (b + 8) / 25; g := (b - f + 1) / 3; h := (19 * a + b - d - g + 15) % 30;
  i := c / 4; k := c % 4; l := (32 + 2 * e + 2 * i - h - k) % 7; m := (a + 11 * h + 22 * l) / 451;
  return make_date(ano, (h + l - 7 * m + 114) / 31, ((h + l - 7 * m + 114) % 31) + 1);
end $$;

create or replace function public.eh_feriado(p_dia date) returns boolean
language sql immutable set search_path = public as $$
  select to_char(p_dia, 'MM-DD') in ('01-01', '04-21', '05-01', '09-07', '09-20', '10-12', '11-02', '11-15', '11-20', '12-25')
      or p_dia = public.pascoa(extract(year from p_dia)::int) - 2
$$;

-- ---------- bloqueios: folga, almoço, cliente que marcou pelo WhatsApp ----------
create table if not exists public.bloqueios (
  id bigint generated always as identity primary key,
  inicio timestamp not null,
  fim timestamp not null,
  motivo text not null default '' check (length(motivo) <= 120),
  criado_em timestamptz not null default now(),
  check (inicio < fim)
);
alter table public.bloqueios enable row level security;

-- ---------- reservas ----------
create table if not exists public.agendamentos (
  id bigint generated always as identity primary key,
  -- código curto que o cliente e o Tiago veem ("Pedido nº 0427")
  codigo int generated always as (id % 10000) stored,
  pedido uuid not null unique,                 -- evita duplicar se o cliente tocar duas vezes
  nome text not null check (length(nome) between 2 and 60),
  -- DDD + número, só dígitos; vazio só quando o Tiago ocupa o horário de quem chegou sem marcar
  telefone text check (telefone ~ '^[0-9]{10,11}$'),
  servico text not null check (length(servico) between 1 and 80),
  inicio timestamp not null,
  fim timestamp not null,
  -- confirmado: horário ocupado (pedido do site já entra assim); cancelado: liberado;
  -- faltou: o cliente não apareceu (libera o horário e fica contado no painel)
  status text not null default 'confirmado' check (status in ('confirmado', 'cancelado', 'faltou')),
  origem text not null default 'site' check (origem in ('site', 'painel')),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  visto_em timestamptz,                        -- quando o Tiago viu a reserva nova no painel
  check (inicio < fim),
  -- o coração da agenda: duas reservas ativas não podem se cruzar no tempo
  constraint sem_conflito exclude using gist (tsrange(inicio, fim) with &&) where (status = 'confirmado')
);
alter table public.agendamentos enable row level security;

-- Atualização de dez/2026 para um banco que já existia (num banco novo, só refaz as mesmas regras):
--   * o pedido do site deixa de esperar confirmação: entra direto como confirmado;
--   * o telefone fica opcional para quem o Tiago marca no balcão;
--   * novo status "faltou" e a coluna visto_em (reserva nova que o Tiago ainda não viu).
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'agendamentos' and column_name = 'visto_em') then
    alter table public.agendamentos add column visto_em timestamptz;
    -- o que já existia conta como visto: só o que chegar daqui em diante aparece como novo
    update public.agendamentos set visto_em = criado_em;
  end if;
end $$;
alter table public.agendamentos alter column telefone drop not null;
alter table public.agendamentos alter column status set default 'confirmado';
alter table public.agendamentos drop constraint if exists agendamentos_status_check;
update public.agendamentos set status = 'confirmado' where status = 'reservado';
alter table public.agendamentos add constraint agendamentos_status_check check (status in ('confirmado', 'cancelado', 'faltou'));
alter table public.agendamentos drop constraint if exists sem_conflito;
alter table public.agendamentos add constraint sem_conflito
  exclude using gist (tsrange(inicio, fim) with &&) where (status = 'confirmado');

create index if not exists agendamentos_inicio on public.agendamentos (inicio);
create index if not exists agendamentos_criado on public.agendamentos (criado_em);

create or replace function public.marcar_atualizado() returns trigger
language plpgsql set search_path = public as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists agendamentos_atualizado on public.agendamentos;
create trigger agendamentos_atualizado before update on public.agendamentos
  for each row execute function public.marcar_atualizado();

-- O painel só pode mudar o status (e marcar como visto, pela função marcar_vistas).
-- Nome, telefone e horário de um pedido do site ficam como o cliente mandou
-- (para remarcar: cancela e marca de novo).
create or replace function public.so_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.nome, new.telefone, new.servico, new.inicio, new.fim, new.pedido, new.origem, new.criado_em)
     is distinct from (old.nome, old.telefone, old.servico, old.inicio, old.fim, old.pedido, old.origem, old.criado_em) then
    raise exception 'Só o status do pedido pode ser alterado.';
  end if;
  return new;
end $$;
drop trigger if exists agendamentos_so_status on public.agendamentos;
create trigger agendamentos_so_status before update on public.agendamentos
  for each row execute function public.so_status();

-- ---------- celulares que recebem aviso de reserva nova ----------
-- Cada celular em que o Tiago toca "Receber avisos neste celular" no painel ganha uma
-- linha aqui (Web Push: o endereço do serviço de notificação do aparelho e as duas
-- chaves públicas com que a mensagem é cifrada). Só a função avisar-tiago lê esta
-- tabela, com a chave secreta do servidor; o painel só grava e apaga a própria linha.
create table if not exists public.avisos_celular (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 30),
  aparelho text not null default '' check (length(aparelho) <= 80),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.avisos_celular enable row level security;

-- Par de chaves VAPID da barbearia (o "crachá" dos avisos no celular). Quem cria é a
-- própria função avisar-tiago, na primeira vez que precisa; a chave privada nunca passa
-- por chat, e-mail ou site de terceiros. Sem política de RLS e sem permissão para anon e
-- authenticated: só a chave secreta do servidor, que a função usa, lê esta tabela.
-- Apagar a linha troca o par e obriga a ligar os avisos de novo no celular.
create table if not exists public.chave_aviso (
  id smallint primary key default 1 check (id = 1),
  publica text not null check (length(publica) = 87),
  privada text not null check (length(privada) = 43),
  criada_em timestamptz not null default now()
);
alter table public.chave_aviso enable row level security;

-- ---------- permissões ----------
-- O Supabase dá acesso às tabelas do schema public para anon e authenticated
-- por padrão; aqui tiramos tudo e devolvemos só o necessário. A RLS é a
-- segunda barreira: mesmo com permissão, só passa quem é admin.
revoke all on public.admins, public.expediente, public.duracoes, public.bloqueios, public.agendamentos, public.avisos_celular, public.chave_aviso from anon, authenticated;
grant select on public.admins, public.expediente to authenticated;
grant select, insert, update, delete on public.duracoes, public.bloqueios to authenticated;
grant select, update (status) on public.agendamentos to authenticated;
grant select, insert, update, delete on public.avisos_celular to authenticated;
-- a função avisar-tiago entra com a chave secreta (papel service_role): lê os celulares,
-- apaga inscrição morta e lê ou cria o par de chaves dos avisos. Projetos novos do
-- Supabase não dão essa permissão sozinhos em tabela nova.
grant select, delete on public.avisos_celular to service_role;
grant select, insert on public.chave_aviso to service_role;

drop policy if exists admin_le on public.admins;
create policy admin_le on public.admins for select to authenticated using (user_id = auth.uid());
drop policy if exists admin_le on public.expediente;
create policy admin_le on public.expediente for select to authenticated using (public.eh_admin());
drop policy if exists admin_tudo on public.duracoes;
create policy admin_tudo on public.duracoes for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists admin_tudo on public.bloqueios;
create policy admin_tudo on public.bloqueios for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists admin_le on public.agendamentos;
create policy admin_le on public.agendamentos for select to authenticated using (public.eh_admin());
drop policy if exists admin_status on public.agendamentos;
create policy admin_status on public.agendamentos for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists admin_proprio on public.avisos_celular;
create policy admin_proprio on public.avisos_celular for all to authenticated
  using (public.eh_admin() and user_id = auth.uid()) with check (public.eh_admin() and user_id = auth.uid());

-- =====================================================================
-- Funções que o site chama
-- =====================================================================

-- O que o site precisa para montar a agenda: intervalos ocupados (sem
-- nomes nem telefones), a duração de cada serviço e o expediente.
create or replace function public.agenda_publica(p_dias int default 14) returns json
language sql stable security definer set search_path = public as $$
  with janela as (
    select public.agora_local()::date as de,
           public.agora_local()::date + least(greatest(p_dias, 1), 30) as ate
  )
  select json_build_object(
    'ocupados', coalesce((
      select json_agg(json_build_object('inicio', o.inicio, 'fim', o.fim) order by o.inicio)
      from (
        select inicio, fim from agendamentos, janela
          where status = 'confirmado' and fim > de and inicio < ate
        union all
        select inicio, fim from bloqueios, janela
          where fim > de and inicio < ate
      ) o), '[]'::json),
    'duracoes', coalesce((select json_object_agg(servico, minutos) from duracoes), '{}'::json),
    'expediente', (select json_object_agg(semana, case when abre is null then null
                     else json_build_array(extract(hour from abre) * 60 + extract(minute from abre),
                                           extract(hour from fecha) * 60 + extract(minute from fecha)) end)
                   from expediente)
  )
$$;

-- Cria a reserva. Regras, na ordem:
--   1. campo-isca preenchido = robô: finge que deu certo e não grava;
--   2. o mesmo pedido (uuid) enviado de novo devolve a mesma reserva;
--   3. nome, telefone e serviço válidos;
--   4. dia entre hoje e 14 dias, horário de 30 em 30 minutos, com 30 min de antecedência;
--   5. dentro do expediente, fora de feriado e de bloqueio;
--   6. no máximo 2 horários futuros por telefone e 20 reservas por hora no site todo;
--   7. a restrição sem_conflito decide quem chegou primeiro.
-- A reserva já nasce confirmada e o Tiago recebe o aviso sozinho (função avisar-tiago).
create or replace function public.reservar(
  p_pedido uuid,
  p_nome text,
  p_telefone text,
  p_servico text,
  p_inicio timestamp,
  p_isca text default ''
) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_servico text := trim(coalesce(p_servico, ''));
  v_agora timestamp := public.agora_local();
  v_minutos int;
  v_fim timestamp;
  v_exp expediente;
  v_reg agendamentos;
begin
  if coalesce(p_isca, '') <> '' then
    return json_build_object('codigo', 0, 'inicio', p_inicio);
  end if;

  if p_pedido is null then raise exception 'Pedido inválido. Recarregue a página.' using errcode = 'P0001'; end if;
  select * into v_reg from agendamentos where pedido = p_pedido;
  if found then
    return json_build_object('codigo', v_reg.codigo, 'inicio', v_reg.inicio, 'fim', v_reg.fim);
  end if;

  if length(v_nome) < 2 or length(v_nome) > 60 then
    raise exception 'Escreva seu nome.' using errcode = 'P0001';
  end if;
  if v_tel ~ '^55[0-9]{10,11}$' then v_tel := substr(v_tel, 3); end if;
  if v_tel !~ '^[1-9][0-9][0-9]{8,9}$' then
    raise exception 'Confira o WhatsApp, com DDD. Por exemplo: (51) 99999-9999.' using errcode = 'P0001';
  end if;
  if length(v_servico) < 1 or length(v_servico) > 80 then
    raise exception 'Escolha o serviço.' using errcode = 'P0001';
  end if;

  if p_inicio is null or extract(second from p_inicio) <> 0 or extract(minute from p_inicio)::int % 30 <> 0 then
    raise exception 'Escolha um horário da lista.' using errcode = 'P0001';
  end if;
  if p_inicio < v_agora + interval '30 minutes' then
    raise exception 'Esse horário já passou. Escolha outro.' using errcode = 'P0001';
  end if;
  if p_inicio::date > v_agora::date + 14 then
    raise exception 'Dá para marcar até 14 dias à frente.' using errcode = 'P0001';
  end if;

  v_minutos := coalesce((select minutos from duracoes where servico = v_servico), 30);
  v_fim := p_inicio + make_interval(mins => v_minutos);

  select * into v_exp from expediente where semana = extract(dow from p_inicio)::int;
  if v_exp.abre is null or public.eh_feriado(p_inicio::date)
     or p_inicio::time < v_exp.abre or v_fim > p_inicio::date + v_exp.fecha then
    raise exception 'A casa não atende nesse horário. Escolha outro.' using errcode = 'P0001';
  end if;
  if exists (select 1 from bloqueios where tsrange(inicio, fim) && tsrange(p_inicio, v_fim)) then
    raise exception 'Esse horário não está livre. Escolha outro.' using errcode = 'P0001';
  end if;

  if (select count(*) from agendamentos
      where telefone = v_tel and status = 'confirmado' and origem = 'site' and inicio > v_agora) >= 2 then
    raise exception 'Você já tem dois horários marcados. Para marcar mais, fale com a barbearia no WhatsApp.' using errcode = 'P0001';
  end if;
  if (select count(*) from agendamentos where origem = 'site' and criado_em > now() - interval '1 hour') >= 20 then
    raise exception 'Muitos pedidos agora. Agende pelo WhatsApp, por favor.' using errcode = 'P0001';
  end if;

  begin
    -- entra confirmado: o horário é do cliente a partir daqui, sem ninguém precisar confirmar
    insert into agendamentos (pedido, nome, telefone, servico, inicio, fim, status)
    values (p_pedido, v_nome, v_tel, v_servico, p_inicio, v_fim, 'confirmado')
    returning * into v_reg;
  exception
    when exclusion_violation then
      raise exception 'Alguém acabou de marcar esse horário. Escolha outro.' using errcode = 'P0001';
    when unique_violation then
      select * into v_reg from agendamentos where pedido = p_pedido;
  end;

  return json_build_object('codigo', v_reg.codigo, 'inicio', v_reg.inicio, 'fim', v_reg.fim);
end $$;

-- =====================================================================
-- Funções que só o painel chama (o banco confere se quem chamou é admin)
-- =====================================================================

-- O Tiago ocupa um horário para quem ligou, mandou mensagem ou chegou na porta.
-- Feito para ser rápido no balcão: só o horário é obrigatório.
--   * nome vazio vira "Cliente da casa"; telefone vazio fica sem telefone;
--   * serviço vazio vira "Atendimento"; p_minutos (opcional) manda no tempo, senão
--     vale o tempo do serviço (aba Tempos) ou 30 minutos.
-- Ele manda na própria agenda: pode marcar fora da janela de 14 dias, em horário que
-- já passou (o cliente que acabou de sentar) e por cima de um bloqueio. Só não pode
-- cruzar com outra reserva ativa. O horário some do site na mesma hora.
drop function if exists public.marcar_pelo_painel(text, text, text, timestamp);
create or replace function public.marcar_pelo_painel(
  p_nome text,
  p_telefone text,
  p_servico text,
  p_inicio timestamp,
  p_minutos int default null
) returns json
language plpgsql volatile security definer set search_path = public as $$
declare
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_tel text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
  v_servico text := trim(coalesce(p_servico, ''));
  v_minutos int;
  v_reg agendamentos;
begin
  if not public.eh_admin() then raise exception 'Só a barbearia pode marcar pelo painel.' using errcode = '42501'; end if;
  if v_nome = '' then v_nome := 'Cliente da casa'; end if;
  if length(v_nome) < 2 or length(v_nome) > 60 then raise exception 'Escreva o nome do cliente, ou deixe em branco.' using errcode = 'P0001'; end if;
  if v_tel ~ '^55[0-9]{10,11}$' then v_tel := substr(v_tel, 3); end if;
  if v_tel = '' then v_tel := null;
  elsif v_tel !~ '^[1-9][0-9][0-9]{8,9}$' then raise exception 'Confira o WhatsApp do cliente, com DDD, ou deixe em branco.' using errcode = 'P0001';
  end if;
  if v_servico = '' then v_servico := 'Atendimento'; end if;
  if length(v_servico) > 80 then raise exception 'Escolha o serviço.' using errcode = 'P0001'; end if;
  if p_inicio is null or extract(second from p_inicio) <> 0 or extract(minute from p_inicio)::int % 30 <> 0 then
    raise exception 'Escolha um horário de 30 em 30 minutos.' using errcode = 'P0001';
  end if;
  if p_minutos is not null and (p_minutos < 30 or p_minutos > 240 or p_minutos % 30 <> 0) then
    raise exception 'O tempo vai de 30 minutos a 4 horas, de meia em meia hora.' using errcode = 'P0001';
  end if;
  v_minutos := coalesce(p_minutos, (select minutos from duracoes where servico = v_servico), 30);
  begin
    insert into agendamentos (pedido, nome, telefone, servico, inicio, fim, status, origem, visto_em)
    values (gen_random_uuid(), v_nome, v_tel, v_servico, p_inicio, p_inicio + make_interval(mins => v_minutos),
            'confirmado', 'painel', now())
    returning * into v_reg;
  exception when exclusion_violation then
    raise exception 'Já tem cliente nesse horário.' using errcode = 'P0001';
  end;
  return json_build_object('id', v_reg.id, 'codigo', v_reg.codigo, 'inicio', v_reg.inicio, 'fim', v_reg.fim);
end $$;

-- "Ok, vi": tira o selo de novo de todas as reservas que o Tiago já viu no painel.
-- A hora vem do servidor, não do relógio do celular.
create or replace function public.marcar_vistas() returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_qtd int;
begin
  if not public.eh_admin() then raise exception 'Só a barbearia pode fazer isso.' using errcode = '42501'; end if;
  update agendamentos set visto_em = now() where visto_em is null;
  get diagnostics v_qtd = row_count;
  return v_qtd;
end $$;

-- Os dados dos clientes não ficam para sempre (veja privacidade.html#agenda):
-- reservas somem 6 meses depois do horário; bloqueios, 1 mês depois do fim.
-- O painel chama esta função toda vez que o Tiago entra.
create or replace function public.limpar_antigos() returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_apagados int;
begin
  if not public.eh_admin() then raise exception 'Só a barbearia pode fazer isso.' using errcode = '42501'; end if;
  delete from agendamentos where fim < public.agora_local() - interval '6 months';
  get diagnostics v_apagados = row_count;
  delete from bloqueios where fim < public.agora_local() - interval '1 month';
  return v_apagados;
end $$;

-- Funções: ninguém executa por padrão; liberamos só o que cada um usa.
revoke all on function public.agora_local(), public.eh_admin(), public.pascoa(int), public.eh_feriado(date),
  public.marcar_atualizado(), public.so_status(), public.agenda_publica(int),
  public.reservar(uuid, text, text, text, timestamp, text),
  public.marcar_pelo_painel(text, text, text, timestamp, int), public.marcar_vistas(), public.limpar_antigos()
  from public, anon, authenticated;
grant execute on function public.agenda_publica(int), public.reservar(uuid, text, text, text, timestamp, text) to anon, authenticated;
grant execute on function public.eh_admin(), public.marcar_pelo_painel(text, text, text, timestamp, int),
  public.marcar_vistas(), public.limpar_antigos() to authenticated;
