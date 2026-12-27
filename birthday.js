/* =====================================================================
   P.M. PRIVATE INSTAGRAM WORLD — BIRTHDAY.JS (PHASE 1, PART 1)
   Exact Untouched Birthday Portal: Dec 21–27, 8-Year Themes,
   Daily Once-Only Full Portal + Refresh "Happy Birthday my betuu"
===================================================================== */

const YEARLY_THEMES = [
  {
    name: "Rose Pink Dream",
    bgGrad: "linear-gradient(135deg, #fff0f5 0%, #ffdbe9 50%, #e6f4ff 100%)",
    accent: "#ff4d79", accentSoft: "#ffb3c6",
    font: "'Dancing Script', cursive",
    ribbonGrad: "linear-gradient(90deg, #ff758c 0%, #ff4d79 50%, #ff758c 100%)",
    ribbonBorder: "#ffe3ec", ribbonClass: "ribbon-style-dots", scissor: "✂️",
    particleType: "hearts", particleColors: ["#ff4d79", "#ff85a1", "#ffc2d1", "#7cc6fe"]
  },
  {
    name: "Sky Blue Heaven",
    bgGrad: "linear-gradient(135deg, #edf7ff 0%, #d6eeff 50%, #fff0f6 100%)",
    accent: "#2980b9", accentSoft: "#9ad0f5",
    font: "'Pacifico', cursive",
    ribbonGrad: "linear-gradient(90deg, #56ccf2 0%, #2f80ed 50%, #56ccf2 100%)",
    ribbonBorder: "#e0f4ff", ribbonClass: "ribbon-style-stripes", scissor: "✂️",
    particleType: "sparkles", particleColors: ["#38bdf8", "#60a5fa", "#f472b6", "#bae6fd"]
  },
  {
    name: "Soft Crimson Love",
    bgGrad: "linear-gradient(135deg, #fff2f2 0%, #ffd9de 50%, #fff8eb 100%)",
    accent: "#d62839", accentSoft: "#f7a1aa",
    font: "'Great Vibes', cursive",
    ribbonGrad: "linear-gradient(90deg, #ef476f 0%, #c9184a 50%, #ef476f 100%)",
    ribbonBorder: "#ffd6dc", ribbonClass: "ribbon-style-double", scissor: "✂️",
    particleType: "petals", particleColors: ["#e63946", "#ff758f", "#ffb3c1", "#ffd166"]
  },
  {
    name: "Lavender Mist",
    bgGrad: "linear-gradient(135deg, #f6f0ff 0%, #eadcff 50%, #ffeef7 100%)",
    accent: "#8b5cf6", accentSoft: "#c4b5fd",
    font: "'Satisfy', cursive",
    ribbonGrad: "linear-gradient(90deg, #a78bfa 0%, #7c3aed 50%, #a78bfa 100%)",
    ribbonBorder: "#ede9fe", ribbonClass: "ribbon-style-dots", scissor: "✂️",
    particleType: "bubbles", particleColors: ["#a78bfa", "#f472b6", "#93c5fd", "#ddd6fe"]
  },
  {
    name: "Mint Blossom",
    bgGrad: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 50%, #e0f2fe 100%)",
    accent: "#0d9488", accentSoft: "#99f6e4",
    font: "'Playfair Display', serif",
    ribbonGrad: "linear-gradient(90deg, #2dd4bf 0%, #0d9488 50%, #2dd4bf 100%)",
    ribbonBorder: "#ccfbf1", ribbonClass: "ribbon-style-stripes", scissor: "✂️",
    particleType: "sparkles", particleColors: ["#2dd4bf", "#38bdf8", "#fb7185", "#a7f3d0"]
  },
  {
    name: "Peach Glow",
    bgGrad: "linear-gradient(135deg, #fff7ed 0%, #ffedd5 50%, #ffe4e6 100%)",
    accent: "#ea580c", accentSoft: "#fdba74",
    font: "'Sacramento', cursive",
    ribbonGrad: "linear-gradient(90deg, #fb923c 0%, #f43f5e 50%, #fb923c 100%)",
    ribbonBorder: "#ffedd5", ribbonClass: "ribbon-style-double", scissor: "✂️",
    particleType: "hearts", particleColors: ["#fb923c", "#f43f5e", "#fda4af", "#fde047"]
  },
  {
    name: "Soft Champagne Gold",
    bgGrad: "linear-gradient(135deg, #fefce8 0%, #fef08a 35%, #ffe4ec 100%)",
    accent: "#b45309", accentSoft: "#fcd34d",
    font: "'Playfair Display', serif",
    ribbonGrad: "linear-gradient(90deg, #f59e0b 0%, #d97706 50%, #f59e0b 100%)",
    ribbonBorder: "#fef3c7", ribbonClass: "ribbon-style-dots", scissor: "✂️",
    particleType: "snow", particleColors: ["#f59e0b", "#fb7185", "#fde68a", "#ffffff"]
  },
  {
    name: "Coral Sunset",
    bgGrad: "linear-gradient(135deg, #fff1f2 0%, #fecdd3 45%, #e0f2fe 100%)",
    accent: "#e11d48", accentSoft: "#fda4af",
    font: "'Dancing Script', cursive",
    ribbonGrad: "linear-gradient(90deg, #fb7185 0%, #e11d48 50%, #38bdf8 100%)",
    ribbonBorder: "#ffe4e6", ribbonClass: "ribbon-style-stripes", scissor: "✂️",
    particleType: "petals", particleColors: ["#fb7185", "#38bdf8", "#f472b6", "#fda4af"]
  }
];

