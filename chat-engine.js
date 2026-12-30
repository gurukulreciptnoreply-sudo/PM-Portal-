/* =====================================================================
   P.M. PRIVATE WORLD — CHAT-ENGINE.JS (FINAL CLEAN)
   Auth Boot, Smart In-Chat Notifications, Real-Time DM, IG Reels in Chat,
   Swipe Reply, 8 Effects, HD Media, Voice Notes, WebRTC Calls & Privacy
===================================================================== */

let knownMsgIds = new Set();
let initialMessagesLoaded = false;
let selectedMsgId = null;
let replyTarget = null;
let lastTapTime = 0;
let lastTapId = null;
let deferredPwaPrompt = null;

// Lifetime Chat Pagination + Hide Mode (Last 10 Only, Zero Deletion)
let chatHideMode = localStorage.getItem("pm_chat_hide_10") === "1";
let visibleMsgLimit = 100;

// Mobile Hardware/Gesture Back Button 1-Step Handler
let lastBackExitTime = 0;
let backGuardReady = false;

function ensureBackGuard() {
  try {
    if (!history.state || !history.state.pmBackGuard) {
      history.pushState({ pmBackGuard: 1 }, "");
    }
    backGuardReady = true;
  } catch (_) {}
}

function handleAppBackStep() {
  // 1) Fullscreen Image Lightbox
  const lb = document.getElementById("imgLightbox");
  if (lb && !lb.classList.contains("hidden")) {
    lb.classList.add("hidden");
    return true;
  }

  // 2) Fullscreen Story Viewer
  const sv = document.getElementById("storyViewer");
  if (sv && !sv.classList.contains("hidden")) {
    if (typeof closeStoryViewer === "function") closeStoryViewer();
    else sv.classList.add("hidden");
    return true;
  }

  // 3) Any Open Modal (Close top-most open modal)
  const openModals = Array.from(document.querySelectorAll(".modal-backdrop:not(.hidden)"));
  if (openModals.length > 0) {
    openModals[openModals.length - 1].classList.add("hidden");
    return true;
  }

  // 4) Refresh Birthday Overlay
  const bdayRef = document.getElementById("bdayRefreshOverlay");
  if (bdayRef && !bdayRef.classList.contains("hidden")) {
    if (typeof dismissRefreshBday === "function") dismissRefreshBday();
    return true;
  }

  // 5) Birthday Portal Slides -> Step back 1 slide
  const bdayPort = document.getElementById("birthdayPortal");
  if (bdayPort && !bdayPort.classList.contains("hidden")) {
    if (typeof currentSlideIdx !== "undefined" && currentSlideIdx > 0 && typeof changeSlide === "function") {
      changeSlide(-1);
      return true;
    }
    return false;
  }

  // 6) Active Chat Room -> Close Chat Room (return to DM / previous tab)
  const chatEl = document.getElementById("chatApp");
  if (chatEl && !chatEl.classList.contains("hidden")) {
    if (typeof closeChatRoom === "function") closeChatRoom();
    else chatEl.classList.add("hidden");
    return true;
  }

  // 7) Viewing Partner's Profile -> Back to My Profile
  if (
    PM.activeTab === "profile" &&
    PM.currentUser &&
    typeof viewingProfileUid !== "undefined" &&
    viewingProfileUid &&
    viewingProfileUid !== PM.currentUser.uid
  ) {
    viewingProfileUid = PM.currentUser.uid;
    if (typeof renderProfilePage === "function") renderProfilePage(viewingProfileUid);
    return true;
  }

  // 8) Non-Home Tab -> Go 1 step back in Tab Stack
  if (typeof navTabStack !== "undefined" && navTabStack.length > 1) {
    navTabStack.pop();
    const prevTab = navTabStack[navTabStack.length - 1] || "home";
    if (typeof switchTab === "function") switchTab(prevTab, true);
    return true;
  }
  if (PM.activeTab && PM.activeTab !== "home") {
    if (typeof switchTab === "function") switchTab("home", true);
    return true;
  }

  // Already on Home root
  return false;
}

function initMobileBackNavigation() {
  try {
    history.replaceState({ pmRoot: true }, "");
    history.pushState({ pmBackGuard: 1 }, "");
    backGuardReady = true;
  } catch (_) {}

  // Ensure user-gesture backed guard state on Android Chrome
  const armOnGesture = () => {
    if (!history.state || !history.state.pmBackGuard) {
      ensureBackGuard();
    }
  };
  document.addEventListener("pointerdown", armOnGesture, { passive: true });
  document.addEventListener("click", armOnGesture, { passive: true });

  window.addEventListener("popstate", () => {
    const handled = handleAppBackStep();
    if (handled) {
      lastBackExitTime = 0;
      ensureBackGuard();
      return;
    }

    // Double-Back-To-Exit on Home screen (prevents accidental app close)
    const now = Date.now();
    if (now - lastBackExitTime < 2200) {
      // Allow exiting the app on second back press within 2.2s
      return;
    }
    lastBackExitTime = now;
    showToast("Exit karne ke liye ek baar aur Back dabayein");
    ensureBackGuard();
  });

  // Expose hook for Phase 3 Native Android APK onBackPressed()
  window.handleNativeBackPress = handleAppBackStep;
}

window.addEventListener("DOMContentLoaded", initMobileBackNavigation);

/* ===================== CHAT HIDE-10 TOGGLE (NEVER DELETES) ===================== */
function updateChatHideBtnUI() {
  const btn = document.getElementById("chatHideBtn");
  if (!btn) return;
  btn.classList.toggle("hide-active", chatHideMode);
  btn.textContent = chatHideMode ? "🙈" : "👁️";
  btn.title = chatHideMode
    ? "Hidden Mode ON (Last 10) • Tap to Show All"
    : "Hide Old Chat (Show Last 10)";
}

function toggleChatHideMode(forceState = null) {
  chatHideMode = (forceState !== null) ? !!forceState : !chatHideMode;
  localStorage.setItem("pm_chat_hide_10", chatHideMode ? "1" : "0");
  updateChatHideBtnUI();
  renderAllMessages(false, true);
  if (chatHideMode) {
    showToast("🙈 Purani chat hide (Sirf last 10 messages)");
  } else {
    showToast("👁️ Puri lifetime chat show ho gayi");
  }
}

function loadOlderMessages(loadAll = false) {
  if (loadAll) {
    visibleMsgLimit = 1000000;
  } else {
    visibleMsgLimit += 150;
  }
  renderAllMessages(true, false);
}

/* ===================== 1. PWA INSTALL HOOK (READY FOR PHASE 2) ===================== */
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPwaPrompt = e;
  const btn = document.getElementById("installPwaBtn");
  if (btn) btn.classList.remove("hidden");
});

async function triggerPwaInstall() {
  if (!deferredPwaPrompt) {
    showToast("Browser menu → Add to Home screen use karein 📲");
    return;
  }
  deferredPwaPrompt.prompt();
  await deferredPwaPrompt.userChoice;
  deferredPwaPrompt = null;
  const btn = document.getElementById("installPwaBtn");
  if (btn) btn.classList.add("hidden");
  closeModal("settingsModal");
}

