/* Calm World service worker: caches the app shell so the prototype works offline after first load.
   Same-origin GET requests only; the app makes no other network requests. */
const CACHE = 'calmworld-shell-v2';

/* The first visit loads the scripts, styles and fonts before this worker is in charge, so they never pass
   through fetch below. Save them here, or the first offline start is a blank screen. */
async function saveShell() {
  const cache = await caches.open(CACHE);
  await cache.addAll(['./', './index.html']);
  const html = await (await cache.match('./index.html')).text();
  const files = [...new Set([...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => new URL(m[1], self.location).href))];
  await cache.addAll(files);
  for (const css of files.filter(f => f.endsWith('.css'))) {
    const text = await (await cache.match(css)).text();
    const fonts = [...text.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map(m => new URL(m[1], css).href);
    await cache.addAll([...new Set(fonts)]);
  }
}

self.addEventListener('install', event => {
  event.waitUntil(saveShell().then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // Network first for navigations so a new build shows up; cache first for hashed assets.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); return res; })
        .catch(() => caches.match('./index.html')),
    );
    return;
  }
  event.respondWith(
    caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })),
  );
});
