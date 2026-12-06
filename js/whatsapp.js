// Agendamento pelo WhatsApp: um único ponto monta todos os links do site.
//
// Cada link de agendamento no index.html tem o atributo data-agendar e,
// quando é de um serviço específico, data-servico="Nome do serviço".
// O preço vai junto na mensagem e é lido do próprio link (o mesmo que o cliente vê na tabela).
// Sem JavaScript, o href escrito no HTML (wa.me sem mensagem) continua funcionando.

// Número comercial da barbearia, só dígitos: 55 (Brasil) + 51 (DDD) + número.
export const NUMERO_WHATSAPP = '5551994659011';

const ABERTURA = 'Olá! 👋 Vim pelo site e quero agendar um horário.';
const PERGUNTA = 'Quais horários estão livres?';
const LIMITE = 80;

const limpar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITE);

// Preço como aparece na tabela, normalizado: "R$ 35", "R$ 100" ou "a combinar".
export function precoDoLink(link) {
  const texto = limpar(link.querySelector('.servico-preco, .ritual-preco')?.textContent);
  return texto.replace(/^R\$\s*/, 'R$ ');
}

// Mensagem com um ícone e uma informação por linha. Sem *negrito*: na caixa de texto, antes de
// enviar, o WhatsApp mostra os asteriscos crus, e é ali que o cliente lê a mensagem.
//   Olá! 👋 Vim pelo site e quero agendar um horário.
//
//   💈 Serviço: Platinado
//   💰 Valor: R$ 180
//   📅 Dia: sábado, 5/12
//   🕐 Período: manhã, das 9h às 12h
//
//   Quais horários estão livres?
// Os links da campanha "O espelho abriu um chamado" levam data-caso, que entra como primeira linha:
//   🪞 Ocorrência: Caso 001, o lobisomem
// Cada linha só entra se tiver valor; sem nenhuma, a mensagem fica em uma linha só.
export function mensagemAgendamento({ servico = '', preco = '', dia = '', periodo = '', caso = '' } = {}) {
  const nome = limpar(servico);
  const valor = limpar(preco);
  const detalhes = [
    limpar(caso) && `🪞 Ocorrência: ${limpar(caso)}`,
    nome && `💈 Serviço: ${nome}`,
    nome && valor && `💰 Valor: ${valor}`,
    limpar(dia) && `📅 Dia: ${limpar(dia)}`,
    limpar(periodo) && `🕐 Período: ${limpar(periodo)}`,
  ].filter(Boolean);
  return detalhes.length
    ? `${ABERTURA}\n\n${detalhes.join('\n')}\n\n${PERGUNTA}`
    : `${ABERTURA} ${PERGUNTA}`;
}

// Link direto para api.whatsapp.com (o wa.me redireciona para lá e, em alguns aparelhos,
// estraga os ícones no caminho), com a mensagem codificada para URL (encodeURIComponent cuida de acentos,
// quebras de linha, espaços, "&", "?" e "#", que de outro modo cortariam o parâmetro text).
export function linkAgendamento(dados) {
  if (!/^\d{12,13}$/.test(NUMERO_WHATSAPP)) throw new Error('Número do WhatsApp inválido.');
  return `https://api.whatsapp.com/send?phone=${NUMERO_WHATSAPP}&text=${encodeURIComponent(mensagemAgendamento(dados))}`;
}

export function prepararLinksAgendamento(raiz = document) {
  for (const link of raiz.querySelectorAll('a[data-agendar]')) {
    const servico = link.dataset.servico;
    const caso = link.dataset.caso;
    link.href = linkAgendamento({ ...(servico ? { servico, preco: precoDoLink(link) } : {}), ...(caso ? { caso } : {}) });
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}
