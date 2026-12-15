-- Ajustes de segurança pedidos pela revisão do próprio Supabase (Advisors > Security), 15/12/2026.
-- Para o banco que já está no ar. Quem instala do zero com o agenda.sql já recebe os dois primeiros.
-- Rodar uma vez no SQL Editor do Supabase. Pode rodar de novo sem problema.

-- 1. Funções de feriado com caminho fixo: ninguém consegue trocar o que "public.pascoa" quer dizer
--    durante a execução (aviso "Function Search Path Mutable").
alter function public.pascoa(int) set search_path = public;
alter function public.eh_feriado(date) set search_path = public;

-- 2. rls_auto_enable é uma função do próprio Supabase que liga a proteção (RLS) em toda tabela nova.
--    Ela roda sozinha, como gatilho do banco; ninguém precisa chamá-la pelo site. Visitante e usuário
--    logado perdem a permissão de chamá-la (aviso "Public Can Execute SECURITY DEFINER Function").
--    O gatilho continua funcionando igual.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

-- Os outros avisos da mesma revisão são de propósito:
--  - agenda_publica e reservar: o site chama sem login para mostrar horários e reservar;
--  - eh_admin, marcar_pelo_painel e limpar_antigos: só o painel do Tiago, logado, usa;
--  - "Leaked Password Protection": recurso dos planos pagos do Supabase.
