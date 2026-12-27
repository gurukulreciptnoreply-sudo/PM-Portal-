/* =====================================================================
   P.M. PRIVATE WORLD — SW.JS (PHASE 3, PART 1: OFFLINE + BACKGROUND PUSH)
   - Offline App Shell, Firebase SDK, Fonts & Cloudinary Media (206 Range)
   - Background Push Notifications (Instagram-style, works when app closed)
   - Notification Tap -> Opens/Focuses directly into Active Chat Room
===================================================================== */

const SHELL_CACHE = "pm-shell-v4";
const MEDIA_CACHE = "pm-media-v3";
const MAX_AUTO_VIDEO_BYTES = 25 * 1024 * 1024;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./birthday.js",
  "./ig-feed.js",
  "./chat-engine.js",
  "./offline-db.js",
  "./push-engine.js",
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

let clientInChatState = false;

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

/* ===================== BACKGROUND PUSH NOTIFICATIONS ===================== */
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data ? event.data.json() : {};
    } catch (_) {
      payload = { data: { title: "P.M.", body: event.data ? event.data.text() : "New message" } };
    }

    const d = payload.data || payload.notification || payload || {};
    const title = d.title || "P.M.";
    const body = d.body || "New message ❤️";
    const msgType = d.msgType || "text";
    const tag = d.tag || (msgType === "call" ? "pm-call" : "pm-dm");
    const targetUrl = d.url || "./index.html?open=chat";

    // Double-check if an open window is currently visible & inside chat room
    const windowClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const focusedVisible = windowClients.some(c => c.focused && c.visibilityState === "visible");
    if (focusedVisible && clientInChatState && msgType !== "call") {
      return; // User is already looking inside the chat -> suppress OS notification
    }

    const options = {
      body: body,
      icon: "./icon.png",
      badge: "./icon.png",
      tag: tag,
      renotify: true,
      requireInteraction: msgType === "call",
      vibrate: msgType === "call" ? [300, 150, 300, 150, 300] : [160, 70, 160],
      data: { url: targetUrl, msgType: msgType }
    };

    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./index.html?open=chat";

  event.waitUntil((async () => {
    const windowClients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windowClients) {
      if (client.url && client.url.indexOf(self.registration.scope) !== -1) {
        await client.focus();
        client.postMessage({ type: "OPEN_CHAT" });
        return;
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

/* ===================== RANGE SUPPORT FOR OFFLINE VIDEO/VOICE ===================== */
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
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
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

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }
  if (data.type === "IN_CHAT_STATE") {
    clientInChatState = !!data.inChat;
    return;
  }
  if (data.type === "CACHE_MEDIA" && Array.isArray(data.urls)) {
    event.waitUntil((async () => {
      for (const u of data.urls) await cacheMediaUrl(u);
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

  if (url.hostname === "res.cloudinary.com") {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA_CACHE);
      const cached = await cache.match(req.url);
      if (cached) return serveWithRangeSupport(req, cached);
      try {
        if (req.headers.get("range")) {
          const netRes = await fetch(req);
          event.waitUntil(cacheMediaUrl(req.url));
          return netRes;
        }
        const netRes = await fetch(req, { mode: "cors" });
        if (netRes && netRes.status === 200) {
          const len = parseInt(netRes.headers.get("Content-Length") || "0", 10);
          if (len <= MAX_AUTO_VIDEO_BYTES) cache.put(req.url, netRes.clone());
        }
        return netRes;
      } catch (_) {
        return new Response("", { status: 503, statusText: "Offline" });
      }
    })());
    return;
  }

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

  if (url.origin === self.location.origin) {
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

    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.status === 200) cache.put(req, netRes.clone());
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
