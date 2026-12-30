/* =====================================================================
   P.M. PRIVATE WORLD — IG-FEED.JS (FINAL CLEAN)
   5-Tab Navigation, Stories (24h), Notes (Music+Text), Home Feed,
   Reels (Private + External Embeds), Explore & Verified Profiles
===================================================================== */

let viewingProfileUid = null;
let activeProfileGridTab = "posts";
const navTabStack = ["home"];
let activeCreateMode = "post";
let storyQueue = [];
let storyIdx = 0;
let storyTimer = null;

/* ===================== 1. TAB & CHAT ROOM ROUTING ===================== */
function switchTab(tabName, fromBack = false) {
  PM.activeTab = tabName;
  if (!fromBack && navTabStack[navTabStack.length - 1] !== tabName) {
    navTabStack.push(tabName);
    if (navTabStack.length > 20) navTabStack.shift();
  }
  if (typeof ensureBackGuard === "function") ensureBackGuard();
  const views = {
    home: "tabHome",
    reels: "tabReels",
    dm: "tabDm",
    explore: "tabExplore",
    profile: "tabProfile"
  };
  const navs = {
    home: "navHome",
    reels: "navReels",
    dm: "navDm",
    explore: "navExplore",
    profile: "navProfile"
  };

  Object.entries(views).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("active", k === tabName);
  });
  Object.entries(navs).forEach(([k, id]) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("active", k === tabName);
  });

  // Pause non-active reel videos when leaving Reels tab
  if (tabName !== "reels") {
    document.querySelectorAll("#reelsFeed video").forEach(v => v.pause());
  }

  if (tabName === "profile" && PM.currentUser) {
    if (!switchTab._keepViewingUid) viewingProfileUid = PM.currentUser.uid;
    switchTab._keepViewingUid = false;
    renderProfilePage(viewingProfileUid || PM.currentUser.uid);
  }
  if (tabName === "dm") renderDmInbox();
  if (tabName === "explore") renderExploreGrid();
  if (tabName === "reels") renderReelsFeed();
}

function openChatRoom() {
  document.getElementById("chatApp").classList.remove("hidden");
  PM.inChatRoom = true;
  if (typeof ensureBackGuard === "function") ensureBackGuard();
  updateMyPresence("online");
  if (typeof markVisibleMessagesSeen === "function") markVisibleMessagesSeen();
  if (typeof updateChatHideBtnUI === "function") updateChatHideBtnUI();
  if (typeof scrollToBottom === "function") setTimeout(scrollToBottom, 60);
  const badge = document.getElementById("navDmBadge");
  if (badge) badge.classList.add("hidden");
}

function closeChatRoom() {
  document.getElementById("chatApp").classList.add("hidden");
  PM.inChatRoom = false;
  updateMyPresence("online");
  renderDmInbox();
}

/* ===================== 2. FIREBASE SOCIAL SYNC ===================== */
function initInstagramFeedSync() {
  if (!PM.currentUser) return;
  viewingProfileUid = PM.currentUser.uid;

  // Render immediately with email-matched defaults (no flash)
  updateNavAndHeaderAvatars();
  renderProfilePage(viewingProfileUid);

  // Auto-create OR Auto-repair previously swapped profiles in Firebase RTDB
  db.ref("profiles").once("value", snap => {
    const data = snap.val() || {};
    const pData = data[PIYUSH_UID] || null;
    const mData = data[MONIKA_UID] || null;

    const isSwapped =
      (mData && (mData.username === "piyush_royal_26" || mData.role === "piyush")) ||
      (pData && (pData.username === "bequeen899" || pData.role === "monika"));

    if (isSwapped) {
      // Preserve any real uploaded Cloudinary DP while fixing the swap
      const piyushFixed = JSON.parse(JSON.stringify(DEFAULT_PROFILES[PIYUSH_UID]));
      const monikaFixed = JSON.parse(JSON.stringify(DEFAULT_PROFILES[MONIKA_UID]));
      if (pData && pData.avatar && pData.avatar.startsWith("https://")) piyushFixed.avatar = pData.avatar;
      if (mData && mData.avatar && mData.avatar.startsWith("https://")) monikaFixed.avatar = mData.avatar;
      db.ref(`profiles/${PIYUSH_UID}`).set(piyushFixed);
      db.ref(`profiles/${MONIKA_UID}`).set(monikaFixed);
      return;
    }

    if (!pData || !pData.username) {
      const mergedP = { ...DEFAULT_PROFILES[PIYUSH_UID], ...(pData || {}) };
      if (mergedP.avatar === "bg1.jpg") mergedP.avatar = "";
      db.ref(`profiles/${PIYUSH_UID}`).set(mergedP);
    }
    if (!mData || !mData.username) {
      const mergedM = { ...DEFAULT_PROFILES[MONIKA_UID], ...(mData || {}) };
      db.ref(`profiles/${MONIKA_UID}`).set(mergedM);
    }
  });

  // Sync Profiles
  db.ref("profiles").on("value", snap => {
    const data = snap.val() || {};
    ALLOWED_UIDS.forEach(uid => {
      PM.profiles[uid] = { ...DEFAULT_PROFILES[uid], ...(data[uid] || {}) };
    });
    updateNavAndHeaderAvatars();
    renderStoriesBar();
    renderNotesStrip();
    renderDmInbox();
    renderProfilePage(viewingProfileUid || PM.currentUser.uid);
    if (typeof refreshNicknameLabels === "function") refreshNicknameLabels();
  });

  // Sync Posts
  db.ref("posts").on("value", snap => {
    PM.postsMap = snap.val() || {};
    renderHomeFeed();
    renderExploreGrid();
    renderProfilePage(viewingProfileUid || PM.currentUser.uid);
  });

  // Sync Reels
  db.ref("reels").on("value", snap => {
    PM.reelsMap = snap.val() || {};
    if (PM.activeTab === "reels") renderReelsFeed();
    renderExploreGrid();
    renderProfilePage(viewingProfileUid || PM.currentUser.uid);
  });

  // Sync Stories (24h active)
  db.ref("stories").limitToLast(50).on("value", snap => {
    PM.storiesMap = snap.val() || {};
    renderStoriesBar();
  });

  // Sync Notes (24h active)
  db.ref("notes").on("value", snap => {
    PM.notesMap = snap.val() || {};
    renderNotesStrip();
    renderProfilePage(viewingProfileUid || PM.currentUser.uid);
  });

  if (isBdayMode) {
    const hb = document.getElementById("homeReplayBdayBtn");
    if (hb) hb.classList.remove("hidden");
  }
}

