/* =====================================================================
   P.M. PRIVATE INSTAGRAM WORLD — CONFIG.JS (AUTO IDENTITY SYNC FIX)
   Firebase + Cloudinary + VAPID + Auto Email-Matched Verified Profiles
===================================================================== */

const firebaseConfig = {
  apiKey: "AIzaSyDve4nzI29Qe1l0BvlUbdFHdaIk5cyjHTo",
  authDomain: "pm-portal-fddd1.firebaseapp.com",
  databaseURL: "https://pm-portal-fddd1-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "pm-portal-fddd1",
  storageBucket: "pm-portal-fddd1.firebasestorage.app",
  messagingSenderId: "451784369219",
  appId: "1:451784369219:web:82a60ad5f062d6932fa0f6",
  measurementId: "G-YJ7XZ326FY"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.database();

// Keep user logged in persistently until manual Log Out
auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});

// Strict 2-User Access Lock (Auto-matched to Piyush/Monika on login via email)
const ALLOWED_UIDS = [
  "HPMiO3RjajQncJPJugVbeAMIyVP2",
  "mJzww4bY1uOYCvBzC5FoBdhvZXW2"
];
let MONIKA_UID = "HPMiO3RjajQncJPJugVbeAMIyVP2";
let PIYUSH_UID = "mJzww4bY1uOYCvBzC5FoBdhvZXW2";

// Cloudinary HD Media Upload Config
const CLOUDINARY_CLOUD = "ygsmcv6r";
const CLOUDINARY_PRESET = "pm_media";

// Firebase Web Push VAPID Public Key (Used in Phase 3 FCM Background Push)
const FCM_VAPID_KEY = "BOF5yG-9U1e7CyUJIWNdv3maAKOitkdtbWFbrkyWpHagHmTpbgaQadb2yNhrXao3MUOHrROI6VDoXmp-LE4GGqM";
// ⬇️ YAHAN APNA GOOGLE APPS SCRIPT "/exec" URL PASTE KAREIN (Phase 3 Part 1)
const PUSH_SERVER_URL = "https://script.google.com/macros/s/AKfycbyOkqjrCzU6k5ICx-lSjR0LtJiKDppP9bJg186D_aqxcxjt3LrUzr_S7g5p4zy_6Zxh/exec";
const PUSH_APP_SECRET = "PM_23092021_SECRET_KEY";

// Monika's 6 background photos uploaded in repo (used for Birthday & soft Chat backdrop only)
const BG_PHOTOS = ["bg1.jpg", "bg2.jpg", "bg3.jpg", "bg4.jpg", "bg5.jpg", "bg6.jpg"];

// WebRTC ICE Servers
const ICE_SERVERS = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" }
  ]
};

// Role-Based Profile Templates (Never hardcoded to a wrong UID!)
const PROFILE_TEMPLATES = {
  piyush: {
    role: "piyush",
    username: "piyush_royal_26",
    displayName: "Piyush ❤️",
    verified: true,
    vip: true,
    bio: "|| Hanumant Sadha sahayte ||\n|| Sita Ram ||",
    tags: ["piyush__royal_26", "Prof Sage"],
    followersCount: 149,
    followingCount: 8,
    avatar: "",
    highlights: []
  },
  monika: {
    role: "monika",
    username: "bequeen899",
    displayName: "Beauty queen",
    verified: true,
    vip: true,
    bio: "Betuu jiiii 🥰✨",
    tags: ["Beauty queen", "P.M. VIP"],
    followersCount: 135,
    followingCount: 137,
    avatar: "bg1.jpg",
    highlights: [
      { id: "hl_jaan", title: "jaan ❤️", cover: "bg1.jpg", items: ["bg1.jpg", "bg2.jpg", "bg3.jpg"] },
      { id: "hl_yaar", title: "yaar ❤️❤️", cover: "bg5.jpg", items: ["bg4.jpg", "bg5.jpg", "bg6.jpg"] }
    ]
  }
};

let DEFAULT_PROFILES = {};

// Shared App State across all modular files
const PM = {
  currentUser: null,
  myRole: null,           // "piyush" | "monika"
  peerUid: null,
  activeTab: "home",      // home | reels | dm | explore | profile
  inChatRoom: false,      // true ONLY when inside active DM chat room & tab visible
  appInitialized: false,
  bootDone: false,
  profiles: {},
  nicknames: {},
  myPrivacy: {
    showOnline: true,
    showLastSeen: true,
    showSeen: true,
    showTyping: true,
    notifications: true
  },
  peerPrivacy: {
    showOnline: true,
    showLastSeen: true,
    showSeen: true,
    showTyping: true
  },
  peerStatus: null,
  messagesMap: {},
  postsMap: {},
  reelsMap: {},
  storiesMap: {},
  notesMap: {}
};

