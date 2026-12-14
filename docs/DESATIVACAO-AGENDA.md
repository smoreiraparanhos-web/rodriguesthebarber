# Desativação da agenda antiga

Este documento é sobre a agenda **antiga**, removida em 1/12/2026. A agenda nova (dezembro de 2026)
usa um projeto Supabase **novo** e está em `AGENDA.md`; nada aqui se aplica a ela.
Este documento registra o que a agenda antiga usava, o que já foi desligado e o que ainda falta.
Ele não vai para o site público (veja `_config.yml`).

## Situação em 1º de dezembro de 2026

| Recurso | Situação | Quem confirmou |
|---|---|---|
| Código da agenda, do painel e do Supabase no site | Removido (PR #17) | Testes no site publicado |
| `/painel/` no site publicado | 404 | Testes no site publicado |
| Branches antigas com o painel (`claude/compassionate-thompson-r4t0rd`, `claude/sleepy-euler-2m4lfg`) | **Apagar** (já incorporadas à `main`, nada se perde) | — |
| Projeto Supabase | **Pausado** | Proprietário |
| Funções públicas do banco para visitantes (`anon`) | Bloqueadas | Proprietário (consulta com três `false`) |
| Login com Google no Supabase | Desligado | Proprietário (erro "provider is not enabled") |
| Funções do banco para usuários logados (`authenticated`) | Não confirmado; sem efeito com o projeto pausado | — |
| Pedidos guardados (tabelas `agendamentos` e `historico`) | **Ainda guardados** no projeto pausado | — |
| Cliente OAuth no Google Cloud | Não encontrado na conta do proprietário; pode estar na conta do Tiago | Proprietário |
| Agenda em `rodrigues-painel-tiago.adeptcharm4.chatgpt.site` | **Desconhecido** | — |

O histórico do Git ainda guarda os arquivos antigos (`painel/`, `supabase/schema.sql`, `js/config.js`).
Isso não é um vazamento: a chave que aparece lá é a pública do Supabase, feita para ficar no navegador,
e não tem efeito com o projeto pausado.

## O que a agenda antiga usava

**Supabase** (projeto `ximxfdicxakxgmlswqly`):

- tabelas `admins`, `config`, `servicos`, `horario`, `dias_fechados`, `bloqueios`,
  `agendamentos` (nome, telefone, serviço, dia, hora e observação dos clientes) e `historico`;
- funções públicas `servicos_publicos`, `disponibilidade` e `solicitar_agendamento`;
- funções internas `eh_admin`, `meu_papel` e `marcar_atualizado`;
- login do painel pelo Supabase Auth, com o provedor Google.

**Google Cloud:** um cliente OAuth usado só pelo login do painel.

**Agenda anterior ao Supabase:** sistema separado em `rodrigues-painel-tiago.adeptcharm4.chatgpt.site`,
com as rotas `/api/public/services`, `/availability` e `/appointments`. Guardava nome e telefone de quem pedia horário.

## O que falta (decisão do proprietário)

### 0. Branches antigas no GitHub

No repositório, abra **Code > Branches**, encontre `claude/compassionate-thompson-r4t0rd` e
`claude/sleepy-euler-2m4lfg` e clique no ícone de lixeira de cada uma. As duas já estão
incorporadas à `main`, então nenhum trabalho se perde. Elas não estão publicadas no site.

### 1. Pedidos guardados no Supabase

Decida com o Tiago se os pedidos antigos ainda servem para alguma coisa.
Pela LGPD, dados sem finalidade devem ser eliminados.

1. Religue o projeto só para isso: **Project Settings > General > Restore project**.
2. Se quiser uma cópia: **Table Editor > agendamentos > Export to CSV**.
   Guarde o arquivo com acesso restrito (ele tem nomes e telefones).
3. Apague no **SQL Editor**:

   ```sql
   delete from public.agendamentos;
   delete from public.historico;
   ```

4. Exclua o projeto: **Project Settings > General > Delete project**. Essa ação é definitiva.

### 2. Google Cloud

Na conta Google usada para criar o painel (talvez a do Tiago), abra
**console.cloud.google.com > APIs e serviços > Credenciais** e apague o ID do cliente OAuth do painel.
Se o projeto do Google Cloud foi criado só para isso, pode ser excluído inteiro.
Sem esse cliente o login não funciona de qualquer forma, porque ele já está desligado no Supabase.

### 3. Agenda em chatgpt.site

Descubra quem criou esse sistema e peça para desligá-lo e para apagar ou entregar os pedidos guardados.

## Custos

- **Supabase:** no plano gratuito, um projeto pausado não gera cobrança. No plano pago (Pro), confira
  em **Organization > Billing**: projetos pagos podem cobrar enquanto existirem.
- **Google Cloud:** um cliente OAuth não é cobrado. Só há cobrança se o projeto tiver uma conta de faturamento
  ligada a algum serviço pago: confira em **Faturamento**.
- **chatgpt.site:** desconhecido.

## Pedidos de exclusão de clientes

A página de privacidade oferece apagar os dados enviados pelo formulário antigo.
Enquanto os pedidos existirem, apague o registro pedido no banco e no CSV exportado, se houver.
Quando o projeto for excluído e não houver cópia, a frase da página de privacidade pode sair.
