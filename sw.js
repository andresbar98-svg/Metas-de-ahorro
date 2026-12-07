/* Service worker – Mis metas de ahorro (funciona sin internet) */
const VERSION = "metas-ahorro-sw-v1";
const CORE = ["./", "./index.html"];

self.addEventListener("install", e => {
  e.waitUntil(
    caches.open(VERSION)
      .then(c => c.addAll(CORE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Red primero (para ver siempre la última versión) y, si no hay internet
// o tarda más de 3 s, responde con lo guardado.
function networkFirst(req, fallbackUrl) {
  return new Promise(resolve => {
    let done = false;
    const fromCache = () =>
      caches.match(req).then(r => r || (fallbackUrl ? caches.match(fallbackUrl) : null));
    const timer = setTimeout(() => {
      fromCache().then(r => { if (r && !done) { done = true; resolve(r); } });
    }, 3000);
    fetch(req)
      .then(res => {
        clearTimeout(timer);
        if (res && (res.ok || res.type === "opaque")) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {});
        }
        if (!done) { done = true; resolve(res); }
      })
      .catch(() => {
        clearTimeout(timer);
        fromCache().then(r => {
          if (!done) { done = true; resolve(r || new Response("Sin conexión", { status: 503 })); }
        });
      });
  });
}

// Caché primero para las librerías de Firebase (no cambian: versión fija).
function cacheFirst(req) {
  return caches.match(req).then(hit => {
    if (hit) return hit;
    return fetch(req).then(res => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    });
  });
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Firebase SDK (gstatic): se guarda la primera vez que hay internet.
  if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/")) {
    e.respondWith(cacheFirst(req));
    return;
  }

  // Lo demás que sea de esta misma página.
  if (url.origin === self.location.origin) {
    e.respondWith(networkFirst(req, req.mode === "navigate" ? "./index.html" : null));
  }
  // Firestore/Analytics (otros dominios) pasan directo: Firestore ya guarda
  // los cambios en local y los sube cuando vuelve la conexión.
});