function rebuildIdentityDefaults() {
  DEFAULT_PROFILES = {
    [PIYUSH_UID]: JSON.parse(JSON.stringify(PROFILE_TEMPLATES.piyush)),
    [MONIKA_UID]: JSON.parse(JSON.stringify(PROFILE_TEMPLATES.monika))
  };
  PM.profiles = JSON.parse(JSON.stringify(DEFAULT_PROFILES));
  PM.nicknames = {
    [MONIKA_UID]: "Betuu jiiii 🥰",
    [PIYUSH_UID]: "Piyush ❤️"
  };
}
rebuildIdentityDefaults();

/* ===================== AUTO-DETECT PIYUSH vs MONIKA FROM LOGIN EMAIL ===================== */
function resolveUserIdentities(user) {
  if (!user || !ALLOWED_UIDS.includes(user.uid)) return;
  const email = (user.email || "").toLowerCase();
  const otherUid = ALLOWED_UIDS.find(u => u !== user.uid);

  const isMonika = email.includes("monika") || email.includes("mona") || email.includes("bequeen") || email.includes("betu");
  const isPiyush = email.includes("piyush") || email.includes("royal");

  if (isMonika) {
    MONIKA_UID = user.uid;
    PIYUSH_UID = otherUid;
    PM.myRole = "monika";
  } else if (isPiyush) {
    PIYUSH_UID = user.uid;
    MONIKA_UID = otherUid;
    PM.myRole = "piyush";
  } else {
    // Fallback if email has neither keyword
    PM.myRole = (user.uid === MONIKA_UID) ? "monika" : "piyush";
  }

  PM.peerUid = otherUid;
  rebuildIdentityDefaults();
}

/* ===================== COMMON HELPERS ===================== */
function showToast(msg) {
  const box = document.getElementById("toastBox");
  if (!box) return;
  box.textContent = msg;
  box.classList.add("show");
  clearTimeout(box._t);
  box._t = setTimeout(() => box.classList.remove("show"), 2600);
}

function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("hidden");
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("hidden");
}

function closeModalOnBg(e, id) {
  if (e.target.id === id) closeModal(id);
}

function formatSec(s) {
  s = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? "0" : ""}${r}`;
}

function formatShortTime(ts) {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

function timeAgo(ts) {
  if (!ts) return "just now";
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const day = Math.floor(hr / 24);
  return `${day}d`;
}

function getProfile(uid) {
  return PM.profiles[uid] || DEFAULT_PROFILES[uid] || {
    username: "pm_user", displayName: "User", verified: true, vip: true, avatar: "", bio: ""
  };
}

function getDisplayName(uid) {
  return PM.nicknames[uid] || getProfile(uid).displayName || "User";
}

function verifiedBadgeHtml(profile) {
  const p = profile || {};
  let html = p.verified !== false ? `<span class="verified-badge" title="Verified">✓</span>` : "";
  if (p.vip !== false) html += `<span class="vip-crown-pill">👑 VIP</span>`;
  return html;
}

function extractInstagramEmbedUrl(rawText) {
  if (!rawText) return null;
  const m = rawText.match(/https?:\/\/(?:www\.)?instagram\.com\/(reel|reels|p)\/([A-Za-z0-9_-]+)/i);
  if (!m) return null;
  const type = m[1].toLowerCase() === "p" ? "p" : "reel";
  return {
    code: m[2],
    originalUrl: `https://www.instagram.com/${type}/${m[2]}/`,
    embedUrl: `https://www.instagram.com/${type}/${m[2]}/embed/`
  };
}

async function uploadToCloudinary(fileOrBlob, resourceType = "auto") {
  const fd = new FormData();
  fd.append("file", fileOrBlob);
  fd.append("upload_preset", CLOUDINARY_PRESET);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/${resourceType}/upload`, {
    method: "POST",
    body: fd
  });
  const data = await res.json();
  if (!data.secure_url) throw new Error(data.error?.message || "Upload failed");
  return data.secure_url;
}

/* ===================== PRESENCE & SMART inChat TRACKER ===================== */
function updateMyPresence(stateOverride = null) {
  if (!PM.currentUser) return;
  const isVisible = document.visibilityState === "visible";
  const state = stateOverride || (isVisible ? "online" : "background");
  const inChat = isVisible && PM.inChatRoom && state === "online";

  db.ref(`status/${PM.currentUser.uid}`).update({
    state,
    inChat,
    lastSeen: firebase.database.ServerValue.TIMESTAMP
  }).catch(() => {});
}

document.addEventListener("visibilitychange", () => {
  if (!PM.currentUser) return;
  updateMyPresence();
  if (document.visibilityState === "visible" && PM.inChatRoom && typeof markVisibleMessagesSeen === "function") {
    markVisibleMessagesSeen();
  }
});

// Native Android APK FLAG_SECURE hook (Active automatically inside Phase 3 APK)
function syncNativeFlagSecure() {
  try {
    if (window.PMAndroid && typeof window.PMAndroid.enableFlagSecure === "function") {
      window.PMAndroid.enableFlagSecure(true);
    }
  } catch (_) {}
}
window.addEventListener("DOMContentLoaded", syncNativeFlagSecure);