/* ===================== 2. AUTHENTICATION & BOOT ROUTING ===================== */
function enterPrivateAppFlow() {
  if (PM.currentUser && ALLOWED_UIDS.includes(PM.currentUser.uid)) {
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("igShell").classList.remove("hidden");
    if (!PM.appInitialized) {
      PM.appInitialized = true;
      initInstagramFeedSync();
      initChatEngine();
    }
  } else {
    document.getElementById("igShell").classList.add("hidden");
    document.getElementById("chatApp").classList.add("hidden");
    document.getElementById("loginScreen").classList.remove("hidden");
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById("loginSubmitBtn");
  const errEl = document.getElementById("loginError");
  errEl.textContent = "";

  let rawUser = document.getElementById("loginUser").value.trim().toLowerCase();
  const pass = document.getElementById("loginPass").value;
  if (!rawUser.includes("@")) rawUser = `${rawUser}@pm.app`;

  btn.disabled = true;
  btn.textContent = "Checking...";
  try {
    await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL);
    const cred = await auth.signInWithEmailAndPassword(rawUser, pass);
    if (!ALLOWED_UIDS.includes(cred.user.uid)) {
      await auth.signOut();
      errEl.textContent = "Access Denied. Sirf Piyush aur Monika allowed hain.";
    }
  } catch (_) {
    errEl.textContent = "Username ya Password galat hai.";
  } finally {
    btn.disabled = false;
    btn.textContent = "Log In";
  }
}

async function handleLogout() {
  closeModal("settingsModal");
  if (PM.currentUser) {
    await db.ref(`status/${PM.currentUser.uid}`).set({
      state: "offline",
      inChat: false,
      typing: false,
      lastSeen: firebase.database.ServerValue.TIMESTAMP
    }).catch(() => {});
  }
  await auth.signOut();
  location.reload();
}

auth.onAuthStateChanged((user) => {
  if (user && ALLOWED_UIDS.includes(user.uid)) {
    PM.currentUser = user;
    resolveUserIdentities(user);
  } else {
    if (user) auth.signOut();
    PM.currentUser = null;
  }

  // Initial Boot after Firebase restores persistent session
  if (!PM.bootDone) {
    PM.bootDone = true;
    const splash = document.getElementById("bootSplash");
    if (splash) splash.classList.add("hidden");

    if (isBdayMode) {
      const rb1 = document.getElementById("replayBdayBtn");
      const rb2 = document.getElementById("homeReplayBdayBtn");
      if (rb1) rb1.classList.remove("hidden");
      if (rb2) rb2.classList.remove("hidden");

      if (!hasSeenFullBdayToday) {
        document.getElementById("birthdayPortal").classList.remove("hidden");
        applyYearlyBirthdayTheme();
      } else {
        enterPrivateAppFlow();
        showRefreshBdayAnimation();
      }
    } else {
      enterPrivateAppFlow();
    }
    return;
  }

  // Subsequent auth transitions
  if (document.getElementById("birthdayPortal").classList.contains("hidden")) {
    enterPrivateAppFlow();
  }
});

/* ===================== 3. CHAT ENGINE INITIALIZATION ===================== */
function refreshNicknameLabels() {
  if (!PM.currentUser) return;
  const peerProf = getProfile(PM.peerUid);
  const pName = getDisplayName(PM.peerUid);
  const badge = verifiedBadgeHtml(peerProf);

  const headName = document.getElementById("peerNameDisplay");
  if (headName) headName.innerHTML = `${escapeHtml(pName)}${badge}`;
  const introName = document.getElementById("introPeerName");
  if (introName) introName.innerHTML = `${escapeHtml(pName)}${badge}`;
  const callName = document.getElementById("callPeerTitle");
  if (callName) callName.textContent = pName;
}

function renderPeerStatus() {
  const st = PM.peerStatus;
  const dot = document.getElementById("peerOnlineDot");
  const lbl = document.getElementById("peerStatusDisplay");
  const typ = document.getElementById("typingIndicator");
  if (!dot || !lbl || !typ) return;

  dot.classList.remove("active", "bg-data");
  typ.classList.remove("show");

  if (!st) {
    lbl.textContent = "Offline";
    return;
  }

  const canShowOnline = PM.peerPrivacy.showOnline !== false;
  const canShowLastSeen = PM.peerPrivacy.showLastSeen !== false;
  const canShowTyping = PM.peerPrivacy.showTyping !== false;

  if (st.state === "online" && canShowOnline) {
    dot.classList.add("active");
    if (st.typing && canShowTyping) {
      lbl.textContent = "Typing...";
      typ.classList.add("show");
      if (PM.inChatRoom) scrollToBottom();
    } else {
      lbl.textContent = st.inChat ? "Active in chat" : "Active now";
    }
  } else if (st.state === "background" && canShowOnline) {
    dot.classList.add("bg-data");
    lbl.textContent = "Data On • Not in App";
  } else {
    if (canShowLastSeen && st.lastSeen) {
      lbl.textContent = "Last seen " + formatShortTime(st.lastSeen);
    } else {
      lbl.textContent = canShowOnline ? "Offline" : "";
    }
  }

  if (typeof renderDmInbox === "function") renderDmInbox();
}

let chatBgTimer = null;
function initChatBgSlideshow() {
  const layer = document.getElementById("chatBgLayer");
  if (!layer || layer.dataset.ready === "1") return;
  layer.dataset.ready = "1";
  const slides = [];
  BG_PHOTOS.forEach((src) => {
    const img = new Image();
    img.onload = () => {
      const div = document.createElement("div");
      div.className = "chat-bg-slide" + (slides.length === 0 ? " active" : "");
      div.style.backgroundImage = `url('${src}')`;
      layer.appendChild(div);
      slides.push(div);
    };
    img.src = src;
  });

  if (chatBgTimer) clearInterval(chatBgTimer);
  let cur = 0;
  chatBgTimer = setInterval(() => {
    if (slides.length < 2) return;
    slides[cur].classList.remove("active");
    cur = (cur + 1) % slides.length;
    slides[cur].classList.add("active");
  }, 7500);
}

