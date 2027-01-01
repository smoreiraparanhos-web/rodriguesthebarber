# Agenda online e painel do Tiago

## Como funciona hoje (desde 18/12/2026): pedido pelo WhatsApp + histórico no painel

O site **não guarda a vaga**. O cliente escolhe serviço, dia e horário em `/agendar` e o WhatsApp
abre com a mensagem pronta para o Tiago, que confirma na conversa. Motivo: quem chega na barbearia
ou liga não aparece no banco, então o site podia guardar um horário com a cadeira ocupada.

No mesmo toque, o site anota no banco o serviço, o dia e o horário pedidos (sem nome nem telefone).
O Tiago vê essa lista no painel, aba **Pedidos**. É só histórico: nada ali ocupa horário nem
precisa de confirmação.

- Chave: `reservar: false` em `js/config.js`. `true` volta ao modo antigo (abaixo), em que o site
  reserva sozinho.
- **Histórico de pedidos:** precisa do `supabase/pedidos-site.sql` aplicado uma vez. No Supabase,
  **SQL Editor > New query**, cole o arquivo inteiro e clique em **Run**. Pode rodar de novo sem
  perder nada. Até isso ser feito, o site funciona normalmente e a aba Pedidos só avisa que falta.

O resto deste documento descreve o modo `reservar: true`, que continua pronto e testado.

## Modo antigo: reserva pelo site

O cliente escolhe serviço, dia e horário no site, deixa nome e WhatsApp e o horário fica marcado na
hora, sem confirmação e sem precisar mandar mensagem. O Tiago recebe um aviso no celular (notificação
do próprio painel; WhatsApp ou e-mail são opcionais) e vê tudo no painel, em `/painel/`.

Cliente que liga, manda mensagem ou chega na barbearia: no painel, um toque em **Cliente chegou**
(no cartão "Agora") ou em **Ocupar 30 min** num horário livre, e o horário some do site na hora.
Nome e telefone são opcionais.

Enquanto `js/config.js` estiver vazio, nada disso liga: o site funciona como antes, só pelo WhatsApp.
Se o banco sair do ar, o site também volta sozinho para o WhatsApp. Isso é de propósito: a agenda
online nunca pode ser o motivo de um cliente não conseguir marcar.

## Como funciona

```
Cliente no site ──(1) agenda_publica──▶ Supabase: só os horários ocupados, sem nomes
                └─(2) reservar────────▶ Supabase: confere tudo e grava a reserva
                                            │
                                            └─(3) webhook ──▶ função avisar-tiago ──▶ notificação no celular do Tiago
                                                                                   (e WhatsApp ou e-mail, se ligados)
Tiago no painel ──(4) login + consultas──▶ Supabase: só entra quem está na tabela admins
```

| Arquivo | O que faz |
| --- | --- |
| `supabase/agenda.sql` | Tabelas, permissões e funções do banco. Pode rodar de novo sem perder nada. |
| `js/config.js` | Endereço do projeto e chave pública. Vazio = só WhatsApp. |
| `js/reserva.js` | Os dois pedidos que o site faz ao banco. |
| `js/agenda.js` | A tela de agendamento, nos dois modos. |
| `agendar.html`, `js/agendar.js`, `css/agendar.css` | A página só de agendamento (`/agendar`), o link do QR code. |
| `js/cena-agenda.js`, `js/barbearia-3d.js` | A barbearia em 3D do agendamento, a mesma do cartão de fidelidade. Enfeite: a agenda não depende dela. Código legível em `tools/barbearia-3d/`. |
| `painel/` | Painel do Tiago: reservas novas, o "Agora" com ocupar em um toque, a semana, o dia com horários livres, "Não veio", folgas e tempo de cada serviço. `sw.js` e `manifest.webmanifest` fazem o aviso no celular e a instalação na tela de início. |
| `js/calendario.js` | O arquivo "Salvar no calendário do celular" do comprovante do cliente. |
| `.github/workflows/manter-agenda.yml` | Consulta diária que impede o Supabase grátis de pausar. |
| `supabase/functions/avisar-tiago/` | Aviso de reserva nova, desmarcada ou remarcada pelo cliente. |
| `testes/` | Testes do banco, site, página de agendamento, painel, service worker e aviso. |

