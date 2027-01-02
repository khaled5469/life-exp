const CACHE_NAME = "life-exp-v59";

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
  "./assets/wearable.js",
  "./assets/watch-transfer.js",
  "./assets/finance-state.js",
  "./assets/calendar-eva.js",
  "./assets/finance.js",
  "./assets/statement-pdf.mjs",
  "./assets/pdf/pdf.min.mjs",
  "./assets/pdf/pdf.worker.min.mjs",
  "./assets/pdf/LICENSE.txt",
  "./assets/data.js",
  "./assets/profile.js",
  "./assets/eva-learning.js",
  "./assets/eva-development.js",
  "./assets/location-core.js",
  "./assets/location-capture.js",
  "./assets/location-diary.js",
  "./assets/location-route.js",
  "./assets/ui.js",
  "./assets/exercises.js",
  "./assets/ocr/tesseract.min.js",
  "./assets/ocr/worker.min.js",
  "./assets/ocr/tesseract-core-lstm.js",
  "./assets/ocr/tesseract-core-lstm.wasm",
  "./assets/ocr/eng.traineddata.gz"
];

// Cache one complete release before it may become active. Bypass the HTTP
// cache so a new release never inherits stale JavaScript/CSS from the old one.
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    cache.addAll(FILES_TO_CACHE.map(path =>
      new Request(new URL(path, self.registration.scope), { cache: "reload" })
    ))
  ));
  // Keep the active release in use until its clients close or the user
  // explicitly accepts an update. Do not replace an app mid-edit.
});

self.addEventListener("message", event => {
  if (event.data?.type === "LIFE_EXP_ACTIVATE_UPDATE") {
    event.waitUntil(self.skipWaiting());
  }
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
  const scope = new URL(self.registration.scope);
  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== scope.origin || !requestUrl.href.startsWith(scope.href)) return;
  const index = new URL("./index.html", scope);
  const appDocument = request.mode === "navigate" &&
    (requestUrl.pathname === scope.pathname || requestUrl.pathname === index.pathname);
  if (request.mode === "navigate" && !appDocument) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // An app navigation must use the index that belongs to these cached
    // modules, not a freshly deployed page with a different build number.
    if (appDocument) return (await cache.match(index.href)) || fetch(request);
    const cachedResponse = await cache.match(request);
    return cachedResponse || fetch(request);
  })());
});
