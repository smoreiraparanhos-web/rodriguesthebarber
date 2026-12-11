// Rodrigues TheBarber: ponto de entrada. Cada módulo cuida de uma parte da página.
// O agendamento é feito só pelo WhatsApp: o site não coleta nem guarda dados de quem visita.

import { prepararLinksAgendamento } from './whatsapp.js?v=37';
import { iniciarHorario } from './horario.js?v=37';
import { iniciarGaleria } from './galeria.js?v=37';
import { iniciarMapa } from './mapa.js?v=37';
import { iniciarAgenda } from './agenda.js?v=37';
import { iniciarEfeitos } from './efeitos.js?v=37';
import { iniciarPrecos } from './precos.js?v=37';

// confirma ao script do <head> que os módulos carregaram: sem isso, em 3 s ele mostra
// todo o conteúdo sem animação, para nada ficar escondido se o JavaScript falhar
document.documentElement.dataset.modulos = 'ok';

// os links de agendamento vêm primeiro: são a função principal da página
prepararLinksAgendamento();

for (const iniciar of [iniciarHorario, iniciarPrecos, iniciarAgenda, iniciarGaleria, iniciarMapa, iniciarEfeitos]) {
  // um erro num efeito visual não pode derrubar o resto da página
  try { iniciar(); } catch (erro) { console.error(erro); }
}

document.getElementById('ano').textContent = new Date().getFullYear();
