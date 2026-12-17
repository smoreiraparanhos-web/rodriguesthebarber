// Página só de agendamento (agendar.html): rodriguesthebarber.com.br/agendar.
//
// Ela não repete nada do index.html. Busca a página inicial e reaproveita de lá a agenda
// (serviço, dia, horário e resumo) e a tabela de preços, então mudar um preço ou um serviço
// no index.html já muda aqui também. A agenda é o mesmo js/agenda.js: no modo WhatsApp ou,
// com js/config.js preenchido, reservando de verdade.
//
// Se o index.html não chegar (sem rede, erro no servidor), a página fica como veio do servidor:
// o botão grande "Agendar pelo WhatsApp", que funciona até sem JavaScript.

import { prepararLinksAgendamento } from './whatsapp.js?v=63';
import { iniciarAgenda } from './agenda.js?v=64';

async function buscarSite(endereco) {
  const resposta = await fetch(endereco, { credentials: 'same-origin' });
  if (!resposta.ok) throw new Error(`A página inicial respondeu ${resposta.status}.`);
  return new DOMParser().parseFromString(await resposta.text(), 'text/html');
}

// traz os ícones que a agenda usa e esta página ainda não tem
function copiarIcones(site) {
  const sprite = document.querySelector('.sprite');
  for (const simbolo of site.querySelectorAll('.sprite symbol')) {
    if (!document.getElementById(simbolo.id)) sprite.append(document.importNode(simbolo, true));
  }
}

export async function iniciarPaginaAgendar() {
  // os links que já estão na página levam a mensagem pronta, mesmo se a agenda não carregar
  prepararLinksAgendamento();

  const lugar = document.getElementById('agenda-lugar');
  if (!lugar) return;
  try {
    const site = await buscarSite(new URL(lugar.dataset.fonte || './', location.href));
    const agenda = site.getElementById('agenda');
    if (!agenda || !site.getElementById('precos')) throw new Error('A página inicial veio sem a agenda.');
    copiarIcones(site);
    lugar.replaceWith(document.importNode(agenda, true));
    await iniciarAgenda({ fonte: site });
    document.getElementById('agendar-conversa')?.removeAttribute('hidden');
  } catch (erro) {
    // fica o botão do WhatsApp, que já estava na tela
    console.error(erro);
  }
}

// promessa exportada para os testes saberem quando a página terminou de montar
export const pronta = iniciarPaginaAgendar();
