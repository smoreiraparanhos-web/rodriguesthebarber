// Rodrigues TheBarber: ponto de entrada. Cada módulo cuida de uma parte da página.
// O agendamento reserva no banco quando js/config.js está preenchido; senão, segue pelo WhatsApp.

import { prepararLinksAgendamento } from './whatsapp.js?v=63';
import { iniciarHorario } from './horario.js?v=42';
import { iniciarGaleria } from './galeria.js?v=45';
import { iniciarMapa } from './mapa.js?v=42';
import { iniciarAgenda } from './agenda.js?v=64';
import { iniciarEfeitos } from './efeitos.js?v=42';
import { iniciarPrecos } from './precos.js?v=42';
import { iniciarVideos } from './videos.js?v=1';

// confirma ao script do <head> que os módulos carregaram: sem isso, em 3 s ele mostra
// todo o conteúdo sem animação, para nada ficar escondido se o JavaScript falhar
document.documentElement.dataset.modulos = 'ok';

// os links de agendamento vêm primeiro: são a função principal da página
prepararLinksAgendamento();

for (const iniciar of [iniciarHorario, iniciarPrecos, iniciarAgenda, iniciarGaleria, iniciarVideos, iniciarMapa, iniciarEfeitos]) {
  // um erro num efeito visual não pode derrubar o resto da página
  // (a agenda é assíncrona: espera o banco responder sem travar o resto)
  try { Promise.resolve(iniciar()).catch((erro) => console.error(erro)); } catch (erro) { console.error(erro); }
}

document.getElementById('ano').textContent = new Date().getFullYear();
