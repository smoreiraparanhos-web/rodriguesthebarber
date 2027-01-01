// A barbearia em 3D do agendamento. É enfeite: a agenda funciona igual sem ela.
//
// No começo ela fica no alto, com a cadeira vazia. Escolhido o horário, a mesma cena desce para o
// resumo, o letreiro mostra o dia e a hora, e o cliente aparece na cadeira.
//
// Só baixa depois de a página estar pronta, e não baixa com economia de dados, internet 2G, pouca
// memória ou sem placa de vídeo. Se o celular engasgar, a cena sai e não volta naquele aparelho.

const $ = (id) => document.getElementById(id);
const LEMBRETE = 'sem-3d';
const CONVITE = 'Agende seu horário';

function celularAguenta() {
  try { if (localStorage.getItem(LEMBRETE)) return false; } catch { /* sem armazenamento: tenta */ }
  const rede = navigator.connection;
  return !rede?.saveData && !/2g/.test(rede?.effectiveType || '') && (navigator.deviceMemory ?? 4) >= 2;
}

function iniciarCena() {
  const agenda = $('agenda');
  const palco = $('palco');
  const tela = $('palco-3d');
  const capa = $('casa-capa');
  const resumo = $('palco-resumo');
  if (!agenda || !palco || !tela || !capa || !resumo) return;
  let barbearia = null;
  let resumoNaTela = false;

  const quando = () => `${$('res-dia').textContent}, ${$('res-hora').textContent}`;
  const noResumo = () => agenda.dataset.passo === 'confirmar';
  const estado = () => ({
    feitos: 1,
    necessarios: 1,
    sentado: noResumo() && resumoNaTela,
    letreiro: noResumo() ? quando() : CONVITE,
  });

  function atualizar() {
    if (noResumo()) $('marquise').textContent = quando();
    const lugar = noResumo() ? resumo : capa;
    if (palco.parentElement !== lugar) lugar.append(palco);
    barbearia?.mudar(estado());
  }

  new MutationObserver(atualizar).observe(agenda, { attributes: true, attributeFilter: ['data-passo'] });
  for (const id of ['res-dia', 'res-hora']) new MutationObserver(atualizar).observe($(id), { childList: true });
  // o cliente só aparece na cadeira quando dá para ver
  new IntersectionObserver(([e]) => { resumoNaTela = e.isIntersecting; atualizar(); }, { threshold: 0.45 }).observe(resumo);
  atualizar();
  if (!celularAguenta()) return;

  function fechar() {
    barbearia?.destruir();
    barbearia = null;
    document.body.classList.remove('com-3d');
  }

  async function abrir() {
    const { abrirBarbearia, temPlacaDeVideo } = await import('./barbearia-3d.js?v=1');
    await document.fonts.load('104px Rye').catch(() => undefined);
    const gl = tela.getContext('webgl2', { alpha: true, antialias: true, failIfMajorPerformanceCaveat: true });
    if (!gl || !temPlacaDeVideo(gl)) return;
    barbearia = await abrirBarbearia({
      tela,
      gl,
      areaLivre: () => {
        const nome = noResumo() ? 8 : capa.querySelector('.casa-nome').offsetHeight;
        return { x: 0, y: nome, l: tela.clientWidth, a: Math.max(tela.clientHeight - nome - 8, 120) };
      },
      fonteDoLetreiro: 'Rye, Georgia, serif',
      parado: matchMedia('(prefers-reduced-motion: reduce)').matches,
      aoPintar: () => document.body.classList.add('com-3d'),
      aoDesistir: () => {
        try { localStorage.setItem(LEMBRETE, '1'); } catch { /* tenta de novo na próxima visita */ }
        fechar();
      },
    }, estado());
    atualizar();
  }

  tela.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fechar(); });
  tela.addEventListener('click', () => barbearia?.girar());
  const depois = () => setTimeout(() => abrir().catch((erro) => { console.error(erro); fechar(); }), 400);
  if (document.readyState === 'complete') depois();
  else addEventListener('load', depois, { once: true });
}

iniciarCena();
