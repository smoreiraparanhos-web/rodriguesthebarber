// Página só de agendamento (agendar.html): rodriguesthebarber.com.br/agendar.
//
// A agenda mora aqui, uma etapa de cada vez (veja js/agenda.js). Os serviços e os preços não
// se repetem: a página busca a página Serviços (servicos.html) e lê de lá a tabela de preços, então
// mudar um preço ou um serviço lá já muda aqui também. Os ícones que faltam vêm junto.
//
// Se a página Serviços não chegar (sem rede, erro no servidor), a página fica como veio do servidor:
// o botão grande "Agendar pelo WhatsApp", que funciona até sem JavaScript.

import { prepararLinksAgendamento } from './whatsapp.js?v=65';
import { mostrarStatus } from './horario.js?v=44';
import { iniciarAgenda } from './agenda.js?v=72';

async function buscarSite(endereco) {
  const resposta = await fetch(endereco, { credentials: 'same-origin' });
  if (!resposta.ok) throw new Error(`A página Serviços respondeu ${resposta.status}.`);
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
  // os links que já estão na página levam a mensagem pronta, mesmo se a agenda não carregar;
  // vindo da tabela de preços (agendar?servico=...), o botão do WhatsApp já leva o serviço
  const servico = new URLSearchParams(location.search).get('servico');
  const direto = document.getElementById('agendar-direto');
  if (servico && direto) direto.dataset.servico = servico;
  prepararLinksAgendamento();
  mostrarStatus(document.getElementById('faixa-status')); // "Aberto agora" ou "Fechado"

  const agenda = document.getElementById('agenda');
  if (!agenda) return;
  try {
    const site = await buscarSite(new URL(agenda.dataset.fonte || 'servicos', location.href));
    if (!site.getElementById('precos')) throw new Error('A página Serviços veio sem a tabela de preços.');
    copiarIcones(site);
    await iniciarAgenda({ fonte: site });
    document.getElementById('agendar-conversa')?.removeAttribute('hidden');
  } catch (erro) {
    // fica o botão do WhatsApp, que já estava na tela
    console.error(erro);
  }
}

// promessa exportada para os testes saberem quando a página terminou de montar
export const pronta = iniciarPaginaAgendar();
