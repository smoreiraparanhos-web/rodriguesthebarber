// Comportamentos visuais: entrada da abertura, topo ao rolar, revelação das seções,
// menu da seção atual, fitas entre seções, cartão de horário, rosa dos ventos e barra fixa do celular.
// Toda animação contínua respeita "reduzir movimento" do sistema.

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const movimento = () => matchMedia('(prefers-reduced-motion: no-preference)').matches;
const ponteiroFino = () => matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches;
const SVG = 'http://www.w3.org/2000/svg';

// A sequência de entrada só começa com a fonte e a foto prontas,
// para o letreiro não trocar de fonte no meio da animação. Teto de 900 ms.
function entradaDaAbertura() {
  const retrato = $('.arco img');
  Promise.race([
    Promise.all([document.fonts?.ready, retrato?.decode?.().catch(() => {})]),
    new Promise((r) => setTimeout(r, 900)),
  ]).then(() => document.documentElement.classList.add('pronto'));
}

// topo ganha fundo depois de rolar; barra de progresso de leitura
function topoAoRolar() {
  const topo = $('#topo');
  const progresso = $('#progresso');
  let pedido = false;
  const atualizar = () => {
    pedido = false;
    topo.classList.toggle('rolou', scrollY > 24);
    const total = document.documentElement.scrollHeight - innerHeight;
    progresso.style.setProperty('--lido', total > 0 ? (scrollY / total).toFixed(4) : 0);
  };
  addEventListener('scroll', () => { if (!pedido) { pedido = true; requestAnimationFrame(atualizar); } }, { passive: true });
  atualizar();
}

// seções ganham .visivel uma vez, ao entrar na tela; o menu marca a seção do meio da tela
function secoes() {
  const revelar = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('visivel');
      revelar.unobserve(e.target);
    }
  }, { threshold: 0.18 });
  document.querySelectorAll('main section:not(.abertura)').forEach((s) => revelar.observe(s));

  const links = [...document.querySelectorAll('.menu a')];
  const espiao = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      for (const a of links) {
        if (a.hash === `#${e.target.id}`) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      }
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => espiao.observe(s));
}

// fitas entre as seções: repete os itens até cobrir a tela e desliza ao rolar, cada uma num sentido
function fitas() {
  const lista = [...document.querySelectorAll('.fita')];
  for (const f of lista) {
    const itens = (f.dataset.itens || '').split('|').filter(Boolean);
    if (!itens.length) continue;
    const trilho = $('.fita-trilho', f);
    const bloco = document.createDocumentFragment();
    for (const t of itens) bloco.append(Object.assign(document.createElement('span'), { textContent: t }));
    do trilho.append(bloco.cloneNode(true)); while (trilho.scrollWidth < innerWidth * 3.2 && trilho.children.length < 400);
  }
  if (!lista.length || !movimento()) return;
  const vistas = new Set();
  let pedido = false;
  const mover = () => {
    pedido = false;
    for (const f of vistas) {
      const sentido = lista.indexOf(f) % 2 ? 1 : -1;
      f.style.setProperty('--x', `${((innerHeight - f.getBoundingClientRect().top) * .22 * sentido).toFixed(1)}px`);
    }
  };
  const olho = new IntersectionObserver((es) => {
    for (const e of es) e.isIntersecting ? vistas.add(e.target) : vistas.delete(e.target);
    mover();
  });
  lista.forEach((f) => olho.observe(f));
  addEventListener('scroll', () => { if (vistas.size && !pedido) { pedido = true; requestAnimationFrame(mover); } }, { passive: true });
}

// o exemplo do cartão aponta para o próximo sábado e inclina na direção do ponteiro
function cartaoDeHorario() {
  const cartao = $('#cartao');
  if (!cartao) return;
  const hoje = new Date();
  const falta = ((6 - hoje.getDay() + 7) % 7) || 7;
  const sabado = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + falta);
  $('#cartao-dia').textContent = `sábado, ${sabado.getDate()}/${String(sabado.getMonth() + 1).padStart(2, '0')}`;

  if (!ponteiroFino()) return;
  cartao.addEventListener('pointermove', (e) => {
    const r = cartao.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    cartao.classList.add('seguindo');
    cartao.style.setProperty('--ry', `${(x - .5) * 10}deg`);
    cartao.style.setProperty('--rx', `${(.5 - y) * 8}deg`);
    cartao.style.setProperty('--gx', `${x * 100}%`);
    cartao.style.setProperty('--gy', `${y * 100}%`);
  });
  cartao.addEventListener('pointerleave', () => {
    cartao.classList.remove('seguindo');
    for (const p of ['--rx', '--ry']) cartao.style.setProperty(p, '0deg');
  });
}

// rosa dos ventos: a agulha aponta para o mapa; com o ponteiro na seção, segue o ponteiro
function rosaDosVentos() {
  const rosa = $('#rosa');
  const agulha = $('#rosa-agulha');
  const marcas = $('#rosa-marcas');
  const endereco = $('#endereco');
  const mapa = $('#mapa');
  if (!rosa || !agulha || !marcas || !endereco || !mapa) return;

  for (let i = 0; i < 64; i++) {
    const maior = i % 8 === 0;
    const linha = document.createElementNS(SVG, 'line');
    if (maior) linha.setAttribute('class', 'maior');
    linha.setAttribute('y1', '-96');
    linha.setAttribute('y2', maior ? '-88' : '-92');
    linha.setAttribute('transform', `rotate(${i * 5.625})`);
    marcas.append(linha);
  }

  let rumo = 90;
  const centro = () => { const a = rosa.getBoundingClientRect(); return [a.left + a.width / 2, a.top + a.height / 2]; };
  const apontar = (graus) => {
    rumo += ((((graus - rumo) % 360) + 540) % 360) - 180;
    agulha.style.setProperty('--r', `${rumo}deg`);
  };
  const angulo = (x, y) => { const [cx, cy] = centro(); return Math.atan2(x - cx, -(y - cy)) * 180 / Math.PI; };
  const apontarParaMapa = () => {
    const m = mapa.getBoundingClientRect();
    apontar(angulo(m.left + m.width / 2, m.top + m.height / 2));
  };
  if (ponteiroFino()) {
    endereco.addEventListener('pointermove', (e) => apontar(angulo(e.clientX, e.clientY)));
    endereco.addEventListener('pointerleave', apontarParaMapa);
  }
  apontarParaMapa();
  addEventListener('resize', apontarParaMapa, { passive: true });
}

// barra fixa do celular: some na abertura, na tabela de preços (que já é o lugar de agendar) e no rodapé
function barraFixa() {
  const barra = $('#barra-agendar');
  const alvos = ['inicio', 'precos', 'rodape'].map((id) => document.getElementById(id)).filter(Boolean);
  if (!barra || !alvos.length) return;
  const visiveis = new Set();
  barra.inert = true;
  const obs = new IntersectionObserver((entradas) => {
    for (const e of entradas) e.isIntersecting ? visiveis.add(e.target.id) : visiveis.delete(e.target.id);
    const mostrar = !visiveis.size;
    barra.classList.toggle('mostrar', mostrar);
    barra.inert = !mostrar;
  }, { threshold: 0.05 });
  alvos.forEach((a) => obs.observe(a));
}

export function iniciarEfeitos() {
  entradaDaAbertura();
  topoAoRolar();
  secoes();
  fitas();
  cartaoDeHorario();
  rosaDosVentos();
  barraFixa();
}
