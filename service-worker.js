const CACHE_NAME = "life-exp-v17";

const FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/receipt.js",
  "./assets/app.css",
  "./assets/core.js",
  "./assets/health.js",
  "./assets/finance-state.js",
  "./assets/calendar-eva.js",
  "./assets/finance.js",
  "./assets/data.js",
  "./assets/profile.js",
  "./assets/ui.js",
  "./assets/exercises.js",
  "./assets/ocr/tesseract.min.js",
  "./assets/ocr/worker.min.js",
  "./assets/ocr/tesseract-core-lstm.js",
  "./assets/ocr/tesseract-core-lstm.wasm",
  "./assets/ocr/eng.traineddata.gz"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(FILES_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.filter(key => key.startsWith("life-exp-") && key !== CACHE_NAME).map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin || !requestUrl.href.startsWith(self.registration.scope)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone());
        return response;
      } catch (error) {
        const cachedPage = await cache.match(request);
        const cachedIndex = await cache.match(
          new URL("./index.html", self.registration.scope).href
        );
        return cachedPage || cachedIndex;
      }
    }

    const cachedResponse = await cache.match(request);
    return cachedResponse || fetch(request);
  })());
});
