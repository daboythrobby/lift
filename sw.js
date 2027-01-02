// Keeps a copy of the app on the phone so it opens offline, and looks for new versions.
// You don't need to change this file when you change the app, unless you rename the icon.
const CACHE = 'gym-app-3';
const FILES = ['./', 'index.html', 'manifest.json', 'icon-3.png'];
const READY = 'update-ready'; // saved marker: a newer version is stored but not showing yet

// Download the latest files. If the app itself changed, set the marker.
let queue = Promise.resolve();
function refresh() {
  const run = queue.then(async () => {
    const cache = await caches.open(CACHE);
    const [page, ...rest] = await Promise.all(FILES.map(f => fetch(f, { cache: 'no-cache' }).catch(() => null)));
    if (!page || !page.ok) throw new Error('offline');
    const old = await cache.match('./');
    const changed = old && await old.text() !== await page.clone().text();
    await cache.put('./', page);
    await Promise.all(rest.map((res, i) => res && res.ok && cache.put(FILES[i + 1], res)));
    if (changed) await cache.put(READY, new Response('yes'));
  });
  queue = run.catch(() => {});
  return run;
}

self.addEventListener('install', e => e.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('gym-app') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const open = request.mode === 'navigate';
  const answer = queue.then(async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(open ? './' : request.url, { ignoreSearch: true });
    if (hit && open) await cache.delete(READY); // the newest saved version is about to show
    return hit || fetch(request);
  });
  e.respondWith(answer);
  if (open) e.waitUntil(answer.then(refresh).catch(() => {}));
});

// The app asks "anything new?"
self.addEventListener('message', e => {
  if (e.data !== 'check') return;
  e.waitUntil(refresh().then(() => true, () => false).then(async online => {
    const ready = !!await (await caches.open(CACHE)).match(READY);
    e.ports[0].postMessage(ready ? 'ready' : online ? 'latest' : 'offline');
  }));
});
