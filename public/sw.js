// Got Motion service worker
// ---------------------------------------------------------------------------
// Strategy:
//   - HTML documents → network-first, cache fallback. So updates to the app
//     shell land the next time the user launches while online, with offline
//     still working.
//   - Everything else (JS/CSS/fonts/images/WASM) → cache-first, network
//     fallback. Hashed build assets are immutable so caching them by URL is
//     safe — a new build produces new filenames.
//
// The cache is versioned by CACHE_VERSION. Bumping it on a build would
// invalidate every entry on the next activate, but because hashed filenames
// already provide content-addressing, we can leave CACHE_VERSION stable and
// let stale entries be garbage-collected via the "old caches" cleanup below.
// ---------------------------------------------------------------------------

const CACHE_VERSION = "got-motion-v1";

self.addEventListener("install", (event) => {
  // Take over immediately — we don't wait for the user to close every tab.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Only handle same-origin GET requests. Ignore POST/PUT/DELETE (used by
  // Supabase) and cross-origin requests (fonts, CDNs, etc.) so those stay
  // untouched.
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Don't interfere with Vite dev server's HMR
  if (url.pathname.startsWith("/@vite/") || url.pathname.includes("/@id/")) return;

  const acceptHeader = request.headers.get("accept") ?? "";
  const isDocument =
    request.mode === "navigate"
    || acceptHeader.includes("text/html");

  if (isDocument) {
    event.respondWith(networkFirst(request));
  } else {
    event.respondWith(cacheFirst(request));
  }
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      cache.put(request, fresh.clone());
    }
    return fresh;
  } catch {
    const cached = await cache.match(request);
    if (cached) return cached;
    // Last resort: serve the root document from cache so the app shell can
    // still boot offline.
    const rootMatch = await cache.match("./");
    if (rootMatch) return rootMatch;
    throw new Error("Network fetch failed and no cache fallback available.");
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(request);
  if (cached) return cached;
  const fresh = await fetch(request);
  if (fresh.ok) {
    cache.put(request, fresh.clone());
  }
  return fresh;
}
