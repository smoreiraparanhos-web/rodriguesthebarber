// Galeria: "ver todas" no celular, foto ampliada (setas, teclado e arrastar) e películas de filme.
// A lista de fotos vem do próprio HTML (data-foto e data-legenda), sem uma segunda lista para manter.

const movimento = () => matchMedia('(prefers-reduced-motion: no-preference)').matches;

export function iniciarGaleria() {
  const galeria = document.getElementById('galeria');
  const dialogo = document.getElementById('foto-grande');
  if (!galeria || !dialogo) return;

  const botoes = [...galeria.querySelectorAll('button[data-foto]')];
  const fotos = botoes.map((b) => ({ nome: b.dataset.foto, legenda: b.dataset.legenda }));

  // no celular a galeria começa com 6 fotos; o botão mostra as outras
  const verTodas = document.getElementById('galeria-toda');
  verTodas?.addEventListener('click', () => {
    galeria.classList.remove('recolhida');
    verTodas.setAttribute('aria-expanded', 'true');
    verTodas.hidden = true;
    botoes[6]?.focus({ preventScroll: true });
  });

  const img = dialogo.querySelector('img');
  const legenda = dialogo.querySelector('.foto-legenda');
  const conta = dialogo.querySelector('.foto-conta');
  let atual = 0;
  let origem = null;

  function mostrar(i, lado = 0) {
    atual = (i + fotos.length) % fotos.length;
    const { nome, legenda: texto } = fotos[atual];
    const trocar = () => {
      img.src = `img/${nome}-900.webp`;
      img.alt = texto;
      legenda.textContent = texto;
      conta.textContent = `${atual + 1} de ${fotos.length}`;
    };
    if (!lado || !movimento()) return trocar();
    // sai para um lado e a próxima entra pelo outro
    img.style.setProperty('--lado', `${-lado * 14}px`);
    img.classList.add('trocando');
    setTimeout(() => {
      trocar();
      img.style.setProperty('--lado', `${lado * 14}px`);
      img.decode().catch(() => {}).finally(() => requestAnimationFrame(() => img.classList.remove('trocando')));
    }, 160);
  }

  galeria.addEventListener('click', (e) => {
    const botao = e.target.closest('button[data-foto]');
    if (!botao) return;
    origem = botao;
    mostrar(botoes.indexOf(botao));
    dialogo.showModal();
  });
  dialogo.querySelector('.seta-ant').addEventListener('click', () => mostrar(atual - 1, -1));
  dialogo.querySelector('.seta-prox').addEventListener('click', () => mostrar(atual + 1, 1));
  dialogo.querySelector('.fechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('click', (e) => { if (e.target === dialogo) dialogo.close(); });
  dialogo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') mostrar(atual + 1, 1);
    if (e.key === 'ArrowLeft') mostrar(atual - 1, -1);
  });
  dialogo.addEventListener('close', () => origem?.focus());

  // arrastar para o lado no celular troca a foto
  let toqueX = null;
  dialogo.addEventListener('touchstart', (e) => { toqueX = e.touches[0].clientX; }, { passive: true });
  dialogo.addEventListener('touchend', (e) => {
    if (toqueX === null) return;
    const dx = e.changedTouches[0].clientX - toqueX;
    toqueX = null;
    if (Math.abs(dx) > 50) mostrar(atual + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
  });

  iniciarPeliculas();
}

// borda impressa do filme e películas que correm em sentidos opostos ao rolar
function iniciarPeliculas() {
  const trabalhos = document.getElementById('trabalhos');
  const peliculas = [...document.querySelectorAll('.pelicula')];
  if (!trabalhos || peliculas.length < 2) return;
  for (const [i, p] of peliculas.entries()) {
    p.querySelector('.pelicula-txt').textContent = Array.from({ length: 40 }, (_, n) =>
      `RODRIGUES THEBARBER 400 ▸ ${String(n * 2 + 1 + i).padStart(2, '0')}${n % 2 ? 'A' : ''}`).join('     ');
  }
  if (!movimento()) return;
  let visivel = false;
  let pedido = false;
  const mover = () => {
    pedido = false;
    const d = (innerHeight - trabalhos.getBoundingClientRect().top) * .18;
    peliculas[0].style.setProperty('--x', `${-d}px`);
    peliculas[1].style.setProperty('--x', `${d - 200}px`);
  };
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel) mover(); }).observe(trabalhos);
  addEventListener('scroll', () => {
    if (visivel && !pedido) { pedido = true; requestAnimationFrame(mover); }
  }, { passive: true });
}
