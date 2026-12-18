-- =====================================================================
-- Histórico dos pedidos feitos pelo site (dez/2026)
--
-- O site não guarda mais a vaga: o cliente escolhe serviço, dia e horário e o
-- WhatsApp abre com a mensagem pronta; o Tiago confirma na conversa. No mesmo
-- toque, o site anota aqui o que foi pedido, só para o Tiago consultar no painel
-- (aba Pedidos). Nada aqui ocupa horário no site, e não há nome nem telefone:
-- quem pediu aparece na conversa do WhatsApp.
--
-- Como aplicar: Supabase > SQL Editor > New query, cole este arquivo inteiro e
-- clique em Run. Pode rodar de novo sem perder nada. Precisa do agenda.sql já
-- aplicado (usa agora_local e eh_admin de lá).
-- =====================================================================

create table if not exists public.pedidos_site (
  id bigint generated always as identity primary key,
  pedido uuid not null unique,                 -- o mesmo toque repetido não vira dois pedidos
  servico text not null check (length(servico) between 1 and 80),
  inicio timestamp not null,                   -- dia e horário pedidos, hora de Brasília
  criado_em timestamptz not null default now()
);
alter table public.pedidos_site enable row level security;

-- visitante não lê nem escreve na tabela; só o Tiago (admin) lê, pelo painel
revoke all on public.pedidos_site from anon, authenticated;
grant select on public.pedidos_site to authenticated;
drop policy if exists admin_le on public.pedidos_site;
create policy admin_le on public.pedidos_site for select to authenticated using (public.eh_admin());

-- O site só chama esta função. Ela confere o básico e nunca devolve erro para
-- um pedido repetido: o cliente segue para o WhatsApp de qualquer jeito.
create or replace function public.registrar_pedido(p_pedido uuid, p_servico text, p_inicio timestamp) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_servico text := trim(coalesce(p_servico, ''));
begin
  if p_pedido is null or length(v_servico) not between 1 and 80 then
    raise exception 'Pedido incompleto.';
  end if;
  if p_inicio is null or p_inicio < public.agora_local() - interval '1 hour'
     or p_inicio > public.agora_local() + interval '30 days' then
    raise exception 'Dia fora da agenda.';
  end if;
  -- freio contra robô: no máximo 60 pedidos por hora no site todo (os de verdade são poucos)
  if (select count(*) from pedidos_site where criado_em > now() - interval '1 hour') >= 60 then
    return;
  end if;
  insert into pedidos_site (pedido, servico, inicio) values (p_pedido, v_servico, p_inicio)
    on conflict (pedido) do nothing;
  -- o histórico não fica para sempre (veja privacidade.html#agenda)
  delete from pedidos_site where criado_em < now() - interval '6 months';
end $$;

revoke all on function public.registrar_pedido(uuid, text, timestamp) from public, anon, authenticated;
grant execute on function public.registrar_pedido(uuid, text, timestamp) to anon, authenticated;

-- =====================================================================
-- O pedido segura o horário no site (dez/2026)
--
-- Para dois clientes do site não pedirem o mesmo horário: no toque em
-- "Agendar pelo WhatsApp", o horário some para os próximos visitantes. Sem
-- trabalho para o Tiago: se o mesmo aparelho pedir outro horário, o anterior
-- volta sozinho; quando o horário passa, deixa de contar. Quem liga ou chega
-- na porta continua com o Tiago, como sempre. O site só sabe o horário pedido:
-- nada de nome, telefone ou serviço.
-- =====================================================================

alter table public.pedidos_site add column if not exists aparelho uuid;          -- sorteado no navegador, não identifica ninguém
alter table public.pedidos_site add column if not exists minutos int not null default 30;
alter table public.pedidos_site add column if not exists liberado boolean not null default false; -- trocou de ideia
create index if not exists pedidos_site_inicio on public.pedidos_site (inicio);

create or replace function public.pedir_horario(p_aparelho uuid, p_pedido uuid, p_servico text, p_inicio timestamp, p_minutos int default 30)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_servico text := trim(coalesce(p_servico, ''));
  v_minutos int := least(greatest(coalesce(p_minutos, 30), 15), 240);
begin
  if p_aparelho is null or p_pedido is null or length(v_servico) not between 1 and 80 then
    raise exception 'Pedido incompleto.';
  end if;
  if p_inicio is null or p_inicio < public.agora_local() - interval '1 hour'
     or p_inicio > public.agora_local() + interval '30 days' then
    raise exception 'Dia fora da agenda.';
  end if;
  if (select count(*) from pedidos_site where criado_em > now() - interval '1 hour') >= 60 then
    return;
  end if;
  -- o mesmo aparelho mudou de ideia: o horário que ele tinha pedido volta para o site
  update pedidos_site set liberado = true
    where aparelho = p_aparelho and pedido <> p_pedido and not liberado and inicio > public.agora_local();
  insert into pedidos_site (pedido, servico, inicio, aparelho, minutos)
    values (p_pedido, v_servico, p_inicio, p_aparelho, v_minutos)
    on conflict (pedido) do nothing;
  delete from pedidos_site where criado_em < now() - interval '6 months';
end $$;

-- Horários que o site esconde: só início e fim, dos pedidos que ainda vão acontecer.
-- O próprio aparelho continua vendo o horário que pediu.
create or replace function public.horarios_pedidos(p_aparelho uuid default null) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('inicio', inicio, 'fim', inicio + make_interval(mins => minutos)) order by inicio), '[]'::json)
  from pedidos_site
  where not liberado
    and inicio + make_interval(mins => minutos) > public.agora_local()
    and inicio < public.agora_local() + interval '31 days'
    and (p_aparelho is null or aparelho is distinct from p_aparelho)
$$;

revoke all on function public.pedir_horario(uuid, uuid, text, timestamp, int) from public, anon, authenticated;
grant execute on function public.pedir_horario(uuid, uuid, text, timestamp, int) to anon, authenticated;
revoke all on function public.horarios_pedidos(uuid) from public, anon, authenticated;
grant execute on function public.horarios_pedidos(uuid) to anon, authenticated;
