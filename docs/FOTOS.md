# Fotos reais da Rodrigues TheBarber

O site mostra quem senta na cadeira. Hoje a galeria tem quase só clientes de pele
clara, e a foto do topo é uma cena genérica. Este guia diz o que pedir ao Tiago e
onde cada foto entra. Foto de banco de imagem não entra no lugar de cliente.

## O que pedir ao Tiago

Fotos tiradas no celular, na barbearia, com luz da janela ou da bancada.
Sempre com autorização de quem aparece (e do responsável, no caso de criança).

1. **Topo do site (1 foto, deitada).** O Tiago trabalhando: navalha no pescoço,
   máquina no degradê ou a mão alinhando a barba. Cliente de costas ou de lado
   serve bem. O site deixa essa foto em preto e branco, então a cor não importa,
   mas o contraste sim: fundo escuro e rosto ou mão bem iluminados.
2. **Galeria (8 a 12 fotos, em pé).** O resultado de verdade, do jeito que o
   cliente sai:
   - degradê navalhado e na régua, de lado e de nuca;
   - barba desenhada com navalha;
   - pigmentação e platinado em cabelo crespo;
   - freestyle e risca;
   - pai e filho na mesma visita, ou criança na cadeira.
   O público é quem trabalha pesado: mecânico, mestre de obra, peão. Foto
   séria, sem pose de revista, já conversa com esse cliente.
3. **Retrato do Tiago (opcional).** Hoje é img/tiago-retrato-*. Se vier uma
   melhor, na bancada ou de avental, troca no mesmo nome.

Para a galeria, a foto em pé (retrato) funciona melhor, porque o site corta em
4:5. Enquadre a cabeça do cliente no terço de cima.

## Como colocar no site

Precisa do Python com Pillow (`python3 -m pip install pillow`). Da raiz do projeto:

```bash
# foto do topo: troca no lugar, o HTML não muda
python3 tools/fotos.py abertura ~/Downloads/tiago-navalha.jpg

# cada foto da galeria: gera os dois tamanhos e imprime o <li> para colar
python3 tools/fotos.py corte ~/Downloads/degrade-01.jpg --alt "Degradê navalhado com barba alinhada"
```

- O `--alt` é obrigatório e vira a legenda da foto ampliada e a descrição para
  quem usa leitor de tela. Escreva o que aparece, não o nome do cliente.
- Se o corte automático pegar mal o rosto, use `--foco 0.5,0.3` (largura e
  altura, de 0 a 1) para dizer onde está o assunto.
- Cole o `<li>` impresso na lista `.galeria` do index.html. O botão
  "Ver todas as N fotos" conta sozinho.
- Para tirar uma foto antiga da galeria, apague o `<li>` dela e os dois arquivos
  `img/corte-NN-*.webp`.

O script não publica nada. O site só muda depois do merge na main.
