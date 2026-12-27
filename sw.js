/* =====================================================================
   P.M. PRIVATE WORLD — SW.JS (PHASE 2: OFFLINE MODE + PWA INSTALL)
   Caches App Shell, Firebase SDK, Fonts, & Cloudinary Photos/Videos/Audio
   with full HTTP 206 Range support for Offline Video & Voice Playback
===================================================================== */

const SHELL_CACHE = "pm-shell-v3";
const MEDIA_CACHE = "pm-media-v3";
const MAX_AUTO_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB safety limit per video

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./birthday.js",
  "./ig-feed.js",
  "./chat-engine.js",
  "./offline-db.js",
  "./manifest.json",
  "./icon.png"
];

const OPTIONAL_ASSETS = [
  "./bg1.jpg",
  "./bg2.jpg",
  "./bg3.jpg",
  "./bg4.jpg",
  "./bg5.jpg",
  "./bg6.jpg",
  "./music.mp3",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.allSettled(CORE_ASSETS.map(url => cache.add(new Request(url, { cache: "reload" }))));
    await Promise.allSettled(OPTIONAL_ASSETS.map(url => cache.add(url)));
    self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(k => k !== SHELL_CACHE && k !== MEDIA_CACHE)
        .map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

/* Handle Range Requests (206 Partial Content) from Cache for Offline Video & Voice Notes */
async function serveWithRangeSupport(request, cachedResponse) {
  const rangeHeader = request.headers.get("range");
  if (!rangeHeader || !cachedResponse || cachedResponse.type === "opaque" || cachedResponse.status !== 200) {
    return cachedResponse;
  }

  try {
    const buf = await cachedResponse.clone().arrayBuffer();
    const total = buf.byteLength;
    const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
    if (!match) return cachedResponse;

    const start = parseInt(match[1], 10);
    const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (isNaN(start) || isNaN(end) || start >= total || start > end) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` }
      });
    }

    const chunk = buf.slice(start, end + 1);
    const contentType = cachedResponse.headers.get("Content-Type") || "application/octet-stream";
    return new Response(chunk, {
      status: 206,
      statusText: "Partial Content",
      headers: {
        "Content-Type": contentType,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunk.byteLength)
      }
    });
  } catch (_) {
    return cachedResponse;
  }
}

/* Safely fetch & store a full Cloudinary media file into MEDIA_CACHE */
async function cacheMediaUrl(url) {
  if (!url || !url.startsWith("https://res.cloudinary.com/")) return false;
  try {
    const cache = await caches.open(MEDIA_CACHE);
    const existing = await cache.match(url);
    if (existing) return true;

    const res = await fetch(url, { mode: "cors" });
    if (!res.ok || res.status !== 200) return false;

    const len = parseInt(res.headers.get("Content-Length") || "0", 10);
    if (len > MAX_AUTO_VIDEO_BYTES) return false;

    await cache.put(url, res.clone());
    return true;
  } catch (_) {
    return false;
  }
}

/* Messages from offline-db.js (Prefetch media, clear cache, or skip waiting) */
self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type === "CACHE_MEDIA" && Array.isArray(data.urls)) {
    event.waitUntil((async () => {
      for (const u of data.urls) {
        await cacheMediaUrl(u);
      }
    })());
    return;
  }
  if (data.type === "CLEAR_MEDIA_CACHE") {
    event.waitUntil(caches.delete(MEDIA_CACHE));
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // 1. Cloudinary HD Media (Photos, Videos, Voice Notes) -> Cache-First + Range Support
  if (url.hostname === "res.cloudinary.com") {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const cached = await cache.match(req.url);
      if (cached) {
        return serveWithRangeSupport(req, cached);
      }

      // Not cached yet: fetch from network
      try {
        // If browser sent Range header (video/audio), pass through & cache full copy in background
        if (req.headers.get("range")) {
          const netRes = await fetch(req);
          event.waitUntil(cacheMediaUrl(req.url));
          return netRes;
        }
        const netRes = await fetch(req, { mode: "cors" });
        if (netRes && netRes.status === 200) {
          const len = parseInt(netRes.headers.get("Content-Length") || "0", 10);
          if (len <= MAX_AUTO_VIDEO_BYTES) {
            cache.put(req.url, netRes.clone());
          }
        }
        return netRes;
      } catch (_) {
        return new Response("", { status: 503, statusText: "Offline" });
      }
    })());
    return;
  }

  // 2. Firebase SDK Scripts & Google Fonts -> Cache-First (Stale-While-Revalidate)
  if (
    url.hostname === "www.gstatic.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(req);
      const fetchPromise = fetch(req).then((netRes) => {
        if (netRes && (netRes.status === 200 || netRes.type === "opaque")) {
          cache.put(req, netRes.clone());
        }
        return netRes;
      }).catch(() => cached);
      return cached || fetchPromise;
    })());
    return;
  }

  // 3. Same-Origin App Files (HTML, CSS, JS, Icons, bg1-bg6.jpg) -> Network-First with Offline Fallback
  if (url.origin === self.location.origin) {
    // Images/Audio on same origin -> Cache-First for instant load
    if (/\.(png|jpg|jpeg|webp|mp3|svg)$/i.test(url.pathname)) {
      event.respondWith((async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const netRes = await fetch(req);
          if (netRes && netRes.status === 200) cache.put(req, netRes.clone());
          return netRes;
        } catch (_) {
          return new Response("", { status: 404 });
        }
      })());
      return;
    }

    // HTML / CSS / JS -> Network-First so GitHub updates arrive immediately, Cache fallback when offline
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.status === 200) {
          cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (_) {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === "navigate") {
          return (await cache.match("./index.html")) || (await cache.match("./"));
        }
        return new Response("", { status: 503 });
      }
    })());
  }
});