const urlParams = new URLSearchParams(window.location.search);
const activeYear = parseInt(urlParams.get("year")) || new Date().getFullYear();

function getTodayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isBirthdayWindow() {
  if (urlParams.get("bday") === "1") return true;
  const d = new Date();
  return d.getMonth() === 11 && d.getDate() >= 21 && d.getDate() <= 27;
}

const isBdayMode = isBirthdayWindow();
const todayStorageKey = `pm_bday_seen_${getTodayKey()}`;
const hasSeenFullBdayToday = urlParams.get("bday") === "1" ? false : (localStorage.getItem(todayStorageKey) === "1");

let currentSlideIdx = 0;
const TOTAL_SLIDES = 6;

/* Refresh Birthday Animation ("Happy Birthday my betuu") */
let refreshOverlayTimer = null;
let refreshConfettiAnimId = null;

function showRefreshBdayAnimation() {
  const ov = document.getElementById("bdayRefreshOverlay");
  if (!ov) return;
  const rb = document.getElementById("refreshBgPhoto");
  if (rb && BG_PHOTOS.length) {
    rb.style.backgroundImage = `url('${BG_PHOTOS[Math.floor(Math.random() * BG_PHOTOS.length)]}')`;
  }
  ov.classList.remove("hidden");
  startRefreshConfetti();
  clearTimeout(refreshOverlayTimer);
  refreshOverlayTimer = setTimeout(dismissRefreshBday, 4200);
}

function dismissRefreshBday() {
  clearTimeout(refreshOverlayTimer);
  if (refreshConfettiAnimId) cancelAnimationFrame(refreshConfettiAnimId);
  const ov = document.getElementById("bdayRefreshOverlay");
  if (ov) ov.classList.add("hidden");
}

