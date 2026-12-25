const CACHE = "mayago-v28";
const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./ai.js",
  "./manifest.webmanifest",
  "./icon-180.png",
  "./icon-512.png",
];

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

// Network-first for app code (updates land on first reload online),
// cache-first for static icons/manifest (offline ready).
self.addEventListener("fetch", (ev) => {
  if (ev.request.method !== "GET") return;
  const url = new URL(ev.request.url);
  if (url.origin !== self.location.origin) return;
  const isCode =
    ev.request.mode === "navigate" ||
    /\.(html|css|js)$/i.test(url.pathname);
  if (isCode) {
    ev.respondWith(
      fetch(ev.request, { cache: "no-cache" })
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
