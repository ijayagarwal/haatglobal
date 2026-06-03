/*
 * haat service worker — Plan P6.C038.
 *
 * Minimal, hand-rolled SW (no Workbox dep). Three responsibilities:
 *
 *   1. Pre-cache an offline-shell page so navigations to any URL
 *      while offline render a branded "You're offline" view instead
 *      of the browser's default error chrome.
 *   2. Network-first for HTML navigations. We always prefer fresh
 *      content; the offline shell is the fallback when the network
 *      fails. Server Components mean every navigation is a fresh
 *      fetch — we never want to serve a stale RSC payload.
 *   3. Cache-first for `next/image` AVIFs + static assets
 *      (`/_next/static/*`, fonts, icons). These are content-hashed
 *      so cache-first is safe; the URL changes whenever the asset
 *      changes.
 *
 * Versioning: bump CACHE_VERSION when changing strategies or
 * shell contents. The activate handler purges any cache whose
 * name doesn't include CACHE_VERSION so old entries don't pile
 * up across deploys.
 */

const CACHE_VERSION = "v1";
const SHELL_CACHE = `haat-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `haat-runtime-${CACHE_VERSION}`;
const SHELL_URLS = ["/offline"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS)));
  // Take over immediately so the first install doesn't require a
  // page reload to feel installed.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => !k.endsWith(CACHE_VERSION)).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Only handle same-origin GETs. Cross-origin (Supabase Storage,
  // Resend webhooks, etc.) and non-GET methods bypass the SW.
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Strategy 1 — HTML navigations: network-first with offline shell.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          return response;
        } catch {
          const cache = await caches.open(SHELL_CACHE);
          const shell = await cache.match("/offline");
          return (
            shell ??
            new Response("offline", { status: 503, headers: { "Content-Type": "text/plain" } })
          );
        }
      })(),
    );
    return;
  }

  // Strategy 2 — static assets: cache-first with background refresh.
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/_next/image") ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/favicon.ico" ||
    url.pathname.endsWith(".woff2")
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(RUNTIME_CACHE);
        const cached = await cache.match(request);
        if (cached) {
          // Refresh in the background; don't block the response.
          event.waitUntil(
            fetch(request)
              .then((res) => {
                if (res && res.ok) cache.put(request, res.clone());
              })
              .catch(() => {}),
          );
          return cached;
        }
        try {
          const response = await fetch(request);
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        } catch {
          return new Response("", { status: 504 });
        }
      })(),
    );
  }
});