function initChatEngine() {
  initChatBgSlideshow();
  refreshNicknameLabels();
  updateChatHideBtnUI();

  // Sync Nicknames (with auto-repair if previously swapped)
  db.ref("settings/nicknames").on("value", (snap) => {
    const val = snap.val();
    if (val) {
      const pNick = String(val[PIYUSH_UID] || "");
      const mNick = String(val[MONIKA_UID] || "");
      const looksSwapped =
        (/betu|mona|monika|beauty/i.test(pNick) && /piyush|royal/i.test(mNick));
      if (looksSwapped) {
        db.ref("settings/nicknames").set({
          [MONIKA_UID]: pNick,
          [PIYUSH_UID]: mNick
        });
        return;
      }
      if (val[MONIKA_UID]) PM.nicknames[MONIKA_UID] = val[MONIKA_UID];
      if (val[PIYUSH_UID]) PM.nicknames[PIYUSH_UID] = val[PIYUSH_UID];
      refreshNicknameLabels();
      if (typeof renderDmInbox === "function") renderDmInbox();
    }
  });

  // Sync My Privacy Settings
  db.ref(`privacy/${PM.currentUser.uid}`).on("value", (snap) => {
    const val = snap.val();
    if (val) PM.myPrivacy = { ...PM.myPrivacy, ...val };
    syncPrivacyCheckboxes();
  });

  // Sync Peer Privacy Settings
  db.ref(`privacy/${PM.peerUid}`).on("value", (snap) => {
    const val = snap.val();
    PM.peerPrivacy = val
      ? { showOnline: true, showLastSeen: true, showSeen: true, showTyping: true, ...val }
      : { showOnline: true, showLastSeen: true, showSeen: true, showTyping: true };
    renderPeerStatus();
  });

  // Presence + inChat Tracker
  const myStatusRef = db.ref(`status/${PM.currentUser.uid}`);
  db.ref(".info/connected").on("value", (snap) => {
    if (snap.val() === true) {
      myStatusRef.onDisconnect().set({
        state: "offline",
        inChat: false,
        typing: false,
        lastSeen: firebase.database.ServerValue.TIMESTAMP
      });
      updateMyPresence();
    }
  });

  // Listen to Peer Status
  db.ref(`status/${PM.peerUid}`).on("value", (snap) => {
    PM.peerStatus = snap.val();
    renderPeerStatus();
  });

  // Listen to Peer Avatar for Chat Header & Call Screen
  db.ref(`profiles/${PM.peerUid}/avatar`).on("value", (snap) => {
    const url = snap.val();
    const fallback = PM.peerUid === MONIKA_UID ? "bg1.jpg" : "";
    const finalSrc = url || fallback;
    const pName = getDisplayName(PM.peerUid);
    if (finalSrc) {
      const imgTag = `<img src="${finalSrc}" onerror="this.remove()">`;
      document.getElementById("peerAvatarBox").innerHTML = imgTag;
      document.getElementById("introAvatarBox").innerHTML = imgTag;
      document.getElementById("callAvatarBox").innerHTML = imgTag;
    } else {
      const letter = (pName || "P")[0].toUpperCase();
      document.getElementById("peerAvatarBox").textContent = letter;
      document.getElementById("introAvatarBox").textContent = letter;
      document.getElementById("callAvatarBox").textContent = letter;
    }
  });

  // Sync Shared Chat Theme (Default Dark Mode)
  db.ref("settings/chatTheme").on("value", (snap) => {
    const theme = snap.val() || "dark";
    const app = document.getElementById("chatApp");
    const wasHidden = app.classList.contains("hidden");
    app.className = `theme-${theme}` + (wasHidden ? " hidden" : "");
  });

  // Listen to Real-Time Messages
  db.ref("messages").on("value", (snap) => {
    const newData = snap.val() || {};
    if (initialMessagesLoaded) {
      Object.entries(newData).forEach(([id, m]) => {
        if (!knownMsgIds.has(id)) {
          knownMsgIds.add(id);
          if (m.sender !== PM.currentUser.uid) {
            handleSmartIncomingAlert(m);
          }
          if (m.effect && m.effect !== "gift" && PM.inChatRoom) {
            triggerChatEffect(m.effect);
          }
        }
      });
    } else {
      Object.keys(newData).forEach(id => knownMsgIds.add(id));
      initialMessagesLoaded = true;
    }
    PM.messagesMap = newData;
    renderAllMessages();
    if (typeof renderDmInbox === "function") renderDmInbox();
  });

  // Input Typing Listener
  let typingTimeout = null;
  const msgInput = document.getElementById("msgInput");
  msgInput.addEventListener("input", () => {
    const hasText = msgInput.value.trim().length > 0;
    document.getElementById("sendTextBtn").classList.toggle("hidden", !hasText);
    document.getElementById("quickHeartBtn").classList.toggle("hidden", hasText);
    document.getElementById("micBtn").classList.toggle("hidden", hasText);

    if (PM.myPrivacy.showTyping !== false) {
      db.ref(`status/${PM.currentUser.uid}/typing`).set(hasText);
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => {
        db.ref(`status/${PM.currentUser.uid}/typing`).set(false);
      }, 2000);
    }
  });

  msgInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendTextMessage();
    }
  });

  listenForCalls();
}

/* ===================== 4. SMART NOTIFICATION LOGIC ===================== */
function playMsgChime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(780, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(1040, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.24);
  } catch (_) {}
}

function getPreviewBody(m) {
  if (m.type === "text") return m.effect === "gift" ? "🎁 Sent a gift message!" : (m.text || "");
  if (m.type === "image") return "📷 Sent a photo";
  if (m.type === "video") return "🎬 Sent a video";
  if (m.type === "audio") return "🎙️ Sent a voice note";
  if (m.type === "reel") return "🎬 Sent a reel";
  if (m.type === "call") return "📞 Call update";
  return "New message";
}

function handleSmartIncomingAlert(m) {
  if (PM.myPrivacy.notifications === false) return;

  const isInsideChatAndVisible = PM.inChatRoom && document.visibilityState === "visible";
  // Rule: If user is INSIDE active chat screen, DO NOT show popup notification!
  if (isInsideChatAndVisible) {
    playMsgChime();
    return;
  }

  // User is OUTSIDE chat (on Home/Reels/Explore/Profile OR App in Background) -> Alert!
  playMsgChime();
  const senderLabel = getDisplayName(m.sender);
  const body = getPreviewBody(m);

  const badge = document.getElementById("navDmBadge");
  if (badge) badge.classList.remove("hidden");

  if (document.visibilityState === "visible") {
    showToast(`💬 ${senderLabel}: ${body.slice(0, 42)}`);
  } else if ("Notification" in window && Notification.permission === "granted") {
    const n = new Notification(senderLabel, { body, icon: "icon.png", badge: "icon.png" });
    n.onclick = () => { window.focus(); openChatRoom(); n.close(); };
  }
}

// Phase 3 Background FCM Relay Hook (Only fires if peer is NOT currently inside chat)
function notifyPeerIfOutsideChat(msgPayload) {
  if (!PUSH_SERVER_URL || !PM.currentUser || !PM.peerUid) return;
  const peerInChat = !!(PM.peerStatus && PM.peerStatus.state === "online" && PM.peerStatus.inChat === true);
  if (peerInChat) return; // Peer is already inside chat -> skip push notification!

  const senderName = getDisplayName(PM.currentUser.uid);
  const body = getPreviewBody(msgPayload);
  fetch(PUSH_SERVER_URL, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      toUid: PM.peerUid,
      title: senderName,
      body
    })
  }).catch(() => {});
}

function markVisibleMessagesSeen() {
  if (!PM.currentUser || !PM.inChatRoom || PM.myPrivacy.showSeen === false) return;
  Object.entries(PM.messagesMap || {}).forEach(([id, m]) => {
    if (m.sender !== PM.currentUser.uid && !m.seen) {
      db.ref(`messages/${id}/seen`).set(true);
    }
  });
}

