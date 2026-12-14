#!/usr/bin/env python3
"""Prepara as fotos reais do Tiago para o site, nos tamanhos e nomes que o HTML já espera.

Precisa do Pillow (pip install pillow). Rode da raiz do projeto:

  python3 tools/fotos.py abertura FOTO.jpg
      Troca a foto do topo. Gera img/abertura-cena.webp (940 px) e
      img/abertura-cena-480.webp (celular), cortadas no mesmo formato da atual.

  python3 tools/fotos.py corte FOTO.jpg --alt "Degradê navalhado com barba alinhada"
      Acrescenta uma foto na galeria. Gera o próximo img/corte-NN-480.webp e
      img/corte-NN-900.webp (retrato 4:5) e imprime o <li> pronto para colar
      na lista da galeria, no index.html. O texto do --alt vira a legenda e a
      descrição para leitor de tela, então escreva o que aparece na foto.

  --foco 0.5,0.3  (opcional) onde fica o assunto da foto, de 0 a 1 na largura e
      na altura. Serve quando o corte automático pega o meio e decepa a cabeça.

A foto original fica onde está. Nada aqui publica: o site só muda quando o
index.html e as imagens novas entram na main.
"""
import argparse
import html
import re
import sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Falta o Pillow. Instale com: python3 -m pip install pillow")

RAIZ = Path(__file__).resolve().parent.parent
IMG = RAIZ / "img"
QUALIDADE = 80  # webp: bom equilíbrio entre nitidez e peso para foto de pessoa


def abrir(caminho):
    foto = Image.open(caminho)
    foto = ImageOps.exif_transpose(foto)  # foto de celular vem "deitada" no arquivo
    return foto.convert("RGB")


def cortar(foto, largura, altura, foco):
    """Recorta no formato pedido sem esticar, puxando o recorte para o foco."""
    return ImageOps.fit(foto, (largura, altura), Image.Resampling.LANCZOS, centering=foco)


def salvar(foto, nome):
    destino = IMG / nome
    foto.save(destino, "WEBP", quality=QUALIDADE, method=6)
    print(f"  {destino.relative_to(RAIZ)}  {foto.width}x{foto.height}  {destino.stat().st_size // 1024} KB")


def abertura(args):
    foto = abrir(args.foto)
    # mesmo formato da foto atual (940x764), para o layout do topo não pular
    salvar(cortar(foto, 940, 764, args.foco), "abertura-cena.webp")
    salvar(cortar(foto, 480, 390, args.foco), "abertura-cena-480.webp")
    print("\nPronto. O topo usa esses nomes, não precisa mexer no HTML.")


def proximo_numero():
    usados = [int(m[1]) for p in IMG.glob("corte-*-900.webp") if (m := re.fullmatch(r"corte-(\d+)-900\.webp", p.name))]
    return max(usados, default=0) + 1


def corte(args):
    alt = " ".join(args.alt.split())
    if len(alt) < 8:
        sys.exit("Escreva um --alt que descreva a foto (ex.: \"Degradê navalhado com barba alinhada\").")
    foto = abrir(args.foto)
    nome = f"corte-{proximo_numero():02d}"
    salvar(cortar(foto, 480, 600, args.foco), f"{nome}-480.webp")
    salvar(cortar(foto, 900, 1125, args.foco), f"{nome}-900.webp")
    texto = html.escape(alt, quote=True)
    print(f"""
Cole este item na lista da galeria (index.html), na posição que quiser.
O botão "Ver todas" conta as fotos sozinho.

        <li>
          <button type="button" data-foto="{nome}" data-legenda="{texto}" aria-label="Ampliar foto: {texto}">
            <img src="img/{nome}-480.webp" srcset="img/{nome}-480.webp 480w, img/{nome}-900.webp 900w" sizes="(min-width: 760px) 25vw, 50vw" width="480" height="600" alt="{texto}" loading="lazy" decoding="async">
          </button>
        </li>""")


def foco(texto):
    try:
        x, y = (float(v) for v in texto.split(","))
    except ValueError:
        raise argparse.ArgumentTypeError("use dois números entre 0 e 1, como 0.5,0.3")
    if not (0 <= x <= 1 and 0 <= y <= 1):
        raise argparse.ArgumentTypeError("os dois números vão de 0 a 1")
    return (x, y)


def main():
    p = argparse.ArgumentParser(description="Prepara as fotos reais para o site.")
    sub = p.add_subparsers(dest="tipo", required=True)
    a = sub.add_parser("abertura", help="troca a foto do topo")
    c = sub.add_parser("corte", help="acrescenta uma foto na galeria")
    c.add_argument("--alt", required=True, help="o que aparece na foto (vira legenda)")
    for s in (a, c):
        s.add_argument("foto", type=Path)
        s.add_argument("--foco", type=foco, default=(0.5, 0.4), help="onde fica o assunto, ex.: 0.5,0.3")
    args = p.parse_args()
    if not args.foto.is_file():
        sys.exit(f"Não achei a foto: {args.foto}")
    {"abertura": abertura, "corte": corte}[args.tipo](args)


if __name__ == "__main__":
    main()
