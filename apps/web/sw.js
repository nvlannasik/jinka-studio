// Lets the installed app start without a server. The build puts CACHE and FILES above this line.
// A new version waits until every window is closed, so the app never changes during a cut.

self.addEventListener('install', (e) => {
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (e) => {
  const removeOld = async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
  };
  e.waitUntil(removeOld());
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  const find = async () => {
    const cache = await caches.open(CACHE);
    const wanted = request.mode === 'navigate' ? '/' : request;
    // The server varies by Origin, which modules send and the install did not. The files are the same.
    return (await cache.match(wanted, { ignoreVary: true })) ?? fetch(request);
  };
  e.respondWith(find());
});
