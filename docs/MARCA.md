# Rodrigues TheBarber: guia da marca

## O problema que este guia resolve

O site misturava estoicismo (coluna, louro, moldura grega), cinema (película 35 mm, cena de terror), frases motivacionais e ironia. Cada parte era bonita, mas o conjunto não tinha direção. A campanha do lobisomem também foi aposentada: era uma campanha, não uma identidade.

## A ideia central: "letra miúda"

**Cabelo é assunto sério.\* \*Quase sempre.**

Toda propaganda esconde a pegadinha na letra miúda. A Rodrigues TheBarber faz o contrário: na letra miúda ficam a honestidade e a piada. A manchete fala sério, o asterisco avisa que vem resposta, e a letra miúda responde com ironia.

Esse recurso serve para tudo: site, posts, stories, cartão de visita, placa da porta e até a resposta no WhatsApp. Ele não se esgota, porque o universo da barbearia não se esgota.

### As regras

1. **A ironia mora na estrutura, não em frases soltas.** Cada seção tem uma manchete séria e, quando cabe, um asterisco. Não se espalham piadas por um modelo de site comum.
2. **Ri-se da situação, nunca do cliente.** O tutorial, o boné, o adiamento, a foto de referência e o "só as pontas" são situações. Quem passou por elas é bem-vindo.
3. **O barbeiro não vira personagem.** A casa fala no "nós", e o profissional aparece como profissional: no retrato da abertura, com legenda sem nome. Foi um pedido dele.
4. **Os fatos não têm asterisco.** Os preços são "a única parte do site sem asterisco". Fotos, avaliações, endereço e horário são sempre reais e objetivos.
5. **Toda piada termina num agendamento.** Cada anúncio tem um botão que abre o WhatsApp com a situação escrita na mensagem.
6. **Nunca uma palavra por cima de outra.** Marcas de caneta podem circular ou riscar uma palavra, mas texto não se sobrepõe a texto.

## Visual

| Elemento | Uso |
|---|---|
| Papel `#f1ebdf` | Fundo principal: impresso, revista, cartaz |
| Papel escuro `#e6dcc8` | Cartões e a tabela de preços |
| Tinta `#161412` | Texto e seções escuras |
| Caneta `#c22f1e` | O asterisco, os círculos e riscos de revisão, os botões de agendar |
| Caneta clara `#ff6b56` | O mesmo vermelho sobre fundo escuro |
| Grafite `#5b544b` / Névoa `#b9b0a2` | Texto secundário sobre papel e sobre tinta |

A paleta vem da direção: **o papel do anúncio, a tinta da impressão e a caneta vermelha do revisor**, que circula o que importa e corrige o que está errado. O violeta do retrato fica só na foto, sem virar cor da marca.

- **Tipos:** Archivo condensado (`font-variation-settings: "wdth" 62`), peso 800, em caixa alta, nas manchetes. Bodoni Moda itálico na letra miúda, a voz que cochicha a verdade. Archivo normal no texto corrido. As fontes já estão no site.
- **Recursos gráficos:**
  - o asterisco vermelho, que também está na marca (o "R" com asterisco);
  - o círculo de caneta, como em "sério." na abertura;
  - a correção, como em ~~Corta de qualquer jeito.~~ *Corta do jeito que combina com você.*;
  - o bloco vermelho deslocado atrás das fotos e dos botões;
  - a legenda de revista ("Fig. 1");
  - a numeração "Nº" nas fotos e nos anúncios.
- **Ilustrações:** são gráficas, em duas ou três cores e feitas de objetos (celular, boné, calendário, régua). Não desenham pessoas, para não caricaturar ninguém.
- **Fotografia:** só fotos reais de cortes, nunca com piada por cima. O humor atrai e a foto prova.

## Linguagem

- Frases curtas e confiantes. A piada vem seca, sem emoji e sem "kkk".
- Exemplos do site:
  - "Assistiu a um tutorial.\* \*Inteiro. Duas vezes. A máquina não assistiu."
  - "Vai marcar semana que vem.\* \*Desde março."
  - "Preço na parede. Esta é a única parte do site sem asterisco."
  - "Não somos nós que estamos dizendo." (acima da nota 5,0 no Google)
  - "Marcar leva menos tempo que adiar."
- Para evitar:
  - frases motivacionais ("seja a sua melhor versão");
  - estoicismo e citações de filósofos;
  - terror;
  - promessas que não podem ser provadas;
  - informações inventadas.

## Para continuar a série

Ideias de novos anúncios no mesmo formato, para posts e stories:

- "Cortou em casa para economizar.\* \*Economizou o corte. Gastou o boné."
- "Disse 'tanto faz'.\* \*Não faz. A gente conversa antes."
- "A barba está 'em fase de crescimento'.\* \*Há um ano."
- "Pediu 'o de sempre' em outra barbearia.\* \*Lá não sabiam qual era."

Cada post leva o mesmo layout: o número do anúncio, uma ilustração de objeto, a manchete condensada, a letra miúda em itálico e o convite para agendar.

## No código

- Visual: `css/style.css`. Os tokens de cor e tipo estão no `:root`.
- Anúncios: seção `#situacoes` do `index.html`. Para criar um novo, copie um `<article class="anuncio">` e troque o `data-caso`.
- A mensagem do WhatsApp com a situação é montada em `js/whatsapp.js`, com a linha `📌 Situação: ...`.
- Fita de letra miúda: o atributo `data-itens` da `.fita`, com as frases separadas por `|`.
