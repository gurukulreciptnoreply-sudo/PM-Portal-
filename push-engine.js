/* =====================================================================
   P.M. PRIVATE WORLD — PUSH-ENGINE.JS (PHASE 3, PART 1)
   - Registers Web FCM Token using existing ./sw.js (GitHub Pages subpath safe)
   - Saves FCM Token to Firebase RTDB: fcmTokens/{uid}/{tokenKey}
   - Sends Background Push via Google Apps Script ONLY when peer is OUTSIDE chat
   - Opens Chat Room immediately when user taps a Push Notification
===================================================================== */

let fcmMessaging = null;
let currentFcmTokenKey = null;

function hashTokenKey(token) {
  let h = 0;
  for (let i = 0; i < token.length; i++) {
    h = ((h << 5) - h) + token.charCodeAt(i);
    h |= 0;
  }
  return "tk_" + Math.abs(h).toString(36) + "_" + token.slice(-8).replace(/[^a-zA-Z0-9]/g, "");
}

function syncInChatStateToSW(isInChat) {
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: "IN_CHAT_STATE",
        inChat: !!isInChat
      });
    }
  } catch (_) {}
}

function updatePushBannerVisibility() {
  const banner = document.getElementById("dmPushBanner");
  const settingsBtn = document.getElementById("enablePushSettingsBtn");
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    if (banner) banner.classList.add("hidden");
    return;
  }
  const perm = Notification.permission;
  if (banner) {
    banner.classList.toggle("hidden", perm === "granted" || localStorage.getItem("pm_push_banner_hide") === "1");
  }
  if (settingsBtn) {
    settingsBtn.textContent = perm === "granted"
      ? "🔔 Test Background Notification"
      : "🔔 Enable Background Notifications";
  }
}

async function registerFcmToken(silent = true) {
  if (!PM.currentUser || PM.currentUser._offline) return null;
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return null;
  if (Notification.permission !== "granted") {
    updatePushBannerVisibility();
    return null;
  }

  try {
    if (!firebase.messaging || !firebase.messaging.isSupported()) return null;
    fcmMessaging = fcmMessaging || firebase.messaging();

    const reg = await navigator.serviceWorker.ready;
    const token = await fcmMessaging.getToken({
      vapidKey: FCM_VAPID_KEY,
      serviceWorkerRegistration: reg
    });

    if (token) {
      currentFcmTokenKey = hashTokenKey(token);
      await db.ref(`fcmTokens/${PM.currentUser.uid}/${currentFcmTokenKey}`).set({
        token: token,
        platform: window.PMAndroid ? "apk" : "web",
        updatedAt: Date.now()
      });
      updatePushBannerVisibility();
      if (!silent) showToast("🔔 Background Notifications ON ✓");
      return token;
    }
  } catch (err) {
    if (!silent) showToast("Notification setup me error aaya. HTTPS & Chrome check karein.");
  }
  return null;
}

async function requestPushPermissionAndRegister() {
  if (!("Notification" in window)) {
    showToast("Is browser me Push Notifications support nahi hai.");
    return;
  }

  // If already granted, trigger a live self-test push!
  if (Notification.permission === "granted") {
    const tok = await registerFcmToken(true);
    if (!PUSH_SERVER_URL) {
      showToast("⚠️ Pehle config.js me Apps Script URL paste karein");
      return;
    }
    if (!tok) {
      showToast("Token generate nahi hua, page refresh karke try karein");
      return;
    }
    sendPushRelayRequest({
      toUid: PM.currentUser.uid,
      fromUid: PM.currentUser.uid,
      title: "P.M. Notification Active 🔔",
      body: "Ab app band hone par bhi turant notification aayega ❤️",
      msgType: "text",
      isTest: true
    });
    showToast("🔔 Test notification bheja gaya hai...");
    return;
  }

  try {
    const res = await Notification.requestPermission();
    updatePushBannerVisibility();
    if (res === "granted") {
      await registerFcmToken(false);
    } else {
      showToast("Chrome Settings me Notification Allow karein");
    }
  } catch (_) {
    showToast("Permission allow nahi ho payi");
  }
}

function dismissPushBanner() {
  localStorage.setItem("pm_push_banner_hide", "1");
  const banner = document.getElementById("dmPushBanner");
  if (banner) banner.classList.add("hidden");
}

function sendPushRelayRequest(payloadObj) {
  if (!PUSH_SERVER_URL || !navigator.onLine) return;
  const bodyObj = {
    secret: typeof PUSH_APP_SECRET !== "undefined" ? PUSH_APP_SECRET : "PM_23092021_SECRET_KEY",
    ...payloadObj
  };
  fetch(PUSH_SERVER_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(bodyObj)
  }).catch(() => {});
}

