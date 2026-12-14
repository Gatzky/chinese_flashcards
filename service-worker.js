const CACHE_NAME = "chinese-flashcards-shell-v0.2.5";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./firebase-config.js",
  "./changelog.json",
  "./data/hsk1.json",
  "./data/hsk2.json",
  "./data/hsk3.json",
  "./data/hsk4.json",
  "./views/account.html",
  "./views/dialogs.html",
  "./views/manage-deck.html",
  "./views/settings.html",
  "./views/study.html",
  "./js/account.js",
  "./js/core.js",
  "./js/init.js",
  "./js/manage-deck.js",
  "./js/settings.js",
  "./js/study.js",
  "./js/vendor/opencc-full.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith("chinese-flashcards-shell-") && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      if (request.mode === "navigate") {
        const indexUrl = new URL("./index.html", self.registration.scope);
        const index = await cache.match(indexUrl);
        if (index) return index;
      }
      throw error;
    }
  })());
});
