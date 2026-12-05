/*
 * Lobby's offline copy for the TV (components/tv/TvApp.tsx). Only for the /tv page.
 * - The /tv page, the feed and /api/status: from the network when there is one, else the last saved copy
 *   (marked x-lobby-offline), so the TV opens and runs with no Wi-Fi.
 * - Next's code, fonts, photos and radio tracks: kept once fetched (their addresses change when they do).
 * - The remote's asks and everything else: network only.
 */
const CACHE = "lobby-tv-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

async function networkFirst(req, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(key);
    if (!hit) throw err;
    const headers = new Headers(hit.headers);
    headers.set("x-lobby-offline", "1");
    return new Response(await hit.blob(), { status: 200, headers });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) await cache.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  // One saved copy of the page and the feed, whichever room (the room id isn't part of the saved copy's name).
  if (req.mode === "navigate" && p === "/tv") return e.respondWith(networkFirst(req, "/tv"));
  if (/^\/api\/rooms\/[^/]+\/feed$/.test(p)) return e.respondWith(networkFirst(req, "/tv-feed"));
  if (p === "/api/status" || p === "/api/weather") return e.respondWith(networkFirst(req, p));
  if (req.headers.has("range")) return; // media range requests go straight to the network
  if (p.startsWith("/_next/static/") || p.startsWith("/photos/") || p.startsWith("/radio/") || p.startsWith("/brand/")) return e.respondWith(cacheFirst(req));
});
