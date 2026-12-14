# Segurança do site Rodrigues TheBarber

## Como o site funciona

O site é estático: HTML, CSS, JavaScript, fontes e fotos, todos servidos pelo GitHub Pages.
Não há cookies nem ferramentas de rastreamento. Enquanto `js/config.js` estiver vazio, também não há
formulário, login nem banco: o agendamento é feito no WhatsApp, com uma mensagem pronta.
A agenda online (reserva pelo site e painel do Tiago) e o que a protege estão em `AGENDA.md`.

Superfície de ataque que sobra:

1. alguém entrar numa conta (GitHub, e-mail) e trocar o site — o risco principal;
2. alguém colocar código de fora no site — mitigado pela CSP;
3. o site ser aberto dentro de outro (clickjacking) — risco baixo, porque não há ações
   sensíveis na página, mas só se resolve com cabeçalho HTTP (veja abaixo).

O que resta da agenda antiga e como desligar está em `DESATIVACAO-AGENDA.md`.

## O que o código já faz

| Proteção | Onde | Observação |
|---|---|---|
| Content-Security-Policy | `<meta>` no `index.html` e no `privacidade.html` | `default-src 'none'`: só scripts, estilos, fontes e imagens do próprio site; único site externo permitido é o mapa do Google, em iframe. Sem `'unsafe-inline'` em scripts nem estilos. |
| Nenhuma requisição externa ao abrir | fontes em `fonts/`, mapa sob demanda | Testado: ao abrir a página, o navegador só fala com o próprio site. |
| Links externos | todos os `target="_blank"` | `rel="noopener noreferrer"`. |
| Montagem segura de links do WhatsApp | `js/whatsapp.js` | Número validado (12–13 dígitos), mensagem com `encodeURIComponent`, nome do serviço limpo e com limite de tamanho. |
| DOM sem `innerHTML` | `js/` | Todo texto entra por `textContent`/`createElement`. Avaliações e fotos já vêm escritas no HTML. |
| URL do mapa conferida | `js/mapa.js` | Só carrega `https://www.google.com`. |
| Referrer-Policy | `<meta name="referrer">` | `strict-origin-when-cross-origin`. |

## O que uma `<meta>` NÃO substitui

A CSP em `<meta>` vale para scripts, estilos, imagens e iframes, mas o navegador **ignora**
nela `frame-ancestors`, `report-uri` e `sandbox`. E não existe `<meta>` para:

- `Strict-Transport-Security` (o GitHub Pages já envia, com "Enforce HTTPS" ligado);
- `X-Frame-Options` / `frame-ancestors` (impedir o site dentro de outro);
- `Permissions-Policy` (bloquear câmera, microfone, localização);
- `X-Content-Type-Options: nosniff`.

O GitHub Pages **não permite configurar cabeçalhos**. O arquivo `_headers` já está pronto com
todos eles e passa a valer sem mudança se o site for para o **Cloudflare Pages** ou o **Netlify**
(planos gratuitos, publicando direto deste repositório). Recomendação: migrar quando houver um
domínio próprio (ex.: `rodriguesthebarber.com.br`), que também melhora a confiança e o SEO.
Alternativa sem migrar: colocar o domínio próprio atrás do Cloudflare (proxy) e criar os
cabeçalhos em *Rules > Transform Rules > Response headers*.

## Ao mudar o código

- **Script pequeno do `<head>`** (marca a classe `js` e a retira se os módulos não confirmarem
  em 3 s, para o conteúdo nunca ficar escondido): se mudar,
  gere o novo hash e troque o `sha256-...` na CSP do `index.html` **e** do `_headers`:

  ```bash
  printf '%s' "$(sed -n 's|.*<script>\(var h=[^<]*\)</script>.*|\1|p' index.html)" | openssl dgst -sha256 -binary | base64
  ```

- **Serviço novo** (vídeo, outro mapa, chat): acrescente o domínio na diretiva certa da CSP
  (`frame-src`, `img-src`...). Não use `*` nem `'unsafe-inline'`.
- **Estilo inline** (`style="..."` no HTML) é bloqueado pela CSP. Use classes no CSS.
  Mudar variáveis CSS pelo JavaScript (`el.style.setProperty`) continua permitido.

## Lista de tarefas

- [x] Pausar o Supabase, bloquear as funções públicas e desligar o login com Google.
- [ ] Decidir sobre os pedidos guardados, excluir o projeto Supabase e o cliente OAuth do Google,
      e desligar a agenda em chatgpt.site (passo a passo em `DESATIVACAO-AGENDA.md`).
- [ ] Verificação em duas etapas no GitHub e no e-mail ligado a ele.
- [ ] Em Settings > Pages, deixar marcado **Enforce HTTPS**.
- [ ] Dar permissão de escrita no repositório a poucas pessoas.
- [ ] Ao ter domínio próprio: bloqueio de transferência e verificação em duas etapas no registro.
