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
