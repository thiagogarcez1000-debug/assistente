// Guarda os arquivos pesados no tablet para o app abrir rápido.
const CACHE = 'assistente-v6';
const PESADOS = /\/(ort|modelos)\/|genai\.mjs|ww\.js|icone-/;

self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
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
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(n => {
      const cp = n.clone();
      caches.open(CACHE).then(c => c.put(e.request, cp));
      return n;
    }).catch(() => caches.match(e.request)));
  }
});
