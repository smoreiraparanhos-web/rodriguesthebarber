# Campanha: O ESPELHO ABRIU UM CHAMADO

Capítulo de campanha dentro do site da Rodrigues TheBarber. Ele **soma** ao site e não substitui nada: entra logo depois da abertura e leva o visitante para o que a casa já mostra (o jeito da casa, os cortes, os preços e as avaliações).

Assinatura: **"Existem situações que exigem intervenção profissional."**

## Direção escolhida

Foram avaliadas três direções:

| Direção | Força | Por que não sozinha |
|---|---|---|
| A. Terror cinematográfico com humor | Impacto imediato na primeira dobra | Sozinha, vira "banner de Halloween" e se esgota rápido |
| B. Editorial surrealista com fotografia sofisticada | Bonita | Depende de produção fotográfica cara, e é a mais fácil de confundir com outras marcas |
| C. Investigação paranormal (ocorrências, fichas, arquivos) | Universo próprio, piadas com ritmo, fácil de expandir para posts e stories | Precisa de uma imagem forte de entrada |

**Decisão: C como universo, com a imagem de entrada no estilo A** (cartaz de terror clássico em silhuetas). O motivo é a conversão: "abrir uma ocorrência" vira naturalmente "chamar no WhatsApp", e cada caso fictício pode ser encaminhado com um toque. O universo de arquivos também rende conteúdo para redes sociais (um "caso" por semana).

## Estrutura (atos)

| Ato | Onde fica | O que faz |
|---|---|---|
| I · O incidente | Logo depois da abertura (`#chamado`) | Cena do espelho, "Você não está ficando maluco.", botões "Abrir uma ocorrência" (WhatsApp) e "Conhecer o responsável" (leva a "O jeito da casa") |
| II · O diagnóstico | `#diagnostico` | Quatro casos em quatro formatos: ficha datilografada (lobisomem), cartaz de teatro (vampiro), formulário de classificação (criatura) e recorte de jornal (experimento) |
| III · O especialista | Faixa "Chamamos quem entende do assunto." | Encaminha o caso para a casa. O protagonista é o lugar, a Rodrigues TheBarber, sem citar nomes, como o Tiago pediu |
| IV · As evidências | Galeria existente | Etiqueta "Casos resolvidos · humanidade restaurada". Só fotos reais: nenhuma criatura misturada com os cortes |
| V · Procedimentos | Tabela de preços existente | Etiqueta "Procedimentos". Nomes, valores e informações continuam objetivos |
| VI · A intervenção | Depois das avaliações | "Antes que o espelho peça reforços." e o botão "Solicitar atendimento" (WhatsApp) |

## Agendamento

Todos os botões da campanha abrem o WhatsApp da barbearia, (51) 99465-9011, com a mensagem pronta. O caso vai na primeira linha, por exemplo:

```
Olá! 👋 Vim pelo site e quero agendar um horário.

🪞 Ocorrência: Caso 001, o lobisomem

Quais horários estão livres?
```

Isso é feito pelo atributo `data-caso` no link e pela função `mensagemAgendamento` em `js/whatsapp.js`. Nenhum dado de quem visita é coletado.

## Sistema visual

- **Cores:** preto e grafite na cena, papel envelhecido nos documentos e vermelho profundo nos carimbos e chamadas. É o contraste com o dourado do restante do site, como um dossiê inserido no meio.
  - `--papel #e9e2cf`, `--grafite #1a1b1e`, `--sangue-vivo #c4271f`.
  - `--sangue-claro #e0574d` para letra pequena sobre fundo escuro (contraste 5,2).
  - `--sangue-botao #ad211a` para o fundo do botão (contraste 5,4 com o texto).
- **Tipos:** usam as fontes que o site já carrega, sem nenhum download novo.
  - Archivo condensado e pesado nas manchetes. A largura é `font-variation-settings: "wdth" 62`, porque o `body` do site já fixa a largura e venceria um `font-stretch`.
  - Bodoni itálico nas frases de efeito.
  - Fonte de máquina de escrever do sistema nas fichas.
- **Regra:** nenhuma palavra por cima de outra. Carimbos e etiquetas ficam no fluxo do texto.
- **Movimento, só com função:** a lâmpada do banheiro pisca de vez em quando, os olhos do reflexo acendem e os carimbos "batem" quando a seção aparece. Tudo isso para quem configurou o aparelho com menos movimento.
- **Código:** `css/campanha.css`, separado do `css/style.css`.

## A imagem do espelho: provisória

A cena atual é uma **composição ilustrada provisória** (silhuetas em SVG, no próprio `index.html`). Ela não é a fotografia final da campanha.

Para a foto final, gere a imagem com o prompt abaixo, revise e troque o bloco `<div class="chamado-cena">` por uma `<img>` em WebP. Use proporção 5:4, cerca de 1600×1280 px, e uma versão de 800 px para o celular.

### Prompt da fotografia final

> Cinematic advertising photograph, editorial horror-comedy campaign for a barbershop. A realistic small residential bathroom at night, white subway tiles slightly aged, a single warm vanity light above a rectangular mirror with a thin brushed-steel frame. In the foreground, an ordinary Brazilian man in his thirties seen from behind in three-quarter view, wearing a plain dark crew-neck t-shirt, both hands raised to the sides of his head in disbelief, shoulders tense. In the mirror, his reflection keeps exactly the same posture, head position, hand placement, clothing and gaze direction, but the reflection is a werewolf version of him: overgrown wild hair, an enormous untamed beard merging into fur, pointed ears, fangs, claws on the fingers holding the head. The reflection looks equally horrified and annoyed, eyebrows furrowed, glowing faint red eyes. Light steam on the lower part of the mirror. A small sticky note on the mirror corner. Dramatic low-key lighting, deep shadows, cool teal ambient light in the bathroom with the warm vanity light on the faces, shallow depth of field focused on the reflection, 35mm lens, f/2, film grain, realistic skin and fur textures, high-end commercial photography, color grade of black, graphite, aged off-white and deep red accents. No text, no logos, no watermark.

**Prompt negativo:** cartoon, illustration, cgi look, plastic skin, extra fingers, distorted hands, mismatched pose between man and reflection, text, logo, watermark, Halloween costume, blood, gore.

**Cuidados:**
- A foto não deve mostrar o rosto de ninguém real sem autorização.
- Não use banco de imagens de lobisomem genérico.
- Se a ferramenta errar as mãos ou a pose do reflexo, gere de novo. A graça está no reflexo copiar exatamente o homem.

## Para expandir a campanha

- **Posts e stories:** um "caso" por semana no Instagram, no formato de ficha ou recorte de jornal. Exemplos: "Caso 005: o pirata (barba com mapa do tesouro)" e "Caso 006: o múmia (cabelo enfaixado há três meses)".
- **Antes e depois real:** quando houver fotos autorizadas de clientes, use o carimbo "CASO RESOLVIDO" sobre a foto do depois, nunca sobre o rosto.
- **Cartão impresso no balcão:** a ficha de ocorrência com os "campos absurdos" e o QR code do site.