/* ===================== 5. RENDER MESSAGES & SWIPE-TO-REPLY ===================== */
function renderAllMessages(preserveScroll = false, forceBottom = false) {
  const list = document.getElementById("messagesList");
  if (!list || !PM.currentUser) return;

  const prevScrollHeight = list.scrollHeight;
  const prevScrollTop = list.scrollTop;
  const wasNearBottom = (list.scrollHeight - list.scrollTop - list.clientHeight) < 160;

  const intro = list.querySelector(".chat-intro");
  list.innerHTML = "";

  const allEntries = Object.entries(PM.messagesMap || {})
    .filter(([, m]) => m && !(m.deletedFor && m.deletedFor[PM.currentUser.uid]))
    .sort((a, b) => (a[1].timestamp || 0) - (b[1].timestamp || 0));

  // Mark latest incoming messages delivered/seen cleanly
  allEntries.slice(-40).forEach(([id, m]) => {
    if (m.sender !== PM.currentUser.uid) {
      if (!m.delivered) db.ref(`messages/${id}/delivered`).set(true);
      if (!m.seen && PM.inChatRoom && document.visibilityState === "visible" && PM.myPrivacy.showSeen !== false) {
        db.ref(`messages/${id}/seen`).set(true);
      }
    }
  });

  let entries = allEntries;
  if (chatHideMode) {
    // Hide older messages locally — show ONLY latest 10 (NOTHING is deleted!)
    const hiddenCount = Math.max(0, allEntries.length - 10);
    entries = allEntries.slice(-10);
    if (hiddenCount > 0) {
      const bar = document.createElement("div");
      bar.className = "chat-history-bar hidden-mode";
      bar.innerHTML = `🙈 ${hiddenCount} purane messages hidden • <span class="chat-history-link">Show All</span>`;
      bar.onclick = () => toggleChatHideMode(false);
      list.appendChild(bar);
    }
  } else {
    if (allEntries.length > visibleMsgLimit) {
      const remaining = allEntries.length - visibleMsgLimit;
      entries = allEntries.slice(-visibleMsgLimit);
      const bar = document.createElement("div");
      bar.className = "chat-history-bar";
      bar.innerHTML = `<span>⬆️ Load Older (${remaining} more)</span>`;
      bar.onclick = () => loadOlderMessages(false);

      const allSpan = document.createElement("span");
      allSpan.className = "chat-history-link";
      allSpan.textContent = "Show All";
      allSpan.onclick = (e) => { e.stopPropagation(); loadOlderMessages(true); };
      bar.appendChild(allSpan);

      list.appendChild(bar);
    } else if (intro) {
      list.appendChild(intro);
    }
  }

  let lastDateStr = "";

  entries.forEach(([id, m]) => {

    const dStr = new Date(m.timestamp || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    if (dStr !== lastDateStr) {
      lastDateStr = dStr;
      const div = document.createElement("div");
      div.className = "date-divider";
      div.textContent = dStr;
      list.appendChild(div);
    }

    const isMe = m.sender === PM.currentUser.uid;
    const row = document.createElement("div");
    row.className = `msg-row ${isMe ? "me" : "other"}`;

    const swipeHint = document.createElement("span");
    swipeHint.className = "swipe-reply-hint";
    swipeHint.textContent = "↩️";
    row.appendChild(swipeHint);
    attachSwipeToReply(row, id);

    // Call Log Card
    if (m.type === "call") {
      const card = document.createElement("div");
      card.className = "call-log-bubble";
      const isMissed = m.callStatus === "missed" || m.callStatus === "declined";
      const icon = m.callType === "video" ? "📹" : "📞";
      const label = m.callStatus === "completed"
        ? `${m.callType === "video" ? "Video" : "Audio"} call • ${formatSec(m.duration || 0)}`
        : (m.callStatus === "declined" ? `Declined ${m.callType} call` : `Missed ${m.callType} call`);
      card.innerHTML = `
        <div class="call-log-icon ${isMissed ? "missed" : ""}">${icon}</div>
        <div>
          <div class="call-log-title">${label}</div>
          <div class="call-log-sub">Tap to call back</div>
        </div>`;
      card.onclick = () => startCall(m.callType || "audio");
      row.appendChild(card);

      const meta = document.createElement("div");
      meta.className = "msg-meta";
      meta.textContent = formatShortTime(m.timestamp || Date.now());
      row.appendChild(meta);
      list.appendChild(row);
      return;
    }

    if (m.replyTo && m.replyTo.text) {
      const q = document.createElement("div");
      q.className = "msg-reply-quote";
      q.textContent = `${m.replyTo.senderName}: ${m.replyTo.text}`;
      row.appendChild(q);
    }

    const wrap = document.createElement("div");
    wrap.className = "msg-bubble-wrap";

    const bubble = document.createElement("div");
    const isMedia = m.type === "image" || m.type === "video" || m.type === "reel";
    bubble.className = "msg-bubble" + (isMedia ? " media-bubble" : "");

    if (m.type === "image") {
      const img = document.createElement("img");
      img.src = m.mediaUrl;
      img.className = "msg-img";
      img.loading = "lazy";
      img.onclick = (e) => { e.stopPropagation(); openLightbox(m.mediaUrl); };
      bubble.appendChild(img);
      if (m.caption) {
        const cap = document.createElement("div");
        cap.className = "msg-caption";
        cap.textContent = m.caption;
        bubble.appendChild(cap);
      }
    } else if (m.type === "video") {
      const vid = document.createElement("video");
      vid.src = m.mediaUrl;
      vid.className = "msg-video";
      vid.controls = true;
      vid.playsInline = true;
      vid.preload = "metadata";
      vid.onclick = (e) => e.stopPropagation();
      bubble.appendChild(vid);
      if (m.caption) {
        const cap = document.createElement("div");
        cap.className = "msg-caption";
        cap.textContent = m.caption;
        bubble.appendChild(cap);
      }
    } else if (m.type === "reel") {
      const card = document.createElement("div");
      card.className = "chat-reel-card";
      if (m.source === "instagram" && m.embedUrl) {
        card.innerHTML = `
          <iframe src="${m.embedUrl}" allowtransparency="true" allowfullscreen></iframe>
          <div class="chat-reel-foot">
            <span>🎬 Shared Reel</span>
            <a href="${m.originalUrl || "#"}" target="_blank" style="color:#0095f6;text-decoration:none;font-weight:700;" onclick="event.stopPropagation()">Open ↗</a>
          </div>`;
      } else {
        card.innerHTML = `
          <video src="${m.mediaUrl}" controls playsinline preload="metadata" onclick="event.stopPropagation()"></video>
          <div class="chat-reel-foot">
            <span>🎬 ${escapeHtml(m.caption || "P.M. Reel")}</span>
            <a href="${m.mediaUrl}" target="_blank" download style="color:#0095f6;text-decoration:none;" onclick="event.stopPropagation()">⬇️</a>
          </div>`;
      }
      bubble.appendChild(card);
    } else if (m.type === "audio") {
      bubble.innerHTML = `
        <div class="voice-player">
          <button class="voice-play-btn" onclick="event.stopPropagation(); toggleVoicePlay(this, '${m.mediaUrl}')">▶</button>
          <div class="voice-bars">
            ${[8,14,19,11,17,21,12,16,9,18,13,10].map(h => `<span class="voice-bar" style="height:${h}px"></span>`).join("")}
          </div>
          <span class="voice-dur">${formatSec(m.duration || 0)}</span>
        </div>`;
    } else {
      if (m.effect === "gift" && !m.unwrapped) {
        bubble.classList.add("effect-gift-wrapped");
        bubble.innerHTML = `<span class="gift-ribbon-v"></span>🎁 Tap to unwrap gift`;
        bubble.dataset.wrappedGift = "1";
      } else {
        if (m.effect && m.effect !== "gift") bubble.classList.add(`effect-${m.effect}`);
        else if (m.effect === "gift" && m.unwrapped) bubble.classList.add("effect-confetti");
        bubble.textContent = m.text || "";
      }
    }

    // Long press, double-tap ❤️, single-tap options
    let pressTimer = null;
    bubble.addEventListener("touchstart", () => {
      pressTimer = setTimeout(() => {
        navigator.vibrate?.(18);
        openMsgActions(id);
        pressTimer = null;
      }, 450);
    }, { passive: true });
    bubble.addEventListener("touchend", () => { if (pressTimer) clearTimeout(pressTimer); });
    bubble.addEventListener("touchmove", () => { if (pressTimer) clearTimeout(pressTimer); });

    bubble.onclick = () => {
      if (bubble.dataset.wrappedGift === "1") {
        db.ref(`messages/${id}/unwrapped`).set(true);
        triggerChatEffect("gift");
        return;
      }
      const now = Date.now();
      if (lastTapId === id && now - lastTapTime < 320) {
        selectedMsgId = id;
        reactToMsg("❤️");
        lastTapId = null;
      } else {
        lastTapId = id;
        lastTapTime = now;
        setTimeout(() => {
          if (lastTapId === id) {
            if (m.effect) triggerChatEffect(m.effect);
            else openMsgActions(id);
            lastTapId = null;
          }
        }, 330);
      }
    };

    const moreBtn = document.createElement("button");
    moreBtn.className = "msg-mini-more";
    moreBtn.innerHTML = "⋯";
    moreBtn.onclick = (e) => { e.stopPropagation(); openMsgActions(id); };

    wrap.appendChild(bubble);
    wrap.appendChild(moreBtn);
    row.appendChild(wrap);

    if (m.reactions) {
      const emojis = Object.values(m.reactions).filter(Boolean);
      if (emojis.length) {
        const rb = document.createElement("div");
        rb.className = "msg-reactions";
        rb.textContent = emojis.join(" ");
        row.appendChild(rb);
      }
    }

    const meta = document.createElement("div");
    meta.className = "msg-meta";
    const timeStr = formatShortTime(m.timestamp || Date.now());
    let statusHtml = "";
    if (isMe) {
      if (m.seen) statusHtml = ` • <span class="tick-seen">Seen ✓✓</span>`;
      else if (m.delivered) statusHtml = ` • Delivered ✓✓`;
      else statusHtml = ` • Sent ✓`;
    }
    meta.innerHTML = `${m.edited ? "Edited • " : ""}${timeStr}${statusHtml}`;
    row.appendChild(meta);

    list.appendChild(row);
  });

  if (preserveScroll) {
    list.scrollTop = Math.max(0, list.scrollHeight - prevScrollHeight + prevScrollTop);
  } else if (PM.inChatRoom && (forceBottom || wasNearBottom || prevScrollHeight === 0)) {
    scrollToBottom();
  }
}

function attachSwipeToReply(row, msgId) {
  let sx = 0, sy = 0, dx = 0, swiping = false;
  row.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    dx = 0;
    swiping = false;
  }, { passive: true });

  row.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 1) return;
    const cx = e.touches[0].clientX - sx;
    const cy = e.touches[0].clientY - sy;
    if (!swiping && cx > 14 && Math.abs(cx) > Math.abs(cy) * 1.4) {
      swiping = true;
      row.classList.add("swiping");
    }
    if (swiping && cx > 0) {
      dx = Math.min(68, cx);
      row.style.transform = `translateX(${dx}px)`;
    }
  }, { passive: true });

  row.addEventListener("touchend", () => {
    if (swiping && dx >= 46) {
      navigator.vibrate?.(16);
      startReplyById(msgId);
    }
    row.style.transform = "";
    row.classList.remove("swiping");
    swiping = false;
    dx = 0;
  });
}