function avatarHtml(uid, fallbackChar = "P") {
  const p = getProfile(uid);
  const src = p.avatar || (uid === MONIKA_UID ? "bg1.jpg" : "");
  if (src) return `<img src="${src}" alt="dp" onerror="this.remove()">`;
  return `<span>${(p.displayName || fallbackChar)[0].toUpperCase()}</span>`;
}

function updateNavAndHeaderAvatars() {
  if (!PM.currentUser) return;
  const myProf = getProfile(PM.currentUser.uid);
  const navAv = document.getElementById("navMyAvatar");
  if (navAv) navAv.innerHTML = avatarHtml(PM.currentUser.uid, myProf.username[0]);
  const dmHead = document.getElementById("dmMyUsername");
  if (dmHead) {
    dmHead.innerHTML = `<span>${myProf.username}</span>${verifiedBadgeHtml(myProf)}`;
  }
}

/* ===================== 3. STORIES (24 HOURS) ===================== */
function getActiveStoriesByUid(uid) {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  return Object.entries(PM.storiesMap)
    .map(([id, s]) => ({ id, ...s }))
    .filter(s => s.uid === uid && (s.timestamp || 0) > cutoff)
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

function renderStoriesBar() {
  const bar = document.getElementById("storiesBar");
  if (!bar || !PM.currentUser) return;

  const myUid = PM.currentUser.uid;
  const peerUid = PM.peerUid;
  const myStories = getActiveStoriesByUid(myUid);
  const peerStories = getActiveStoriesByUid(peerUid);
  const peerProf = getProfile(peerUid);

  const mySeen = myStories.length === 0 ? "no-story" : "";
  const peerSeen = peerStories.length === 0
    ? "no-story"
    : (peerStories.every(s => s.seenBy && s.seenBy[myUid]) ? "seen" : "");

  bar.innerHTML = `
    <div class="story-item" onclick="${myStories.length ? `openUserStories('${myUid}')` : `openCreateTab('story')`}">
      <div class="story-ring ${mySeen}">
        <div class="story-dp">${avatarHtml(myUid, "Y")}</div>
        <div class="story-add-plus" onclick="event.stopPropagation(); openCreateTab('story')">+</div>
      </div>
      <div class="story-name">Your story</div>
    </div>

    <div class="story-item" onclick="${peerStories.length ? `openUserStories('${peerUid}')` : `showToast('${peerProf.username} ne abhi story nahi lagayi')`}">
      <div class="story-ring ${peerSeen}">
        <div class="story-dp">${avatarHtml(peerUid, "M")}</div>
      </div>
      <div class="story-name">${peerProf.username}</div>
    </div>
  `;
}

function openUserStories(uid) {
  const list = getActiveStoriesByUid(uid);
  if (!list.length) return;
  storyQueue = list;
  storyIdx = 0;
  openStoryViewer();
}

function openHighlightViewer(hlObj, ownerUid) {
  const items = (hlObj.items || []).map((url, idx) => ({
    id: `${hlObj.id}_${idx}`,
    uid: ownerUid,
    mediaType: "image",
    mediaUrl: url,
    caption: hlObj.title,
    timestamp: Date.now(),
    isHighlight: true
  }));
  if (!items.length) return;
  storyQueue = items;
  storyIdx = 0;
  openStoryViewer();
}

function openStoryViewer() {
  const ov = document.getElementById("storyViewer");
  ov.classList.remove("hidden");
  renderCurrentStory();
}

function closeStoryViewer() {
  clearTimeout(storyTimer);
  document.getElementById("storyViewer").classList.add("hidden");
  document.getElementById("svMediaStage").innerHTML = "";
}

function renderCurrentStory() {
  clearTimeout(storyTimer);
  if (storyIdx < 0 || storyIdx >= storyQueue.length) {
    closeStoryViewer();
    return;
  }
  const s = storyQueue[storyIdx];
  const prof = getProfile(s.uid);

  // Mark story as seen
  if (!s.isHighlight && PM.currentUser && s.uid !== PM.currentUser.uid) {
    db.ref(`stories/${s.id}/seenBy/${PM.currentUser.uid}`).set(true);
  }

  // Progress bar
  const pRow = document.getElementById("svProgressRow");
  pRow.innerHTML = storyQueue.map((_, i) => `
    <div class="sv-prog">
      <div class="sv-prog-fill" style="width:${i < storyIdx ? "100%" : (i === storyIdx ? "100%" : "0%")};transition:${i === storyIdx ? "width 5s linear" : "none"};"></div>
    </div>
  `).join("");

  document.getElementById("svAvatar").innerHTML = avatarHtml(s.uid, prof.username[0]);
  document.getElementById("svUsername").innerHTML = `${prof.username}${verifiedBadgeHtml(prof)}`;
  document.getElementById("svTime").textContent = s.isHighlight ? "Highlight" : timeAgo(s.timestamp);
  document.getElementById("svDeleteBtn").classList.toggle("hidden", s.isHighlight || s.uid !== PM.currentUser.uid);

  const stage = document.getElementById("svMediaStage");
  if (s.mediaType === "video") {
    stage.innerHTML = `<video src="${s.mediaUrl}" autoplay playsinline style="max-width:100%;max-height:100%;"></video>`;
    const vid = stage.querySelector("video");
    vid.onended = () => advanceStory(1);
  } else {
    stage.innerHTML = `<img src="${s.mediaUrl}" alt="story">`;
    storyTimer = setTimeout(() => advanceStory(1), 5000);
  }

  const cap = document.getElementById("svCaption");
  if (s.caption) {
    cap.textContent = s.caption;
    cap.classList.remove("hidden");
  } else {
    cap.classList.add("hidden");
  }
}

function advanceStory(step) {
  storyIdx += step;
  if (storyIdx >= storyQueue.length || storyIdx < 0) closeStoryViewer();
  else renderCurrentStory();
}

function deleteCurrentStory() {
  const s = storyQueue[storyIdx];
  if (!s || s.isHighlight || s.uid !== PM.currentUser.uid) return;
  db.ref(`stories/${s.id}`).remove();
  showToast("Story deleted");
  closeStoryViewer();
}

/* ===================== 4. NOTES (WITH MUSIC + PINK VIP BUBBLE) ===================== */
function getActiveNote(uid) {
  const n = PM.notesMap[uid];
  if (!n || !n.timestamp) return null;
  if (Date.now() - n.timestamp > 24 * 60 * 60 * 1000) return null;
  return n;
}

function renderNotesStrip() {
  const strip = document.getElementById("notesStrip");
  if (!strip || !PM.currentUser) return;

  const myUid = PM.currentUser.uid;
  const peerUid = PM.peerUid;
  const myNote = getActiveNote(myUid);
  const peerNote = getActiveNote(peerUid);
  const peerProf = getProfile(peerUid);

  const buildBubble = (n, placeholder) => {
    if (!n) return `<div class="note-bubble"><div class="note-text-line" style="color:#a8a8a8;">${placeholder}</div></div>`;
    const cls = n.pink ? "note-bubble pink-note" : "note-bubble";
    const music = n.music ? `<div class="note-music-line">ılı ${n.music}</div>` : "";
    return `<div class="${cls}">${music}<div class="note-text-line">${escapeHtml(n.text || "")}</div></div>`;
  };

  strip.innerHTML = `
    <div class="note-card-item" onclick="openNoteModal()">
      ${buildBubble(myNote, "Note...")}
      <div class="note-avatar-circle">${avatarHtml(myUid, "Y")}</div>
      <div class="note-user-lbl">Your note</div>
    </div>

    <div class="note-card-item" onclick="${peerNote ? `showToast('${peerProf.username}: ${escapeAttr(peerNote.text || peerNote.music || "")}')` : `openChatRoom()`}">
      ${peerNote ? buildBubble(peerNote, "") : ""}
      <div class="note-avatar-circle">${avatarHtml(peerUid, "M")}</div>
      <div class="note-user-lbl">${peerProf.displayName}</div>
    </div>
  `;
}

function openNoteModal() {
  if (!PM.currentUser) return;
  const cur = getActiveNote(PM.currentUser.uid);
  document.getElementById("noteTextInput").value = cur?.text || "";
  document.getElementById("noteMusicInput").value = cur?.music || "";
  document.getElementById("notePinkStyle").checked = cur ? !!cur.pink : true;
  openModal("noteModal");
}

function saveMyNote() {
  if (!PM.currentUser) return;
  const text = document.getElementById("noteTextInput").value.trim();
  const music = document.getElementById("noteMusicInput").value.trim();
  const pink = document.getElementById("notePinkStyle").checked;
  if (!text && !music) {
    showToast("Note ya song name likho");
    return;
  }
  db.ref(`notes/${PM.currentUser.uid}`).set({
    text,
    music,
    pink,
    timestamp: Date.now()
  });
  closeModal("noteModal");
  showToast("Note shared for 24h ✨");
}

function deleteMyNote() {
  if (!PM.currentUser) return;
  db.ref(`notes/${PM.currentUser.uid}`).remove();
  closeModal("noteModal");
  showToast("Note removed");
}

/* ===================== 5. HOME FEED POSTS ===================== */
function renderHomeFeed() {
  const container = document.getElementById("homeFeedList");
  if (!container || !PM.currentUser) return;

  const entries = Object.entries(PM.postsMap)
    .map(([id, p]) => ({ id, ...p }))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (!entries.length) {
    container.innerHTML = `
      <div style="text-align:center;padding:54px 24px;color:#8e8e8e;">
        <div style="font-size:42px;margin-bottom:10px;">📸</div>
        <div style="font-size:16px;font-weight:700;color:#fff;margin-bottom:6px;">Our Private Feed</div>
        <div style="font-size:13px;line-height:1.5;margin-bottom:18px;">Upar <b>+</b> button dabao aur apni pehli HD photo, story ya reel post karo ❤️</div>
        <button class="prof-btn primary" style="padding:10px 22px;" onclick="openModal('createModal')">+ Create First Post</button>
      </div>`;
    return;
  }

  container.innerHTML = entries.map(p => {
    const prof = getProfile(p.uid);
    const likesObj = p.likes || {};
    const likeCount = Object.values(likesObj).filter(Boolean).length;
    const isLiked = !!likesObj[PM.currentUser.uid];
    const vipTag = p.vipOnly ? `<span class="vip-crown-pill">👑 Exclusive</span>` : "";

    const mediaHtml = p.mediaType === "video"
      ? `<video src="${p.mediaUrl}" controls playsinline preload="metadata"></video>`
      : `<img src="${p.mediaUrl}" loading="lazy" onclick="openLightbox('${p.mediaUrl}')">`;

    return `
      <article class="feed-post">
        <div class="post-header">
          <div class="post-author" onclick="viewProfile('${p.uid}')">
            <div class="post-avatar">${avatarHtml(p.uid, prof.username[0])}</div>
            <div>
              <div class="post-username">${prof.username}${verifiedBadgeHtml(prof)}${vipTag}</div>
              <div class="post-sub">${timeAgo(p.timestamp)}</div>
            </div>
          </div>
          ${p.uid === PM.currentUser.uid ? `<button class="ig-top-icon" style="font-size:16px;" onclick="deletePost('${p.id}')">🗑️</button>` : ""}
        </div>

        <div class="post-media-box" ondblclick="togglePostLike('${p.id}', true)">
          ${mediaHtml}
        </div>

        <div class="post-actions">
          <div class="post-actions-left">
            <button class="post-act-btn ${isLiked ? "liked" : ""}" onclick="togglePostLike('${p.id}')">${isLiked ? "❤️" : "♡"}</button>
            <button class="post-act-btn" onclick="sharePostToDm('${p.id}')" title="Share to DM">➤</button>
          </div>
          <a class="post-act-btn" href="${p.mediaUrl}" target="_blank" download title="VIP HD Download" style="text-decoration:none;font-size:18px;">⬇️</a>
        </div>

        <div class="post-likes-line">${likeCount} ${likeCount === 1 ? "like" : "likes"}</div>
        ${p.caption ? `<div class="post-caption-line"><b>${prof.username}</b> ${escapeHtml(p.caption)}</div>` : ""}
        <div class="post-time-line">${new Date(p.timestamp || Date.now()).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</div>
      </article>`;
  }).join("");
}

function togglePostLike(postId, forceLike = false) {
  if (!PM.currentUser) return;
  const cur = !!(PM.postsMap[postId]?.likes?.[PM.currentUser.uid]);
  const next = forceLike ? true : !cur;
  db.ref(`posts/${postId}/likes/${PM.currentUser.uid}`).set(next ? true : null);
}

function deletePost(postId) {
  db.ref(`posts/${postId}`).remove();
  showToast("Post deleted");
}

function sharePostToDm(postId) {
  const p = PM.postsMap[postId];
  if (!p || !PM.currentUser) return;
  db.ref("messages").push({
    sender: PM.currentUser.uid,
    type: p.mediaType === "video" ? "video" : "image",
    mediaUrl: p.mediaUrl,
    caption: p.caption ? `Shared post: ${p.caption}` : "Shared a post ❤️",
    timestamp: Date.now(),
    delivered: false,
    seen: false
  });
  showToast("Sent in DM ➤");
  openChatRoom();
}

/* ===================== 6. REELS (PRIVATE HD + LINK EMBEDS) ===================== */
function renderReelsFeed() {
  const feed = document.getElementById("reelsFeed");
  if (!feed || !PM.currentUser) return;

  const list = Object.entries(PM.reelsMap)
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (!list.length) {
    feed.innerHTML = `
      <div class="reel-slide" style="flex-direction:column;gap:14px;padding:30px;text-align:center;">
        <div style="font-size:48px;">🎬</div>
        <div style="font-size:18px;font-weight:700;">P.M. Reels</div>
        <div style="font-size:13px;color:#a8a8a8;max-width:290px;line-height:1.5;">
          Apni private HD reels upload karo ya kisi bhi public Reel ka link paste karke saath dekho aur DM me bhejo.
        </div>
        <div style="display:flex;gap:10px;width:100%;max-width:300px;">
          <button class="prof-btn primary" onclick="openCreateTab('reel')">+ Upload Reel</button>
          <button class="prof-btn vip" onclick="openModal('addIgReelModal')">🔗 Add IG Reel</button>
        </div>
      </div>`;
    return;
  }

  feed.innerHTML = list.map(r => {
    const prof = getProfile(r.uid);
    const likesObj = r.likes || {};
    const likeCount = Object.values(likesObj).filter(Boolean).length;
    const isLiked = !!likesObj[PM.currentUser.uid];

    const playerHtml = r.source === "instagram"
      ? `<iframe class="reel-embed-frame" src="${r.embedUrl}" allowtransparency="true" allowfullscreen></iframe>`
      : `<video class="reel-video-el" src="${r.mediaUrl}" playsinline loop controls preload="metadata"></video>`;

    return `
      <div class="reel-slide">
        ${playerHtml}
        <div class="reel-right-rail">
          <button class="reel-rail-btn" onclick="toggleReelLike('${r.id}')">${isLiked ? "❤️" : "♡"}</button>
          <div class="reel-rail-lbl">${likeCount}</div>
          <button class="reel-rail-btn" onclick="shareReelToDm('${r.id}')" title="Send in DM">➤</button>
          <div class="reel-rail-lbl">Send</div>
          ${r.source === "instagram"
            ? `<a class="reel-rail-btn" href="${r.originalUrl}" target="_blank" style="text-decoration:none;font-size:16px;" title="Open Original Link">↗</a>`
            : `<a class="reel-rail-btn" href="${r.mediaUrl}" target="_blank" download style="text-decoration:none;font-size:16px;" title="Download HD">⬇️</a>`}
          ${r.uid === PM.currentUser.uid ? `<button class="reel-rail-btn" style="font-size:16px;" onclick="deleteReel('${r.id}')">🗑️</button>` : ""}
        </div>

        <div class="reel-bottom-meta">
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;" onclick="viewProfile('${r.uid}')">
            <div class="post-avatar" style="width:30px;height:30px;">${avatarHtml(r.uid, prof.username[0])}</div>
            <span style="font-size:13.5px;font-weight:700;">${prof.username}</span>${verifiedBadgeHtml(prof)}
          </div>
          ${r.caption ? `<div style="font-size:13px;line-height:1.4;">${escapeHtml(r.caption)}</div>` : ""}
        </div>
      </div>`;
  }).join("");
}

function toggleReelLike(reelId) {
  if (!PM.currentUser) return;
  const cur = !!(PM.reelsMap[reelId]?.likes?.[PM.currentUser.uid]);
  db.ref(`reels/${reelId}/likes/${PM.currentUser.uid}`).set(cur ? null : true);
}

function deleteReel(reelId) {
  db.ref(`reels/${reelId}`).remove();
  showToast("Reel deleted");
}

function shareReelToDm(reelId) {
  const r = PM.reelsMap[reelId];
  if (!r || !PM.currentUser) return;
  db.ref("messages").push({
    sender: PM.currentUser.uid,
    type: "reel",
    source: r.source || "private",
    mediaUrl: r.mediaUrl || "",
    embedUrl: r.embedUrl || "",
    originalUrl: r.originalUrl || "",
    caption: r.caption || "Sent a reel 🎬",
    timestamp: Date.now(),
    delivered: false,
    seen: false
  });
  showToast("Reel sent in DM ➤");
  openChatRoom();
}

function saveIgReelLink(alsoSendDm) {
  const raw = document.getElementById("igReelUrlInput").value.trim();
  const caption = document.getElementById("igReelCapInput").value.trim();
  const parsed = extractInstagramEmbedUrl(raw);
  if (!parsed) {
    showToast("Sahi public Reel ya Post link paste karo");
    return;
  }

  db.ref("reels").push({
    uid: PM.currentUser.uid,
    source: "instagram",
    embedUrl: parsed.embedUrl,
    originalUrl: parsed.originalUrl,
    caption: caption || "Shared Reel ✨",
    timestamp: Date.now()
  });

  if (alsoSendDm) {
    db.ref("messages").push({
      sender: PM.currentUser.uid,
      type: "reel",
      source: "instagram",
      embedUrl: parsed.embedUrl,
      originalUrl: parsed.originalUrl,
      caption: caption || "Sent a reel 🎬",
      timestamp: Date.now(),
      delivered: false,
      seen: false
    });
  }

  document.getElementById("igReelUrlInput").value = "";
  document.getElementById("igReelCapInput").value = "";
  closeModal("addIgReelModal");
  showToast(alsoSendDm ? "Reel added & sent in DM!" : "Reel added!");
  if (alsoSendDm) openChatRoom();
  else switchTab("reels");
}

/* ===================== 7. CREATE POST / STORY / REEL ===================== */
function openCreateTab(mode) {
  setCreateMode(mode);
  openModal("createModal");
}

function setCreateMode(mode) {
  activeCreateMode = mode;
  document.getElementById("crTabPost").classList.toggle("primary", mode === "post");
  document.getElementById("crTabStory").classList.toggle("primary", mode === "story");
  document.getElementById("crTabReel").classList.toggle("primary", mode === "reel");
  const fileEl = document.getElementById("createFileInput");
  fileEl.accept = mode === "reel" ? "video/*" : "image/*,video/*";
  document.getElementById("createVipWrap").classList.toggle("hidden", mode === "story");
}

async function submitCreateContent() {
  const fileEl = document.getElementById("createFileInput");
  const file = fileEl.files[0];
  const caption = document.getElementById("createCaptionInput").value.trim();
  const vipOnly = document.getElementById("createVipOnly").checked;
  const btn = document.getElementById("createSubmitBtn");

  if (!file) {
    showToast("Pehle photo ya video select karo");
    return;
  }
  const isVideo = file.type.startsWith("video/");
  if (activeCreateMode === "reel" && !isVideo) {
    showToast("Reel ke liye video select karo");
    return;
  }

  btn.disabled = true;
  btn.textContent = "Uploading HD...";
  try {
    const url = await uploadToCloudinary(file, isVideo ? "video" : "image");
    const base = {
      uid: PM.currentUser.uid,
      mediaType: isVideo ? "video" : "image",
      mediaUrl: url,
      caption,
      timestamp: Date.now()
    };

    if (activeCreateMode === "story") {
      await db.ref("stories").push(base);
      showToast("Story live for 24h! ⭕");
      switchTab("home");
    } else if (activeCreateMode === "reel") {
      await db.ref("reels").push({ ...base, source: "private", vipOnly });
      showToast("Reel published! 🎬");
      switchTab("reels");
    } else {
      await db.ref("posts").push({ ...base, vipOnly });
      showToast("Post published! 📸");
      switchTab("home");
    }

    fileEl.value = "";
    document.getElementById("createCaptionInput").value = "";
    document.getElementById("createVipOnly").checked = false;
    closeModal("createModal");
  } catch (err) {
    showToast("Upload fail hua. Network check karein.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Publish";
  }
}

/* ===================== 8. DM INBOX LIST & SEARCH ===================== */
function renderDmInbox() {
  const listEl = document.getElementById("dmThreadsList");
  if (!listEl || !PM.currentUser) return;

  const peerProf = getProfile(PM.peerUid);
  const peerLabel = getDisplayName(PM.peerUid);
  const msgs = Object.values(PM.messagesMap || {})
    .filter(m => !(m.deletedFor && m.deletedFor[PM.currentUser.uid]))
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

  const last = msgs[msgs.length - 1];
  let preview = "Tap to start chatting ❤️";
  let unread = false;

  if (last) {
    const who = last.sender === PM.currentUser.uid ? "You: " : "";
    if (last.type === "text") preview = who + (last.effect === "gift" && !last.unwrapped ? "🎁 Sent a gift" : last.text);
    else if (last.type === "image") preview = who + "📷 Photo";
    else if (last.type === "video") preview = who + "🎬 Video";
    else if (last.type === "audio") preview = who + "🎙️ Voice note";
    else if (last.type === "reel") preview = who + "🎬 Sent a reel";
    else if (last.type === "call") preview = last.callStatus === "completed" ? `📞 Call • ${formatSec(last.duration)}` : "📞 Missed call";
    preview += ` • ${timeAgo(last.timestamp)}`;
    unread = last.sender !== PM.currentUser.uid && !last.seen;
  }

  const navBadge = document.getElementById("navDmBadge");
  if (navBadge) navBadge.classList.toggle("hidden", !unread || PM.inChatRoom);

  const st = PM.peerStatus;
  const dotCls = (st && PM.peerPrivacy.showOnline !== false)
    ? (st.state === "online" ? "active" : (st.state === "background" ? "bg-data" : ""))
    : "";

  listEl.innerHTML = `
    <div class="dm-thread-row" onclick="openChatRoom()">
      <div class="dm-thread-dp">
        <div class="dm-thread-dp-inner">${avatarHtml(PM.peerUid, "M")}</div>
        <span class="online-dot ${dotCls}" style="width:13px;height:13px;right:1px;bottom:1px;"></span>
      </div>
      <div class="dm-thread-mid">
        <div class="dm-thread-name">${escapeHtml(peerLabel)}${verifiedBadgeHtml(peerProf)}</div>
        <div class="dm-thread-preview ${unread ? "unread" : ""}">${escapeHtml(preview)}</div>
      </div>
      ${unread ? `<span class="dm-unread-blue"></span>` : `<button class="dm-quick-call-btn" onclick="event.stopPropagation(); startCall('audio')">📞 CALL</button>`}
    </div>`;
}

function filterDmMessages(query) {
  const q = (query || "").trim().toLowerCase();
  const resBox = document.getElementById("dmSearchResults");
  if (!q) {
    resBox.classList.add("hidden");
    resBox.innerHTML = "";
    return;
  }
  let pool = Object.values(PM.messagesMap || {})
    .filter(m => !(m.deletedFor && m.deletedFor[PM.currentUser.uid]))
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  if (typeof chatHideMode !== "undefined" && chatHideMode) {
    pool = pool.slice(-10);
  }
  const hits = pool
    .filter(m => (m.text || m.caption || "").toLowerCase().includes(q))
    .reverse()
    .slice(0, 30);

  resBox.classList.remove("hidden");
  if (!hits.length) {
    resBox.innerHTML = `<div style="color:#737373;font-size:13px;padding:12px 0;">Koi message nahi mila.</div>`;
    return;
  }
  resBox.innerHTML = hits.map(m => `
    <div onclick="openChatRoom()" style="padding:10px 12px;background:#161616;border-radius:12px;margin-bottom:6px;cursor:pointer;">
      <div style="font-size:11.5px;color:#ec4899;font-weight:700;">${getDisplayName(m.sender)} • ${timeAgo(m.timestamp)}</div>
      <div style="font-size:13.5px;color:#fff;margin-top:2px;">${escapeHtml(m.text || m.caption || "")}</div>
    </div>`).join("");
}

/* ===================== 9. EXPLORE GRID ===================== */
function renderExploreGrid() {
  const grid = document.getElementById("exploreGrid");
  if (!grid) return;
  const q = (document.getElementById("exploreSearchInput")?.value || "").trim().toLowerCase();

  const items = [];
  Object.entries(PM.postsMap).forEach(([id, p]) => {
    items.push({ kind: "post", id, ...p });
  });
  Object.entries(PM.reelsMap).forEach(([id, r]) => {
    items.push({ kind: "reel", id, ...r });
  });

  const filtered = items
    .filter(it => !q || (it.caption || "").toLowerCase().includes(q) || getProfile(it.uid).username.toLowerCase().includes(q))
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (!filtered.length) {
    grid.innerHTML = "";
    return;
  }

  grid.innerHTML = filtered.map(it => {
    if (it.kind === "reel" && it.source === "instagram") {
      return `
        <div class="explore-tile" style="display:flex;flex-direction:column;align-items:center;justify-content:center;background:linear-gradient(135deg,#251128,#111827);padding:8px;text-align:center;" onclick="switchTab('reels')">
          <div style="font-size:28px;">🎬</div>
          <div style="font-size:11px;color:#e5e5e5;margin-top:4px;">IG Reel</div>
          <span class="explore-tile-badge">▶ Reel</span>
        </div>`;
    }
    if (it.mediaType === "video") {
      return `
        <div class="explore-tile" onclick="${it.kind === "reel" ? `switchTab('reels')` : `switchTab('home')`}">
          <video src="${it.mediaUrl}" muted playsinline preload="metadata"></video>
          <span class="explore-tile-badge">▶ ${it.kind === "reel" ? "Reel" : "Video"}</span>
        </div>`;
    }
    return `
      <div class="explore-tile" onclick="openLightbox('${it.mediaUrl}')">
        <img src="${it.mediaUrl}" loading="lazy">
        ${it.vipOnly ? `<span class="explore-tile-badge">👑 VIP</span>` : ""}
      </div>`;
  }).join("");
}

/* ===================== 10. VERIFIED PROFILE & HIGHLIGHTS ===================== */
function viewProfile(uid) {
  viewingProfileUid = uid;
  switchTab._keepViewingUid = true;
  switchTab("profile");
}

function toggleProfileView() {
  if (!PM.currentUser) return;
  viewingProfileUid = (viewingProfileUid === PM.currentUser.uid) ? PM.peerUid : PM.currentUser.uid;
  renderProfilePage(viewingProfileUid);
}

function handleProfileAvatarClick() {
  if (!PM.currentUser) return;
  if (viewingProfileUid === PM.currentUser.uid) openNoteModal();
  else openUserStories(viewingProfileUid);
}

function setProfileGridTab(tab) {
  activeProfileGridTab = tab;
  document.getElementById("pTabPosts").classList.toggle("active", tab === "posts");
  document.getElementById("pTabReels").classList.toggle("active", tab === "reels");
  document.getElementById("pTabVip").classList.toggle("active", tab === "vip");
  renderProfileGrid(viewingProfileUid || PM.currentUser.uid);
}

function renderProfilePage(uid) {
  if (!uid || !PM.currentUser) return;
  const p = getProfile(uid);
  const isMe = uid === PM.currentUser.uid;

  document.getElementById("profBackBtn").classList.toggle("hidden", isMe);
  document.getElementById("profHeaderUsername").innerHTML = `🔒 ${escapeHtml(p.username)}${verifiedBadgeHtml(p)}`;
  document.getElementById("profDpBox").innerHTML = avatarHtml(uid, p.username[0]);
  document.getElementById("profNotePlus").classList.toggle("hidden", !isMe);

  // Note bubble floating on Profile DP (just like screenshot)
  const note = getActiveNote(uid);
  const nb = document.getElementById("profNoteBubble");
  if (note) {
    nb.className = note.pink ? "note-bubble pink-note" : "note-bubble";
    nb.innerHTML = `${note.music ? `<div class="note-music-line">ılı ${escapeHtml(note.music)}</div>` : ""}<div class="note-text-line">${escapeHtml(note.text || "")}</div>`;
    nb.classList.remove("hidden");
  } else {
    nb.classList.add("hidden");
  }

  const userPosts = Object.values(PM.postsMap).filter(x => x.uid === uid);
  const userReels = Object.values(PM.reelsMap).filter(x => x.uid === uid);
  document.getElementById("profPostCount").textContent = userPosts.length + userReels.length;
  document.getElementById("profFollowersCount").textContent = p.followersCount ?? 149;
  document.getElementById("profFollowingCount").textContent = p.followingCount ?? 8;

  document.getElementById("profDisplayName").textContent = p.displayName || p.username;
  document.getElementById("profBio").textContent = p.bio || "";

  const tags = Array.isArray(p.tags) ? p.tags : [];
  document.getElementById("profTagsRow").innerHTML = tags.map(t => `<span class="prof-tag-pill">✦ ${escapeHtml(t)}</span>`).join("");

  document.getElementById("profMyBtns").classList.toggle("hidden", !isMe);
  document.getElementById("profPeerBtns").classList.toggle("hidden", isMe);

  // Highlights Strip
  const hStrip = document.getElementById("profHighlightsStrip");
  const hls = Array.isArray(p.highlights) ? p.highlights : Object.values(p.highlights || {});
  let hlHtml = hls.map((h, i) => `
    <div class="hl-item" onclick='openHighlightByIndex("${uid}", ${i})'>
      <div class="hl-circle">${h.cover ? `<img src="${h.cover}" onerror="this.remove()">` : "❤️"}</div>
      <div class="hl-lbl">${escapeHtml(h.title || "Story")}</div>
    </div>`).join("");
  if (isMe) {
    hlHtml += `
      <div class="hl-item" onclick="openModal('addHighlightModal')">
        <div class="hl-circle" style="font-size:26px;color:#fff;">+</div>
        <div class="hl-lbl">New</div>
      </div>`;
  }
  hStrip.innerHTML = hlHtml;

  renderProfileGrid(uid);
}

function openHighlightByIndex(uid, idx) {
  const p = getProfile(uid);
  const hls = Array.isArray(p.highlights) ? p.highlights : Object.values(p.highlights || {});
  if (hls[idx]) openHighlightViewer(hls[idx], uid);
}

function renderProfileGrid(uid) {
  const grid = document.getElementById("profGrid");
  if (!grid) return;

  let items = [];
  if (activeProfileGridTab === "posts") {
    items = Object.entries(PM.postsMap).map(([id, x]) => ({ id, kind: "post", ...x })).filter(x => x.uid === uid);
  } else if (activeProfileGridTab === "reels") {
    items = Object.entries(PM.reelsMap).map(([id, x]) => ({ id, kind: "reel", ...x })).filter(x => x.uid === uid);
  } else {
    items = [
      ...Object.entries(PM.postsMap).map(([id, x]) => ({ id, kind: "post", ...x })),
      ...Object.entries(PM.reelsMap).map(([id, x]) => ({ id, kind: "reel", ...x }))
    ].filter(x => x.uid === uid && x.vipOnly);
  }
  items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

  if (!items.length) {
    grid.innerHTML = `<div style="grid-column:span 3;text-align:center;padding:38px 16px;color:#737373;font-size:13px;">No ${activeProfileGridTab === "vip" ? "VIP Exclusive" : activeProfileGridTab} yet</div>`;
    return;
  }

  grid.innerHTML = items.map(it => {
    if (it.kind === "reel" && it.source === "instagram") {
      return `<div class="prof-grid-item" style="display:flex;align-items:center;justify-content:center;font-size:26px;" onclick="switchTab('reels')">🎬</div>`;
    }
    if (it.mediaType === "video") {
      return `<div class="prof-grid-item" onclick="${it.kind === "reel" ? `switchTab('reels')` : `switchTab('home')`}"><video src="${it.mediaUrl}" muted playsinline preload="metadata"></video></div>`;
    }
    return `<div class="prof-grid-item" onclick="openLightbox('${it.mediaUrl}')"><img src="${it.mediaUrl}" loading="lazy"></div>`;
  }).join("");
}

function openEditProfileModal() {
  if (!PM.currentUser) return;
  const p = getProfile(PM.currentUser.uid);
  document.getElementById("epUsername").value = p.username || "";
  document.getElementById("epDisplayName").value = p.displayName || "";
  document.getElementById("epBio").value = p.bio || "";
  document.getElementById("epTags").value = (p.tags || []).join(", ");
  openModal("editProfileModal");
}

function saveProfileEdits() {
  if (!PM.currentUser) return;
  const username = document.getElementById("epUsername").value.trim() || getProfile(PM.currentUser.uid).username;
  const displayName = document.getElementById("epDisplayName").value.trim();
  const bio = document.getElementById("epBio").value.trim();
  const tags = document.getElementById("epTags").value.split(",").map(s => s.trim()).filter(Boolean);

  db.ref(`profiles/${PM.currentUser.uid}`).update({ username, displayName, bio, tags });
  closeModal("editProfileModal");
  showToast("Profile updated ✓");
}

async function saveNewHighlight() {
  const title = document.getElementById("hlTitleInput").value.trim() || "Memories ❤️";
  const fileEl = document.getElementById("hlFileInput");
  const file = fileEl.files[0];
  const btn = document.getElementById("hlSaveBtn");
  if (!file) {
    showToast("Highlight cover photo select karo");
    return;
  }
  btn.disabled = true;
  btn.textContent = "Saving...";
  try {
    const url = await uploadToCloudinary(file, "image");
    const p = getProfile(PM.currentUser.uid);
    const hls = Array.isArray(p.highlights) ? [...p.highlights] : Object.values(p.highlights || {});
    hls.push({ id: "hl_" + Date.now(), title, cover: url, items: [url] });
    await db.ref(`profiles/${PM.currentUser.uid}/highlights`).set(hls);
    document.getElementById("hlTitleInput").value = "";
    fileEl.value = "";
    closeModal("addHighlightModal");
    showToast("Highlight added ✨");
  } catch (_) {
    showToast("Upload failed");
  } finally {
    btn.disabled = false;
    btn.textContent = "Add Highlight";
  }
}

function openActivityModal() {
  const list = document.getElementById("activityFeedList");
  const recent = [];
  Object.values(PM.postsMap).forEach(p => {
    if (p.likes && p.likes[PM.peerUid]) {
      recent.push(`❤️ <b>${getProfile(PM.peerUid).username}</b> liked your post`);
    }
  });
  const peerNote = getActiveNote(PM.peerUid);
  if (peerNote) recent.push(`📝 <b>${getProfile(PM.peerUid).username}</b> shared a note: "${escapeHtml(peerNote.text || peerNote.music)}"`);
  const peerStories = getActiveStoriesByUid(PM.peerUid);
  if (peerStories.length) recent.push(`⭕ <b>${getProfile(PM.peerUid).username}</b> added ${peerStories.length} new story`);

  list.innerHTML = recent.length
    ? recent.map(r => `<div style="padding:8px 10px;background:#1e1e1e;border-radius:10px;margin-bottom:6px;font-size:12.5px;">${r}</div>`).join("")
    : `<div style="text-align:center;color:#737373;font-size:12.5px;padding:8px;">All caught up ✨</div>`;

  openModal("vipModal");
}

/* Safe HTML Escaping */
function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, s => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[s]));
}
function escapeAttr(str) {
  return String(str || "").replace(/['"\n\r]/g, " ");
}