## Página só de agendamento: rodriguesthebarber.com.br/agendar

É o link para pôr no QR code da placa, na mensagem automática do WhatsApp, no perfil do Google e na
bio do Instagram. Abre direto na escolha de serviço, dia e horário, com os botões maiores que os da
página inicial, para quem marca pelo celular sem óculos.

Hoje (sem `js/config.js`) ela termina no WhatsApp: a mensagem sai pronta com serviço, valor, dia e
horário, e o Tiago confirma na conversa. Quando a agenda for ligada, a mesma página passa a reservar
de verdade, com nome e WhatsApp, sem mudar nada nela.

**Ela não repete nada.** A página busca o `index.html` e reaproveita de lá a agenda e a tabela de
preços. Mudou um preço ou um serviço no `index.html`, a página de agendamento já mostra o novo. Se o
`index.html` não chegar, fica o botão grande "Agendar pelo WhatsApp", que funciona até sem JavaScript.
Os testes conferem que o horário e o endereço escritos nela batem com os do `index.html`.

## Por que foi feito assim

**O banco decide, não o navegador.** Qualquer pessoa pode abrir o console do navegador e chamar o
Supabase direto, com a chave pública. Por isso o site não escreve nas tabelas: ele só chama duas
funções (`agenda_publica` e `reservar`), que rodam dentro do banco e conferem tudo de novo: horário de
funcionamento, feriado, bloqueio, antecedência, limite por telefone. As tabelas em si ficam fechadas
para visitantes.

**Dois clientes no mesmo horário é impossível, não só improvável.** A tabela `agendamentos` tem uma
restrição (`exclude using gist`) que proíbe duas reservas ativas se cruzarem no tempo. Se duas pessoas
tocarem em "Reservar" no mesmo segundo, o próprio Postgres deixa uma passar e recusa a outra, que vê
"Alguém acabou de marcar esse horário".

**RLS (Row Level Security) para o painel.** O painel lê as tabelas direto, mas cada tabela tem uma
regra: só passa quem está em `admins`. Uma conta qualquer que conseguisse entrar veria a agenda vazia.

**Sem biblioteca do Supabase.** O site e o painel falam com o Supabase com `fetch`, em poucos pedidos
HTTP. Assim a CSP continua só com scripts do próprio site, e não há código de terceiros para atualizar.

**A CSP libera só o endereço exato do projeto** (`https://bxajdvsbfnysuqbhroso.supabase.co`), em
`index.html`, `agendar.html`, `painel/index.html` e `_headers`. Se um dia trocar de projeto, troque
nesses quatro lugares e em `js/config.js`; o teste `testes/config.test.js` falha se algum ficar para trás.

**Pedido repetido não duplica.** Cada tentativa de reserva leva um código único (`pedido`). Se a
internet cair depois que o banco gravou e o cliente tocar de novo, o banco devolve a mesma reserva.

## Como ligar (passos que precisam da conta do Samuel)

Nada abaixo foi feito por mim: são contas e termos que só o dono pode aceitar.

### 1. Projeto novo no Supabase

Use um projeto novo, não o antigo (`ximxfdicxakxgmlswqly`), que está pausado e ainda guarda os pedidos
da agenda anterior (veja `DESATIVACAO-AGENDA.md`).

1. Em supabase.com, **New project**. Região: **South America (São Paulo)**. Guarde a senha do banco.
2. **SQL Editor > New query**: cole todo o `supabase/agenda.sql` e clique em **Run**.
3. **Authentication > Sign In / Providers**: deixe **Email** ligado e **desligue "Allow new users to sign up"**.
   Ninguém precisa criar conta: só o Tiago entra, e a conta dele você cria no passo 4.
4. **Authentication > Users > Add user > Create new user**: e-mail do Tiago e uma senha forte,
   com **Auto Confirm User** marcado. Copie o **UID** que aparece na lista.
5. No SQL Editor, rode (trocando o UID):
   ```sql
   insert into public.admins (user_id, nome) values ('COLE-O-UID-AQUI', 'Tiago');
   ```