function scrollToBottom() {
  const list = document.getElementById("messagesList");
  if (list) list.scrollTop = list.scrollHeight;
}

/* ===================== 6. SENDING TEXT, IG REELS & SPECIAL EFFECTS ===================== */
function sendTextMessage(effectName = null, customText = null) {
  const input = document.getElementById("msgInput");
  const text = (customText !== null ? customText : input.value).trim();
  if (!text || !PM.currentUser) return;

  // Auto-detect public Reel / Post link pasted in chat!
  const igParsed = !effectName ? extractInstagramEmbedUrl(text) : null;
  let payload;
  if (igParsed) {
    payload = {
      sender: PM.currentUser.uid,
      type: "reel",
      source: "instagram",
      embedUrl: igParsed.embedUrl,
      originalUrl: igParsed.originalUrl,
      caption: "Shared Reel 🎬",
      timestamp: Date.now(),
      delivered: false,
      seen: false
    };
  } else {
    payload = {
      sender: PM.currentUser.uid,
      type: "text",
      text,
      timestamp: Date.now(),
      delivered: false,
      seen: false
    };
    if (effectName) payload.effect = effectName;
  }
  if (replyTarget) payload.replyTo = replyTarget;

  db.ref("messages").push(payload);
  notifyPeerIfOutsideChat(payload);

  input.value = "";
  document.getElementById("sendTextBtn").classList.add("hidden");
  document.getElementById("quickHeartBtn").classList.remove("hidden");
  document.getElementById("micBtn").classList.remove("hidden");
  db.ref(`status/${PM.currentUser.uid}/typing`).set(false);
  clearReply();
  setTimeout(scrollToBottom, 50);
}

function sendQuickHeart() {
  if (!PM.currentUser) return;
  const payload = {
    sender: PM.currentUser.uid,
    type: "text",
    text: "❤️",
    effect: "love",
    timestamp: Date.now(),
    delivered: false,
    seen: false
  };
  db.ref("messages").push(payload);
  notifyPeerIfOutsideChat(payload);
}

function openEffectsTray() {
  const cur = document.getElementById("msgInput").value.trim();
  document.getElementById("effectMsgInput").value = cur;
  openModal("effectsModal");
  setTimeout(() => document.getElementById("effectMsgInput").focus(), 120);
}

function sendWithEffect(effectName) {
  const txt = document.getElementById("effectMsgInput").value.trim();
  if (!txt) {
    showToast("Pehle message likho ✨");
    return;
  }
  closeModal("effectsModal");
  sendTextMessage(effectName, txt);
}

