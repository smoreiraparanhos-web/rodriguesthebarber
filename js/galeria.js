// Galeria: "ver todas" no celular e foto ampliada (setas, teclado e arrastar).
// A lista de fotos vem do próprio HTML (data-foto e data-legenda), sem uma segunda lista para manter.

const movimento = () => matchMedia('(prefers-reduced-motion: no-preference)').matches;

export function iniciarGaleria() {
  iniciarAntesDepois();
  const galeria = document.getElementById('galeria');
  const dialogo = document.getElementById('foto-grande');
  if (!galeria || !dialogo) return;

  const botoes = [...galeria.querySelectorAll('button[data-foto]')];
  const fotos = botoes.map((b) => ({ nome: b.dataset.foto, legenda: b.dataset.legenda }));

  // no celular a galeria começa com 6 fotos; o botão mostra as outras
  const verTodas = document.getElementById('galeria-toda');
  // o total vem das fotos que estão no HTML: entrou foto nova, o botão já conta certo
  if (verTodas) verTodas.textContent = `Ver todas as ${botoes.length} fotos`;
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

  // Foto e legenda trocam juntas, só depois que a foto nova carregou.
  // Antes a legenda trocava na hora e a foto antiga ficava na tela até a nova chegar:
  // no 4G dava "Corte infantil" em cima da foto do senhor.
  let pedido = 0;
  const decodificar = (el) => (el.decode ? el.decode() : Promise.resolve()).catch(() => {});

  function mostrar(i, lado = 0) {
    atual = (i + fotos.length) % fotos.length;
    const este = ++pedido;
    const { nome, legenda: texto } = fotos[atual];
    const src = `img/${nome}-900.webp`;
    const anima = lado && movimento();

    const nova = new Image();
    nova.src = src;
    img.style.setProperty('--lado', `${-lado * 14}px`);
    img.classList.add('trocando'); // esconde a foto que está na tela
    const saida = anima ? new Promise((r) => setTimeout(r, 160)) : null;

    Promise.all([decodificar(nova), saida]).then(() => {
      if (este !== pedido) return; // trocou de novo antes de carregar: vale a última
      img.src = src;
      img.alt = texto;
      legenda.textContent = texto;
      conta.textContent = `${atual + 1} de ${fotos.length}`;
      img.style.setProperty('--lado', `${lado * 14}px`);
      decodificar(img).finally(() => requestAnimationFrame(() => img.classList.remove('trocando')));
    });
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

}

// Antes e depois da prótese: botões "De frente" e "De lado" trocam o par de fotos.
// Sem JavaScript os dois pares aparecem um embaixo do outro, e nada se perde.
export function iniciarAntesDepois() {
  const bloco = document.getElementById('antes-depois');
  const vistas = bloco?.querySelector('.ad-vistas');
  if (!vistas) return;
  const botoes = [...vistas.querySelectorAll('button[aria-controls]')];
  const pares = botoes.map((b) => document.getElementById(b.getAttribute('aria-controls')));
  if (pares.length < 2 || pares.some((p) => !p)) return;

  function mostrar(i) {
    pares.forEach((par, j) => par.classList.toggle('ativa', j === i));
    botoes.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  }
  botoes.forEach((b, i) => b.addEventListener('click', () => mostrar(i)));
  mostrar(0);
  bloco.classList.add('com-vistas');
  vistas.hidden = false;
}