function startRefreshConfetti() {
  const canvas = document.getElementById("refreshConfettiCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const items = Array.from({ length: 55 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height - canvas.height * 0.3,
    vy: 1.5 + Math.random() * 2.5,
    vx: (Math.random() - 0.5) * 1.4,
    size: 10 + Math.random() * 14,
    sym: ["♥", "✦", "✿", "★", "🎉"][Math.floor(Math.random() * 5)],
    color: ["#ff3b73", "#ff8c42", "#e040fb", "#38bdf8", "#22c55e", "#facc15"][Math.floor(Math.random() * 6)],
    rot: Math.random() * Math.PI * 2
  }));
  function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    items.forEach(p => {
      p.y += p.vy;
      p.x += p.vx;
      p.rot += 0.03;
      if (p.y > canvas.height + 20) { p.y = -20; p.x = Math.random() * canvas.width; }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.font = `${p.size}px serif`;
      ctx.fillText(p.sym, -p.size / 2, p.size / 2);
      ctx.restore();
    });
    refreshConfettiAnimId = requestAnimationFrame(loop);
  }
  loop();
}

function applyYearlyBirthdayTheme() {
  const idx = ((activeYear - 2026) % YEARLY_THEMES.length + YEARLY_THEMES.length) % YEARLY_THEMES.length;
  const t = YEARLY_THEMES[idx];
  const root = document.documentElement.style;
  root.setProperty("--bg-grad", t.bgGrad);
  root.setProperty("--accent", t.accent);
  root.setProperty("--accent-soft", t.accentSoft);
  root.setProperty("--heading-font", t.font);
  root.setProperty("--ribbon-color", t.ribbonGrad);
  root.setProperty("--ribbon-border", t.ribbonBorder);

  const badge = document.getElementById("yearThemeBadge");
  if (badge) badge.textContent = `✨ ${t.name} • ${activeYear}`;
  const ed = document.getElementById("ribbonEditionText");
  if (ed) ed.textContent = `Grand Opening • Dec ${activeYear}`;

  const rb = document.getElementById("ribbonBox");
  if (rb) {
    rb.classList.remove("ribbon-style-dots", "ribbon-style-stripes", "ribbon-style-double");
    rb.classList.add(t.ribbonClass);
  }
  const sc = document.getElementById("scissorEmoji");
  if (sc) sc.textContent = t.scissor;

  startParticles(t.particleType, t.particleColors);
  initBgSlideshow();
  ensureBdayTimers();
}

let bdayTimersStarted = false;
function ensureBdayTimers() {
  if (bdayTimersStarted) return;
  bdayTimersStarted = true;
  updateBirthdayTimers();
  setInterval(updateBirthdayTimers, 1000);
}

let bgTimer = null;
function initBgSlideshow() {
  const layer = document.getElementById("bgPhotoLayer");
  if (!layer) return;
  layer.innerHTML = "";
  const loadedSlides = [];
  BG_PHOTOS.forEach((src) => {
    const img = new Image();
    img.onload = () => {
      const div = document.createElement("div");
      div.className = "bg-photo-slide";
      div.style.backgroundImage = `url('${src}')`;
      layer.appendChild(div);
      loadedSlides.push(div);
      if (loadedSlides.length === 1) div.classList.add("active");
    };
    img.src = src;
  });

  if (bgTimer) clearInterval(bgTimer);
  let cur = 0;
  bgTimer = setInterval(() => {
    if (loadedSlides.length < 2) return;
    loadedSlides[cur].classList.remove("active");
    cur = (cur + 1) % loadedSlides.length;
    loadedSlides[cur].classList.add("active");
  }, 4800);
}

