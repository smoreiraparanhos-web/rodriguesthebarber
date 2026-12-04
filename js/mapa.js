// Mapa do Google carregado sob demanda: até a pessoa tocar em "Mostrar o mapa aqui",
// a página não faz nenhuma requisição ao Google (privacidade e menos peso na abertura).

const ENDERECO_MAPA = 'https://www.google.com/maps?q=Barbearia+Rodrigues+The+Barber,+Av.+Nestor+Jardim+Filho,+402,+Eldorado+do+Sul+-+RS&z=16&output=embed';

export function iniciarMapa() {
  const mapa = document.getElementById('mapa');
  const botao = document.getElementById('mapa-carregar');
  const nota = document.getElementById('mapa-nota');
  if (!mapa || !botao) return;

  botao.hidden = false;
  if (nota) nota.hidden = false;
  botao.addEventListener('click', () => {
    const url = new URL(ENDERECO_MAPA);
    if (url.protocol !== 'https:' || url.hostname !== 'www.google.com') return;
    const quadro = document.createElement('iframe');
    quadro.title = 'Mapa da Rodrigues The Barber no Google Maps';
    quadro.src = url.href;
    quadro.referrerPolicy = 'strict-origin-when-cross-origin';
    quadro.allowFullscreen = true;
    mapa.replaceChildren(quadro);
    mapa.classList.add('carregado');
    quadro.focus();
  }, { once: true });
}