let chatEffectAnimId = null;
function triggerChatEffect(effect) {
  const canvas = document.getElementById("chatEffectCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const symbolsMap = {
    love: ["❤️", "💖", "💕", "🥰"],
    fire: ["🔥", "💥", "✨"],
    crackle: ["⚡", "✨", "💙", "💜"],
    confetti: ["🎉", "🎊", "✨", "🎈"],
    gift: ["🎁", "🎉", "💖", "✨"],
    magic: ["✨", "🌟", "💫", "⭐"],
    kiss: ["😘", "💋", "❤️", "💖"],
    butterfly: ["🦋", "🌸", "✨", "💜"]
  };
  const syms = symbolsMap[effect] || ["✨", "❤️"];
  const items = Array.from({ length: 38 }, () => ({
    x: canvas.width * (0.15 + Math.random() * 0.7),
    y: effect === "fire" || effect === "love" || effect === "kiss" ? canvas.height + Math.random() * 60 : canvas.height * 0.45,
    vx: (Math.random() - 0.5) * (effect === "crackle" ? 12 : 7),
    vy: effect === "fire" || effect === "love" || effect === "kiss" ? -(4 + Math.random() * 6) : (Math.random() - 0.75) * 11,
    size: 18 + Math.random() * 18,
    sym: syms[Math.floor(Math.random() * syms.length)],
    life: 65 + Math.random() * 30
  }));

  if (chatEffectAnimId) cancelAnimationFrame(chatEffectAnimId);
  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    items.forEach(p => {
      if (p.life <= 0) return;
      alive = true;
      p.x += p.vx;
      p.y += p.vy;
      if (effect === "confetti" || effect === "gift") p.vy += 0.18;
      p.life--;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / 35);
      ctx.font = `${p.size}px serif`;
      ctx.fillText(p.sym, p.x, p.y);
      ctx.restore();
    });
    if (alive) chatEffectAnimId = requestAnimationFrame(animate);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  animate();
}

/* ===================== 7. MESSAGE ACTIONS (REACT, REPLY, EDIT, REPLACE, DELETE, UNSEND) ===================== */
function openMsgActions(id) {
  selectedMsgId = id;
  const m = PM.messagesMap[id];
  if (!m) return;
  const isMe = m.sender === PM.currentUser.uid;
  const hasCopyable = m.type === "text" || !!m.caption;
  const isMedia = m.type === "image" || m.type === "video";

  document.getElementById("actCopyBtn").classList.toggle("hidden", !hasCopyable);
  document.getElementById("actEditBtn").classList.toggle("hidden", !(isMe && (m.type === "text" || isMedia)));
  document.getElementById("actReplaceMediaBtn").classList.toggle("hidden", !(isMe && isMedia));
  document.getElementById("actUnsendBtn").classList.toggle("hidden", !isMe);
  openModal("msgActionModal");
}

function reactToMsg(emoji) {
  if (!selectedMsgId || !PM.currentUser) return;
  const cur = PM.messagesMap[selectedMsgId]?.reactions?.[PM.currentUser.uid];
  const val = cur === emoji ? null : emoji;
  db.ref(`messages/${selectedMsgId}/reactions/${PM.currentUser.uid}`).set(val);
  closeModal("msgActionModal");
}

function startReplySelected() {
  startReplyById(selectedMsgId);
  closeModal("msgActionModal");
}

function startReplyById(id) {
  const m = PM.messagesMap[id];
  if (!m) return;
  const sName = getDisplayName(m.sender);
  const preview = m.type === "text" ? (m.effect === "gift" && !m.unwrapped ? "🎁 Gift Message" : m.text)
                : (m.type === "image" ? "📷 Photo"
                : (m.type === "video" ? "🎬 Video"
                : (m.type === "reel" ? "🎬 Reel"
                : (m.type === "audio" ? "🎙️ Voice Note" : "📞 Call"))));
  replyTarget = { id, senderName: sName, text: (preview || "").slice(0, 80) };
  document.getElementById("replySenderLabel").textContent = `Replying to ${sName}`;
  document.getElementById("replyTextLabel").textContent = replyTarget.text;
  document.getElementById("replyBar").classList.add("show");
  document.getElementById("msgInput").focus();
}

function clearReply() {
  replyTarget = null;
  document.getElementById("replyBar").classList.remove("show");
}

function copySelectedMsg() {
  const m = PM.messagesMap[selectedMsgId];
  const txt = m ? (m.type === "text" ? m.text : m.caption) : "";
  if (txt) {
    navigator.clipboard?.writeText(txt);
    showToast("Copied!");
  }
  closeModal("msgActionModal");
}

function openEditModal() {
  const m = PM.messagesMap[selectedMsgId];
  if (!m || m.sender !== PM.currentUser.uid) return;
  closeModal("msgActionModal");
  document.getElementById("editModalTitle").textContent = m.type === "text" ? "Edit Message" : "Edit Media Caption";
  document.getElementById("editMsgInput").value = m.type === "text" ? (m.text || "") : (m.caption || "");
  openModal("editMsgModal");
}

function saveEditedMessage() {
  const m = PM.messagesMap[selectedMsgId];
  if (!m || !selectedMsgId) return;
  const newVal = document.getElementById("editMsgInput").value.trim();
  if (m.type === "text") {
    if (!newVal) return;
    db.ref(`messages/${selectedMsgId}`).update({ text: newVal, edited: true });
  } else {
    db.ref(`messages/${selectedMsgId}`).update({ caption: newVal, edited: true });
  }
  closeModal("editMsgModal");
  showToast("Updated!");
}

function triggerReplaceMedia() {
  closeModal("msgActionModal");
  document.getElementById("replaceMediaInput").click();
}

async function handleReplaceMedia(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !selectedMsgId) return;
  const isVideo = file.type.startsWith("video/");
  const bar = document.getElementById("uploadBar");
  bar.textContent = isVideo ? "Replacing Video..." : "Replacing HD Photo...";
  bar.classList.add("show");
  try {
    const url = await uploadToCloudinary(file, isVideo ? "video" : "image");
    await db.ref(`messages/${selectedMsgId}`).update({
      type: isVideo ? "video" : "image",
      mediaUrl: url,
      edited: true
    });
    showToast("Media replaced!");
  } catch (_) {
    showToast("Replace failed.");
  } finally {
    bar.classList.remove("show");
  }
}

function deleteMsgForMe() {
  if (!selectedMsgId || !PM.currentUser) return;
  db.ref(`messages/${selectedMsgId}/deletedFor/${PM.currentUser.uid}`).set(true);
  closeModal("msgActionModal");
  showToast("Deleted for you");
}

function confirmUnsend() {
  if (!selectedMsgId) return;
  db.ref(`messages/${selectedMsgId}`).remove();
  closeModal("msgActionModal");
  showToast("Unsent for everyone");
}

/* ===================== 8. HD MEDIA & VOICE NOTES ===================== */
async function handleMediaUpload(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !PM.currentUser) return;
  const isVideo = file.type.startsWith("video/");
  const bar = document.getElementById("uploadBar");
  bar.textContent = isVideo ? "Uploading HD Video..." : "Uploading HD Photo...";
  bar.classList.add("show");
  try {
    const url = await uploadToCloudinary(file, isVideo ? "video" : "image");
    const payload = {
      sender: PM.currentUser.uid,
      type: isVideo ? "video" : "image",
      mediaUrl: url,
      timestamp: Date.now(),
      delivered: false,
      seen: false
    };
    if (replyTarget) payload.replyTo = replyTarget;
    await db.ref("messages").push(payload);
    notifyPeerIfOutsideChat(payload);
    clearReply();
  } catch (_) {
    showToast("Upload fail hua. Network check karein.");
  } finally {
    bar.classList.remove("show");
  }
}

