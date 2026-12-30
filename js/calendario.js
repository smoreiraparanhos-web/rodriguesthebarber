// Arquivo de calendário (.ics) do horário marcado: um toque no comprovante e o celular
// oferece "Adicionar à agenda", com lembrete 1 hora antes. Tudo é montado aqui no aparelho,
// nada sai para outro site.
//
// Os horários vão em UTC (o "Z" no fim): Brasília é UTC-3 o ano todo desde 2019, e assim o
// arquivo não depende de o calendário do celular conhecer o fuso "America/Sao_Paulo".

const ENDERECO = 'Rodrigues TheBarber, Av. Nestor Jardim Filho, 402, Medianeira, Eldorado do Sul, RS';
const TELEFONE = '(51) 99465-9011';

// texto dentro do .ics: vírgula, ponto e vírgula, barra e quebra de linha precisam de escape
const escapar = (t) => String(t).replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
const doisDigitos = (n) => String(n).padStart(2, '0');
const utc = (d) => `${d.getUTCFullYear()}${doisDigitos(d.getUTCMonth() + 1)}${doisDigitos(d.getUTCDate())}T${doisDigitos(d.getUTCHours())}${doisDigitos(d.getUTCMinutes())}00Z`;

// data "AAAA-MM-DD" e minutos do dia, em hora de Brasília → Date
export function horaDeBrasilia(data, min) {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d, 3, 0) + min * 60000);
}

// Sem codigo é um pedido pelo WhatsApp, que ainda depende da barbearia: o lembrete diz isso.
export function arquivoCalendario({ codigo, servico, data, min, duracao, agora = new Date() }) {
  const confirmado = codigo != null;
  const mudar = `Para remarcar ou cancelar, fale com ${confirmado ? 'o Tiago' : 'a barbearia'} no WhatsApp ${TELEFONE}.`;
  const inicio = horaDeBrasilia(data, min);
  const fim = new Date(inicio.getTime() + duracao * 60000);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rodrigues TheBarber//Agenda//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:pedido-${confirmado ? Number(codigo) : `whatsapp-${min}`}-${data}@rodriguesthebarber.com.br`,
    `DTSTAMP:${utc(agora)}`,
    `DTSTART:${utc(inicio)}`,
    `DTEND:${utc(fim)}`,
    `SUMMARY:${escapar(`Barbearia: ${servico}${confirmado ? '' : ' (a confirmar)'}`)}`,
    `LOCATION:${escapar(ENDERECO)}`,
    `DESCRIPTION:${escapar(`${confirmado ? `Pedido nº ${Number(codigo)}.` : 'Vale depois que a barbearia confirmar no WhatsApp.'} ${mudar}`)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapar(`Seu horário na barbearia é daqui a 1 hora${confirmado ? '' : ', se já foi confirmado no WhatsApp'}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
