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
// Antes e depois: as duas fotos uma sobre a outra, com uma linha de arrastar entre elas.
// Sem JavaScript as fotos ficam lado a lado (o HTML já funciona sozinho).
// A linha é um <input type="range"> escondido: teclado e leitor de tela usam o controle nativo,
// e o dedo ou o mouse arrastam direto na foto.
// Cada .antes-depois da página ganha o seu comparador; os botões de vista (De frente, De lado) são opcionais.
export function iniciarAntesDepois() {
  document.querySelectorAll('.antes-depois').forEach(montarComparador);
}

function montarComparador(bloco) {
  const palco = bloco.querySelector('.ad-palco');
  if (!palco) return;
  const vistas = bloco.querySelector('.ad-vistas');
  const botoes = vistas ? [...vistas.querySelectorAll('button[aria-controls]')] : [];
  const pares = botoes.length
    ? botoes.map((b) => document.getElementById(b.getAttribute('aria-controls')))
    : [...palco.querySelectorAll('.ad-par')];
  if (!pares.length || pares.some((p) => !p)) return;
  const rotulo = bloco.dataset.rotulo || 'Comparar antes e depois';

  const regua = document.createElement('input');
  Object.assign(regua, { type: 'range', min: '0', max: '100', step: '1', value: '50', className: 'ad-regua' });
  const divisor = document.createElement('div');
  divisor.className = 'ad-divisor';
  divisor.setAttribute('aria-hidden', 'true');
  divisor.innerHTML = '<span class="ad-puxador"><svg viewBox="0 0 24 24"><path d="m9 6-5 6 5 6M15 6l5 6-5 6"/></svg></span><span class="ad-dica">Arraste</span>';
  palco.append(regua, divisor);

  // corte = onde está a linha, em % da largura: à esquerda o antes, à direita o depois
  let corte = 50;
  let animacao = 0;
  const texto = (v) => (v <= 2 ? 'Só o depois' : v >= 98 ? 'Só o antes' : `${v}% antes, ${100 - v}% depois`);
  function posicionar(v) {
    corte = Math.min(100, Math.max(0, v));
    const inteiro = Math.round(corte);
    palco.style.setProperty('--corte', `${corte}%`);
    regua.value = String(inteiro);
    regua.setAttribute('aria-valuetext', texto(inteiro));
    palco.classList.toggle('so-depois', corte < 18);
    palco.classList.toggle('so-antes', corte > 82);
  }

  function parar() { cancelAnimationFrame(animacao); animacao = 0; }
  function mexeu() {
    parar();
    bloco.classList.add('tocado'); // some a dica "Arraste"
  }

  // [[destino, duração em ms], ...] com aceleração suave; qualquer toque interrompe
  function animar(trechos) {
    parar();
    const suave = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
    let i = 0;
    let de = corte;
    let inicio = null;
    const quadro = (agora) => {
      inicio ??= agora;
      const [alvo, ms] = trechos[i];
      const t = Math.min(1, (agora - inicio) / ms);
      posicionar(de + (alvo - de) * suave(t));
      if (t === 1) {
        if (++i === trechos.length) { animacao = 0; return; }
        de = corte;
        inicio = agora;
      }
      animacao = requestAnimationFrame(quadro);
    };
    animacao = requestAnimationFrame(quadro);
  }

  // arrastar: mouse move a linha já no clique; no dedo, só quando arrasta de lado
  // (touch-action: pan-y no CSS deixa a rolagem vertical com o navegador) ou num toque rápido
  const emX = (x) => {
    const caixa = palco.getBoundingClientRect();
    return caixa.width ? ((x - caixa.left) / caixa.width) * 100 : corte;
  };
  let ponteiro = null;
  palco.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || ponteiro) return;
    ponteiro = { id: e.pointerId, x: e.clientX, moveu: false, dedo: e.pointerType !== 'mouse' };
    palco.setPointerCapture?.(e.pointerId);
    mexeu();
    if (!ponteiro.dedo) { e.preventDefault(); posicionar(emX(e.clientX)); }
    regua.focus({ preventScroll: true });
  });
  palco.addEventListener('pointermove', (e) => {
    if (!ponteiro || e.pointerId !== ponteiro.id) return;
    if (Math.abs(e.clientX - ponteiro.x) > 3) ponteiro.moveu = true;
    if (ponteiro.moveu || !ponteiro.dedo) posicionar(emX(e.clientX));
  });
  const soltar = (e) => {
    if (!ponteiro || e.pointerId !== ponteiro.id) return;
    if (e.type === 'pointerup' && ponteiro.dedo && !ponteiro.moveu) posicionar(emX(e.clientX));
    ponteiro = null;
  };
  palco.addEventListener('pointerup', soltar);
  palco.addEventListener('pointercancel', soltar);
  regua.addEventListener('input', () => { mexeu(); posicionar(Number(regua.value)); });

  function mostrar(i) {
    pares.forEach((par, j) => par.classList.toggle('ativa', j === i));
    botoes.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
    regua.setAttribute('aria-label', botoes[i] ? `${rotulo}, ${botoes[i].textContent.toLowerCase()}` : rotulo);
  }
  botoes.forEach((b, i) => b.addEventListener('click', () => {
    mostrar(i);
    // a linha passa pela foto nova para mostrar a mudança, e volta para onde estava
    if (movimento()) animar([[Math.max(corte - 18, 4), 260], [Math.min(corte + 12, 96), 380], [corte, 320]]);
  }));

  mostrar(0);
  posicionar(50);
  bloco.classList.add('com-comparador');
  if (botoes.length > 1) { bloco.classList.add('com-vistas'); vistas.hidden = false; }

  // na primeira vez que o bloco aparece, a linha abre o antes e desliza até o depois
  if (movimento() && 'IntersectionObserver' in window) {
    posicionar(94);
    const olheiro = new IntersectionObserver((entradas) => {
      if (!entradas.some((e) => e.isIntersecting)) return;
      olheiro.disconnect();
      if (!bloco.classList.contains('tocado')) animar([[94, 350], [10, 1500], [50, 900]]);
    }, { threshold: 0.6 });
    olheiro.observe(palco);
  }
}