6. **Project Settings > API Keys**: copie a **Project URL** e a chave **publishable** (ou `anon`).
   Cole em `js/config.js`. Nunca use a chave **secret** ou `service_role`: ela passa por cima de todas
   as regras e não pode ir para o site.

Depois de publicar, teste: marque um horário pelo site, entre no painel com a conta do Tiago, veja a
reserva em "Reservas novas", toque em "Ok, vi" e cancele.

**Atualizar um banco que já está no ar:** rode o `supabase/agenda.sql` inteiro de novo no SQL Editor.
Ele não apaga reservas. Na versão de dezembro de 2026 ele: passa as reservas "reservado" para
"confirmado" (não existe mais confirmar), deixa o telefone opcional (cliente da casa), cria o status
"faltou" e a coluna `visto_em` (o "Ok, vi" do painel), cria a tabela `avisos_celular` e troca a função
`marcar_pelo_painel` (agora com tempo na cadeira) e cria `marcar_vistas`.

### 2. Aviso no celular do Tiago (grátis, o recomendado)

Usa a notificação do próprio navegador (Web Push), sem WhatsApp, sem número e sem custo. Chega mesmo
com o painel fechado. No iPhone (iOS 16.4 ou mais novo), o painel precisa estar na Tela de Início.

1. Publique a função `avisar-tiago` (`supabase functions deploy avisar-tiago --no-verify-jwt`).
   Ela mesma cria o par de chaves VAPID na primeira vez e guarda na tabela `chave_aviso`, que só o
   servidor lê. A chave privada nunca passa por chat, e-mail ou site de terceiros.
2. Abra o endereço da função no navegador (`https://SEU-PROJETO.supabase.co/functions/v1/avisar-tiago`).
   Ele mostra só a chave **pública**, que vai em `js/config.js`, em `AVISOS.vapidPublica`.
   (Quem preferir pode pôr `VAPID_PUBLICA` e `VAPID_PRIVADA` nos segredos da função: eles valem antes da tabela.)
3. Configure o webhook como no item 3 do aviso por e-mail, logo abaixo (se ainda não existir).
4. No celular do Tiago, abra o painel (no iPhone, pela Tela de Início), toque em **Receber aviso
   neste celular** e permita as notificações. Cada celular liga o seu.

Se um celular for trocado ou desligar os avisos, a função apaga sozinha a inscrição que não existe mais.

### 2b. Aviso por e-mail

1. Crie conta no Resend (resend.com), verifique o domínio do site e gere uma API key.
2. Instale o Supabase CLI no computador e rode, na pasta do repositório:
   ```
   supabase login
   supabase link --project-ref SEU-PROJETO
   supabase secrets set AVISO_SEGREDO=UMA-SENHA-LONGA-E-ALEATORIA \
     RESEND_API_KEY=... AVISO_EMAIL_DE=agenda@seudominio.com.br AVISO_EMAIL_PARA=email-do-tiago \
     PAINEL_URL=https://seudominio.com.br/painel/
   supabase functions deploy avisar-tiago --no-verify-jwt
   ```
   `--no-verify-jwt` porque quem chama a função é o próprio banco, que se identifica pelo
   cabeçalho `x-aviso-segredo`, conferido dentro da função.
3. **Database > Webhooks > Create a new hook**: tabela `agendamentos`, evento **Insert**, tipo
   **Supabase Edge Functions**, função `avisar-tiago`, método POST. Em **HTTP Headers**, adicione
   `x-aviso-segredo` com o mesmo valor de `AVISO_SEGREDO`.
4. Um segundo gatilho, `avisar-tiago-mudou`, chama a mesma função quando o **próprio cliente**
   desmarca ou remarca pelo site (`AFTER UPDATE OF status, inicio`, só nesses casos). Ele é criado
   copiando o primeiro (mesmo endereço e segredo), com o bloco `do $$ ... $$` que está no fim de
   `supabase/agenda.sql`. Cancelar ou marcar "Não veio" pelo painel não gera aviso.

### 3. Aviso no WhatsApp do Tiago (oficial, da Meta)

