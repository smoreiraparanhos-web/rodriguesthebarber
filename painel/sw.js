// Service worker do painel: só serve para mostrar o aviso de reserva nova no celular do Tiago,
// mesmo com o painel fechado. Não guarda páginas nem dados em cache.
//
// O aviso chega cifrado pela função avisar-tiago (supabase/functions/avisar-tiago) e o próprio
// navegador decifra. Aqui só se lê o título, o texto e para que dia do painel o toque leva.

const PAINEL = new URL('./', self.location).pathname; // "/painel/"

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let dados = {};
  try { dados = e.data ? e.data.json() : {}; } catch { dados = {}; }
  const titulo = typeof dados.titulo === 'string' && dados.titulo ? dados.titulo.slice(0, 80) : 'Reserva nova';
  const texto = typeof dados.texto === 'string' ? dados.texto.slice(0, 160) : 'Abra o painel para ver.';
  // só caminhos do próprio painel: um toque nunca leva para fora do site
  const url = typeof dados.url === 'string' && dados.url.startsWith(PAINEL) ? dados.url : PAINEL;
  e.waitUntil(self.registration.showNotification(titulo, {
    body: texto,
    tag: typeof dados.tag === 'string' ? dados.tag.slice(0, 60) : 'reserva',
    renotify: true,
    icon: '../apple-touch-icon.png',
    badge: '../apple-touch-icon.png',
    data: { url },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || PAINEL, self.location.origin).href;
  e.waitUntil((async () => {
    const abertos = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const painel = abertos.find((c) => new URL(c.url).pathname.startsWith(PAINEL));
    if (painel) { await painel.navigate(alvo).catch(() => {}); return painel.focus(); }
    return self.clients.openWindow(alvo);
  })());
});
