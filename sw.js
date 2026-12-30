const CACHE = "spend-v6";

const FILES = ["./", "./index.html", "./style.css", "./app.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);

      await cache.addAll(FILES.map((file) => new Request(file, {cache: "reload"})));

      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(keys.filter((key) => key.startsWith("spend-") && key !== CACHE).map((key) => caches.delete(key)));

      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);

      const cacheKey = request.mode === "navigate" ? new URL("./index.html", self.registration.scope).href : request;

      try {
        const response = await fetch(request, {
          cache: "no-store",
        });

        if (response.ok) {
          try {
            await cache.put(cacheKey, response.clone());
          } catch (error) {
            console.warn("Cache update failed", error);
          }

          return response;
        }

        const cached = await cache.match(cacheKey);
        return cached || response;
      } catch (error) {
        const cached = await cache.match(cacheKey);

        return cached || Response.error();
      }
    })(),
  );
});
