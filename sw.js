const CACHE = "mayago-v17";
const ASSETS = ["./", "./index.html", "./ai.js", "./manifest.webmanifest", "./icon-180.png", "./icon-512.png"];

self.addEventListener("install", (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network-first for HTML navigation (so updates land on first reload when online),
// cache-first for static same-origin assets (offline ready).
self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;
  if (ev.request.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/ai.js")) {
    ev.respondWith(
      fetch(ev.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(ev.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(ev.request))
    );
    return;
  }
  ev.respondWith(caches.match(ev.request).then((hit) => hit || fetch(ev.request)));
});
