# Desativar a agenda antiga e o painel (tarefas fora do código)

O site não tem mais formulário, painel nem banco de dados. O agendamento é só pelo WhatsApp.
Mas **apagar os arquivos do repositório não desliga os serviços que ficaram no ar**:

- o projeto Supabase continua aceitando pedidos pela função `solicitar_agendamento`,
  porque ela foi liberada para visitantes anônimos (`anon`) e a chave pública dele
  continua no histórico do Git e em cópias antigas do site;
- a agenda antiga (`rodrigues-painel-tiago.adeptcharm4.chatgpt.site`) é um sistema separado
  e continua no ar até quem a mantém desligá-la;
- nos dois lugares podem estar guardados nomes e telefones de clientes reais.

Faça os passos abaixo, nesta ordem. Nenhum deles pode ser feito a partir deste repositório.

## 1. Fechar a porta de entrada do Supabase (5 minutos)

No Supabase, abra **SQL Editor > New query**, cole e rode:

```sql
-- ninguém de fora consegue mais pedir horário, ver horários livres ou ler o catálogo
revoke execute on function public.solicitar_agendamento(uuid, text, text, text, date, text, text, text) from public, anon, authenticated;
revoke execute on function public.disponibilidade(date, text) from public, anon, authenticated;
revoke execute on function public.servicos_publicos() from public, anon, authenticated;
```

Confira: em **Database > Functions**, essas três funções não devem mais aparecer
como executáveis por `anon`.

## 2. Guardar ou apagar os pedidos já recebidos

1. Exporte o que precisar guardar: **Table Editor > agendamentos > Export to CSV**.
   Guarde o arquivo num lugar com acesso restrito (ele tem nomes e telefones).
2. Combine com o Tiago por quanto tempo esses dados ainda são necessários.
   Pela LGPD, dados sem finalidade devem ser eliminados.
3. Quando não forem mais necessários:

```sql
delete from public.agendamentos;
delete from public.historico;
```

## 3. Desligar o projeto

- **Project Settings > General > Pause project** (dá para religar) ou **Delete project** (definitivo).
- Em **Authentication > Providers > Google**, desative o login.
- No Google Cloud, apague o **ID do cliente OAuth** criado para o painel.

## 4. Agenda antiga

Peça a quem mantém `rodrigues-painel-tiago.adeptcharm4.chatgpt.site` para desligá-la e
para apagar ou entregar os pedidos guardados lá.

## 5. Depois

- Se alguém pedir a exclusão de dados enviados pelo formulário antigo (a página de
  privacidade oferece isso), apague o registro no CSV exportado e no banco, se ainda existir.
- O histórico do Git mantém os arquivos antigos (`painel/`, `supabase/schema.sql`,
  `js/config.js`). Isso não é um vazamento: a chave que aparece lá é a pública, feita para
  ficar no navegador. O que importa é o passo 1, que tira o poder dessa chave.
