/// <reference lib="webworker" />

/**
 * CrimeWeb's service worker.
 *
 * It caches STATIC ASSETS ONLY: the hashed build output and the icons. It
 * never caches a page or a server-function response, because every page is
 * signed-in and per-reader — a cached Story carries that reader's place, and
 * what their shield let through. The previous worker cached every navigation
 * and API response, so a signed-out browser kept serving the last reader's
 * pages offline (and the next reader on the device could open them).
 *
 * Activating this version deletes every older cache, which purges what the
 * old worker kept. Signing out also purges (see `purgeClientCaches`).
 */

const STATIC_CACHE = "crimeweb-static-v3";
const PRECACHE = [
  "/favicon.svg",
  "/favicon.ico",
  "/icon-192.svg",
  "/icon-512.svg",
  "/manifest.json",
];

const OFFLINE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — CrimeWeb</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0a09;color:#ece4d4;
font:18px/1.5 Georgia,serif;text-align:center;padding:24px}em{color:#bdb3a1}</style></head>
<body><main><h1 style="font-weight:400">The reel has stopped.</h1>
<p><em>You're offline. CrimeWeb keeps nothing of yours on this device, so there's nothing to show until you're back.</em></p>
</main></body></html>`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n !== STATIC_CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Build output is content-hashed, so a cached copy is never stale. */
function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/assets/") || PRECACHE.includes(url.pathname))
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Pages: always the network; offline, a page that shows nothing of anyone's.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(OFFLINE_PAGE, {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
          }),
      ),
    );
  }
  // Everything else (server functions, auth, TMDb images) is left to the
  // network and the HTTP cache: never stored here.
});

// Sign-out asks every worker to drop its caches, so nothing survives it.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "purge") {
    event.waitUntil(
      caches
        .keys()
        .then((names) => Promise.all(names.map((n) => caches.delete(n))))
        .then(() => event.ports[0]?.postMessage({ purged: true })),
    );
  }
});

// ── "Tell me when" (ADR-0008) ───────────────────────────────────────────────
// The payload is the spoiler-safe copy the server wrote; nothing here adds to
// it. A link always opens on this origin, whatever the payload says.

function ownPage(url) {
  try {
    const u = new URL(url, self.location.origin);
    return u.pathname + u.search;
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "CrimeWeb";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "Something happened in a story you follow.",
      icon: "/icon-192.svg",
      badge: "/icon-192.svg",
      tag: typeof data.tag === "string" ? data.tag : "crimeweb",
      data: { url: ownPage(typeof data.url === "string" ? data.url : "/") },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.navigate(url).then((w) => (w || open).focus());
      return self.clients.openWindow(url);
    }),
  );
});
