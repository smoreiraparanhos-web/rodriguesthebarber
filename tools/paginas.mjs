// Mantém iguais, em todas as páginas do site, as partes que se repetem: recursos do <head>
// (CSS, scripts e as versões ?v=), ícones, topo com o menu, rodapé com a barra do celular e o
// script principal. A fonte é o index.html: mude lá e rode, da pasta do projeto,
//
//   node tools/paginas.mjs            copia para servicos.html
//   node tools/paginas.mjs --conferir só confere (é o que o teste faz) e diz qual página ficou diferente
//
// Cada parte fica entre <!-- comum:nome --> e <!-- /comum:nome -->. A página atual fica marcada no
// menu e no rodapé (aria-current="page") pelo <body data-pagina="...">.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// as outras partes (trabalhos, sobre, contato) ficam na página inicial; os endereços antigos
// levam até elas (veja _redirects). Só a tabela de preços tem página própria, aberta pelo menu.
export const PAGINAS = ['servicos.html'];
export const PARTES = ['recursos', 'icones', 'topo', 'rodape', 'scripts'];
const raiz = new URL('../', import.meta.url);

const trecho = (nome) => new RegExp(`(<!-- comum:${nome}\\b[^>]*-->)([\\s\\S]*?)(<!-- /comum:${nome} -->)`);

export function parte(html, nome) {
  const m = html.match(trecho(nome));
  return m ? m[0] : null;
}

// tira a marca de página atual da fonte e põe a desta página
function marcarAtual(bloco, pagina) {
  return bloco
    .replaceAll(' aria-current="page"', '')
    .replace(new RegExp(`(<a [^>]*data-pagina="${pagina}")>`, 'g'), '$1 aria-current="page">');
}

export function montar(fonte, html) {
  const pagina = (html.match(/<body data-pagina="([^"]+)"/) || [])[1];
  if (!pagina) throw new Error('A página não tem <body data-pagina="...">.');
  let saida = html;
  for (const nome of PARTES) {
    const modelo = parte(fonte, nome);
    if (!modelo) throw new Error(`O index.html não tem a parte comum:${nome}.`);
    if (!parte(saida, nome)) throw new Error(`A página ${pagina} não tem a parte comum:${nome}.`);
    saida = saida.replace(trecho(nome), () => marcarAtual(modelo, pagina));
  }
  return saida;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const conferir = process.argv.includes('--conferir');
  const fonte = readFileSync(new URL('index.html', raiz), 'utf8');
  let diferentes = 0;
  for (const arquivo of PAGINAS) {
    const url = new URL(arquivo, raiz);
    const atual = readFileSync(url, 'utf8');
    const nova = montar(fonte, atual);
    if (nova === atual) continue;
    diferentes++;
    if (conferir) console.error(`${arquivo}: diferente do index.html (rode node tools/paginas.mjs)`);
    else { writeFileSync(url, nova); console.log(`${arquivo}: atualizada`); }
  }
  if (conferir && diferentes) process.exit(1);
  if (!diferentes) console.log('Todas as páginas já estão iguais ao index.html.');
}
