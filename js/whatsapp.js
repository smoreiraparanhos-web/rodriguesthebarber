// Agendamento pelo WhatsApp: um único ponto monta todos os links do site.
//
// Cada link que abre o WhatsApp para agendar tem o atributo data-agendar e, quando é de um
// serviço específico, data-servico="Nome do serviço". Os botões de agendar do site levam à
// página /agendar; estes links ficam para quem prefere conversar e para quando a agenda não
// carrega. Sem JavaScript, o href escrito no HTML (wa.me sem mensagem) continua funcionando.

// Número comercial da barbearia, só dígitos: 55 (Brasil) + 51 (DDD) + número.
export const NUMERO_WHATSAPP = '5551994659011';

const ABERTURA = 'Olá! 👋 Vim pelo site e quero agendar um horário.';
const ABERTURA_TROCA = 'Olá! 👋 Pedi um horário pelo site e preciso remarcar.';
const PERGUNTA = 'Quais horários estão livres?';
const PERGUNTA_HORA = 'Esse horário está livre?';
const LIMITE = 80;

const limpar = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, LIMITE);

// Preço como aparece na tabela, normalizado: "R$ 35", "R$ 100". Serviço sem preço fixo
// (sem preço na tabela, como o Freestyle) volta vazio: a agenda e a mensagem não mostram valor.
export function precoDoLink(link) {
  const texto = limpar(link.querySelector('.servico-preco, .ritual-preco')?.textContent);
  return /^R\$/.test(texto) ? texto.replace(/^R\$\s*/, 'R$ ') : '';
}

// Mensagem com um ícone e uma informação por linha. Sem *negrito*: na caixa de texto, antes de
// enviar, o WhatsApp mostra os asteriscos crus, e é ali que o cliente lê a mensagem.
//   Olá! 👋 Vim pelo site e quero agendar um horário.
//
//   💈 Serviço: Platinado
//   💰 Valor: R$ 180
//   📅 Dia: sábado, 5/12
//   🕐 Horário: 14h30
//   💳 Pagamento: Pix (só se o cliente disser)
//   🔁 No lugar de: sexta-feira, 4/12 às 10h (só quando está remarcando)
//
//   Esse horário está livre?
// Cada linha só entra se tiver valor; sem nenhuma, a mensagem fica em uma linha só.
export function mensagemAgendamento({ servico = '', preco = '', dia = '', horario = '', pagamento = '', noLugarDe = '' } = {}) {
  const nome = limpar(servico);
  const valor = limpar(preco);
  const detalhes = [
    nome && `💈 Serviço: ${nome}`,
    nome && valor && `💰 Valor: ${valor}`,
    limpar(dia) && `📅 Dia: ${limpar(dia)}`,
    limpar(horario) && `🕐 Horário: ${limpar(horario)}`,
    limpar(horario) && limpar(pagamento) && `💳 Pagamento: ${limpar(pagamento)}`,
    limpar(noLugarDe) && `🔁 No lugar de: ${limpar(noLugarDe)}`,
  ].filter(Boolean);
  return detalhes.length
    ? `${limpar(noLugarDe) ? ABERTURA_TROCA : ABERTURA}\n\n${detalhes.join('\n')}\n\n${limpar(horario) ? PERGUNTA_HORA : PERGUNTA}`
    : `${ABERTURA} ${PERGUNTA}`;
}

// Link direto para api.whatsapp.com (o wa.me redireciona para lá e, em alguns aparelhos,
// estraga os ícones no caminho), com a mensagem codificada para URL (encodeURIComponent cuida de acentos,
// quebras de linha, espaços, "&", "?" e "#", que de outro modo cortariam o parâmetro text).
export function linkAgendamento(dados) {
  if (!/^\d{12,13}$/.test(NUMERO_WHATSAPP)) throw new Error('Número do WhatsApp inválido.');
  return `https://api.whatsapp.com/send?phone=${NUMERO_WHATSAPP}&text=${encodeURIComponent(mensagemAgendamento(dados))}`;
}

// Para quem já marcou pelo site e precisa mudar algo. O horário continua marcado até o
// Tiago cancelar no painel; a mensagem só leva os dados para ele achar o pedido rápido.
//   Olá! 👋 Marquei pelo site e preciso remarcar ou cancelar.
//
//   🔖 Pedido nº 427
//   ...
function linkComPedido(abertura, { codigo, servico = '', dia = '', horario = '', nome = '' }) {
  if (!/^\d{12,13}$/.test(NUMERO_WHATSAPP)) throw new Error('Número do WhatsApp inválido.');
  const linhas = [
    codigo && `🔖 Pedido nº ${Number(codigo)}`,
    limpar(servico) && `💈 Serviço: ${limpar(servico)}`,
    limpar(dia) && `📅 Dia: ${limpar(dia)}`,
    limpar(horario) && `🕐 Horário: ${limpar(horario)}`,
    limpar(nome) && `🙋 Nome: ${limpar(nome)}`,
  ].filter(Boolean);
  const texto = `${abertura}\n\n${linhas.join('\n')}`;
  return `https://api.whatsapp.com/send?phone=${NUMERO_WHATSAPP}&text=${encodeURIComponent(texto)}`;
}

export const linkCancelarPedido = (dados) => linkComPedido('Olá! 👋 Pedi um horário pelo site e preciso cancelar.', dados);

export const linkRemarcar = (dados) => linkComPedido('Olá! 👋 Marquei pelo site e preciso remarcar ou cancelar.', dados);

// No comprovante, para o cliente que quiser conversar com o Tiago sobre o horário. O aviso
// de reserva nova não depende dela: o banco avisa o Tiago sozinho.
//   Olá, Tiago! 👋 Acabei de marcar pelo site.
//
//   🔖 Pedido nº 427
//   ...
export const linkReservaFeita = (dados) => linkComPedido('Olá, Tiago! 👋 Acabei de marcar pelo site.', dados);

export function prepararLinksAgendamento(raiz = document) {
  for (const link of raiz.querySelectorAll('a[data-agendar]')) {
    const servico = link.dataset.servico;
    link.href = linkAgendamento(servico ? { servico, preco: precoDoLink(link) } : {});
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}
