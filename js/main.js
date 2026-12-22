// Rodrigues TheBarber: ponto de entrada das páginas do site (início, serviços, trabalhos, sobre e contato).
// Cada módulo cuida de uma parte e não faz nada na página que não tem essa parte.
// O agendamento fica só em /agendar (agendar.html, js/agendar.js).

import { prepararLinksAgendamento } from './whatsapp.js?v=65';
import { iniciarMenu } from './menu.js?v=2';
import { iniciarHorario } from './horario.js?v=44';
import { iniciarGaleria } from './galeria.js?v=45';
import { iniciarMapa } from './mapa.js?v=42';
import { iniciarEfeitos } from './efeitos.js?v=44';
import { iniciarPrecos } from './precos.js?v=43';
import { iniciarVideos } from './videos.js?v=3';

// confirma ao script do <head> que os módulos carregaram: sem isso, em 3 s ele mostra
// todo o conteúdo sem animação, para nada ficar escondido se o JavaScript falhar
document.documentElement.dataset.modulos = 'ok';

// links que ainda abrem o WhatsApp com a mensagem pronta (data-agendar)
prepararLinksAgendamento();

for (const iniciar of [iniciarMenu, iniciarHorario, iniciarPrecos, iniciarGaleria, iniciarVideos, iniciarMapa, iniciarEfeitos]) {
  // um erro num efeito visual não pode derrubar o resto da página
  try { Promise.resolve(iniciar()).catch((erro) => console.error(erro)); } catch (erro) { console.error(erro); }
}

document.getElementById('ano').textContent = new Date().getFullYear();
