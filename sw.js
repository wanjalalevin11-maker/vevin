const CACHE_NAME = "vevin-v24";
const ASSETS = ["./", "./index.html", "./privacy.html", "./manifest.json", "./logo.png", "./code/", "./code/index.html", "./code/app.js", "./code/styles.css", "./code/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network first so updates arrive; cached copy when offline
self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.origin !== self.location.origin && url.hostname !== "cdn.jsdelivr.net") return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(req, copy)));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match(url.pathname.includes("/code/") ? "./code/index.html" : "./index.html") : Response.error()))
      )
  );
});
