/* =====================================================================
   P.M. PRIVATE WORLD — OFFLINE-DB.JS (PHASE 2: OFFLINE MODE + PWA)
   - Registers Service Worker (./sw.js)
   - Mirrors Chats, Profiles, Posts, Reels, Stories, Notes to IndexedDB
   - Auto-caches Cloudinary Photos, Voice Notes & Videos for Offline View
   - Offline Session Restore (never kicks to login while offline)
   - Offline Outbox (messages typed offline auto-send when net returns)
===================================================================== */

const IDB_NAME = "PMOfflineDB";
const IDB_VERSION = 1;
const SESSION_KEY = "pm_offline_session_v1";

let idbInstance = null;
let offlineOutbox = [];
let prefetchedMediaSet = new Set();
let saveTimers = {};
let offlineBootHydrated = false;

/* ===================== 1. INDEXEDDB WRAPPER ===================== */
function openOfflineDB() {
  if (idbInstance) return Promise.resolve(idbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = (e) => {
      const d = e.target.result;
      if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv");
      if (!d.objectStoreNames.contains("outbox")) d.createObjectStore("outbox", { keyPath: "localId" });
    };
    req.onsuccess = (e) => {
      idbInstance = e.target.result;
      resolve(idbInstance);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  try {
    const d = await openOfflineDB();
    return new Promise((resolve) => {
      const tx = d.transaction("kv", "readwrite");
      tx.objectStore("kv").put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (_) {
    return false;
  }
}

async function idbGet(key) {
  try {
    const d = await openOfflineDB();
    return new Promise((resolve) => {
      const tx = d.transaction("kv", "readonly");
      const req = tx.objectStore("kv").get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  } catch (_) {
    return null;
  }
}

async function idbPutOutbox(item) {
  try {
    const d = await openOfflineDB();
    return new Promise((resolve) => {
      const tx = d.transaction("outbox", "readwrite");
      tx.objectStore("outbox").put(item);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (_) {
    return false;
  }
}

async function idbDeleteOutbox(localId) {
  try {
    const d = await openOfflineDB();
    return new Promise((resolve) => {
      const tx = d.transaction("outbox", "readwrite");
      tx.objectStore("outbox").delete(localId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (_) {
    return false;
  }
}

async function idbGetAllOutbox() {
  try {
    const d = await openOfflineDB();
    return new Promise((resolve) => {
      const tx = d.transaction("outbox", "readonly");
      const req = tx.objectStore("outbox").getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch (_) {
    return [];
  }
}

async function clearAllOfflineData() {
  try {
    localStorage.removeItem(SESSION_KEY);
    const d = await openOfflineDB();
    await new Promise((resolve) => {
      const tx = d.transaction(["kv", "outbox"], "readwrite");
      tx.objectStore("kv").clear();
      tx.objectStore("outbox").clear();
      tx.oncomplete = resolve;
      tx.onerror = resolve;
    });
    if (navigator.serviceWorker?.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CLEAR_MEDIA_CACHE" });
    }
  } catch (_) {}
}

function scheduleIdbSave(key, getDataFn) {
  clearTimeout(saveTimers[key]);
  saveTimers[key] = setTimeout(() => {
    try {
      const val = getDataFn();
      if (val !== undefined && val !== null) idbSet(key, val);
    } catch (_) {}
  }, 450);
}

/* ===================== 2. SERVICE WORKER REGISTRATION & MEDIA PREFETCH ===================== */
function registerOfflineSW() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).then((reg) => {
    reg.addEventListener("updatefound", () => {
      const nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", () => {
        if (nw.state === "installed" && navigator.serviceWorker.controller) {
          nw.postMessage({ type: "SKIP_WAITING" });
        }
      });
    });
  }).catch(() => {});
}

function queueMediaForOfflineCache(urls) {
  if (!navigator.onLine || !urls || !urls.length) return;
  const fresh = [];
  urls.forEach((u) => {
    if (typeof u === "string" && u.startsWith("https://res.cloudinary.com/") && !prefetchedMediaSet.has(u)) {
      prefetchedMediaSet.add(u);
      fresh.push(u);
    }
  });
  if (!fresh.length) return;

  // Send to Service Worker if active, otherwise cache directly via Cache API
  if (navigator.serviceWorker?.controller) {
    navigator.serviceWorker.controller.postMessage({ type: "CACHE_MEDIA", urls: fresh });
  } else if ("caches" in window) {
    caches.open("pm-media-v3").then(async (cache) => {
      for (const u of fresh) {
        try {
          const hit = await cache.match(u);
          if (!hit) {
            const res = await fetch(u, { mode: "cors" });
            if (res.ok && res.status === 200) cache.put(u, res);
          }
        } catch (_) {}
      }
    }).catch(() => {});
  }
}

function collectRecentMediaUrls() {
  const urls = [];
  // Profile avatars & highlights
  Object.values(PM.profiles || {}).forEach((p) => {
    if (p?.avatar) urls.push(p.avatar);
    const hls = Array.isArray(p?.highlights) ? p.highlights : Object.values(p?.highlights || {});
    hls.forEach((h) => {
      if (h?.cover) urls.push(h.cover);
      (h?.items || []).forEach(it => urls.push(it));
    });
  });

  // Recent 60 chat media (images, voice notes, videos)
  const msgs = Object.values(PM.messagesMap || {})
    .filter(m => m && m.mediaUrl)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .slice(0, 60);
  msgs.forEach(m => urls.push(m.mediaUrl));

  // Recent 30 posts, 20 stories, 15 private reels
  Object.values(PM.postsMap || {}).slice(-30).forEach(p => { if (p?.mediaUrl) urls.push(p.mediaUrl); });
  Object.values(PM.storiesMap || {}).slice(-20).forEach(s => { if (s?.mediaUrl) urls.push(s.mediaUrl); });
  Object.values(PM.reelsMap || {}).slice(-15).forEach(r => { if (r?.source !== "instagram" && r?.mediaUrl) urls.push(r.mediaUrl); });

  return urls;
}

/* ===================== 3. HYDRATE APP IMMEDIATELY FROM INDEXEDDB ===================== */
async function hydrateFromOfflineDB() {
  if (offlineBootHydrated) return;
  offlineBootHydrated = true;

  // One-time cleanup of old swapped cached profiles/nicknames
  if (localStorage.getItem("pm_identity_fix_v3") !== "1") {
    localStorage.setItem("pm_identity_fix_v3", "1");
    await idbSet("profiles", null);
    await idbSet("nicknames", null);
  }

  const [
    savedMsgs, savedProfiles, savedPosts, savedReels,
    savedStories, savedNotes, savedNicks, savedTheme, savedOutbox
  ] = await Promise.all([
    idbGet("messages"),
    idbGet("profiles"),
    idbGet("posts"),
    idbGet("reels"),
    idbGet("stories"),
    idbGet("notes"),
    idbGet("nicknames"),
    idbGet("chatTheme"),
    idbGetAllOutbox()
  ]);

  offlineOutbox = savedOutbox || [];

  if (savedProfiles && Object.keys(savedProfiles).length) {
    ALLOWED_UIDS.forEach(uid => {
      PM.profiles[uid] = { ...DEFAULT_PROFILES[uid], ...(savedProfiles[uid] || {}) };
    });
  }
  if (savedNicks) PM.nicknames = { ...PM.nicknames, ...savedNicks };
  if (savedTheme) {
    const app = document.getElementById("chatApp");
    if (app) {
      const wasHidden = app.classList.contains("hidden");
      app.className = `theme-${savedTheme}` + (wasHidden ? " hidden" : "");
    }
  }
  if (savedMsgs && Object.keys(PM.messagesMap || {}).length === 0) {
    PM.messagesMap = savedMsgs;
  }
  if (savedPosts && Object.keys(PM.postsMap || {}).length === 0) {
    PM.postsMap = savedPosts;
  }
  if (savedReels && Object.keys(PM.reelsMap || {}).length === 0) {
    PM.reelsMap = savedReels;
  }
  if (savedStories && Object.keys(PM.storiesMap || {}).length === 0) {
    PM.storiesMap = savedStories;
  }
  if (savedNotes && Object.keys(PM.notesMap || {}).length === 0) {
    PM.notesMap = savedNotes;
  }

  // Render everything immediately from cache
  try {
    if (typeof updateNavAndHeaderAvatars === "function") updateNavAndHeaderAvatars();
    if (typeof refreshNicknameLabels === "function") refreshNicknameLabels();
    if (typeof renderStoriesBar === "function") renderStoriesBar();
    if (typeof renderNotesStrip === "function") renderNotesStrip();
    if (typeof renderHomeFeed === "function") renderHomeFeed();
    if (typeof renderExploreGrid === "function") renderExploreGrid();
    if (typeof renderProfilePage === "function" && PM.currentUser) renderProfilePage(PM.currentUser.uid);
    if (typeof renderAllMessages === "function") renderAllMessages();
    if (typeof renderDmInbox === "function") renderDmInbox();
  } catch (_) {}
}

/* ===================== 4. OFFLINE OUTBOX (AUTO-SEND ON RECONNECT) ===================== */
function mergeOutboxIntoRenderedChat(preserveScroll = false) {
  if (!offlineOutbox.length || !PM.currentUser) return;
  const list = document.getElementById("messagesList");
  if (!list) return;

  // Remove any previously injected pending nodes to prevent duplicates
  list.querySelectorAll(".offline-pending-row").forEach(el => el.remove());

  offlineOutbox.forEach((m) => {
    const row = document.createElement("div");
    row.className = "msg-row me offline-pending-row";

    if (m.replyTo && m.replyTo.text) {
      const q = document.createElement("div");
      q.className = "msg-reply-quote";
      q.textContent = `${m.replyTo.senderName}: ${m.replyTo.text}`;
      row.appendChild(q);
    }

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble" + (m.effect && m.effect !== "gift" ? ` effect-${m.effect}` : "");
    bubble.style.opacity = "0.86";
    bubble.textContent = m.text || (m.type === "reel" ? "🎬 Instagram Reel (Pending)" : "");
    row.appendChild(bubble);

    const meta = document.createElement("div");
    meta.className = "msg-meta";
    meta.innerHTML = `${formatShortTime(m.timestamp)} • <span style="color:#f59e0b;font-weight:600;">🕒 Offline (Auto-send)</span>`;
    row.appendChild(meta);

    list.appendChild(row);
  });

  if (!preserveScroll && PM.inChatRoom && typeof scrollToBottom === "function") scrollToBottom();
}

let flushingOutbox = false;
async function flushOfflineOutbox() {
  if (flushingOutbox || !navigator.onLine || !PM.currentUser || PM.currentUser._offline) return;
  const items = await idbGetAllOutbox();
  if (!items.length) return;
  flushingOutbox = true;

  let sentCount = 0;
  try {
    for (const item of items) {
      const { localId, ...cleanPayload } = item;
      await db.ref("messages").push(cleanPayload);
      if (typeof notifyPeerIfOutsideChat === "function") notifyPeerIfOutsideChat(cleanPayload);
      await idbDeleteOutbox(localId);
      sentCount++;
    }
    offlineOutbox = await idbGetAllOutbox();
    if (sentCount > 0) {
      showToast(`✅ ${sentCount} offline message${sentCount > 1 ? "s" : ""} sent!`);
      if (typeof renderAllMessages === "function") renderAllMessages();
    }
  } catch (_) {
  } finally {
    flushingOutbox = false;
  }
}

/* ===================== 5. NETWORK STATUS BANNER ===================== */
function updateOfflineBanner() {
  const banner = document.getElementById("offlineBanner");
  if (!banner) return;
  const isOffline = !navigator.onLine;
  banner.classList.toggle("hidden", !isOffline);
}

window.addEventListener("online", () => {
  updateOfflineBanner();
  showToast("🟢 Back online! Syncing...");
  flushOfflineOutbox();
  setTimeout(() => queueMediaForOfflineCache(collectRecentMediaUrls()), 2000);
});

window.addEventListener("offline", () => {
  updateOfflineBanner();
  showToast("📡 Offline Mode — Purani chats & media saved hain");
});

/* ===================== 6. STORAGE STATS MODAL ===================== */
async function openOfflineStorageModal() {
  closeModal("settingsModal");
  const statsEl = document.getElementById("offlineStatsText");
  openModal("offlineStorageModal");
  if (statsEl) statsEl.textContent = "Calculating saved offline data...";

  const msgCount = Object.keys(PM.messagesMap || {}).length;
  const postCount = Object.keys(PM.postsMap || {}).length;
  const reelCount = Object.keys(PM.reelsMap || {}).length;
  let mediaFilesCount = 0;
  let usageMb = "—";

  try {
    if ("caches" in window) {
      const mc = await caches.open("pm-media-v3");
      const keys = await mc.keys();
      mediaFilesCount = keys.length;
    }
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageMb = ((est.usage || 0) / (1024 * 1024)).toFixed(1) + " MB";
    }
  } catch (_) {}

  if (statsEl) {
    statsEl.innerHTML = `
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
        <div style="background:#222;padding:10px;border-radius:12px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#fff;">${msgCount}</div>
          <div style="font-size:11px;color:#a8a8a8;">Saved Messages</div>
        </div>
        <div style="background:#222;padding:10px;border-radius:12px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#fff;">${mediaFilesCount}</div>
          <div style="font-size:11px;color:#a8a8a8;">Offline Photos/Videos</div>
        </div>
        <div style="background:#222;padding:10px;border-radius:12px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#fff;">${postCount + reelCount}</div>
          <div style="font-size:11px;color:#a8a8a8;">Posts &amp; Reels</div>
        </div>
        <div style="background:#222;padding:10px;border-radius:12px;text-align:center;">
          <div style="font-size:18px;font-weight:700;color:#38bdf8;">${usageMb}</div>
          <div style="font-size:11px;color:#a8a8a8;">Phone Storage Used</div>
        </div>
      </div>
      <div style="font-size:12px;color:#a8a8a8;line-height:1.5;">
        Bina data ke bhi purani chats, voice notes, photos aur cached videos smoothly dikhenge. Offline me likha message net aate hi auto-send ho jayega.
      </div>`;
  }
}

async function syncAllMediaOfflineNow() {
  if (!navigator.onLine) {
    showToast("Sync ke liye data on karein");
    return;
  }
  const btn = document.getElementById("syncOfflineNowBtn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Caching Media...";
  }
  prefetchedMediaSet.clear();
  const urls = collectRecentMediaUrls();
  if ("caches" in window) {
    const cache = await caches.open("pm-media-v3");
    let done = 0;
    for (const u of urls) {
      try {
        const hit = await cache.match(u);
        if (!hit) {
          const res = await fetch(u, { mode: "cors" });
          if (res.ok && res.status === 200) {
            const len = parseInt(res.headers.get("Content-Length") || "0", 10);
            if (len <= 25 * 1024 * 1024) await cache.put(u, res);
          }
        }
        done++;
      } catch (_) {}
    }
    showToast(`✅ ${done} media files saved offline!`);
  }
  if (btn) {
    btn.disabled = false;
    btn.textContent = "💾 Save All Recent Media Offline";
  }
  openOfflineStorageModal();
}

/* ===================== 7. CLEAN HOOKS INTO PHASE 1 ENGINE ===================== */
function installOfflineHooks() {
  // 1) Wrap enterPrivateAppFlow -> Save/Restore Offline Session + Hydrate IndexedDB
  const _origEnter = window.enterPrivateAppFlow;
  window.enterPrivateAppFlow = function () {
    if (PM.currentUser && !PM.currentUser._offline) {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        uid: PM.currentUser.uid,
        email: PM.currentUser.email || "",
        peerUid: PM.peerUid
      }));
    } else if (!PM.currentUser && !navigator.onLine) {
      try {
        const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
        if (saved && ALLOWED_UIDS.includes(saved.uid)) {
          PM.currentUser = { uid: saved.uid, email: saved.email, _offline: true };
          resolveUserIdentities(PM.currentUser);
        }
      } catch (_) {}
    }

    _origEnter();

    if (PM.currentUser) {
      hydrateFromOfflineDB();
      if (navigator.onLine && !PM.currentUser._offline) {
        setTimeout(flushOfflineOutbox, 1200);
      }
    }
  };

  // 2) Wrap renderAllMessages -> Mirror Messages + Prefetch Media + Show Offline Outbox
  const _origRenderMsgs = window.renderAllMessages;
  window.renderAllMessages = function (...args) {
    _origRenderMsgs(...args);
    mergeOutboxIntoRenderedChat(!!args[0]);
    if (PM.messagesMap && Object.keys(PM.messagesMap).length) {
      scheduleIdbSave("messages", () => PM.messagesMap);
      scheduleIdbSave("media_sync", () => {
        queueMediaForOfflineCache(collectRecentMediaUrls());
        return Date.now();
      });
    }
  };

  // 3) Mirror Feed, Reels, Stories, Notes, Profiles, Nicknames, Chat Theme
  const _origHome = window.renderHomeFeed;
  window.renderHomeFeed = function () {
    _origHome();
    if (PM.postsMap) scheduleIdbSave("posts", () => PM.postsMap);
  };

  const _origReels = window.renderReelsFeed;
  window.renderReelsFeed = function () {
    _origReels();
    if (PM.reelsMap) scheduleIdbSave("reels", () => PM.reelsMap);
  };

  const _origStories = window.renderStoriesBar;
  window.renderStoriesBar = function () {
    _origStories();
    if (PM.storiesMap) scheduleIdbSave("stories", () => PM.storiesMap);
  };

  const _origNotes = window.renderNotesStrip;
  window.renderNotesStrip = function () {
    _origNotes();
    if (PM.notesMap) scheduleIdbSave("notes", () => PM.notesMap);
  };

  const _origProfile = window.renderProfilePage;
  window.renderProfilePage = function (uid) {
    _origProfile(uid);
    if (PM.profiles) scheduleIdbSave("profiles", () => PM.profiles);
    if (PM.nicknames) scheduleIdbSave("nicknames", () => PM.nicknames);
  };

  const _origSetTheme = window.setChatTheme;
  window.setChatTheme = function (theme) {
    idbSet("chatTheme", theme);
    _origSetTheme(theme);
  };

  // 4) Wrap sendTextMessage -> Queue in IndexedDB Outbox when Offline!
  const _origSendText = window.sendTextMessage;
  window.sendTextMessage = function (effectName = null, customText = null) {
    if (navigator.onLine) {
      return _origSendText(effectName, customText);
    }
    const input = document.getElementById("msgInput");
    const text = (customText !== null ? customText : input.value).trim();
    if (!text || !PM.currentUser) return;

    const item = {
      localId: "off_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      sender: PM.currentUser.uid,
      type: "text",
      text,
      timestamp: Date.now(),
      delivered: false,
      seen: false
    };
    if (effectName) item.effect = effectName;
    if (typeof replyTarget !== "undefined" && replyTarget) item.replyTo = replyTarget;

    offlineOutbox.push(item);
    idbPutOutbox(item);

    input.value = "";
    document.getElementById("sendTextBtn").classList.add("hidden");
    document.getElementById("quickHeartBtn").classList.remove("hidden");
    document.getElementById("micBtn").classList.remove("hidden");
    if (typeof clearReply === "function") clearReply();

    mergeOutboxIntoRenderedChat();
    showToast("🕒 Offline saved — net aate hi send ho jayega");
  };

  // 5) Wrap sendQuickHeart for Offline Outbox
  const _origQuickHeart = window.sendQuickHeart;
  window.sendQuickHeart = function () {
    if (navigator.onLine) return _origQuickHeart();
    window.sendTextMessage("love", "❤️");
  };

  // 6) Friendly message for photo/video/voice upload when Offline
  const _origMediaUp = window.handleMediaUpload;
  window.handleMediaUpload = function (e) {
    if (!navigator.onLine) {
      e.target.value = "";
      showToast("📡 Photo/Video bhejne ke liye data on karein");
      return;
    }
    return _origMediaUp(e);
  };

  const _origVoiceRec = window.startVoiceRecording;
  window.startVoiceRecording = function () {
    if (!navigator.onLine) {
      showToast("📡 Voice note bhejne ke liye data on karein");
      return;
    }
    return _origVoiceRec();
  };

  // 7) Wipe Offline Data securely on explicit Log Out
  const _origLogout = window.handleLogout;
  window.handleLogout = async function () {
    await clearAllOfflineData();
    return _origLogout();
  };

  // 8) Flush outbox when Firebase DB connects
  db.ref(".info/connected").on("value", (snap) => {
    if (snap.val() === true) {
      flushOfflineOutbox();
    }
  });

  // 9) Offline Cold-Boot Safety Fallback (if Firebase Auth stalls while offline)
  setTimeout(() => {
    if (!PM.bootDone && !navigator.onLine) {
      try {
        const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
        if (saved && ALLOWED_UIDS.includes(saved.uid)) {
          PM.bootDone = true;
          PM.currentUser = { uid: saved.uid, email: saved.email, _offline: true };
          resolveUserIdentities(PM.currentUser);
          const splash = document.getElementById("bootSplash");
          if (splash) splash.classList.add("hidden");
          window.enterPrivateAppFlow();
        }
      } catch (_) {}
    }
  }, 1600);

  // 10) Handle PWA Shortcuts (?open=chat or ?open=reels)
  const openShortcut = new URLSearchParams(window.location.search).get("open");
  if (openShortcut === "chat" || openShortcut === "reels") {
    const checkReady = setInterval(() => {
      if (PM.appInitialized && document.getElementById("birthdayPortal").classList.contains("hidden")) {
        clearInterval(checkReady);
        if (openShortcut === "chat") openChatRoom();
        else if (openShortcut === "reels") switchTab("reels");
      }
    }, 300);
    setTimeout(() => clearInterval(checkReady), 8000);
  }
}

/* Boot Phase 2 Offline Layer */
registerOfflineSW();
installOfflineHooks();
window.addEventListener("DOMContentLoaded", updateOfflineBanner);
