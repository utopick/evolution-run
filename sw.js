/* Evolution Run service worker: HTML, scripts and JSON come from the network first (so updates
 * arrive), everything else comes from the cache first. After the first visit the game works offline. */
const CACHE = 'evorun-v9';
const CORE = ['./', 'index.html', 'core.js', 'texts.js', 'app.js', 'manifest.webmanifest', 'assets/manifest.json',
  'fonts/Fredoka.ttf', 'fonts/Nunito.ttf', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const add = (u) => cache.add(u).catch(() => { /* a missing file must not stop the install */ });
    await Promise.all(CORE.map(add));
    try {
      const m = await (await fetch('assets/manifest.json', { cache: 'no-store' })).json();
      const urls = Object.values(m.images || {}).map((i) => i.src).concat((m.audio || []).map((n) => 'assets/audio/' + n + '.ogg'));
      for (let i = 0; i < urls.length; i += 12) await Promise.all(urls.slice(i, i + 12).map(add));
    } catch (err) { /* no manifest: pictures are cached when they are first used */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const fresh = req.mode === 'navigate' || /\.(html|js|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (fresh) {
      try {
        const r = await fetch(req);
        if (r.ok) cache.put(req, r.clone());
        return r;
      } catch (err) {
        return (await cache.match(req, { ignoreSearch: true })) || (await cache.match('index.html')) || Response.error();
      }
    }
    const hit = await cache.match(req);
    if (hit) return hit;
    const r = await fetch(req);
    if (r.ok) cache.put(req, r.clone());
    return r;
  })());
});