async function handleAvatarUpload(e) {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !PM.currentUser) return;
  closeModal("settingsModal");
  closeModal("editProfileModal");
  showToast("Updating profile photo...");
  try {
    const url = await uploadToCloudinary(file, "image");
    await db.ref(`profiles/${PM.currentUser.uid}/avatar`).set(url);
    showToast("Profile photo updated ✓");
  } catch (_) {
    showToast("Photo update nahi ho paya.");
  }
}

let mediaRecorder = null;
let audioChunks = [];
let recStream = null;
let recSeconds = 0;
let recInterval = null;
let recCancelled = false;

async function startVoiceRecording() {
  try {
    recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    recCancelled = false;
    recSeconds = 0;

    let options = {};
    if (MediaRecorder.isTypeSupported("audio/webm")) options = { mimeType: "audio/webm" };
    else if (MediaRecorder.isTypeSupported("audio/mp4")) options = { mimeType: "audio/mp4" };

    mediaRecorder = new MediaRecorder(recStream, options);
    mediaRecorder.ondataavailable = (ev) => { if (ev.data.size > 0) audioChunks.push(ev.data); };
    mediaRecorder.onstop = async () => {
      recStream.getTracks().forEach(t => t.stop());
      if (recCancelled || audioChunks.length === 0) return;
      const bar = document.getElementById("uploadBar");
      bar.textContent = "Sending Voice Note...";
      bar.classList.add("show");
      try {
        const blob = new Blob(audioChunks, { type: mediaRecorder.mimeType || "audio/webm" });
        const url = await uploadToCloudinary(blob, "auto");
        const payload = {
          sender: PM.currentUser.uid,
          type: "audio",
          mediaUrl: url,
          duration: recSeconds,
          timestamp: Date.now(),
          delivered: false,
          seen: false
        };
        if (replyTarget) payload.replyTo = replyTarget;
        await db.ref("messages").push(payload);
        notifyPeerIfOutsideChat(payload);
        clearReply();
      } catch (_) {
        showToast("Voice note send nahi ho paya.");
      } finally {
        bar.classList.remove("show");
      }
    };

    mediaRecorder.start();
    document.getElementById("normalInputBox").classList.add("hidden");
    document.getElementById("recBar").classList.add("show");
    document.getElementById("recTimer").textContent = "0:00";
    recInterval = setInterval(() => {
      recSeconds++;
      document.getElementById("recTimer").textContent = formatSec(recSeconds);
    }, 1000);
  } catch (_) {
    showToast("Microphone permission allow karein.");
  }
}

function cancelVoiceRecording() {
  recCancelled = true;
  clearInterval(recInterval);
  if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  document.getElementById("recBar").classList.remove("show");
  document.getElementById("normalInputBox").classList.remove("hidden");
}

function stopAndSendVoice() {
  clearInterval(recInterval);
  if (mediaRecorder && mediaRecorder.state !== "inactive") mediaRecorder.stop();
  document.getElementById("recBar").classList.remove("show");
  document.getElementById("normalInputBox").classList.remove("hidden");
}

let activeVoiceAudio = null;
let activeVoiceBtn = null;
function toggleVoicePlay(btn, url) {
  if (activeVoiceAudio && activeVoiceBtn === btn) {
    activeVoiceAudio.pause();
    btn.textContent = "▶";
    activeVoiceAudio = null;
    activeVoiceBtn = null;
    return;
  }
  if (activeVoiceAudio) {
    activeVoiceAudio.pause();
    if (activeVoiceBtn) activeVoiceBtn.textContent = "▶";
  }
  const aud = new Audio(url);
  activeVoiceAudio = aud;
  activeVoiceBtn = btn;
  btn.textContent = "⏸";
  aud.play();
  aud.onended = () => {
    btn.textContent = "▶";
    activeVoiceAudio = null;
    activeVoiceBtn = null;
  };
}

/* ===================== 9. LIVE WEBRTC AUDIO & VIDEO CALLING ===================== */
let pc = null;
let localStream = null;
let activeCallType = "audio";
let activeCallId = null;
let isCaller = false;
let callTimerInt = null;
let callSec = 0;
let ringtoneInt = null;

function playRingtone() {
  stopRingtone();
  const beep = () => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 660;
      g.gain.setValueAtTime(0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.48);
    } catch (_) {}
  };
  beep();
  ringtoneInt = setInterval(beep, 1800);
}
function stopRingtone() { if (ringtoneInt) clearInterval(ringtoneInt); ringtoneInt = null; }

async function logCallOnceToChat(endReason) {
  const snap = await db.ref("call").once("value");
  const data = snap.val();
  if (!data || data.logged) return;
  const tx = await db.ref("call/logged").transaction(cur => (cur ? undefined : true));
  if (!tx.committed) return;

  const dur = data.connectedAt ? Math.max(1, Math.floor((Date.now() - data.connectedAt) / 1000)) : 0;
  const finalStatus = data.connectedAt ? "completed" : endReason;

  await db.ref("messages").push({
    sender: data.caller,
    type: "call",
    callType: data.type || "audio",
    callStatus: finalStatus,
    duration: dur,
    timestamp: Date.now(),
    delivered: true,
    seen: true
  });
}

async function startCall(type) {
  if (!PM.currentUser) return;
  activeCallType = type;
  isCaller = true;
  activeCallId = "call_" + Date.now();
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video" ? { facingMode: "user" } : false
    });
  } catch (_) {
    showToast("Camera/Mic permission allow karein.");
    return;
  }

  showCallUI(type, "Calling...", false);
  setupPeerConnection();

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  await db.ref("call").set({
    callId: activeCallId,
    caller: PM.currentUser.uid,
    callee: PM.peerUid,
    type,
    status: "ringing",
    logged: false,
    offer: { type: offer.type, sdp: offer.sdp },
    timestamp: Date.now()
  });

  notifyPeerIfOutsideChat({ type: "call" });

  db.ref("call/answer").on("value", async (snap) => {
    const ans = snap.val();
    if (ans && pc && !pc.currentRemoteDescription) {
      await pc.setRemoteDescription(new RTCSessionDescription(ans));
      startCallTimer();
    }
  });
  db.ref("call/calleeCandidates").on("child_added", (snap) => {
    const c = snap.val();
    if (c && pc) pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  });
}

function listenForCalls() {
  db.ref("call").on("value", (snap) => {
    const data = snap.val();
    if (!data) {
      if (pc || !document.getElementById("callOverlay").classList.contains("hidden")) cleanupCall();
      return;
    }
    if (data.status === "ended") {
      cleanupCall();
      return;
    }
    if (data.status === "ringing" && data.callee === PM.currentUser.uid && !pc && (Date.now() - data.timestamp < 50000)) {
      activeCallType = data.type;
      activeCallId = data.callId;
      isCaller = false;
      showCallUI(data.type, `Incoming ${data.type === "video" ? "Video" : "Audio"} Call...`, true);
      playRingtone();
    }
  });
}

async function acceptIncomingCall() {
  stopRingtone();
  const snap = await db.ref("call").once("value");
  const data = snap.val();
  if (!data || !data.offer) return cleanupCall();

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: data.type === "video" ? { facingMode: "user" } : false
    });
  } catch (_) {
    showToast("Camera/Mic permission allow karein.");
    declineIncomingCall();
    return;
  }

  showCallUI(data.type, "Connecting...", false);
  setupPeerConnection();

  await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  await db.ref("call").update({
    status: "connected",
    connectedAt: Date.now(),
    answer: { type: answer.type, sdp: answer.sdp }
  });

  db.ref("call/callerCandidates").on("child_added", (s) => {
    const c = s.val();
    if (c && pc) pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {});
  });
  startCallTimer();
}

