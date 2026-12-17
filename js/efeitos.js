// Comportamentos visuais: entrada da abertura, topo ao rolar, revelação das seções
// e barra fixa do celular.
// Toda animação contínua respeita "reduzir movimento" do sistema.

const $ = (sel, raiz = document) => raiz.querySelector(sel);

// A sequência de entrada só começa com a fonte e a foto prontas,
// para o letreiro não trocar de fonte no meio da animação. Teto de 900 ms.
function entradaDaAbertura() {
  const retrato = $('.cena');
  Promise.race([
    Promise.all([document.fonts?.ready, retrato?.decode?.().catch(() => {})]),
    new Promise((r) => setTimeout(r, 900)),
  ]).then(() => document.documentElement.classList.add('pronto'));
}

// topo ganha fundo depois de rolar; barra de progresso de leitura
function topoAoRolar() {
  const topo = $('#topo');
  const progresso = $('#progresso');
  if (!topo || !progresso) return;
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

// seções ganham .visivel uma vez, ao entrar na tela (a página atual já vem marcada no menu pelo HTML).
// Conta a borda de cima entrando na tela, não uma porcentagem da seção: uma seção mais alta que a tela
// (a galeria com os antes e depois, por exemplo) nunca chega a 18% visível e ficaria apagada para sempre.
export const REVELAR = { threshold: 0, rootMargin: '0px 0px -12% 0px' };
function secoes() {
  const revelar = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      e.target.classList.add('visivel');
      revelar.unobserve(e.target);
    }
  }, REVELAR);
  document.querySelectorAll('main section:not(.abertura)').forEach((s) => revelar.observe(s));
}

// barra fixa do celular: some onde já há como agendar (abertura, preços, agendamento) e no rodapé
function barraFixa() {
  const barra = $('#barra-agendar');
  const alvos = ['inicio', 'precos', 'agendar', 'rodape'].map((id) => document.getElementById(id)).filter(Boolean);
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
  barraFixa();
}