Precisa de um número que **ainda não esteja no WhatsApp** (um chip novo serve) e de uma conta
empresarial na Meta no nome da barbearia. Custa centavos por aviso (cobrado pela Meta, em dólar).

1. Em business.facebook.com, crie o portfólio empresarial da barbearia.
2. Em developers.facebook.com, crie um app do tipo **Business** e adicione o produto **WhatsApp**.
3. Cadastre e verifique o número novo. Anote o **Phone number ID**.
4. Em **WhatsApp Manager > Modelos de mensagem**, crie o modelo:
   - nome `nova_reserva`, categoria **Utilidade**, idioma **Português (BR)**;
   - corpo: `Nova reserva pelo site: {{1}}, {{2}}, {{3}} às {{4}}. WhatsApp do cliente: {{5}}. Pedido nº {{6}}.`
   - exemplos: `João Pedro`, `Corte do jaca`, `terça, 15/12`, `14h30`, `(51) 97777-1234`, `427`.
5. Crie um **usuário do sistema** com acesso ao app e gere um **token permanente** com a permissão
   `whatsapp_business_messaging`. Cadastre a forma de pagamento.
6. Guarde os segredos e publique de novo:
   ```
   supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_ID=... TIAGO_WHATSAPP=5551994659011 \
     WHATSAPP_TEMPLATE=nova_reserva WHATSAPP_API_VERSAO=v24.0
   supabase functions deploy avisar-tiago --no-verify-jwt
   ```
   Confira em developers.facebook.com qual é a versão atual da Graph API e ajuste
   `WHATSAPP_API_VERSAO` se precisar.

Com os dois configurados, vai o WhatsApp; se ele falhar, vai o e-mail. Os registros ficam em
**Edge Functions > avisar-tiago > Logs**.

## Custos

- Supabase grátis: 2 projetos, 500 MB. Projeto grátis **pausa depois de 7 dias sem uso**. A rotina
  `manter-agenda.yml` faz uma consulta por dia para isso não acontecer, e se ela falhar o GitHub manda
  e-mail ao dono do repositório. Atenção: o GitHub desliga rotinas agendadas de repositório público
  depois de 60 dias sem nenhum commit; se chegar o e-mail avisando, é só religar na aba Actions.
  Se mesmo assim pausar, o site volta sozinho para o WhatsApp até alguém reativar no Supabase.
  Para não depender disso, o plano Pro custa US$ 25 por mês.
- Resend: tem plano grátis para poucos e-mails por dia.
- WhatsApp da Meta: cobrança por mensagem de utilidade, centavos de dólar cada.

## Manutenção

- **Horário de funcionamento:** muda em dois lugares, `js/horario.js` (o que o site mostra) e a tabela
  `expediente` no banco (o que o banco aceita).
- **Feriados:** também em dois lugares, `js/horario.js` e a função `eh_feriado` em `agenda.sql`.
  O teste "feriados do banco batem com os de js/horario.js" avisa se ficarem diferentes.
- **Serviços e preços:** continuam só no `index.html`. O tempo de cada um o Tiago ajusta no painel,
  aba **Tempos** (o padrão é 30 minutos). O tempo fica ligado ao nome: se o nome de um serviço mudar na
  tabela, o nome novo volta para 30 minutos e o painel marca a aba com um ponto vermelho, listando o
  nome antigo para apagar.
- **Feriados fora da lista** (Carnaval, vésperas de Natal e Ano-Novo, feriado da cidade): o Tiago
  bloqueia na aba **Folgas**, que também mostra os próximos feriados em que o site já fecha sozinho.
- **Dados dos clientes:** reservas são apagadas 6 meses depois do horário, toda vez que o Tiago entra
  no painel (`limpar_antigos`). Foi isso que a página de privacidade prometeu.

## Testes

```
cd testes
npm install
npm test
```

Rodam no próprio Node, sem internet e sem conta: o banco num Postgres embutido (PGlite), o site e o
painel num navegador simulado (jsdom), e o aviso com a Meta e o Resend imitados. Não substituem
testar no celular de verdade depois de ligar.
