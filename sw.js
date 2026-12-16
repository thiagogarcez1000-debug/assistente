// Guarda os arquivos pesados no tablet para o app abrir rápido.
const CACHE = 'assistente-v7';
let contando = 0;
// guarda no máximo ~6000 pedaços de mapa (os mais antigos saem)
async function limpar(c) { if (++contando % 200) return; const ks = await c.keys(); for (let i = 0; i < ks.length - 6000; i++) await c.delete(ks[i]); }
const PESADOS = /\/(ort|modelos)\/|genai\.mjs|ww\.js|icone-/;

self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== 'mapas-v2').map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // mapa: pedaços do mapa e a biblioteca do mapa ficam guardados para funcionar sem internet
  if (/server\.arcgisonline\.com|cdnjs\.cloudflare\.com\/ajax\/libs\/leaflet/.test(url.href)) {
    e.respondWith(caches.open('mapas-v2').then(async c => {
      const r = await c.match(e.request); if (r) return r;
      try {
        const n = await fetch(e.request);
        if (n.ok) { c.put(e.request, n.clone()); limpar(c); }
        return n;
      } catch (er) { return r || Response.error(); }
    }));
    return;
  }
  if (url.origin !== location.origin || url.pathname.endsWith('/sonda.txt')) return;
  if (PESADOS.test(url.pathname)) {
    // arquivos grandes: do cache, baixa só na primeira vez
    e.respondWith(caches.open(CACHE).then(async c => {
      const r = await c.match(e.request);
      if (r) return r;
      const n = await fetch(e.request);
      if (n.ok) c.put(e.request, n.clone());
      return n;
    }));
  } else {
    // página: sempre a versão mais nova; cache só se estiver sem internet
    // sinal ruim: espera no máximo 3 s e abre a versão guardada
    const rede = fetch(e.request, { cache: 'no-cache' }).then(n => {
      if (n.ok) { const cp = n.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return n;
    });
    const guardada = () => caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    e.respondWith(Promise.race([rede, new Promise((_, nao) => setTimeout(nao, 3000))]).catch(async () => (await guardada()) || rede));
  }
});
