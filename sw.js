/* quiet room service worker.
   Online: always the newest version. Offline or on a stalled connection: the saved copy.
   Saving that copy is a bonus. A phone with no room left must still be able to open the page. */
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
      // A file that did not arrive (TypeError): keep the helper that works and try again next time.
      // No room to save: take over anyway, without a copy.
      .catch((error) => { if (error instanceof TypeError) throw error; })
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

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function savedCopy(name, request, options) {
  try {
    return await (await caches.open(name)).match(request, options);
  } catch (_) {
    return undefined;
  }
}

async function keepCopy(name, request, response) {
  try {
    await (await caches.open(name)).put(request, response);
  } catch (_) {
    /* no room, or storage is switched off: carry on without a copy */
  }
}

async function newestFirst(request) {
  const saved = await savedCopy(CACHE_NAME, request, { ignoreSearch: true });
  const network = fetch(request, { cache: "no-cache" }).then(async (response) => {
    if (response.ok) await Promise.race([keepCopy(CACHE_NAME, request, response.clone()), wait(4000)]);
    return response.ok || !saved ? response : saved;
  });
  if (!saved) return network;
  return Promise.race([network.catch(() => saved), wait(2000).then(() => saved)]);
}

async function font(request) {
  const saved = await savedCopy(FONT_CACHE, request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === "opaque") await keepCopy(FONT_CACHE, request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin) event.respondWith(newestFirst(event.request));
  else if (FONT_HOSTS.includes(url.hostname)) event.respondWith(font(event.request));
});
