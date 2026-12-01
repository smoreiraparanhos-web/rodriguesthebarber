// Agendamento pelo WhatsApp: um único ponto monta todos os links do site.
//
// Cada link de agendamento no index.html tem o atributo data-agendar e,
// quando é de um serviço específico, data-servico="Nome do serviço".
// O preço vai junto na mensagem e é lido do próprio link (o mesmo que o cliente vê na tabela).
// Sem JavaScript, o href escrito no HTML (wa.me sem mensagem) continua funcionando.

// Número comercial da barbearia, só dígitos: 55 (Brasil) + 51 (DDD) + número.
export const NUMERO_WHATSAPP = '5551994659011';

const ABERTURA = 'Olá! Vim pelo site e gostaria de agendar um horário.';
const PERGUNTA = 'Quais horários estão disponíveis?';
const LIMITE = 80;

const limpar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITE);

// Preço como aparece na tabela, normalizado: "R$ 35", "R$ 100" ou "a combinar".
export function precoDoLink(link) {
  const texto = limpar(link.querySelector('.servico-preco, .ritual-preco')?.textContent);
  return texto.replace(/^R\$\s*/, 'R$ ');
}

// Mensagem com uma informação por linha; *texto* aparece em negrito no WhatsApp.
//   Olá! Vim pelo site e gostaria de agendar um horário.
//
//   *Serviço:* Platinado
//   *Valor:* R$ 180
//   *Preferência:* sábado, 5/12, de manhã
//
//   Quais horários estão disponíveis?
// Sem serviço nem preferência, fica numa linha só.
export function mensagemAgendamento({ servico = '', preco = '', preferencia = '' } = {}) {
  const nome = limpar(servico);
  const valor = limpar(preco);
  const quando = limpar(preferencia);
  const detalhes = [
    nome && `*Serviço:* ${nome}`,
    nome && valor && `*Valor:* ${valor}`,
    quando && `*Preferência:* ${quando}`,
  ].filter(Boolean);
  return detalhes.length
    ? `${ABERTURA}\n\n${detalhes.join('\n')}\n\n${PERGUNTA}`
    : `${ABERTURA} ${PERGUNTA}`;
}

// Link wa.me com a mensagem codificada para URL (encodeURIComponent cuida de acentos,
// quebras de linha, espaços, "&", "?" e "#", que de outro modo cortariam o parâmetro text).
export function linkAgendamento(dados) {
  if (!/^\d{12,13}$/.test(NUMERO_WHATSAPP)) throw new Error('Número do WhatsApp inválido.');
  return `https://wa.me/${NUMERO_WHATSAPP}?text=${encodeURIComponent(mensagemAgendamento(dados))}`;
}

export function prepararLinksAgendamento(raiz = document) {
  for (const link of raiz.querySelectorAll('a[data-agendar]')) {
    const servico = link.dataset.servico;
    link.href = linkAgendamento(servico ? { servico, preco: precoDoLink(link) } : {});
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}
