// Rodrigues TheBarber: ponto de entrada. Cada módulo cuida de uma parte da página.
// O agendamento é feito só pelo WhatsApp: o site não coleta nem guarda dados de quem visita.

import { prepararLinksAgendamento } from './whatsapp.js?v=20';
import { iniciarHorario } from './horario.js?v=20';
import { iniciarGaleria } from './galeria.js?v=20';
import { iniciarMapa } from './mapa.js?v=20';
import { iniciarFicha } from './ficha.js?v=20';
import { iniciarEfeitos } from './efeitos.js?v=20';

// os links de agendamento vêm primeiro: são a função principal da página
prepararLinksAgendamento();

for (const iniciar of [iniciarHorario, iniciarFicha, iniciarGaleria, iniciarMapa, iniciarEfeitos]) {
  // um erro num efeito visual não pode derrubar o resto da página
  try { iniciar(); } catch (erro) { console.error(erro); }
}

document.getElementById('ano').textContent = new Date().getFullYear();
