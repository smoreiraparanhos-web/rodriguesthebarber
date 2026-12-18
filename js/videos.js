// Vídeos da casa: tocam sem som, em loop, só enquanto aparecem na tela.
// - Sem JavaScript, cada vídeo fica com os controles do próprio navegador (atributo controls).
// - Com JavaScript, os controles saem e entra um botão só, de tocar e pausar, no estilo do site.
// - Quem pede menos movimento no celular, ou economia de dados, não vê nada tocar sozinho:
//   o vídeo espera o toque no botão.
// - Se o cliente pausou, o vídeo não volta a tocar sozinho ao rolar a página.
// - Vídeo com alto-falante (.rolo-som): começa mudo, porque o navegador só deixa tocar sozinho
//   sem som; um toque liga o som (e cala os outros vídeos). Saiu da tela, volta a ficar mudo.

const ICONE = { play: '#i-play', pausa: '#i-pausa', som: '#i-som', mudo: '#i-mudo' };

export function iniciarVideos() {
  const rolos = [...document.querySelectorAll('.rolo')];
  if (!rolos.length) return;

  const menosMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const economia = Boolean(navigator.connection && navigator.connection.saveData);
  const sozinho = !menosMovimento && !economia;

  const estados = rolos.map((rolo) => prepararRolo(rolo));
  // só um vídeo com som por vez
  for (const s of estados) s.aoLigarSom = () => { for (const outro of estados) if (outro !== s) outro.silenciar(); };

  if (!sozinho || !('IntersectionObserver' in window)) return;

  // começa a baixar um pouco antes de o vídeo chegar na tela: quando ele aparece, já tem o
  // começo guardado e toca na hora, em vez de esperar a internet com a tela parada no pôster
  const antes = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      e.target.preload = 'auto';
      antes.unobserve(e.target);
    }
  }, { rootMargin: '0px 0px 900px 0px' });
  for (const s of estados) antes.observe(s.video);

  // toca quando a maior parte do vídeo está na tela (no celular, o rolo que está à vista
  // na fileira); para quando sai, para não gastar bateria nem internet à toa
  const olho = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      const estado = estados.find((s) => s.video === e.target);
      if (!estado) continue;
      if (e.isIntersecting && !estado.pausadoPeloCliente) estado.tocar();
      else if (!e.isIntersecting) { estado.pausar(); estado.silenciar(); }
    }
  }, { threshold: 0.6 });
  for (const s of estados) olho.observe(s.video);
}

function prepararRolo(rolo) {
  const video = rolo.querySelector('video');
  const botao = rolo.querySelector('.rolo-botao');
  const barra = rolo.querySelector('.rolo-tempo span');
  const titulo = rolo.querySelector('figcaption strong')?.textContent.trim() || 'vídeo';

  video.removeAttribute('controls');
  video.muted = true; // alguns navegadores só tocam sozinho com muted definido também no JS
  botao.hidden = false;

  const som = rolo.querySelector('.rolo-som');
  const estado = { video, pausadoPeloCliente: false, tocar, pausar, silenciar, aoLigarSom: () => {} };

  function mostrarSom() {
    if (!som) return;
    som.setAttribute('aria-pressed', String(!video.muted));
    som.setAttribute('aria-label', `${video.muted ? 'Ligar' : 'Desligar'} o som: ${titulo}`);
    som.querySelector('use').setAttribute('href', video.muted ? ICONE.mudo : ICONE.som);
  }
  function silenciar() { video.muted = true; mostrarSom(); }
  if (som) {
    som.hidden = false;
    som.addEventListener('click', () => {
      if (video.muted) {
        estado.aoLigarSom();
        video.muted = false;
        estado.pausadoPeloCliente = false;
        tocar();
      } else {
        video.muted = true;
      }
      mostrarSom();
    });
  }
  let quadro = 0;

  function andar() {
    if (video.duration) barra.style.setProperty('--andou', (video.currentTime / video.duration).toFixed(4));
    quadro = requestAnimationFrame(andar);
  }

  function mostrar(tocando) {
    rolo.classList.toggle('tocando', tocando);
    botao.querySelector('use').setAttribute('href', tocando ? ICONE.pausa : ICONE.play);
    botao.setAttribute('aria-label', `${tocando ? 'Pausar' : 'Assistir'}: ${titulo}`);
  }

  function tocar() {
    // play() pode ser recusado (modo de economia de bateria, por exemplo): fica parado com o botão
    const promessa = video.play();
    if (promessa && promessa.catch) promessa.catch(() => mostrar(false));
  }

  function pausar() { video.pause(); }

  video.addEventListener('play', () => {
    mostrar(true);
    cancelAnimationFrame(quadro);
    quadro = requestAnimationFrame(andar);
  });
  video.addEventListener('pause', () => {
    mostrar(false);
    cancelAnimationFrame(quadro);
  });

  // o botão e um toque no próprio vídeo fazem a mesma coisa
  const alternar = () => {
    if (video.paused) {
      estado.pausadoPeloCliente = false;
      tocar();
    } else {
      estado.pausadoPeloCliente = true;
      pausar();
    }
  };
  botao.addEventListener('click', alternar);
  video.addEventListener('click', alternar);

  return estado;
}