function setupPeerConnection() {
  pc = new RTCPeerConnection(ICE_SERVERS);
  localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

  if (activeCallType === "video") {
    const lv = document.getElementById("localVideo");
    lv.srcObject = localStream;
    lv.classList.remove("hidden");
  }

  pc.ontrack = (event) => {
    const stream = event.streams[0];
    if (activeCallType === "video") document.getElementById("remoteVideo").srcObject = stream;
    else document.getElementById("remoteAudio").srcObject = stream;
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      const path = isCaller ? "call/callerCandidates" : "call/calleeCandidates";
      db.ref(path).push(event.candidate.toJSON());
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc && (pc.connectionState === "disconnected" || pc.connectionState === "failed")) {
      endActiveCall();
    }
  };
}

function showCallUI(type, status, isIncoming) {
  document.getElementById("callOverlay").classList.remove("hidden");
  document.getElementById("callPeerTitle").textContent = getDisplayName(PM.peerUid);
  document.getElementById("callStatusText").textContent = status;
  document.getElementById("incomingCallBtns").classList.toggle("hidden", !isIncoming);
  document.getElementById("activeCallBtns").classList.toggle("hidden", isIncoming);
  document.getElementById("toggleCamBtn").classList.toggle("hidden", type !== "video");
}

function startCallTimer() {
  clearInterval(callTimerInt);
  callSec = 0;
  callTimerInt = setInterval(() => {
    callSec++;
    document.getElementById("callStatusText").textContent = formatSec(callSec);
  }, 1000);
}

function toggleCallMic() {
  if (!localStream) return;
  const track = localStream.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  document.getElementById("toggleMicBtn").classList.toggle("off", !track.enabled);
}

function toggleCallCam() {
  if (!localStream) return;
  const track = localStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  document.getElementById("toggleCamBtn").classList.toggle("off", !track.enabled);
}

async function declineIncomingCall() {
  stopRingtone();
  await logCallOnceToChat("declined");
  await db.ref("call/status").set("ended");
  setTimeout(() => db.ref("call").remove(), 700);
  cleanupCall();
}

async function endActiveCall() {
  await logCallOnceToChat("missed");
  await db.ref("call/status").set("ended");
  setTimeout(() => db.ref("call").remove(), 700);
  cleanupCall();
}

function cleanupCall() {
  stopRingtone();
  clearInterval(callTimerInt);
  db.ref("call/answer").off();
  db.ref("call/callerCandidates").off();
  db.ref("call/calleeCandidates").off();
  if (pc) { pc.close(); pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  document.getElementById("remoteVideo").srcObject = null;
  document.getElementById("localVideo").srcObject = null;
  document.getElementById("localVideo").classList.add("hidden");
  document.getElementById("callOverlay").classList.add("hidden");
  document.getElementById("toggleMicBtn").classList.remove("off");
  document.getElementById("toggleCamBtn").classList.remove("off");
}

/* ===================== 10. THEMES, NICKNAMES, SECRET 5-TAP PRIVACY & GALLERY ===================== */
function setChatTheme(theme) {
  db.ref("settings/chatTheme").set(theme);
  closeModal("settingsModal");
  showToast("Theme changed!");
}

function openNicknameModal() {
  closeModal("settingsModal");
  document.getElementById("nickMonikaInput").value = PM.nicknames[MONIKA_UID] || "Betuu jiiii 🥰";
  document.getElementById("nickPiyushInput").value = PM.nicknames[PIYUSH_UID] || "Piyush ❤️";
  openModal("nicknameModal");
}

function saveNicknames() {
  const mNick = document.getElementById("nickMonikaInput").value.trim() || "Betuu jiiii 🥰";
  const pNick = document.getElementById("nickPiyushInput").value.trim() || "Piyush ❤️";
  db.ref("settings/nicknames").set({ [MONIKA_UID]: mNick, [PIYUSH_UID]: pNick });
  closeModal("nicknameModal");
  showToast("Nicknames updated!");
}

let secretTapCount = 0;
let secretTapTimer = null;
function handleSecretTap() {
  secretTapCount++;
  clearTimeout(secretTapTimer);
  if (secretTapCount >= 5) {
    secretTapCount = 0;
    closeModal("settingsModal");
    syncPrivacyCheckboxes();
    openModal("privacyModal");
    navigator.vibrate?.(25);
  } else {
    secretTapTimer = setTimeout(() => { secretTapCount = 0; }, 1600);
  }
}

function syncPrivacyCheckboxes() {
  document.getElementById("privOnline").checked = PM.myPrivacy.showOnline !== false;
  document.getElementById("privLastSeen").checked = PM.myPrivacy.showLastSeen !== false;
  document.getElementById("privSeen").checked = PM.myPrivacy.showSeen !== false;
  document.getElementById("privTyping").checked = PM.myPrivacy.showTyping !== false;
  document.getElementById("privNotify").checked = PM.myPrivacy.notifications !== false;
}

function savePrivacySettings(askNotifPerm = false) {
  if (!PM.currentUser) return;
  PM.myPrivacy = {
    showOnline: document.getElementById("privOnline").checked,
    showLastSeen: document.getElementById("privLastSeen").checked,
    showSeen: document.getElementById("privSeen").checked,
    showTyping: document.getElementById("privTyping").checked,
    notifications: document.getElementById("privNotify").checked
  };
  db.ref(`privacy/${PM.currentUser.uid}`).set(PM.myPrivacy);
  if (askNotifPerm && PM.myPrivacy.notifications && "Notification" in window && Notification.permission === "default") {
    Notification.requestPermission();
  }
  showToast("Privacy settings saved ✓");
}

function openSharedGallery() {
  closeModal("settingsModal");
  const grid = document.getElementById("sharedGalleryGrid");
  grid.innerHTML = "";
  const media = Object.values(PM.messagesMap || {})
    .filter(m => (m.type === "image" || m.type === "video") && !(m.deletedFor && m.deletedFor[PM.currentUser.uid]))
    .reverse();

  if (!media.length) {
    grid.innerHTML = `<div style="grid-column:span 3;text-align:center;padding:24px;color:#a8a8a8;font-size:13px;">Abhi koi photo ya video share nahi hui hai 📸</div>`;
  } else {
    media.forEach(m => {
      if (m.type === "video") {
        const v = document.createElement("video");
        v.src = m.mediaUrl;
        v.muted = true;
        v.onclick = () => window.open(m.mediaUrl, "_blank");
        grid.appendChild(v);
      } else {
        const el = document.createElement("img");
        el.src = m.mediaUrl;
        el.onclick = () => { closeModal("galleryModal"); openLightbox(m.mediaUrl); };
        grid.appendChild(el);
      }
    });
  }
  openModal("galleryModal");
}

function openLightbox(url) {
  document.getElementById("lbImage").src = url;
  document.getElementById("lbDownload").href = url;
  document.getElementById("imgLightbox").classList.remove("hidden");
  ensureBackGuard();
}
