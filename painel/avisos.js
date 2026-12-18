// "Receber aviso neste celular": liga o Web Push do painel.
//
// Como funciona: o navegador do celular cria um endereço de entrega (no Google, na Apple ou na
// Mozilla) e duas chaves públicas. O painel guarda isso na tabela avisos_celular. Quando entra
// uma reserva pelo site, a função avisar-tiago cifra o aviso com essas chaves e entrega nesse
// endereço; o service worker (sw.js) mostra a notificação, mesmo com o painel fechado.
//
// Não usa WhatsApp nem número de ninguém, e não custa nada.
// No iPhone (iOS 16.4 ou mais novo) só funciona com o painel adicionado à Tela de Início.

import { AVISOS } from '../js/config.js?v=50';

const $ = (id) => document.getElementById(id);

// chave VAPID em base64url → bytes, como o PushManager pede
function bytes(b64u) {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4);
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

const ehIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
const suporta = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// nome curto do aparelho, só para o Tiago reconhecer a linha se um dia precisar
function aparelho() {
  const ua = navigator.userAgent;
  const sistema = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'Celular';
  const navegador = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Edg/.test(ua) ? 'Edge' : /Chrome|CriOS/.test(ua) ? 'Chrome' : 'Safari';
  return `${sistema}, ${navegador}`;
}

function mostrar(situacao, erro = '') {
  const textos = {
    ligado: 'Avisos ligados neste celular. Toda reserva nova pelo site aparece aqui, mesmo com o painel fechado.',
    desligado: 'Quer saber na hora quando alguém marcar pelo site? Ligue o aviso neste celular.',
    iphone: 'No iPhone, o aviso só funciona com o painel na Tela de Início: toque em Compartilhar, depois em "Adicionar à Tela de Início", abra o painel por lá e volte aqui.',
    bloqueado: 'As notificações deste site estão bloqueadas no celular. Libere em Ajustes do navegador > Notificações e toque de novo.',
  };
  $('celular').hidden = false;
  $('celular').classList.toggle('ligado', situacao === 'ligado');
  $('celular-texto').textContent = textos[situacao];
  $('celular-ligar').hidden = situacao === 'ligado' || situacao === 'iphone';
  $('celular-desligar').hidden = situacao !== 'ligado';
  $('celular-erro').textContent = erro;
  $('celular-erro').hidden = !erro;
}

const dadosDa = (inscricao) => {
  const { endpoint, keys } = inscricao.toJSON();
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth, aparelho: aparelho() };
};

export async function ligarAvisos({ salvar, apagar, tratar }) {
  if (!AVISOS.vapidPublica || !suporta()) {
    // sem a chave no config (ainda não ligado) ou navegador sem Web Push: no iPhone fora da
    // Tela de Início o PushManager nem existe, então a explicação vem antes do "não suporta"
    if (AVISOS.vapidPublica && ehIphone() && !instalado()) mostrar('iphone');
    return;
  }
  let registro;
  try {
    registro = await navigator.serviceWorker.register('sw.js?v=49', { scope: './' });
  } catch { return; }
  const atual = await registro.pushManager.getSubscription().catch(() => null);
  if (atual && Notification.permission === 'granted') {
    // a inscrição pode ter sido trocada pelo navegador: regrava a cada vez que o painel abre
    salvar(dadosDa(atual)).catch(() => {});
    mostrar('ligado');
  } else {
    mostrar(Notification.permission === 'denied' ? 'bloqueado' : 'desligado');
  }

  $('celular-ligar').onclick = async (e) => {
    const botao = e.currentTarget;
    if (botao.disabled) return;
    botao.disabled = true;
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') { mostrar(permissao === 'denied' ? 'bloqueado' : 'desligado'); return; }
      const pronto = await navigator.serviceWorker.ready;
      const inscricao = await pronto.pushManager.getSubscription()
        || await pronto.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(AVISOS.vapidPublica) });
      await salvar(dadosDa(inscricao));
      mostrar('ligado');
    } catch (falha) {
      if (falha?.sairDaConta) { tratar(falha); return; }
      // erro do banco (ErroPainel) já vem em português; erro do navegador, não
      mostrar('desligado', falha && 'sairDaConta' in falha ? falha.message : 'Não consegui ligar o aviso neste celular. Tente de novo.');
    } finally { botao.disabled = false; }
  };

  $('celular-desligar').onclick = async (e) => {
    const botao = e.currentTarget;
    if (botao.disabled) return;
    botao.disabled = true;
    try {
      const inscricao = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (inscricao) { await apagar(inscricao.endpoint); await inscricao.unsubscribe(); }
      mostrar('desligado');
    } catch (falha) {
      if (falha?.sairDaConta) { tratar(falha); return; }
      mostrar('ligado', 'Não consegui desligar agora. Tente de novo.');
    } finally { botao.disabled = false; }
  };
}
