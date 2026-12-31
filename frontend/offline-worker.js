// Vite supplies cacheName and files from the finished build.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    files.map(path => new Request(path, { cache: "reload" }))
  )));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith("taskly-shell-") && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;
  const navigation = request.mode === "navigate";
  if (!navigation && !files.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(navigation ? "/index.html" : url.pathname);
    return cached || fetch(request);
  })());
});
