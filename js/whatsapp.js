// Agendamento pelo WhatsApp: um único ponto monta todos os links do site.
//
// Cada link de agendamento no index.html tem o atributo data-agendar e,
// quando é de um serviço específico, data-servico="Nome do serviço".
// Sem JavaScript, o href escrito no HTML (wa.me sem mensagem) continua funcionando.

// Número comercial da barbearia, só dígitos: 55 (Brasil) + 51 (DDD) + número.
export const NUMERO_WHATSAPP = '5551994659011';

const ABERTURA = 'Olá! Acessei o site Rodrigues TheBarber e gostaria de agendar um horário.';
const PERGUNTA = 'Poderia me informar os horários disponíveis?';
const LIMITE_SERVICO = 80;

const limpar = (texto) => String(texto).replace(/\s+/g, ' ').trim().slice(0, LIMITE_SERVICO);

// Texto da mensagem. Serviço e preferência vêm do próprio site, mas são limpos mesmo assim:
// espaços repetidos viram um só e o tamanho é limitado.
// preferencia: dia e/ou período escolhidos na ficha, ex.: "sábado, 5/12, à tarde".
export function mensagemAgendamento(servico = '', preferencia = '') {
  const nome = limpar(servico);
  const quando = limpar(preferencia);
  return [
    ABERTURA,
    nome && `Tenho interesse no serviço de ${nome}.`,
    quando && `Minha preferência é ${quando}.`,
    PERGUNTA,
  ].filter(Boolean).join(' ');
}

// Link wa.me com a mensagem codificada para URL (encodeURIComponent cuida de acentos,
// espaços, "&", "?" e "#", que de outro modo cortariam ou mudariam o parâmetro text).
export function linkAgendamento(servico = '', preferencia = '') {
  if (!/^\d{12,13}$/.test(NUMERO_WHATSAPP)) throw new Error('Número do WhatsApp inválido.');
  return `https://wa.me/${NUMERO_WHATSAPP}?text=${encodeURIComponent(mensagemAgendamento(servico, preferencia))}`;
}

export function prepararLinksAgendamento(raiz = document) {
  for (const link of raiz.querySelectorAll('a[data-agendar]')) {
    link.href = linkAgendamento(link.dataset.servico);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}