function updateBirthdayTimers() {
  const now = new Date();
  const isTodayBday = now.getMonth() === 11 && now.getDate() === 27;

  if (isTodayBday) {
    const tag = document.getElementById("bdayStatusTag");
    const h1 = document.getElementById("bdayMainHeading");
    const grid = document.getElementById("bdayCountdownGrid");
    if (tag) tag.textContent = "🎉 IT'S 27 DECEMBER TODAY!";
    if (h1) h1.textContent = "Happy Birthday Betuu Jiiii! 🎂";
    if (grid) {
      grid.innerHTML = `
        <div class="timer-box" style="grid-column:span 3;padding:12px;">
          <div class="timer-num" style="font-size:18px;">✨ Happy Birthday Monika ✨</div>
          <div class="timer-lbl">27 December ${now.getFullYear()} • Special Day</div>
        </div>`;
    }
  } else {
    let target = new Date(now.getFullYear(), 11, 27, 0, 0, 0);
    if (now > target) target = new Date(now.getFullYear() + 1, 11, 27, 0, 0, 0);
    const diff = Math.max(0, target - now);
    const cdD = document.getElementById("cdDays");
    if (cdD) {
      cdD.textContent = Math.floor(diff / (1000 * 60 * 60 * 24));
      document.getElementById("cdHours").textContent = Math.floor((diff / (1000 * 60 * 60)) % 24);
      document.getElementById("cdMins").textContent = Math.floor((diff / (1000 * 60)) % 60);
    }
  }

  const firstTalk = new Date(2021, 8, 23, 0, 0, 0);
  const loveDiff = Math.max(0, now - firstTalk);
  const totalDays = Math.floor(loveDiff / (1000 * 60 * 60 * 24));
  const years = (totalDays / 365.25).toFixed(1);
  const totalHours = Math.floor(loveDiff / (1000 * 60 * 60));
  const ltY = document.getElementById("ltYears");
  if (ltY) {
    ltY.textContent = years;
    document.getElementById("ltDays").textContent = totalDays.toLocaleString("en-IN");
    document.getElementById("ltHours").textContent = totalHours.toLocaleString("en-IN");
  }
}

/* Built-in Birthday Piano Melody + Optional music.mp3 */
let audioCtx = null;
let musicPlaying = false;
let melodyInterval = null;
let useCustomMp3 = false;

function startMusic() {
  if (musicPlaying) return;
  musicPlaying = true;
  const btn = document.getElementById("musicToggleBtn");
  if (btn) btn.textContent = "🔊 Music On";
  const mp3 = document.getElementById("customBgmAudio");
  if (mp3) {
    mp3.play().then(() => { useCustomMp3 = true; }).catch(() => {
      useCustomMp3 = false;
      startBuiltInMelody();
    });
  } else {
    startBuiltInMelody();
  }
}

function startBuiltInMelody() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const notes = [
      261.63, 261.63, 293.66, 261.63, 349.23, 329.63, 0,
      261.63, 261.63, 293.66, 261.63, 392.00, 349.23, 0,
      261.63, 261.63, 523.25, 440.00, 349.23, 329.63, 293.66, 0,
      466.16, 466.16, 440.00, 349.23, 392.00, 349.23, 0
    ];
    let step = 0;
    const playNote = () => {
      if (!musicPlaying || useCustomMp3) return;
      const freq = notes[step % notes.length];
      step++;
      if (!freq) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, audioCtx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.58);
    };
    playNote();
    melodyInterval = setInterval(playNote, 520);
  } catch (_) {}
}

function stopMusic() {
  musicPlaying = false;
  const btn = document.getElementById("musicToggleBtn");
  if (btn) btn.textContent = "🔇 Music";
  const mp3 = document.getElementById("customBgmAudio");
  if (mp3) mp3.pause();
  if (melodyInterval) clearInterval(melodyInterval);
}

function toggleMusic() {
  if (musicPlaying) stopMusic();
  else startMusic();
}

function cutRibbon() {
  const rb = document.getElementById("ribbonBox");
  if (!rb || rb.classList.contains("cut")) return;
  rb.classList.add("cut");
  localStorage.setItem(todayStorageKey, "1");
  startMusic();
  burstConfetti();
  showToast("🎉 Portal Opened by Betuu Jiiii!");

  setTimeout(() => {
    document.getElementById("ribbonStage").classList.add("hidden");
    document.getElementById("slidesStage").classList.remove("hidden");
    currentSlideIdx = 0;
    renderSlide();
  }, 1150);
}

function openGift(el) {
  if (!el.classList.contains("unwrapped")) {
    el.classList.add("unwrapped");
    burstConfetti();
  }
}

