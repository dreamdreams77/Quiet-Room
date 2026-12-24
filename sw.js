/* quiet room service worker.
   Online: always the newest version. Offline or on a stalled connection: the saved copy. */
const CACHE_NAME = "quiet-room-v6";
const FONT_CACHE = "quiet-room-fonts";
const ASSETS = [
  "./",
  "./index.html",
  "./app.js",
  "./manifest.json",
];
// Nice to have: a missing icon should never cost him the offline copy.
const EXTRAS = ["./icons/icon-192.png", "./icons/icon-512.png"];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        await cache.addAll(ASSETS.map((url) => new Request(url, { cache: "reload" })));
        await Promise.all(EXTRAS.map((url) => cache.add(url).catch(() => {})));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  // Other apps can share this address, so only remove caches this app made.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => /^quiet-room-/.test(k) && k !== CACHE_NAME && k !== FONT_CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function newestFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const saved = await cache.match(request, { ignoreSearch: true });
  const network = fetch(request, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone());
    return response.ok || !saved ? response : saved;
  });
  if (!saved) return network;
  const stalled = new Promise((resolve) => setTimeout(() => resolve(saved), 2000));
  return Promise.race([network.catch(() => saved), stalled]);
}

async function font(request) {
  const cache = await caches.open(FONT_CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin) event.respondWith(newestFirst(event.request));
  else if (FONT_HOSTS.includes(url.hostname)) event.respondWith(font(event.request));
});
