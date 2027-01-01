// Offline support: app shell is precached; data and search chunks are cached as they are read.
const V = 'nsm-__BUILD__';
const SHELL = ['./', 'index.html', 'styles.css?v=__BUILD__', 'app.js?v=__BUILD__', 'icon.svg', 'manifest.webmanifest', 'lib.js?v=__BUILD__', 'api/v1/stats.json'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nsm-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async cache => {
    const hit = await cache.match(req);
    const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; });
    if (hit) { net.catch(() => {}); return hit; }           // stale-while-revalidate
    return net.catch(async () => (req.mode === 'navigate' && await cache.match('index.html')) || Response.error());   // offline: the shell for page loads only
  }));
});
