// Menu do celular e do tablet (até 960 px): o botão "Menu" abre os links das páginas numa
// tela inteira, com o agendamento embaixo. No computador os links ficam sempre à vista no topo
// e este módulo não muda nada. Sem JavaScript, o CSS mostra os links numa linha sob o logo.

const ESTREITO = '(max-width: 960px)';

export function iniciarMenu() {
  const botao = document.querySelector('.menu-abrir');
  const menu = document.getElementById('menu');
  if (!botao || !menu) return;

  const raiz = document.documentElement;
  const rotulo = botao.querySelector('.menu-rotulo');
  const textoAbrir = rotulo?.textContent || 'Menu';
  const textoFechar = rotulo?.dataset.fechar || 'Fechar';
  // com o menu aberto, o resto da página sai do alcance do teclado e do leitor de tela
  const resto = () => [...document.querySelectorAll('body > main, body > footer, body > .fita-poste, body > .barra-agendar, body > .skip, .topo > .marca')];
  let aberto = false;

  function mudar(abrir, { devolverFoco = true } = {}) {
    if (abrir === aberto) return;
    aberto = abrir;
    raiz.classList.toggle('menu-aberto', abrir);
    botao.setAttribute('aria-expanded', String(abrir));
    if (rotulo) rotulo.textContent = abrir ? textoFechar : textoAbrir;
    for (const el of resto()) el.inert = abrir;
    if (abrir) (menu.querySelector('a[aria-current]') || menu.querySelector('a'))?.focus({ preventScroll: true });
    else if (devolverFoco) botao.focus({ preventScroll: true });
  }

  botao.hidden = false;
  botao.addEventListener('click', () => mudar(!aberto));
  addEventListener('keydown', (e) => { if (aberto && e.key === 'Escape') mudar(false); });
  // tocar num link fecha o menu (o da própria página não recarrega nada, então fecha aqui)
  menu.addEventListener('click', (e) => { if (e.target.closest('a')) mudar(false, { devolverFoco: false }); });
  // virou computador com o menu aberto (girou o tablet, aumentou a janela): fecha
  matchMedia(ESTREITO).addEventListener?.('change', (e) => { if (!e.matches) mudar(false, { devolverFoco: false }); });
  // voltar pelo navegador com o menu aberto (página guardada em cache) chega fechado
  addEventListener('pageshow', () => mudar(false, { devolverFoco: false }));
}