function renderSlide() {
  document.querySelectorAll(".slide-card").forEach((c, idx) => {
    c.classList.toggle("active", idx === currentSlideIdx);
  });
  document.querySelectorAll(".prog-seg").forEach((seg, idx) => {
    seg.classList.toggle("done", idx < currentSlideIdx);
    seg.classList.toggle("active", idx === currentSlideIdx);
  });
  const prevBtn = document.getElementById("prevSlideBtn");
  const nextBtn = document.getElementById("nextSlideBtn");
  if (prevBtn) prevBtn.classList.toggle("hidden", currentSlideIdx === 0);
  if (nextBtn) nextBtn.textContent = currentSlideIdx === TOTAL_SLIDES - 1 ? "Open Our Private App 🔐 →" : "Next →";
}

function changeSlide(dir) {
  if (currentSlideIdx === TOTAL_SLIDES - 1 && dir === 1) {
    localStorage.setItem(todayStorageKey, "1");
    stopMusic();
    document.getElementById("birthdayPortal").classList.add("hidden");
    if (typeof enterPrivateAppFlow === "function") enterPrivateAppFlow();
    return;
  }
  currentSlideIdx = Math.max(0, Math.min(TOTAL_SLIDES - 1, currentSlideIdx + dir));
  renderSlide();
}

function replayBirthday() {
  document.getElementById("birthdayPortal").classList.remove("hidden");
  document.getElementById("ribbonStage").classList.remove("hidden");
  document.getElementById("slidesStage").classList.add("hidden");
  document.getElementById("ribbonBox").classList.remove("cut");
  applyYearlyBirthdayTheme();
}

/* Canvas Particles & Confetti Burst */
let particles = [];
let confettiPieces = [];
let particleAnimId = null;

function startParticles(type, colors) {
  const canvas = document.getElementById("particleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
  resize();
  window.addEventListener("resize", resize);

  particles = Array.from({ length: 34 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    size: 6 + Math.random() * 10,
    speedY: 0.45 + Math.random() * 1.1,
    speedX: (Math.random() - 0.5) * 0.6,
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: 0.35 + Math.random() * 0.45,
    rot: Math.random() * Math.PI * 2
  }));

  if (particleAnimId) cancelAnimationFrame(particleAnimId);
  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.y += type === "hearts" || type === "bubbles" ? -p.speedY : p.speedY;
      p.x += p.speedX + Math.sin(p.y * 0.02) * 0.35;
      p.rot += 0.015;
      if (p.y < -20) { p.y = canvas.height + 20; p.x = Math.random() * canvas.width; }
      if (p.y > canvas.height + 20) { p.y = -20; p.x = Math.random() * canvas.width; }
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      if (type === "hearts") { ctx.font = `${p.size + 6}px serif`; ctx.fillText("♥", -p.size / 2, p.size / 2); }
      else if (type === "sparkles") { ctx.font = `${p.size + 6}px serif`; ctx.fillText("✦", -p.size / 2, p.size / 2); }
      else if (type === "petals") { ctx.beginPath(); ctx.ellipse(0, 0, p.size * 0.7, p.size * 0.4, 0, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    });

    confettiPieces = confettiPieces.filter(c => c.life > 0);
    confettiPieces.forEach(c => {
      c.x += c.vx; c.y += c.vy; c.vy += 0.14; c.life--;
      ctx.save(); ctx.globalAlpha = c.life / 85; ctx.fillStyle = c.color;
      ctx.fillRect(c.x, c.y, c.size, c.size * 0.6); ctx.restore();
    });
    particleAnimId = requestAnimationFrame(draw);
  }
  draw();
}

function burstConfetti() {
  const colors = ["#ff4d79", "#38bdf8", "#fbbf24", "#a855f7", "#22c55e", "#f43f5e"];
  const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
  for (let i = 0; i < 65; i++) {
    const angle = Math.random() * Math.PI * 2, speed = 3 + Math.random() * 8;
    confettiPieces.push({
      x: cx, y: cy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 3,
      size: 6 + Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)], life: 65 + Math.random() * 25
    });
  }
}