/* ===================== HOOKS INTO CHAT, FEED & SERVICE WORKER ===================== */
function installPushEngineHooks() {
  // 1) Override notifyPeerIfOutsideChat with Apps Script secret + smart inChat check
  window.notifyPeerIfOutsideChat = function (msgPayload) {
    if (!PUSH_SERVER_URL || !PM.currentUser || !PM.peerUid) return;
    const isCall = msgPayload && msgPayload.type === "call";
    const peerInChat = !!(PM.peerStatus && PM.peerStatus.state === "online" && PM.peerStatus.inChat === true);

    // Client-side fast check (Apps Script also double-checks RTDB!)
    if (!isCall && peerInChat) return;

    const senderName = getDisplayName(PM.currentUser.uid);
    const body = isCall
      ? `📞 Incoming ${msgPayload.callType === "video" ? "Video" : "Audio"} Call...`
      : (typeof getPreviewBody === "function" ? getPreviewBody(msgPayload) : "New message ❤️");

    sendPushRelayRequest({
      toUid: PM.peerUid,
      fromUid: PM.currentUser.uid,
      title: senderName,
      body: body,
      msgType: (msgPayload && msgPayload.type) || "text"
    });
  };

  // 2) Hook openChatRoom & closeChatRoom so sw.js always knows live inChat state
  const _origOpenChat = window.openChatRoom;
  window.openChatRoom = function () {
    _origOpenChat();
    syncInChatStateToSW(true);
  };

  const _origCloseChat = window.closeChatRoom;
  window.closeChatRoom = function () {
    _origCloseChat();
    syncInChatStateToSW(false);
  };

  // 3) Hook sharePostToDm, shareReelToDm & saveIgReelLink so shared Posts/Reels also push-notify peer
  if (typeof window.sharePostToDm === "function") {
    const _origSharePost = window.sharePostToDm;
    window.sharePostToDm = function (postId) {
      const p = PM.postsMap[postId];
      _origSharePost(postId);
      if (p) window.notifyPeerIfOutsideChat({ type: p.mediaType === "video" ? "video" : "image" });
    };
  }

  if (typeof window.shareReelToDm === "function") {
    const _origShareReel = window.shareReelToDm;
    window.shareReelToDm = function (reelId) {
      const r = PM.reelsMap[reelId];
      _origShareReel(reelId);
      if (r) window.notifyPeerIfOutsideChat({ type: "reel" });
    };
  }

  if (typeof window.saveIgReelLink === "function") {
    const _origSaveIg = window.saveIgReelLink;
    window.saveIgReelLink = function (alsoSendDm) {
      const hadUrl = !!extractInstagramEmbedUrl(document.getElementById("igReelUrlInput")?.value.trim());
      _origSaveIg(alsoSendDm);
      if (alsoSendDm && hadUrl) window.notifyPeerIfOutsideChat({ type: "reel" });
    };
  }

  // 4) Hook initChatEngine to auto-register FCM token right after login
  const _origInitChat = window.initChatEngine;
  window.initChatEngine = function () {
    _origInitChat();
    updatePushBannerVisibility();
    setTimeout(() => registerFcmToken(true), 1500);
  };

  // 5) Hook handleLogout to remove this device's FCM token so logged-out device stops receiving alerts
  const _origLogout = window.handleLogout;
  window.handleLogout = async function () {
    if (PM.currentUser && currentFcmTokenKey) {
      await db.ref(`fcmTokens/${PM.currentUser.uid}/${currentFcmTokenKey}`).remove().catch(() => {});
    }
    return _origLogout();
  };

  // 6) Hook Native Android APK FCM token injection (Used in Phase 3 Part 2 APK)
  window.registerNativeFcmToken = function (nativeToken) {
    if (!nativeToken || !PM.currentUser) return;
    const key = hashTokenKey(nativeToken);
    db.ref(`fcmTokens/${PM.currentUser.uid}/${key}`).set({
      token: nativeToken,
      platform: "android_apk",
      updatedAt: Date.now()
    }).catch(() => {});
  };

  // 7) Listen for Notification Click message from sw.js -> Open Chat immediately
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("message", (event) => {
      if (event.data && event.data.type === "OPEN_CHAT") {
        if (typeof openChatRoom === "function" && PM.currentUser) {
          openChatRoom();
        }
      }
    });
  }
}

installPushEngineHooks();
window.addEventListener("DOMContentLoaded", updatePushBannerVisibility);
