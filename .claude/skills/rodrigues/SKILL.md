---
name: rodrigues
description: Regras, fluxo de trabalho e mapa do site da barbearia Rodrigues TheBarber. Use em qualquer pedido sobre este repositório (visual, textos, fotos, vídeos, agendamento, painel, domínio) antes de abrir arquivos ou mudar algo.
---

# Rodrigues TheBarber: como trabalhar neste site

Barbearia em Eldorado do Sul (RS). Barbeiro: Tiago. Site: rodriguesthebarber.com.br.
Quem pede as mudanças é o Samuel, que está aprendendo: responda em português do Brasil,
direto, e explique o porquê das decisões técnicas.

## Fluxo de cada rodada

1. `git fetch -q origin main && git checkout -q -B claude/compassionate-thompson-r4t0rd origin/main`
   (ou o branch de trabalho da sessão).
2. Mudou visual? Tire screenshot antes e depois (Playwright, desktop 1440 e celular 390) e mostre.
3. Testes: `cd testes && node --test`. Todos precisam passar.
4. Mudou cabeçalho ou rodapé? Rode `node tools/paginas.mjs` (sincroniza as outras páginas).
5. Mudou CSS ou JS? Suba o `?v=N` de quem importa o arquivo, inclusive nos testes
   (versões diferentes do mesmo módulo criam duas instâncias e quebram os testes).
6. Commit em português, um assunto por commit. Push no branch, PR pelo `gh api` REST.
7. **Quem junta o PR é o Samuel.** Nunca faça merge.
8. O check "Workers Builds" (prévia do Cloudflare) falha em todo PR, inclusive na main.
   Não é do PR: o site oficial publica normal depois do merge. Deixe um comentário curto dizendo isso.
9. Depois do merge, o site atualiza em ~10 min. Peça para conferir em aba anônima.

## Regras de conteúdo (vieram de erros reais)

- **Nada inventado:** preço, serviço, resultado, avaliação, número de clientes. Tudo vem do Tiago.
- **Sem duplo sentido.** Nada de "senta/sentar na cadeira", "pega no pesado" e parecidos.
  Leia cada frase pensando em como um homem adulto com malícia leria.
- Nome do Tiago no texto da página inicial só dentro das avaliações reais.
- Nada de conteúdo de terceiros com direito autoral (vídeos de séries, TikTok com marca d'água).
- Repo é público: nunca coloque chave secreta, e-mail, CPF ou telefone pessoal além do WhatsApp da barbearia.
  A chave publicável do Supabase em `js/config.js` pode ficar.

## Estilo visual (não mudar sem mostrar antes)

- Preto, dourado e vermelho; listras de poste de barbeiro; texturas.
- Títulos em Alfa Slab One, texto em Roboto Slab, frases irônicas `.ironia` em Kaushan Script com bigode.
- Exceção: `agendar.html` segue o visual do cartão de fidelidade (Rye, Yesteryear, creme no que está escolhido e a barbearia em 3D), a pedido do Samuel em 01/01/2027.
- Ironia em pontos certos, não em toda frase. Tom para homens adultos.
- Sem texto sobre foto, sem espaços vazios grandes, sem caixas quadradas com cara de convite,
  sem botão "reservar" repetido em todo lugar. Desktop e celular com o mesmo conteúdo.
- Ajustes pequenos. Grandes mudanças só com proposta e screenshot aprovados.

## Agendamento (decidido com o Samuel)

- O site **não reserva horário**. O cliente escolhe serviço, dia e hora em `agendar.html`
  e o WhatsApp abre com a mensagem pronta. O Tiago confirma na conversa.
  Motivo: quem chega na porta ou liga não está no banco, então reservar pelo site daria choque de horário.
- `js/config.js`: `SUPABASE.reservar: false`. Com isso, cada toque no botão grava só
  serviço, dia e hora (sem nome nem telefone) em `pedidos_site`, via `registrar_pedido`
  (`supabase/pedidos-site.sql`, já aplicado no projeto Supabase `bxajdvsbfnysuqbhroso`).
- O toque também **segura o horário** para outros visitantes (`pedir_horario`/`horarios_pedidos`, fim de
  `pedidos-site.sql`), sem trabalho para o Tiago: o mesmo aparelho trocando de horário libera o anterior.
  O Tiago **não** marca nada no painel (pedido dele: zero trabalho no celular).
  Remarcar e Cancelar ficam no cartão do pedido: cancelar solta o horário (`cancelar_pedido`). Freio contra trote:
  20 pedidos por hora e 80 por dia no site todo; passou disso, o site só para de esconder horários.
- Durações no modo WhatsApp (`DURACAO_SITE` em `js/agenda.js`): corte+barba+sobrancelha = 30 min (medido);
  platinado = 2 h e luzes = 1 h (tempos do Tiago); Ritual = 90 min provisório até ele passar o tempo real.
- Preço só na tabela de serviços: não colocar valores em fluxos novos.
- Painel (`painel/`): administração e histórico. Aba "Pedidos" mostra os últimos 30 dias.
  Não tem confirmar/recusar, e não é para criar.
- O projeto Supabase `ximxfdicxakxgmlswqly` é a agenda antiga desativada. Não reativar.

## Mapa

- `index.html`: abertura, trabalhos (antes e depois com comparador), vídeos, jeito da casa (com café),
  avaliações, endereço. `servicos.html`: preços. `agendar.html`: agendamento.
- `js/`: `agenda.js` (fluxo do agendamento), `reserva.js` (Supabase), `videos.js` (botão de som),
  `whatsapp.js`, `horario.js` (feriados e horário de abertura), `galeria.js`.
- Publicação: Cloudflare Workers (`wrangler.jsonc`, exclusões em `.assetsignore`), GitHub Pages como reserva.
- Fotos: `docs/FOTOS.md` e `tools/fotos.py`. Vídeos em `video/` (H.264, faststart, com pôster em `img/`).
- Detalhes do banco: `docs/AGENDA.md`. Segurança: `docs/SEGURANCA.md`.

## Pendências conhecidas

- Logotipo que o Tiago gostou: aguardando o arquivo. Mostrar proposta antes de trocar a marca do cabeçalho.
- Confirmar com o Tiago se abre em 24/12, 31/12 e no feriado municipal.
- Renovar o domínio antes de 11/12/2027.
