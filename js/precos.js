// Tabela de preços no celular: em vez de 17 linhas uma embaixo da outra, abas por grupo
// (Cortes, Barba, Pigmentação, Luzes). As abas só aparecem até 760 px (veja o CSS);
// no computador, e sem JavaScript, a tabela inteira continua à vista.

export function iniciarPrecos() {
  const tabela = document.querySelector('#precos .tabela');
  const grupos = tabela ? [...tabela.querySelectorAll('.grupo')] : [];
  if (grupos.length < 2) return;

  const abas = document.createElement('div');
  abas.className = 'abas';
  abas.setAttribute('role', 'group');
  abas.setAttribute('aria-label', 'Grupos de serviços');

  const botoes = grupos.map((grupo, i) => {
    const h3 = grupo.querySelector('h3');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'aba';
    b.textContent = h3.textContent.trim().replace(' e alinhamento', '').replace(' e cor', '');
    grupo.id ||= `${h3.id || 'grupo-' + i}-lista`;
    b.setAttribute('aria-controls', grupo.id);
    b.addEventListener('click', () => mostrar(i));
    abas.append(b);
    return b;
  });

  function mostrar(i) {
    grupos.forEach((g, j) => g.classList.toggle('ativa', i === j));
    botoes.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  }

  tabela.before(abas);
  tabela.classList.add('com-abas');
  mostrar(0);
}
