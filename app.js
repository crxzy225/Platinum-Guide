import { DEMO_TITLES, DEMO_TROPHIES, DEMO_PLAYTIME } from "./demo-data.js";
import { TIERS, POINTS, PROGRESS_BANDS, TAGS, earnedRate, easeScore, tierFor, sortTrophies, outlookLabel, progressOf, bandFor, tagsFor, tagLabel, paceFor, pointsPerLevel, stackKey } from "./ranking.js";

// ---------------------------------------------------------------------------
// Storage: only this device's own notes and view preferences.
// Searched usernames are never saved: the player lives in memory and the URL.
// ---------------------------------------------------------------------------
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("pp:" + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem("pp:" + k, JSON.stringify(v)); } catch { /* private mode */ } },
  del: (k) => { try { localStorage.removeItem("pp:" + k); } catch { /* ignore */ } },
};
["user", "recentPlayers", "imports", "homeQ"].forEach(store.del); // left over from older versions

const LIVE_SITE = "https://platinumtrophyguide.vercel.app/";
const LIVE = await fetch("api/ping", { cache: "no-store" })
  .then((r) => r.ok && (r.headers.get("content-type") || "").includes("json"))
  .catch(() => false);

const LANGS = [["en-US", "English"], ["en-GB", "English (UK)"], ["fr-FR", "Français"], ["de-DE", "Deutsch"], ["es-ES", "Español"], ["it-IT", "Italiano"], ["pt-BR", "Português"], ["nl-NL", "Nederlands"], ["pl-PL", "Polski"], ["ru-RU", "Русский"], ["ja-JP", "日本語"], ["ko-KR", "한국어"], ["zh-TW", "中文"]];
const state = {
  lang: store.get("lang", "en-US"),
  user: null,      // { onlineId, accountId, avatarUrl, trophySummary } | { demo: true }
  titles: null,
  title: null,
  trophies: [],
  groups: [],
  compare: null,
  revealed: new Set(),
  editing: null,
  view: {
    sort: "easiest", group: "default", q: "", hideEarned: true, pinnedOnly: false, friendOnly: false,
    types: new Set(["bronze", "silver", "gold"]),
    spoilers: store.get("spoilers", false),
    hints: store.get("hints", false),
    tag: "all",
  },
};
const isDemo = () => !!state.user?.demo;

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
async function apiGet(path) {
  const res = await fetch(path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}
const api = {
  user: (name) => apiGet("api/user?name=" + encodeURIComponent(name)),
  titles: (id) => apiGet("api/titles?accountId=" + id),
  trophies: (id, t) => apiGet("api/trophies?" + new URLSearchParams({ accountId: id, game: t.npCommunicationId, svc: t.npServiceName || "trophy2", lang: state.lang })),
  rarest: (id) => apiGet("api/rarest?" + new URLSearchParams({ accountId: id, lang: state.lang })),
  playtime: (id) => apiGet("api/playtime?accountId=" + id),
  earned: (id, titles) => apiGet("api/earned?" + new URLSearchParams({ accountId: id, games: titles.map((t) => `${t.npCommunicationId}:${t.npServiceName === "trophy" ? 4 : 5}`).join(",") })),
};

async function loadTitles() {
  if (isDemo()) return DEMO_TITLES;
  return (await api.titles(state.user.accountId)).titles;
}
async function loadTrophies(title) {
  if (isDemo()) { state.groups = []; return DEMO_TROPHIES[title.npCommunicationId]; }
  const data = await api.trophies(state.user.accountId, title);
  state.groups = data.groups || [];
  return data.trophies;
}

// Per-game notes: pins, personal difficulty, missable, free-text note.
const notesKey = (t) => "notes:" + t.npCommunicationId;
const getNotes = (t) => store.get(notesKey(t), {});
function setNote(t, id, patch) {
  const all = getNotes(t);
  all[id] = { ...all[id], ...patch };
  store.set(notesKey(t), all);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const app = document.getElementById("app");
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const NAME_RE = /^[A-Za-z0-9_-]{3,16}$/;
const fmt = (n) => Number(n).toLocaleString();
const ICONS = {
  user: '<path d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z" fill="currentColor"/>',
  link: '<path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0Zm-2.8 5.3a4 4 0 0 1-2.9-6.8l2.2-2.2 1.4 1.4-2.2 2.2a2 2 0 0 0 2.8 2.8l2.2-2.2 1.4 1.4-2.2 2.2a4 4 0 0 1-2.7 1.2Zm8.5-5.1-1.4-1.4 2.2-2.2a2 2 0 0 0-2.8-2.8l-2.2 2.2-1.4-1.4 2.2-2.2a4 4 0 0 1 5.6 5.6l-2.2 2.2Z" fill="currentColor"/>',
  print: '<path d="M7 3h10v5H7V3Zm-2 6h14a2 2 0 0 1 2 2v6h-4v4H7v-4H3v-6a2 2 0 0 1 2-2Zm4 7v3h6v-3H9Z" fill="currentColor"/>',
  pin: '<path d="M14 3l7 7-2 1-3 3 .5 5-1.5 1.5-4-4L6 21l-1-1 4.5-5-4-4L7 9.5l5 .5 3-3 1-2Z" fill="currentColor"/>',
  note: '<path d="M5 3h10l4 4v14H5V3Zm9 1.5V8h3.5L14 4.5ZM8 12h8v1.6H8V12Zm0 3.4h8V17H8v-1.6Z" fill="currentColor"/>',
  flag: '<path d="M5 3h2v18H5V3Zm3 1h10l-2 4 2 4H8V4Z" fill="currentColor"/>',
  dice: '<path d="M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm8 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm-4-4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" fill="currentColor"/>',
  lock: '<path d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1h1Zm2 0h6V8a3 3 0 0 0-6 0v2Z" fill="currentColor"/>',
  hidden: '<path d="M12 5c5 0 9 4.5 10 7-1 2.5-5 7-10 7S3 14.5 2 12c1-2.5 5-7 10-7Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" fill="currentColor" opacity=".55"/>',
  back: '<path d="M14.7 5.3 8 12l6.7 6.7 1.4-1.4L10.8 12l5.3-5.3-1.4-1.4Z" fill="currentColor"/>',
  copy: '<path d="M8 3h11v13h-2V5H8V3ZM5 7h10v14H5V7Zm2 2v10h6V9H7Z" fill="currentColor"/>',
  image: '<path d="M3 4h18v16H3V4Zm2 2v9.6l4-4 3.5 3.5 2.5-2.5 4 4V6H5Zm11 1.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z" fill="currentColor"/>',
  game: '<path d="M7 7h10a5 5 0 0 1 4.8 6.4l-1 3.4a2.6 2.6 0 0 1-4.4 1L14 16h-4l-2.4 1.8a2.6 2.6 0 0 1-4.4-1l-1-3.4A5 5 0 0 1 7 7Zm0 3v1.5H5.5V13H7v1.5h1.5V13H10v-1.5H8.5V10H7Zm9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" fill="currentColor"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const img = (src, cls = "ph", fallback = "game") => src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" />` : `<span class="${cls}" style="display:grid;place-items:center;color:var(--muted)">${icon(fallback)}</span>`;

// ---------------------------------------------------------------------------
// Motion: only when a view first appears or right after the thing you touched.
// Everything here is skipped for people who ask for reduced motion.
// ---------------------------------------------------------------------------
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const cnt = (v, text, from) => `<span class="cnt" data-v="${v}"${from != null ? ` data-from="${from}"` : ""}>${text}</span>`;
function countUp(root = app) {
  if (calm.matches) return;
  root.querySelectorAll(".cnt").forEach((el) => {
    const box = el.getBoundingClientRect();
    if (box.top > innerHeight || box.bottom < 0) return;
    const to = parseFloat(el.dataset.v), from = el.dataset.from != null ? parseFloat(el.dataset.from) : 0;
    const final = el.textContent, dec = (final.split(".")[1] || "").length;
    if (!Number.isFinite(to)) return;
    const t0 = performance.now(), dur = 900;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - p, 3);
      el.textContent = p < 1 ? (from + (to - from) * k).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec }) : final;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
let enterTimer;
function stagger(root = app) {
  root.querySelectorAll(".trow, .grow-row, .fame > *, .notes li, .specimen .row").forEach((el, i) => el.style.setProperty("--i", Math.min(i, 14)));
}
function enter() {
  stagger();
  app.setAttribute("data-enter", "");
  clearTimeout(enterTimer);
  enterTimer = setTimeout(() => app.removeAttribute("data-enter"), 2200);
  countUp();
}
// Remember what was just pressed so it can be found again after a re-render.
function pressKey(el) {
  if (!el || !app.contains(el)) return null;
  if (el.id) return "#" + el.id;
  for (const a of ["view", "type", "sort"]) if (el.dataset[a]) return `[data-${a}="${el.dataset[a]}"]`;
  const row = el.closest(".trophy");
  if (row && el.dataset.act) return `.trophy[data-id="${row.dataset.id}"] [data-act="${el.dataset.act}"]`;
  return null;
}
app.addEventListener("click", (e) => { state.pressed = pressKey(e.target.closest("button, select")); }, true);

let toastTimer;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), 2200);
}
async function copyLink(url) {
  try { await navigator.clipboard.writeText(url); toast("Link copied"); }
  catch { prompt("Copy this link", url); }
}

const sumT = (o, plat) => o ? (o.bronze || 0) + (o.silver || 0) + (o.gold || 0) + (plat ? o.platinum || 0 : 0) : null;
function trophiesLeft(t) {
  const def = sumT(t.definedTrophies), got = sumT(t.earnedTrophies);
  return def == null || got == null ? null : Math.max(0, def - got);
}
const platEarned = (t) => (t.earnedTrophies?.platinum || 0) > 0;
const hasPlat = (t) => (t.definedTrophies?.platinum || 0) > 0;
const isDone = (t) => platEarned(t) || t.progress >= 100;
const chaseKey = (t) => (isDone(t) ? 100000 : hasPlat(t) ? 0 : 10000) + (trophiesLeft(t) ?? 999);
const isHidden = (t) => t.trophyHidden && !t.earned;
const masked = (t) => isHidden(t) && !state.view.spoilers && !state.revealed.has(t.trophyId);
const hintOnly = (t) => masked(t) && state.view.hints; // name hidden, description shown
const fullDate = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthYear = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "short", year: "numeric" });
const dayMonth = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const twinsOf = (title) => (state.titles || []).filter((x) => x.npCommunicationId !== title.npCommunicationId && stackKey(x.trophyTitleName) === stackKey(title.trophyTitleName));
const shownName = (t) => (isHidden(t) && !state.view.spoilers ? "Hidden trophy" : t.trophyName);

function guideLinks(game, trophy) {
  const q = encodeURIComponent;
  const g = (site) => `https://www.google.com/search?q=${q(`site:${site} "${game}" "${trophy}"`)}`;
  return [
    ["YouTube", `https://www.youtube.com/results?search_query=${q(`${game} ${trophy} trophy guide`)}`],
    ["PowerPyx", g("powerpyx.com")],
    ["PSNProfiles", g("psnprofiles.com")],
    ["PlayStationTrophies", g("playstationtrophies.org")],
  ];
}
// Rarity as a human number: big numeral, "1 in N players", 20-tick population strip.
const rateNum = (r) => (r < 10 ? (Math.round(r * 10) / 10).toFixed(1) : String(Math.round(r)));
function oneIn(r) {
  if (r <= 0) return "almost nobody";
  if (r >= 50) return `${Math.round(r / 10)} in 10 players`;
  return `1 in ${fmt(Math.round(100 / r))} players`;
}
const popStrip = (r) => { const on = r > 0 ? Math.max(1, Math.round(r / 5)) : 0; return `<div class="pop" aria-hidden="true">${Array.from({ length: 20 }, (_, i) => `<i${i < on ? ` class="on" style="--t:${i}"` : ""}></i>`).join("")}</div>`; };
const roadmapUrl = (game) => `https://www.google.com/search?q=${encodeURIComponent(`${game} trophy guide roadmap`)}`;

// ---------------------------------------------------------------------------
// Routing: ?player=Name#GAMEID   ·   ?demo=1#GAMEID   ·   nothing = search page
// ---------------------------------------------------------------------------
function setUrl(gameId) {
  const qs = isDemo() ? "?demo=1" : state.user ? "?player=" + encodeURIComponent(state.user.onlineId) : "";
  history.replaceState(null, "", location.pathname + qs + (gameId ? "#" + encodeURIComponent(gameId) : ""));
}
const playerUrl = (gameId) => location.origin + location.pathname + "?player=" + encodeURIComponent(state.user.onlineId) + (gameId ? "#" + encodeURIComponent(gameId) : "");

async function openPlayer(name) {
  const user = await api.user(name);
  await api.titles(user.accountId).then((d) => { state.titles = d.titles; }); // fails early if private
  state.user = user;
  state.playtime = null;
  state.view.homeSort = state.view.homeSort || "recent";
}

const topSearch = document.getElementById("topSearch");
topSearch.onsubmit = async (e) => {
  e.preventDefault();
  const input = document.getElementById("topName");
  const name = input.value.trim();
  if (!NAME_RE.test(name)) return toast("PSN usernames are 3–16 letters, numbers, - or _.");
  input.blur(); input.value = "";
  showLoading("player");
  try { await openPlayer(name); showPlayer(); }
  catch (err) { showLanding(name, err.message); }
};
// Light / dark switch. Starts from the device setting; a choice is kept on this device.
const themeBtn = document.getElementById("themeBtn");
const sysDark = matchMedia("(prefers-color-scheme: dark)");
const currentTheme = () => document.documentElement.dataset.theme || (sysDark.matches ? "dark" : "light");
function paintThemeBtn() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const label = `Switch to ${next} mode`;
  themeBtn.setAttribute("aria-label", label); themeBtn.title = label;
  themeBtn.querySelector(".theme-word").textContent = next === "dark" ? "Dark" : "Light";
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.content = currentTheme() === "dark" ? "#141311" : "#f1eee7";
  });
}
themeBtn.onclick = () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  const apply = () => { document.documentElement.dataset.theme = next; paintThemeBtn(); };
  store.set("theme", next);
  const box = themeBtn.getBoundingClientRect();
  document.documentElement.style.setProperty("--tx", `${box.left + box.width / 2}px`);
  document.documentElement.style.setProperty("--ty", `${box.top + box.height / 2}px`);
  if (document.startViewTransition && !calm.matches) document.startViewTransition(apply); else apply();
};
sysDark.addEventListener("change", paintThemeBtn);
paintThemeBtn();

document.getElementById("brand").onclick = (e) => { e.preventDefault(); showLanding(); };

// ---------------------------------------------------------------------------
// Search page
// ---------------------------------------------------------------------------
function showLanding(prefill = "", error = "") {
  Object.assign(state, { user: null, titles: null, title: null, compare: null, playtime: null });
  topSearch.hidden = true;
  setUrl();
  document.title = "Platinum Planner";
  const demoGame = DEMO_TITLES[0];
  const spec = sortTrophies(DEMO_TROPHIES[demoGame.npCommunicationId].filter((t) => t.trophyType !== "platinum"), "easiest");
  const rows = [0, Math.floor(spec.length / 3), Math.floor((spec.length * 2) / 3), spec.length - 1].map((i) => spec[i]);
  app.innerHTML = `
    <section class="home landing">
      <div>
        <h1><span>Every</span><span>trophy,</span><span class="out">easiest</span><span><em>first.</em></span></h1>
        <p class="lead">Look up any PlayStation player. See the trophies they still need, ranked by how many people actually got them, with a guide for each one.</p>
        ${LIVE ? `
        <form id="landSearch" role="search">
          <label class="sr" for="landName">PSN username</label>
          <input class="line-input" id="landName" placeholder="PSN username" value="${esc(prefill)}" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" />
          <button class="btn ink">Search</button>
        </form>
        <p class="form-error" id="landErr" role="alert">${esc(error)}</p>
        <span class="privacy">${icon("lock")} Searches aren't saved. The player's trophy list needs to be public.</span>`
        : `<p class="offline-note">Player search runs on <a href="${LIVE_SITE}">${LIVE_SITE.replace("https://", "").replace(/\/$/, "")}</a>. You can still try the sample games here.</p>`}
      </div>
      <figure class="specimen" aria-label="Example from a sample game: trophies listed easiest first">
        <div class="cap"><span>Specimen</span><span>${esc(demoGame.trophyTitleName)}</span></div>
        ${rows.map((t) => { const r = earnedRate(t); return `<div class="row ${r < 5 ? "ultra" : ""}"><div class="num">${cnt(r, rateNum(r), 100)}<small>%</small></div><div><b>${esc(t.trophyName)}</b><span>${oneIn(r)} · ${t.trophyType}</span></div></div>`; }).join("")}
        <span class="annot a1" aria-hidden="true">The big number is the share of players who have it</span>
        <span class="annot a2" aria-hidden="true">Red means ultra rare: under 5%</span>
      </figure>
      <ol class="notes">
        <li><b>Easiest first</b><p>Trophies fall into quick wins, steady progress, challenging and ultra rare, by how many players earned them. Rate one yourself and the order follows you.</p></li>
        <li><b>Closest to platinum</b><p>Your games ranked by how near you are to finishing, with PS5 progress counters, points and missable warnings.</p></li>
        <li><b>Plan it your way</b><p>Pin a focus list, write notes, compare with a friend, or print the lot as a checklist to tick off on paper.</p></li>
      </ol>
      <div class="demo-line"><a class="btn" href="?demo=1" id="tryDemo">Try it with sample games</a><span class="muted">Two made-up games. Nothing to sign in to.</span></div>
    </section>`;
  enter();
  const f = document.getElementById("landSearch");
  if (f) {
    const input = document.getElementById("landName"), err = document.getElementById("landErr");
    if (!matchMedia("(pointer: coarse)").matches) input.focus();
    f.onsubmit = async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!NAME_RE.test(name)) { err.textContent = "PSN usernames are 3–16 letters, numbers, - or _."; return; }
      const btn = f.querySelector("button");
      btn.disabled = true; btn.textContent = "Searching…"; err.textContent = "";
      try { await openPlayer(name); showPlayer(); }
      catch (e2) { err.textContent = e2.message; btn.disabled = false; btn.textContent = "Search"; }
    };
  }
  document.getElementById("tryDemo").onclick = (e) => { e.preventDefault(); startDemo(); };
}

function startDemo() {
  state.user = { demo: true, onlineId: "Sample player", trophySummary: { level: 214, progress: 62, earnedTrophies: { platinum: 9, gold: 41, silver: 120, bronze: 512 } } };
  state.titles = DEMO_TITLES;
  state.playtime = null;
  showPlayer();
}

function showLoading(kind) {
  topSearch.hidden = !LIVE;
  const rows = (n) => `<div class="skel" style="height:56px;margin:12px 0"></div>`.repeat(n);
  app.innerHTML = kind === "player"
    ? `<section class="masthead"><div class="pic skel"></div><div><div class="skel" style="height:64px;width:min(420px,70%)"></div><div class="skel skel-line" style="width:40%"></div></div></section>
       <div class="kicker"><div class="skel" style="height:40px;width:220px"></div></div>${rows(6)}`
    : `<section class="masthead game"><div class="pic skel"></div><div><div class="skel" style="height:56px;width:70%"></div><div class="skel skel-line" style="width:45%"></div></div></section>
       <div style="margin-top:28px">${rows(6)}</div>`;
}

// ---------------------------------------------------------------------------
// Player page
// ---------------------------------------------------------------------------
async function showPlayer() {
  topSearch.hidden = !LIVE;
  state.title = null; state.compare = null;
  setUrl();
  const u = state.user;
  document.title = `${u.onlineId} · Platinum Planner`;
  if (!state.titles) {
    showLoading("player");
    try { state.titles = await loadTitles(); }
    catch (e) { app.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  }
  const titles = state.titles;
  const s = u.trophySummary, e = s?.earnedTrophies;
  const v = state.view;
  v.homeSort ||= "recent";

  const total = e ? e.platinum + e.gold + e.silver + e.bronze : 0;
  const metals = [["platinum", "Platinum"], ["gold", "Gold"], ["silver", "Silver"], ["bronze", "Bronze"]];
  app.innerHTML = `
    <section class="masthead profile">
      ${u.avatarUrl ? `<img class="pic" src="${esc(u.avatarUrl)}" alt="" />` : `<span class="pic">${icon("user")}</span>`}
      <div>
        <h1>${esc(u.onlineId)}</h1>
        <div class="sub">${s ? `<span>Level <b>${esc(s.level)}</b></span>` : ""}<span><b>${fmt(titles.length)}</b> games</span>${total ? `<span><b>${fmt(total)}</b> trophies</span>` : ""}${isDemo() ? "<span>Sample data</span>" : ""}</div>
      </div>
      <div class="tools">${isDemo() ? "" : `<button class="icon-btn" id="shareProfile" title="Copy link to this profile" aria-label="Copy link to this profile">${icon("link")}</button>`}<button class="icon-btn" id="shareCardP" title="Make a share image" aria-label="Make a share image">${icon("image")}</button></div>
    </section>
    ${total ? `<div class="metal-strip" aria-hidden="true">${metals.map(([k]) => e[k] ? `<span style="width:${(e[k] / total) * 100}%;background:var(--${k})"></span>` : "").join("")}</div>
      <div class="metal-key" aria-label="Trophies earned">${metals.map(([k, l]) => `<span><i class="dot ${k}"></i><b>${cnt(e[k], fmt(e[k]))}</b> ${l}</span>`).join("")}</div>` : ""}

    ${s?.level ? levelLine(s) : ""}
    <nav class="contents" aria-label="On this page">
      <a href="#s-next">Play next</a>${pinsAll().length ? `<a href="#s-focus">Focus list</a>` : ""}<a href="#s-fame">Hall of fame</a><a href="#s-time">Playtime</a><a href="#s-games">Games</a><a href="#s-wrapped">${YEAR} wrapped</a><a href="#s-cabinet">Platinum cabinet</a>${!isDemo() && LIVE ? `<a href="#s-h2h">Head to head</a>` : ""}<a href="#s-notes">Your notes</a>
    </nav>

    <div class="kicker" id="s-next"><h2>Play next</h2><p>Close to a platinum, and played recently</p></div>
    <div id="playNext"></div>

    ${pinsAll().length ? `<div class="kicker" id="s-focus"><h2>Focus list</h2><p>Everything you've pinned, across your games</p></div><div id="focusAll"></div>` : ""}

    <div class="kicker" id="s-fame"><h2>Hall of fame</h2><p>The rarest trophies from the 12 most recent games</p></div>
    <div class="fame" id="rarest">${'<div class="skel-cell"><div class="skel" style="height:40px;width:50%"></div><div class="skel skel-line"></div><div class="skel skel-line" style="width:60%"></div></div>'.repeat(4)}</div>

    <div class="kicker" id="s-time"><h2>Playtime</h2><p>Hours on the clock, from PlayStation's game history</p></div>
    <div id="playtime"><div class="skel" style="height:160px"></div></div>

    <div class="kicker" id="s-games"><h2>Games</h2><p>Tap one to plan it</p></div>
    <div class="controls">
      <div class="tabs" role="group" aria-label="Sort games">
        ${[["recent", "Recent"], ["closest", "Closest to platinum"], ["progress", "Progress"], ["hours", "Most played"], ["az", "A–Z"]].map(([k, l]) => `<button data-sort="${k}" aria-pressed="${v.homeSort === k}">${l}</button>`).join("")}
      </div>
      <div class="line2">
        <input class="field grow" id="gameSearch" type="search" placeholder="Search games" value="${esc(v.gameQ || "")}" aria-label="Search games" />
        <select class="field" id="platSel" aria-label="Platform">
          ${[["All", "All platforms"], ["PS5", "PS5"], ["PS4", "PS4"], ["PS3", "PS3"], ["PSVITA", "Vita"]].map(([k, l]) => `<option value="${k}" ${v.platform === k ? "selected" : ""}>${l}</option>`).join("")}
        </select>
        <button class="tick" id="platOnly" aria-pressed="${!!v.platOnly}">Has platinum</button>
        <button class="tick" id="hideDone" aria-pressed="${!!v.hideDone}">Hide finished</button>
      </div>
    </div>
    <div class="ledger" id="games"></div>

    <div class="kicker" id="s-wrapped"><h2>${YEAR} wrapped</h2><p>Your trophy year, from your most recently played games</p></div>
    <div id="wrapped"><button class="btn" id="wrapBtn">Unwrap ${YEAR}</button></div>

    <div class="kicker" id="s-cabinet"><h2>Platinum cabinet</h2><p>${e?.platinum ? `${fmt(e.platinum)} platinum${e.platinum === 1 ? "" : "s"}, rarest first` : "Every platinum, with its date and rarity"}</p></div>
    <div id="cabinet"><button class="btn" id="cabBtn">Open the cabinet</button></div>

    ${!isDemo() && LIVE ? `<div class="kicker" id="s-h2h"><h2>Head to head</h2><p>Compare with any public profile. Nothing is saved.</p></div>
    <form class="h2h-form" id="h2hForm"><input class="line-input" id="h2hName" placeholder="Friend's PSN username" aria-label="Friend's PSN username" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" /><button class="btn ink">Compare</button></form>
    <p class="form-error" id="h2hErr" role="alert"></p>
    <div id="h2h"></div>` : ""}

    <div class="kicker" id="s-notes"><h2>Your notes</h2><p>Pins, notes and ratings live only on this device</p></div>
    <div class="backup">
      <button class="btn" id="exportNotes">Export notes</button>
      <label class="btn" for="importNotes">Import notes</label><input class="sr" type="file" id="importNotes" accept="application/json,.json" />
      <span class="muted">Move them to another phone or keep a backup. No usernames are in the file.</span>
    </div>`;

  const stacks = new Map();
  for (const t of titles) { const k = stackKey(t.trophyTitleName); stacks.set(k, (stacks.get(k) || 0) + 1); }
  const draw = () => {
    state.redrawGames = draw;
    const q = (v.gameQ || "").toLowerCase(), plat = v.platform || "All";
    let list = titles.filter((t) => t.trophyTitleName.toLowerCase().includes(q) && (!v.hideDone || !isDone(t)) &&
      (plat === "All" || (t.trophyTitlePlatform || "").toUpperCase().split(/[,\s]+/).includes(plat)) && (!v.platOnly || hasPlat(t)));
    if (v.homeSort === "closest") list = [...list].sort((a, b) => chaseKey(a) - chaseKey(b));
    if (v.homeSort === "progress") list = [...list].sort((a, b) => (isDone(a) - isDone(b)) || b.progress - a.progress);
    if (v.homeSort === "hours") list = [...list].sort((a, b) => (playFor(b)?.minutes || 0) - (playFor(a)?.minutes || 0));
    if (v.homeSort === "az") list = [...list].sort((a, b) => a.trophyTitleName.localeCompare(b.trophyTitleName));
    const lim = v.gameLimit || 60;
    document.getElementById("games").innerHTML = list.slice(0, lim).map((t) => {
      const left = trophiesLeft(t), done = isDone(t), pe = platEarned(t), stacked = (stacks.get(stackKey(t.trophyTitleName)) || 0) > 1;
      const close = hasPlat(t) && !done && left != null && left > 0 && left <= 3;
      return `<a class="grow-row game" href="#${esc(t.npCommunicationId)}" data-id="${esc(t.npCommunicationId)}">
        <div class="left ${pe ? "plat" : ""}"><b>${pe ? "Plat" : `${cnt(t.progress, t.progress)}<small>%</small>`}</b></div>
        ${img(t.trophyTitleIconUrl)}
        <div>
          <div class="name">${esc(t.trophyTitleName)}</div>
          <div class="meta"><span>${esc((t.trophyTitlePlatform || "").replace(",", " · "))}</span>${stacked ? `<span class="tag" title="You have another version of this game too">Stack</span>` : ""}
            ${playFor(t) ? `<span>${hours(playFor(t).minutes)}</span>` : ""}
            ${close ? `<span class="close">${left} to platinum</span>` : `<span>${pe ? "Platinum earned" : left == null ? "" : left === 0 ? "Complete" : `${left} left`}</span>`}</div>
        </div>
        <div class="rail ${done ? "done" : ""}" aria-hidden="true"><span style="width:${t.progress}%"></span></div>
      </a>`;
    }).join("") + (list.length > lim ? `<div class="more-row"><button class="btn" id="more">Show ${fmt(list.length - lim)} more</button></div>` : "")
      || `<p class="empty">No games match.</p>`;
    const more = document.getElementById("more");
    if (more) more.onclick = () => { v.gameLimit = (v.gameLimit || 60) + 120; draw(); };
  };
  draw();
  enter();

  document.querySelectorAll("[data-sort]").forEach((b) => b.onclick = () => {
    v.homeSort = b.dataset.sort; document.querySelectorAll("[data-sort]").forEach((x) => x.setAttribute("aria-pressed", x === b)); draw();
  });
  document.getElementById("gameSearch").oninput = (ev) => { v.gameQ = ev.target.value; draw(); };
  document.getElementById("platSel").onchange = (ev) => { v.platform = ev.target.value; draw(); };
  for (const [id, key] of [["platOnly", "platOnly"], ["hideDone", "hideDone"]])
    document.getElementById(id).onclick = (ev) => { v[key] = !v[key]; ev.currentTarget.setAttribute("aria-pressed", v[key]); draw(); };
  document.getElementById("games").onclick = (ev) => {
    const a = ev.target.closest(".game"); if (!a) return;
    ev.preventDefault();
    showGame(titles.find((t) => t.npCommunicationId === a.dataset.id));
  };
  const sp = document.getElementById("shareProfile");
  if (sp) sp.onclick = () => copyLink(playerUrl());
  document.getElementById("shareCardP").onclick = () => shareCard("player");
  drawPlayNext();
  drawFocusAll();
  document.getElementById("wrapBtn").onclick = loadWrapped;
  document.getElementById("cabBtn").onclick = loadCabinet;
  const hf = document.getElementById("h2hForm");
  if (hf) hf.onsubmit = runH2H;
  document.getElementById("exportNotes").onclick = exportNotes;
  document.getElementById("importNotes").onchange = importNotes;
  app.querySelector(".contents").onclick = (ev) => {
    const a = ev.target.closest("a"); if (!a) return;
    ev.preventDefault();
    document.querySelector(a.getAttribute("href"))?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  };
  loadRarest();
  loadPlaytime();
}

const YEAR = new Date().getFullYear();

function levelLine(s) {
  const per = pointsPerLevel(s.level), prog = Number(s.progress) || 0;
  const need = Math.max(1, Math.round(((100 - prog) / 100) * per));
  return `<div class="level-line">
    <span class="lv"><small>Level</small> ${esc(s.level)}</span>
    <div class="rail" role="progressbar" aria-label="Progress to level ${s.level + 1}" aria-valuenow="${prog}" aria-valuemin="0" aria-valuemax="100"><span style="width:${prog}%"></span></div>
    <span class="lv next"><small>Next</small> ${s.level + 1}</span>
    <p>About <b>${fmt(need)}</b> trophy points to go. That's roughly ${Math.ceil(need / 90)} gold${Math.ceil(need / 90) === 1 ? "" : "s"} or ${Math.ceil(need / 15)} bronzes.</p>
  </div>`;
}

// Play next: unfinished platinum games, scored by how close they are and how recently they were played.
function playNextList() {
  const now = Date.now();
  return state.titles.filter((t) => hasPlat(t) && !isDone(t) && t.progress > 0 && trophiesLeft(t) != null)
    .map((t) => {
      const days = t.lastUpdatedDateTime ? (now - Date.parse(t.lastUpdatedDateTime)) / 864e5 : 365;
      return { t, days, score: trophiesLeft(t) + days / 10 - t.progress / 10 };
    })
    .sort((a, b) => a.score - b.score).slice(0, 6);
}
function drawPlayNext(i = 0) {
  const el = document.getElementById("playNext"), list = playNextList();
  if (!list.length) { el.innerHTML = `<p class="empty">No platinum in progress right now. Start one and it'll show up here.</p>`; return; }
  const { t, days } = list[i % list.length], left = trophiesLeft(t);
  const ago = days < 1 ? "today" : days < 2 ? "yesterday" : days < 60 ? `${Math.round(days)} days ago` : `in ${monthYear(Date.parse(t.lastUpdatedDateTime))}`;
  el.innerHTML = `<div class="play-next">
    <div class="pn-num"><b>${left}</b><span>trophies to platinum</span></div>
    <div class="pn-main">
      <h3>${esc(t.trophyTitleName)}</h3>
      <p>${t.progress}% done · ${esc((t.trophyTitlePlatform || "").replace(",", " · "))} · last played ${ago}</p>
      <div class="pn-actions">
        <button class="btn ink" id="pnGo">Plan it</button>
        ${list.length > 1 ? `<button class="btn bare" id="pnAnother">Something else (${(i % list.length) + 1}/${list.length})</button>` : ""}
      </div>
    </div>
  </div>`;
  document.getElementById("pnGo").onclick = () => showGame(t);
  const an = document.getElementById("pnAnother");
  if (an) an.onclick = () => { drawPlayNext(i + 1); document.getElementById("pnAnother")?.focus(); };
}

// Focus list across games: read every game's notes on this device.
function pinsAll() {
  if (!state.titles) return [];
  const byId = new Map(state.titles.map((t) => [t.npCommunicationId, t]));
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith("pp:notes:")) continue;
    const game = byId.get(k.slice(9));
    if (!game) continue;
    for (const [id, n] of Object.entries(store.get(k.slice(3), {}))) if (n?.pinned) out.push({ game, id: Number(id), n });
  }
  return out;
}
function drawFocusAll() {
  const el = document.getElementById("focusAll");
  if (!el) return;
  el.innerHTML = `<div class="focus-all">${pinsAll().map(({ game, id, n }) => `
    <button class="fa-row" data-game="${esc(game.npCommunicationId)}" data-tid="${id}">
      <b>${esc(n.hidden && !state.view.spoilers ? "Hidden trophy" : n.name || `Trophy #${id}`)}</b>
      <span>${esc(game.trophyTitleName)}</span>
      ${n.note ? `<i>${esc(n.note)}</i>` : ""}
    </button>`).join("")}</div>`;
  el.onclick = (ev) => {
    const b = ev.target.closest(".fa-row"); if (!b) return;
    state.highlight = Number(b.dataset.tid);
    showGame(state.titles.find((t) => t.npCommunicationId === b.dataset.game));
  };
}

// Earned history for many games: real PSN data, or the sample.
async function earnedFor(titles) {
  if (isDemo()) return Object.fromEntries(titles.map((t) => [t.npCommunicationId, (DEMO_TROPHIES[t.npCommunicationId] || []).filter((x) => x.earned)
    .map((x) => ({ id: x.trophyId, type: x.trophyType, rate: x.trophyEarnedRate, date: x.earnedDateTime }))]));
  return (await api.earned(state.user.accountId, titles)).games;
}

async function loadWrapped() {
  const el = document.getElementById("wrapped");
  el.innerHTML = `<div class="skel" style="height:220px"></div>`;
  const recent = state.titles.filter((t) => !t.lastUpdatedDateTime || new Date(t.lastUpdatedDateTime).getFullYear() === YEAR).slice(0, 40);
  try {
    const games = await earnedFor(recent);
    const mine = recent.flatMap((t) => (games[t.npCommunicationId] || []).filter((x) => x.date && new Date(x.date).getFullYear() === YEAR).map((x) => ({ ...x, title: t })));
    if (!mine.length) { el.innerHTML = `<p class="empty">No trophies earned in ${YEAR} yet.</p>`; return; }
    const count = (ty) => mine.filter((x) => x.type === ty).length;
    const months = Array.from({ length: 12 }, (_, m) => mine.filter((x) => new Date(x.date).getMonth() === m).length);
    const best = months.indexOf(Math.max(...months)), peak = Math.max(...months);
    const monthName = (m) => new Date(YEAR, m, 1).toLocaleDateString(undefined, { month: "long" });
    const rare = mine.filter((x) => x.rate != null).sort((a, b) => parseFloat(a.rate) - parseFloat(b.rate))[0];
    const played = new Set(mine.map((x) => x.title.npCommunicationId)).size;
    const points = mine.reduce((n, x) => n + (POINTS[x.type] || 0), 0);
    let rareName = "";
    if (rare) {
      try {
        const list = isDemo() ? DEMO_TROPHIES[rare.title.npCommunicationId] : (await api.trophies(state.user.accountId, rare.title)).trophies;
        rareName = list.find((x) => x.trophyId === rare.id)?.trophyName || "";
      } catch { /* the name is a nice-to-have */ }
    }
    el.innerHTML = `<div class="wrapped">
      <div class="w-big"><b>${cnt(mine.length, fmt(mine.length))}</b><span>trophies earned in ${YEAR}</span></div>
      <dl class="w-stats">
        <div><dt>Platinums</dt><dd>${count("platinum")}</dd></div>
        <div><dt>Golds</dt><dd>${count("gold")}</dd></div>
        <div><dt>Games played</dt><dd>${played}</dd></div>
        <div><dt>Points</dt><dd>${fmt(points)}</dd></div>
      </dl>
      <div class="w-months" role="img" aria-label="Trophies per month. Busiest: ${monthName(best)} with ${peak}.">
        ${months.map((n, m) => `<div class="${m === best ? "best" : ""}"><i style="height:${peak ? Math.max(n ? 6 : 0, (n / peak) * 100) : 0}%"></i><span>${monthName(m).slice(0, 1)}</span></div>`).join("")}
      </div>
      <p class="w-note">Busiest month: <b>${monthName(best)}</b>, with ${peak} trophies.${rare ? ` Rarest earn: <b>${esc(rareName || "a " + rare.type)}</b> in ${esc(rare.title.trophyTitleName)}, which only ${rateNum(parseFloat(rare.rate))}% of players have.` : ""}</p>
    </div>`;
    stagger(el); countUp(el);
  } catch (err) { el.innerHTML = `<p class="empty">${esc(err.message)}</p>`; }
}

async function loadCabinet() {
  const el = document.getElementById("cabinet");
  const plats = state.titles.filter(platEarned).slice(0, 40);
  if (!plats.length) { el.innerHTML = `<p class="empty">No platinums yet. The first one goes here.</p>`; return; }
  el.innerHTML = `<div class="skel" style="height:180px"></div>`;
  try {
    const games = await earnedFor(plats);
    const rows = plats.map((t) => ({ t, p: (games[t.npCommunicationId] || []).find((x) => x.type === "platinum") }))
      .filter((x) => x.p).sort((a, b) => parseFloat(a.p.rate ?? 100) - parseFloat(b.p.rate ?? 100));
    const total = state.user.trophySummary?.earnedTrophies?.platinum || plats.length;
    el.innerHTML = `<div class="cabinet">${rows.map(({ t, p }) => `
      <button class="plate" data-id="${esc(t.npCommunicationId)}">
        <b>${p.rate != null ? `${rateNum(parseFloat(p.rate))}<small>%</small>` : "?"}</b>
        <span class="pg">${esc(t.trophyTitleName)}</span>
        <span class="pd">${p.date ? dayMonth(Date.parse(p.date)) : ""}</span>
      </button>`).join("")}</div>
      ${total > rows.length ? `<p class="muted">Showing the ${rows.length} most recent of ${fmt(total)} platinums.</p>` : ""}`;
    el.onclick = (ev) => { const b = ev.target.closest(".plate"); if (b) showGame(state.titles.find((x) => x.npCommunicationId === b.dataset.id)); };
    stagger(el);
  } catch (err) { el.innerHTML = `<p class="empty">${esc(err.message)}</p>`; }
}

// Head to head and shared games. The friend lives only in memory.
async function runH2H(ev) {
  ev.preventDefault();
  const input = document.getElementById("h2hName"), err = document.getElementById("h2hErr"), out = document.getElementById("h2h");
  const name = input.value.trim();
  if (!NAME_RE.test(name)) { err.textContent = "PSN usernames are 3–16 letters, numbers, - or _."; return; }
  err.textContent = ""; out.innerHTML = `<div class="skel" style="height:200px"></div>`;
  try {
    const friend = await api.user(name);
    const theirTitles = (await api.titles(friend.accountId)).titles;
    const me = state.user, a = me.trophySummary?.earnedTrophies || {}, b = friend.trophySummary?.earnedTrophies || {};
    const tot = (o) => (o.platinum || 0) + (o.gold || 0) + (o.silver || 0) + (o.bronze || 0);
    const rows = [["Level", me.trophySummary?.level || 0, friend.trophySummary?.level || 0], ["Platinum", a.platinum || 0, b.platinum || 0], ["Gold", a.gold || 0, b.gold || 0],
      ["Silver", a.silver || 0, b.silver || 0], ["Bronze", a.bronze || 0, b.bronze || 0], ["All trophies", tot(a), tot(b)], ["Games", state.titles.length, theirTitles.length]];
    const [myTime, theirTime] = await Promise.all([ensurePlaytime().catch(() => null), api.playtime(friend.accountId).then((d) => d.titles).catch(() => null)]);
    if (myTime && theirTime) rows.push(["Hours played", Math.round(myTime.reduce((n, x) => n + x.minutes, 0) / 60), Math.round(theirTime.reduce((n, x) => n + x.minutes, 0) / 60)]);
    const theirs = new Map(theirTitles.map((t) => [t.npCommunicationId, t]));
    const shared = state.titles.filter((t) => theirs.has(t.npCommunicationId)).map((t) => ({ t, mine: t.progress, them: theirs.get(t.npCommunicationId).progress }))
      .sort((x, y) => Math.abs(y.mine - y.them) - Math.abs(x.mine - x.them));
    const wins = rows.filter(([, x, y]) => x > y).length, losses = rows.filter(([, x, y]) => y > x).length;
    out.innerHTML = `
      <div class="h2h">
        <div class="h2h-head"><span>${esc(me.onlineId)}</span><b>${wins}<i>–</i>${losses}</b><span>${esc(friend.onlineId)}</span></div>
        ${rows.map(([l, x, y]) => `<div class="h2h-row"><span class="${x > y ? "win" : ""}">${fmt(x)}</span><em>${l}</em><span class="${y > x ? "win" : ""}">${fmt(y)}</span></div>`).join("")}
      </div>
      <h3 class="shared-h">${shared.length} shared ${shared.length === 1 ? "game" : "games"}</h3>
      ${shared.length ? `<div class="shared">${shared.slice(0, 30).map(({ t, mine, them }) => `
        <button class="sh-row" data-id="${esc(t.npCommunicationId)}">
          <span class="sh-name">${esc(t.trophyTitleName)}</span>
          <span class="sh-bars"><i style="width:${mine}%"></i><i class="them" style="width:${them}%"></i></span>
          <span class="sh-nums"><b class="${mine > them ? "win" : ""}">${mine}%</b> · <b class="${them > mine ? "win" : ""}">${them}%</b></span>
        </button>`).join("")}</div>
        <p class="muted">Top bar: you. Bottom bar: ${esc(friend.onlineId)}. Tap a game to compare trophy by trophy.</p>` : `<p class="muted">No games in common.</p>`}`;
    out.querySelectorAll(".sh-row").forEach((r) => r.onclick = async () => {
      await showGame(state.titles.find((t) => t.npCommunicationId === r.dataset.id));
      try {
        const data = await api.trophies(friend.accountId, state.title);
        state.compare = { name: friend.onlineId, earned: new Set(data.trophies.filter((t) => t.earned).map((t) => t.trophyId)) };
        renderGame();
      } catch { /* their list may be private for this game */ }
    });
  } catch (e2) { out.innerHTML = ""; err.textContent = e2.message; }
}

// Notes backup: every game's pins, notes and ratings on this device.
function exportNotes() {
  const notes = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith("pp:notes:")) notes[k.slice(9)] = store.get(k.slice(3), {});
  }
  const blob = new Blob([JSON.stringify({ app: "platinum-planner", version: 1, exported: new Date().toISOString(), notes }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `platinum-planner-notes-${new Date().toISOString().slice(0, 10)}.json` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported notes for ${Object.keys(notes).length} game${Object.keys(notes).length === 1 ? "" : "s"}`);
}
async function importNotes(ev) {
  const file = ev.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== "platinum-planner" || typeof data.notes !== "object") throw new Error();
    let n = 0;
    for (const [game, entries] of Object.entries(data.notes)) {
      if (!/^[A-Z0-9_]{6,20}$/.test(game) || typeof entries !== "object") continue;
      const cur = store.get("notes:" + game, {});
      for (const [id, val] of Object.entries(entries)) if (/^\d+$/.test(id) && val && typeof val === "object") cur[id] = { ...cur[id], ...val };
      store.set("notes:" + game, cur); n++;
    }
    toast(`Imported notes for ${n} game${n === 1 ? "" : "s"}`);
    showPlayer();
  } catch { toast("That file isn't a Platinum Planner notes export."); }
  ev.target.value = "";
}

// ---------------------------------------------------------------------------
// Playtime: PSN's game history (PS4 and PS5), matched to trophy lists by name.
// ---------------------------------------------------------------------------
const hours = (min) => (min < 60 ? `${min} min` : `${fmt(Math.round(min / 60))} h`);
const normName = (n = "") => stackKey(n).replace(/\b(the|edition|remastered|classic|hd|digital|deluxe|standard)\b/g, "").replace(/\s+/g, " ").trim();
async function ensurePlaytime() {
  if (state.playtime?.list) return state.playtime.list;
  const list = isDemo() ? DEMO_PLAYTIME : (await api.playtime(state.user.accountId)).titles;
  const index = new Map();
  for (const p of list) { const k = normName(p.name); if (k) index.set(k, [...(index.get(k) || []), p]); }
  state.playtime = { list, index, cache: new Map() };
  return list;
}
function playFor(title) {
  const pt = state.playtime;
  if (!pt?.index) return null;
  if (pt.cache.has(title.npCommunicationId)) return pt.cache.get(title.npCommunicationId);
  const k = normName(title.trophyTitleName), plats = (title.trophyTitlePlatform || "").toUpperCase();
  let hits = pt.index.get(k) || [];
  if (!hits.length && k.length >= 6) for (const [key, v] of pt.index) if (key.length >= 6 && (key.startsWith(k) || k.startsWith(key))) { hits = v; break; }
  const use = hits.filter((p) => plats.includes(p.platform)); // a PS4 copy's hours never count for the PS5 version
  const out = use.length ? use.reduce((a, p) => ({ minutes: a.minutes + p.minutes, plays: a.plays + p.plays, first: !a.first || (p.first && p.first < a.first) ? p.first : a.first, last: !a.last || (p.last && p.last > a.last) ? p.last : a.last }), { minutes: 0, plays: 0, first: null, last: null }) : null;
  pt.cache.set(title.npCommunicationId, out);
  return out;
}
async function loadPlaytime() {
  const el = document.getElementById("playtime");
  try {
    const list = await ensurePlaytime();
    if (!document.body.contains(el)) return;
    state.redrawGames?.();
    const played = list.filter((p) => p.minutes > 0).sort((a, b) => b.minutes - a.minutes);
    if (!played.length) { el.innerHTML = `<p class="empty">No playtime recorded yet.</p>`; return; }
    const total = played.reduce((n, p) => n + p.minutes, 0), top = played.slice(0, 8), max = top[0].minutes;
    const byKey = new Map(state.titles.map((t) => [normName(t.trophyTitleName), t]));
    const noPlat = state.titles.filter((t) => hasPlat(t) && !platEarned(t) && playFor(t)?.minutes).sort((a, b) => playFor(b).minutes - playFor(a).minutes)[0];
    el.innerHTML = `<div class="ptime">
      <div class="pt-total"><b>${cnt(Math.round(total / 60), fmt(Math.round(total / 60)))}</b><span>hours across ${fmt(played.length)} games</span>
        ${noPlat ? `<p>Most hours without a platinum: <strong>${esc(noPlat.trophyTitleName)}</strong>, ${hours(playFor(noPlat).minutes)}.</p>` : ""}</div>
      <div class="pt-list">${top.map((p) => { const t = byKey.get(normName(p.name)); return `
        <${t ? `button data-id="${esc(t.npCommunicationId)}"` : "div"} class="pt-row">
          <b>${cnt(Math.round(p.minutes / 60), fmt(Math.round(p.minutes / 60)))}<small>h</small></b>
          <span class="pt-name">${esc(p.name)}</span>
          <span class="pt-meta">${esc(p.platform)} · ${fmt(p.plays)} session${p.plays === 1 ? "" : "s"}${p.last ? ` · last ${dayMonth(Date.parse(p.last))}` : ""}</span>
          <span class="rail" aria-hidden="true"><span style="width:${(p.minutes / max) * 100}%"></span></span>
        </${t ? "button" : "div"}>`; }).join("")}</div>
    </div>`;
    el.onclick = (ev) => { const b = ev.target.closest("button.pt-row"); if (b) showGame(state.titles.find((t) => t.npCommunicationId === b.dataset.id)); };
    stagger(el); countUp(el);
  } catch (err) {
    if (document.body.contains(el)) el.innerHTML = `<p class="empty">${esc(err.message)}</p>`;
  }
}
function gamePlaytime(title, rest, remaining) {
  const p = playFor(title);
  if (!p?.minutes) return "";
  const got = rest.filter((t) => t.earned).length;
  const per = got >= 3 ? p.minutes / got : null;
  return `<section class="pt-game">
    <h3>Playtime</h3>
    <div class="verdict">${hours(p.minutes)}</div>
    <p>${fmt(p.plays)} session${p.plays === 1 ? "" : "s"}${p.first ? `, since ${dayMonth(Date.parse(p.first))}` : ""}.${per ? ` About ${hours(Math.round(per))} per trophy so far.` : ""}</p>
    ${per && remaining.length ? `<p>At that rate, about <strong>${hours(Math.round(per * remaining.length))}</strong> more for the rest. A rough guess: rare trophies usually take longer.</p>` : ""}
  </section>`;
}

async function loadRarest() {
  const el = document.getElementById("rarest");
  let list;
  try {
    if (isDemo()) {
      list = Object.entries(DEMO_TROPHIES).flatMap(([id, ts]) => ts.filter((t) => t.earned).map((t) => ({
        name: t.trophyName, type: t.trophyType, rate: t.trophyEarnedRate, game: DEMO_TITLES.find((x) => x.npCommunicationId === id).trophyTitleName, gameId: id,
      }))).sort((a, b) => parseFloat(a.rate) - parseFloat(b.rate)).slice(0, 8);
    } else list = (await api.rarest(state.user.accountId)).trophies;
  } catch { list = []; }
  state.rarest = list;
  if (!document.body.contains(el)) return;
  el.innerHTML = list.length ? list.map((t, i) => `
    <div class="rare" title="${esc(t.detail || "")}">
      ${i === 0 ? `<span class="label">Rarest of all</span>` : ""}
      <div class="pct">${cnt(parseFloat(t.rate), rateNum(parseFloat(t.rate)), 100)}<small>%</small></div>
      <div><div class="n">${esc(t.name)}</div><div class="g"><i class="dot ${esc(t.type)}"></i>${esc(t.game)}</div></div>
    </div>`).join("") : `<p class="empty">No earned trophies to show yet.</p>`;
  stagger(el); countUp(el);
}

// ---------------------------------------------------------------------------
// Game page
// ---------------------------------------------------------------------------
async function showGame(title) {
  topSearch.hidden = !LIVE;
  state.title = title;
  setUrl(title.npCommunicationId);
  document.title = `${title.trophyTitleName} · Platinum Planner`;
  window.scrollTo(0, 0);
  showLoading("game");
  try { state.trophies = await loadTrophies(title); }
  catch (e) { app.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  const v = state.view;
  Object.assign(state, { revealed: new Set(), compare: null, editing: null });
  Object.assign(v, { q: "", pinnedOnly: false, friendOnly: false });
  const ids = new Set(state.trophies.map((t) => t.trophyGroupId || "default"));
  v.group = ids.size > 1 ? "default" : "all";
  state.entering = true;
  renderGame();
  if (!state.playtime) ensurePlaytime().then(() => { if (state.title === title && playFor(title)) renderGame(); }).catch(() => {});
}

function renderGame() {
  const title = state.title, v = state.view, notes = getNotes(title);
  const groupIds = [...new Set(state.trophies.map((t) => t.trophyGroupId || "default"))];
  const groupName = (id) => (id === "default" ? "Base game" : state.groups.find((g) => g.id === id)?.name || `DLC ${Number(id)}`);
  const inGroup = (t) => v.group === "all" || (t.trophyGroupId || "default") === v.group;
  const plat = state.trophies.find((t) => t.trophyType === "platinum");
  const rest = state.trophies.filter((t) => t.trophyType !== "platinum" && inGroup(t));
  const earned = rest.filter((t) => t.earned).length;
  const remaining = rest.filter((t) => !t.earned);
  const next = sortTrophies(remaining, "easiest", notes).slice(0, 5);
  const missables = remaining.filter((t) => notes[t.trophyId]?.missable);
  const cmp = state.compare;
  const countsPlat = plat && (v.group === "default" || v.group === "all");
  const pts = (ts) => ts.reduce((n, t) => n + (POINTS[t.trophyType] || 0), 0);
  const scored = countsPlat ? [...rest, plat] : rest;
  const ptsGot = pts(scored.filter((t) => t.earned)), ptsAll = pts(scored);
  const look = plat ? outlookLabel(earnedRate(plat)) : null;
  const ultraLeft = remaining.filter((t) => earnedRate(t) < 5).length;
  const hardest = sortTrophies(remaining, "hardest", notes)[0];
  const typeCount = (ty) => `${rest.filter((t) => t.trophyType === ty && t.earned).length}/${rest.filter((t) => t.trophyType === ty).length}`;
  const pct = rest.length ? Math.round((earned / rest.length) * 100) : 0;
  const onlineLeft = remaining.filter((t) => tagsFor(t).includes("online"));
  const pace = plat && !plat.earned ? paceFor(state.trophies) : null;
  const twins = twinsOf(title);
  const spread = TIERS.map((tier) => { const all = rest.filter((t) => tierFor(earnedRate(t)).id === tier.id); return { tier, all: all.length, got: all.filter((t) => t.earned).length }; });
  const spreadMax = Math.max(1, ...spread.map((x) => x.all));

  let list = rest.filter((t) =>
    v.types.has(t.trophyType) &&
    (v.sort === "recent" ? t.earned : !v.hideEarned || !t.earned) &&
    (v.tag === "all" || tagsFor(t).includes(v.tag)) &&
    (!v.pinnedOnly || notes[t.trophyId]?.pinned) &&
    (!v.friendOnly || !cmp || (cmp.earned.has(t.trophyId) && !t.earned)) &&
    (!v.q || `${t.trophyName} ${t.trophyDetail} ${notes[t.trophyId]?.note || ""}`.toLowerCase().includes(v.q.toLowerCase())));
  list = sortTrophies(list, v.sort, notes);

  const section = (label, hint, cls, items) => items.length
    ? `<section class="tier"><div class="tier-head ${cls}"><h3>${label}<sup>${items.length}</sup></h3><p>${hint}</p></div>${items.map((t) => trophyCard(t, notes)).join("")}</section>` : "";
  let body;
  if (!list.length) body = `<p class="empty">${v.sort === "recent" ? "Nothing earned here yet. Your diary starts with the first trophy." : remaining.length ? "Nothing matches these filters." : "Every trophy here is earned. Nice work."}</p>`;
  else if (v.sort === "recent") {
    // Diary: earned trophies grouped by the day you got them.
    const days = new Map();
    for (const t of list) {
      const key = t.earnedDateTime ? new Date(t.earnedDateTime).toDateString() : "Undated";
      days.set(key, [...(days.get(key) || []), t]);
    }
    body = [...days].map(([key, items]) => section(key === "Undated" ? "Undated" : new Date(key).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }),
      key === "Undated" ? "no date from PSN" : `${new Date(key).getFullYear()} · ${items.length} earned`, "diary", items)).join("");
  }
  else if (v.sort === "easiest") body = TIERS.map((tier) => section(tier.label, tier.hint, tier.id === "ultra" ? "ultra" : "", list.filter((t) => tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id === tier.id))).join("");
  else if (v.sort === "nearly") {
    const tracked = list.filter((t) => progressOf(t)), other = list.filter((t) => !progressOf(t));
    body = PROGRESS_BANDS.map((b) => section(b.label, b.hint, `${b.cls}-text`, tracked.filter((t) => bandFor(progressOf(t).pct).id === b.id))).join("")
      + section("No progress counter", tracked.length ? "earned, or no counter" : "progress is only tracked in PS5 games", "muted", other);
  } else body = list.map((t) => trophyCard(t, notes)).join("");

  app.innerHTML = `
    <div class="back">
      <a class="btn bare" href="./" id="backBtn">${icon("back")} ${esc(state.user.onlineId)}'s games</a>
      <span class="tools">
        ${isDemo() ? "" : `<button class="icon-btn" id="shareGame" title="Copy link to this game" aria-label="Copy link to this game">${icon("link")}</button>`}
        <button class="icon-btn" id="copyText" title="Copy the checklist as text" aria-label="Copy the checklist as text">${icon("copy")}</button>
        <button class="icon-btn" id="shareCard" title="Make a share image" aria-label="Make a share image">${icon("image")}</button>
        <button class="icon-btn" id="printBtn" title="Print a checklist" aria-label="Print a checklist">${icon("print")}</button>
      </span>
    </div>
    <section class="masthead game">
      ${title.trophyTitleIconUrl ? `<img class="pic" src="${esc(title.trophyTitleIconUrl)}" alt="" />` : `<span class="pic">${icon("game")}</span>`}
      <div><h1>${esc(title.trophyTitleName)}</h1>
        ${twins.length ? `<div class="twins">${twins.map((x) => `<button class="btn bare" data-twin="${esc(x.npCommunicationId)}">Also on ${esc((x.trophyTitlePlatform || "").replace(",", " · "))}: ${x.progress}% done</button>`).join("")}</div>` : ""}</div>
      <div class="scoreboard">
        <span><b>${cnt(earned, earned)}/${rest.length}</b>trophies</span>
        <span><b>${cnt(ptsGot, fmt(ptsGot))}</b>of ${fmt(ptsAll)} points</span>
        <span class="types"><span title="Gold"><i class="dot gold"></i>${typeCount("gold")}</span><span title="Silver"><i class="dot silver"></i>${typeCount("silver")}</span><span title="Bronze"><i class="dot bronze"></i>${typeCount("bronze")}</span></span>
        <div class="bar ${pct === 100 ? "done" : ""}" role="progressbar" aria-label="Trophies earned" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      </div>
    </section>

    <div class="layout">
      <aside class="plan" aria-label="Plan">
        ${plat ? `<section>
          <h3>Platinum verdict <a href="${roadmapUrl(title.trophyTitleName)}" target="_blank" rel="noopener">Roadmap</a></h3>
          ${plat.earned ? `<div class="verdict earned">Earned</div>`
            : `<div class="verdict ${look.cls}">${look.label}</div>
               <p>${rateNum(earnedRate(plat))}% of players have it, about ${oneIn(earnedRate(plat))}. ${ultraLeft ? `${ultraLeft} ultra-rare left.` : "No ultra-rare left."}</p>
               ${hardest ? `<p>Toughest left: <strong>${esc(shownName(hardest))}</strong> (${rateNum(earnedRate(hardest))}%)</p>` : ""}
               ${pace ? `<p class="pace">${pace.paused ? `Last trophy ${dayMonth(pace.last)}. If you start again today, at your old pace:` : "At your pace, estimated platinum:"}
                 <strong class="eta">${fullDate(pace.eta)}</strong>
                 <span>${pace.daysLeft} day${pace.daysLeft === 1 ? "" : "s"} from ${pace.paused ? "today" : "now"}. Rarer trophies are counted as slower, so it's a best guess.</span></p>` : ""}`}
        </section>` : ""}
        ${next.length ? `<section>
          <h3>Next up <button class="btn bare" id="pickBtn">${icon("dice")} Pick one</button></h3>
          <ol>${next.map((t) => `<li>${esc(shownName(t))} <span>${rateNum(earnedRate(t))}%</span></li>`).join("")}</ol>
        </section>` : ""}
        ${onlineLeft.length ? `<section class="miss online">
          <h3>${onlineLeft.length} online ${onlineLeft.length > 1 ? "trophies" : "trophy"} left</h3>
          <p>Servers can shut down. Get these done first.</p>
          <ul>${onlineLeft.slice(0, 5).map((t) => `<li>${esc(shownName(t))}</li>`).join("")}${onlineLeft.length > 5 ? `<li>and ${onlineLeft.length - 5} more</li>` : ""}</ul>
        </section>` : ""}
        ${missables.length ? `<section class="miss">
          <h3>${missables.length} missable ${missables.length > 1 ? "trophies" : "trophy"} left</h3>
          <ul>${missables.map((t) => `<li>${esc(shownName(t))}</li>`).join("")}</ul>
        </section>` : ""}
        ${gamePlaytime(title, rest, remaining)}
        ${rest.length ? `<section>
          <h3>Rarity spread</h3>
          <div class="spread">${spread.map(({ tier, all, got }) => `<div class="sp-row ${tier.id}"><span>${tier.label}</span>
            <div class="sp-bar" role="img" aria-label="${got} of ${all} earned"><i style="width:${(all / spreadMax) * 100}%"><b style="width:${all ? (got / all) * 100 : 0}%"></b></i></div><span>${got}/${all}</span></div>`).join("")}</div>
          <p>Solid bar: earned. Outline: still to get.</p>
        </section>` : ""}
        ${isDemo() ? "" : `<section>
          <h3><label for="langSel">Trophy language</label></h3>
          <select class="field" id="langSel">${LANGS.map(([k, l]) => `<option value="${k}" ${state.lang === k ? "selected" : ""}>${l}</option>`).join("")}</select>
        </section>`}
        <p class="kbd-hint">Press <kbd>?</kbd> for keyboard shortcuts</p>
      </aside>

      <div class="workbench">
        <div class="controls">
          <div class="line1">
            <div class="tabs" role="group" aria-label="Order">
              ${[["easiest", "Easiest"], ["value", "Best value"], ["nearly", "Nearly done"], ["recent", "Diary"], ["default", "Game order"]].map(([k, l]) => `<button data-view="${k}" aria-pressed="${v.sort === k}">${l}</button>`).join("")}
            </div>
          </div>
          <div class="line2">
            <input class="field grow" id="tq" type="search" placeholder="Search trophies and notes" value="${esc(v.q)}" aria-label="Search trophies" />
            ${groupIds.length > 1 ? `<select class="field" id="groupSel" aria-label="Trophy group">
              ${groupIds.map((id) => `<option value="${esc(id)}" ${v.group === id ? "selected" : ""}>${esc(groupName(id))}${id === "default" ? " (platinum)" : ""}</option>`).join("")}
              <option value="all" ${v.group === "all" ? "selected" : ""}>Everything incl. DLC</option></select>` : ""}
            <select class="field" id="tagSel" aria-label="Kind of trophy">
              <option value="all">All kinds</option>
              ${TAGS.map((g) => `<option value="${g.id}" ${v.tag === g.id ? "selected" : ""}>${g.label}</option>`).join("")}
            </select>
          </div>
          <div class="ticks">
            ${["bronze", "silver", "gold"].map((t) => `<button class="tick" data-type="${t}" aria-pressed="${v.types.has(t)}">${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
            <button class="tick" id="hideEarned" aria-pressed="${v.hideEarned}">Hide earned</button>
            <button class="tick" id="pinnedOnly" aria-pressed="${v.pinnedOnly}">Focus list</button>
            <button class="tick" id="spoilers" aria-pressed="${v.spoilers}">Show spoilers</button>
            ${v.spoilers ? "" : `<button class="tick" id="hints" aria-pressed="${v.hints}" title="Show what hidden trophies ask for, but keep their names hidden">Hints only</button>`}
            ${!isDemo() && LIVE ? (cmp ? `<button class="tick" id="friendOnly" aria-pressed="${v.friendOnly}">Only ${esc(cmp.name)}'s</button>` : `<button class="tick" id="cmpOpen" aria-expanded="${!!state.cmpOpen}">Compare with a friend</button>`) : ""}
          </div>
          ${cmp ? `<div class="compare-row"><span>Comparing with <strong>${esc(cmp.name)}</strong>: ${(() => { const n = rest.filter((t) => cmp.earned.has(t.trophyId) && !t.earned).length; return `${n} ${n === 1 ? "trophy" : "trophies"} they have that you don't`; })()}.</span><button class="btn bare" id="cmpClear">Stop comparing</button></div>`
            : state.cmpOpen ? `<form class="compare-row" id="cmpForm"><input class="line-input" id="cmpName" placeholder="Friend's PSN username" aria-label="Friend's PSN username" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" /><button class="btn">Compare</button><span id="cmpErr" class="form-error" role="alert" style="flex-basis:100%;margin:0"></span></form>` : ""}
        </div>
        <div id="list">${body}</div>
      </div>
    </div>`;
  bindGame();
  if (state.entering) { state.entering = false; enter(); }
  else { app.removeAttribute("data-enter"); stagger(); }
  if (state.pressed) {
    const el = app.querySelector(state.pressed);
    state.pressed = null;
    if (el) { el.classList.add("just"); if (el.tagName !== "INPUT") el.focus({ preventScroll: true }); }
  }
  if (state.highlight != null) {
    const el = document.querySelector(`.trophy[data-id="${state.highlight}"]`);
    if (el) { el.classList.add("flash"); el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" }); }
    state.highlight = null;
  }
  if (state.cmpOpen && !cmp) document.getElementById("cmpName")?.focus();
}

function progressBar(t) {
  const pr = progressOf(t);
  if (!pr) return "";
  const band = bandFor(pr.pct);
  return `<div class="tprog"><div class="tprog-bar"><span class="${band.cls}" style="width:${pr.pct}%"></span><i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i></div>
    <div class="tprog-label"><strong>${fmt(pr.cur)} / ${fmt(pr.target)}</strong> · ${pr.pct}% · <span class="${band.cls}-text">${band.label}</span></div></div>`;
}

function trophyCard(t, notes) {
  const n = notes[t.trophyId] || {};
  const rate = earnedRate(t), tier = tierFor(rate), hide = masked(t), cmp = state.compare;
  const hideDetail = hide && !hintOnly(t), tags = hideDetail ? [] : tagsFor(t);
  const when = t.earned && t.earnedDateTime ? new Date(t.earnedDateTime).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return `
  <article class="trow trophy ${tier.id === "ultra" ? "ultra" : ""} ${t.earned ? "earned" : ""} ${n.pinned ? "pinned" : ""}" data-id="${t.trophyId}">
    <div class="rate"><b>${cnt(rate, rateNum(rate), 100)}<small>%</small></b>${popStrip(rate)}<span>${oneIn(rate)}</span></div>
    <div class="ticon ${t.trophyType}" title="${t.trophyType}">${hide ? icon("hidden") : t.trophyIconUrl ? `<img src="${esc(t.trophyIconUrl)}" alt="" loading="lazy" decoding="async" />` : `<i class="dot ${t.trophyType}"></i>`}</div>
    <div class="tmain">
      ${hide ? `<button class="reveal" data-act="reveal">Hidden trophy · tap to reveal</button>` : `<div class="tname">${esc(t.trophyName)}</div>`}
      ${hideDetail ? "" : `<div class="tdetail">${esc(t.trophyDetail)}</div>`}
      <div class="tmeta">
        <span class="type"><i class="dot ${t.trophyType}"></i>${t.trophyType}</span>
        <span>${tier.label}</span>
        ${tags.map((id) => `<span class="tag t-${id}">${tagLabel(id)}</span>`).join("")}
        ${n.missable ? `<span class="tag-miss">Missable</span>` : ""}
        ${t.earned ? `<span class="sr">Earned${when ? " " + esc(when) : ""}</span>` : ""}
        ${cmp ? (cmp.earned.has(t.trophyId) ? `<span class="tag-friend">${esc(cmp.name)} has it</span>` : `<span>${esc(cmp.name)}: not yet</span>`) : ""}
      </div>
      ${progressBar(t)}
      ${n.note || state.editing === t.trophyId ? `<textarea class="note" data-act="notetext" rows="2" placeholder="Your note, e.g. do this in chapter 3" aria-label="Note">${esc(n.note || "")}</textarea>` : ""}
      ${hide ? "" : `<div class="guides"><span class="lbl">Guides</span>${guideLinks(state.title.trophyTitleName, t.trophyName).map(([name, u]) => `<a href="${u}" target="_blank" rel="noopener">${name}</a>`).join("")}</div>`}
    </div>
    <div class="tside">
      <select data-act="difficulty" aria-label="Your difficulty rating" title="Your own rating changes the order">
        <option value="">Rate it</option>
        ${["Trivial", "Easy", "Medium", "Hard", "Brutal"].map((l, i) => `<option value="${i + 1}" ${n.difficulty == i + 1 ? "selected" : ""}>${i + 1} · ${l}</option>`).join("")}
      </select>
      <div class="row">
        <button class="icon-btn" data-act="pin" aria-pressed="${!!n.pinned}" title="${n.pinned ? "Remove from focus list" : "Add to focus list"}" aria-label="Focus list">${icon("pin")}</button>
        <button class="icon-btn" data-act="note" aria-pressed="${!!n.note}" title="Note" aria-label="Note">${icon("note")}</button>
        <button class="icon-btn" data-act="missable" aria-pressed="${!!n.missable}" title="${n.missable ? "Not missable" : "Mark as missable"}" aria-label="Missable">${icon("flag")}</button>
      </div>
    </div>
    ${t.earned ? `<div class="stamp" aria-hidden="true">Got it${when ? `<small>${esc(when)}</small>` : ""}</div>` : ""}
  </article>`;
}

function bindGame() {
  const v = state.view, title = state.title;
  document.getElementById("backBtn").onclick = (e) => { e.preventDefault(); showPlayer(); };
  document.getElementById("printBtn").onclick = printChecklist;
  document.getElementById("copyText").onclick = () => copyText(checklistText(), "Checklist copied");
  document.getElementById("shareCard").onclick = () => shareCard("game");
  document.querySelectorAll("[data-twin]").forEach((b) => b.onclick = () => showGame(state.titles.find((x) => x.npCommunicationId === b.dataset.twin)));
  document.getElementById("tagSel").onchange = (e) => { v.tag = e.target.value; renderGame(); };
  const hb = document.getElementById("hints");
  if (hb) hb.onclick = () => { v.hints = !v.hints; store.set("hints", v.hints); renderGame(); };
  const ls = document.getElementById("langSel");
  if (ls) ls.onchange = (e) => { state.lang = e.target.value; store.set("lang", state.lang); showGame(title); };
  const sg = document.getElementById("shareGame");
  if (sg) sg.onclick = () => copyLink(playerUrl(title.npCommunicationId));
  document.querySelectorAll("[data-view]").forEach((b) => b.onclick = () => { v.sort = b.dataset.view; renderGame(); });
  const gs = document.getElementById("groupSel");
  if (gs) gs.onchange = (e) => { v.group = e.target.value; renderGame(); };
  document.querySelectorAll("[data-type]").forEach((b) => b.onclick = () => {
    v.types.has(b.dataset.type) ? v.types.delete(b.dataset.type) : v.types.add(b.dataset.type); renderGame();
  });
  const toggles = { hideEarned: "hideEarned", pinnedOnly: "pinnedOnly", friendOnly: "friendOnly" };
  for (const [id, key] of Object.entries(toggles)) { const el = document.getElementById(id); if (el) el.onclick = () => { v[key] = !v[key]; renderGame(); }; }
  document.getElementById("spoilers").onclick = () => { v.spoilers = !v.spoilers; store.set("spoilers", v.spoilers); renderGame(); };
  const tq = document.getElementById("tq");
  tq.oninput = () => { v.q = tq.value; const pos = tq.selectionStart; renderGame(); const el = document.getElementById("tq"); el.focus(); el.setSelectionRange(pos, pos); };

  const pick = document.getElementById("pickBtn");
  if (pick) pick.onclick = () => {
    const notes = getNotes(title);
    const left = state.trophies.filter((t) => t.trophyType !== "platinum" && !t.earned && (v.group === "all" || (t.trophyGroupId || "default") === v.group));
    const easy = left.filter((t) => ["easy", "mid"].includes(tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id));
    const pool = easy.length ? easy : left;
    const t = pool[Math.floor(Math.random() * pool.length)];
    Object.assign(v, { q: "", pinnedOnly: false, friendOnly: false });
    v.types.add(t.trophyType);
    state.highlight = t.trophyId;
    renderGame();
  };

  const co = document.getElementById("cmpOpen");
  if (co) co.onclick = () => { state.cmpOpen = !state.cmpOpen; renderGame(); };
  const cc = document.getElementById("cmpClear");
  if (cc) cc.onclick = () => { state.compare = null; state.cmpOpen = false; v.friendOnly = false; renderGame(); };
  const cf = document.getElementById("cmpForm");
  if (cf) cf.onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById("cmpName").value.trim(), err = document.getElementById("cmpErr");
    if (!NAME_RE.test(name)) { err.textContent = "PSN usernames are 3–16 letters, numbers, - or _."; return; }
    err.textContent = "Loading…";
    try {
      const friend = await api.user(name);
      const data = await api.trophies(friend.accountId, title).catch(() => { throw new Error(`${friend.onlineId} hasn't played this game, or their trophies are private.`); });
      state.compare = { name: friend.onlineId, earned: new Set(data.trophies.filter((t) => t.earned).map((t) => t.trophyId)) };
      state.cmpOpen = false;
      renderGame();
    } catch (e2) { err.textContent = e2.message; }
  };

  const list = document.getElementById("list");
  list.onclick = (e) => {
    const btn = e.target.closest("[data-act]"); if (!btn || btn.tagName === "SELECT" || btn.tagName === "TEXTAREA") return;
    const id = Number(btn.closest(".trophy").dataset.id), n = getNotes(title)[id] || {};
    if (btn.dataset.act === "reveal") state.revealed.add(id);
    if (btn.dataset.act === "pin") {
      const tr = state.trophies.find((x) => x.trophyId === id) || {};
      setNote(title, id, { pinned: !n.pinned, name: tr.trophyName, hidden: !!tr.trophyHidden, game: title.trophyTitleName });
    }
    if (btn.dataset.act === "missable") setNote(title, id, { missable: !n.missable });
    if (btn.dataset.act === "note") state.editing = state.editing === id && !n.note ? null : id;
    renderGame();
    if (btn.dataset.act === "note") document.querySelector(`.trophy[data-id="${id}"] textarea`)?.focus();
  };
  list.oninput = (e) => {
    if (e.target.dataset.act === "notetext") setNote(title, Number(e.target.closest(".trophy").dataset.id), { note: e.target.value });
  };
  list.onchange = (e) => {
    if (e.target.dataset.act !== "difficulty") return;
    setNote(title, Number(e.target.closest(".trophy").dataset.id), { difficulty: e.target.value ? Number(e.target.value) : undefined });
    renderGame();
  };
}

// ---------------------------------------------------------------------------
// Printable checklist: remaining trophies, easiest first, with notes
// ---------------------------------------------------------------------------
function checklistText() {
  const title = state.title, notes = getNotes(title), v = state.view;
  const left = state.trophies.filter((t) => t.trophyType !== "platinum" && !t.earned && (v.group === "all" || (t.trophyGroupId || "default") === v.group));
  const sorted = sortTrophies(left, "easiest", notes);
  const lines = [`${title.trophyTitleName}: ${left.length} trophies left (easiest first)`];
  for (const tier of TIERS) {
    const l = sorted.filter((t) => tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id === tier.id);
    if (!l.length) continue;
    lines.push("", tier.label.toUpperCase());
    for (const t of l) lines.push(`[ ] ${shownName(t)} (${t.trophyType}, ${rateNum(earnedRate(t))}%)${notes[t.trophyId]?.missable ? " MISSABLE" : ""}${isHidden(t) && !v.spoilers ? "" : ` - ${t.trophyDetail}`}${notes[t.trophyId]?.note ? `\n    Note: ${notes[t.trophyId].note}` : ""}`);
  }
  return lines.join("\n");
}
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { prompt("Copy this", text); }
}

function printChecklist() {
  const title = state.title, notes = getNotes(title), v = state.view;
  const left = state.trophies.filter((t) => t.trophyType !== "platinum" && !t.earned && (v.group === "all" || (t.trophyGroupId || "default") === v.group));
  const sorted = sortTrophies(left, "easiest", notes);
  const groups = TIERS.map((tier) => [tier, sorted.filter((t) => tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id === tier.id)]).filter(([, l]) => l.length);
  document.getElementById("print").innerHTML = `
    <h1>${esc(title.trophyTitleName)}</h1>
    <div class="sub">${esc(state.user.onlineId)} · ${left.length} trophies left · printed ${new Date().toLocaleDateString()}</div>
    ${groups.map(([tier, l]) => `<h2>${tier.label}</h2>${l.map((t) => `
      <div class="item"><span class="box"></span>
        <div><strong>${esc(shownName(t))}</strong> <span class="d">(${t.trophyType})</span>${notes[t.trophyId]?.missable ? " · MISSABLE" : ""}
          ${isHidden(t) && !v.spoilers ? "" : `<div class="d">${esc(t.trophyDetail)}</div>`}
          ${notes[t.trophyId]?.note ? `<div class="note">Note: ${esc(notes[t.trophyId].note)}</div>` : ""}</div>
        <span class="rate">${earnedRate(t)}%</span></div>`).join("")}`).join("")}`;
  window.print();
}

// ---------------------------------------------------------------------------
// Share image: a ledger-style card drawn on a canvas, shared or downloaded.
// ---------------------------------------------------------------------------
async function shareCard(kind) {
  const W = 1080, H = 1350, c = Object.assign(document.createElement("canvas"), { width: W, height: H }), x = c.getContext("2d");
  const dark = currentTheme() === "dark";
  const C = { paper: dark ? "#141311" : "#f1eee7", ink: dark ? "#ece7dc" : "#141311", red: dark ? "#ff5a3a" : "#c92f17", muted: dark ? "#a59f92" : "#5c574d", hair: dark ? "#3a3631" : "#cbc3b2" };
  await Promise.all(["900 100px Archivo", "700 40px Archivo", "400 30px Archivo"].map((f) => document.fonts.load(f).catch(() => {})));
  const font = (w, size, narrow = true) => { x.font = `${w} ${size}px Archivo, "Arial Narrow", sans-serif`; if ("fontStretch" in x) x.fontStretch = narrow ? "extra-condensed" : "normal"; };
  const fit = (text, w, max, min) => { let size = max; do { font(900, size); if (x.measureText(text).width <= w) break; size -= 4; } while (size > min); return size; };
  const wrap = (text, w, max) => { const words = text.split(/\s+/), lines = []; let line = ""; for (const wd of words) { const t = line ? line + " " + wd : wd; if (x.measureText(t).width > w && line) { lines.push(line); line = wd; } else line = t; } if (line) lines.push(line); return lines.slice(0, max); };
  const M = 80;
  x.fillStyle = C.paper; x.fillRect(0, 0, W, H);
  x.fillStyle = C.ink; font(900, 46); x.textBaseline = "alphabetic"; x.fillText("PLATINUM PLANNER", M, 112);
  x.fillRect(M, 136, W - M * 2, 5); x.fillRect(M, 150, W - M * 2, 2);
  font(700, 26, false); x.fillStyle = C.muted; x.textAlign = "right"; x.fillText(dayMonth(Date.now()).toUpperCase(), W - M, 112); x.textAlign = "left";

  let file = "platinum-planner", stamp = [W - 210, H - 88, "HALL OF FAME"];
  if (kind === "player") {
    const u = state.user, e = u.trophySummary?.earnedTrophies || {}, lvl = u.trophySummary?.level;
    file += "-" + u.onlineId;
    const size = fit(u.onlineId.toUpperCase(), W - M * 2, 210, 80);
    x.fillStyle = C.ink; font(900, size); x.fillText(u.onlineId.toUpperCase(), M - 4, 200 + size * 0.85);
    let y = 230 + size * 0.85;
    font(700, 34, false); x.fillStyle = C.muted; x.fillText(`LEVEL ${lvl ?? "?"}  ·  ${fmt(state.titles?.length || 0)} GAMES`, M, y + 20);
    y += 90;
    x.fillStyle = C.ink; x.fillRect(M, y, W - M * 2, 4); y += 20;
    const rows = [["Platinum", e.platinum, "#7fa6bf"], ["Gold", e.gold, "#c99a1e"], ["Silver", e.silver, "#9ca3ab"], ["Bronze", e.bronze, "#b5703f"]];
    for (const [label, n, col] of rows) {
      font(900, label === "Platinum" ? 180 : 110); x.fillStyle = label === "Platinum" ? C.red : C.ink;
      const h = label === "Platinum" ? 170 : 104;
      x.textAlign = "right"; x.fillText(fmt(n || 0), M + 470, y + h); x.textAlign = "left";
      x.save(); x.translate(M + 510, y + h - 30); x.rotate(Math.PI / 4); x.fillStyle = col; x.fillRect(-14, -14, 28, 28); x.restore();
      font(700, 44, false); x.fillStyle = C.ink; x.fillText(label.toUpperCase(), M + 560, y + h - 14);
      y += h + 24; x.fillStyle = C.hair; x.fillRect(M, y - 10, W - M * 2, 2);
    }
    const rare = state.rarest?.[0];
    if (rare) {
      y += 30; font(700, 26, false); x.fillStyle = C.muted; x.fillText("RAREST TROPHY", M, y);
      font(900, 96); x.fillStyle = C.red; x.fillText(`${rateNum(parseFloat(rare.rate))}%`, M, y + 96);
      const wpct = x.measureText(`${rateNum(parseFloat(rare.rate))}%`).width;
      font(700, 38, false); x.fillStyle = C.ink; x.fillText(wrap(rare.name, W - M * 2 - wpct - 40, 1)[0] || "", M + wpct + 36, y + 50);
      font(400, 28, false); x.fillStyle = C.muted; x.fillText(wrap(rare.game, W - M * 2 - wpct - 40, 1)[0] || "", M + wpct + 36, y + 92);
    }
  } else {
    const t = state.title, notes = getNotes(t), all = state.trophies.filter((z) => z.trophyType !== "platinum" && (z.trophyGroupId || "default") === "default");
    const got = all.filter((z) => z.earned).length, pct = all.length ? Math.round((got / all.length) * 100) : 0;
    const plat = state.trophies.find((z) => z.trophyType === "platinum");
    file += "-" + t.trophyTitleName;
    font(900, 120); let lines = wrap(t.trophyTitleName.toUpperCase(), W - M * 2, 3);
    if (lines.length === 3) { font(900, 92); lines = wrap(t.trophyTitleName.toUpperCase(), W - M * 2, 3); }
    const lh = lines.length === 3 ? 84 : 110;
    x.fillStyle = C.ink; lines.forEach((l, i) => x.fillText(l, M - 3, 290 + i * lh));
    let y = 290 + (lines.length - 1) * lh + 70;
    font(900, 300); x.fillStyle = plat?.earned ? "#7fa6bf" : C.red; x.fillText(`${pct}`, M - 8, y + 250);
    const w = x.measureText(`${pct}`).width; font(900, 110); x.fillText("%", M + w, y + 250);
    font(700, 40, false); x.fillStyle = C.ink; x.fillText(`${got} of ${all.length} trophies`, M + w + 120, y + 170);
    font(400, 30, false); x.fillStyle = C.muted; x.fillText(plat?.earned ? "Platinum earned" : plat ? outlookLabel(earnedRate(plat)).label + " platinum" : "No platinum", M + w + 120, y + 220);
    y += 300;
    x.fillStyle = C.hair; x.fillRect(M, y, W - M * 2, 16); x.fillStyle = C.red; x.fillRect(M, y, (W - M * 2) * pct / 100, 16);
    y += 80;
    for (const tier of TIERS) {
      const inT = all.filter((z) => tierFor(easeScore(z, notes[z.trophyId]?.difficulty)).id === tier.id), left = inT.filter((z) => !z.earned).length;
      if (!inT.length) continue;
      font(700, 36, false); x.fillStyle = tier.id === "ultra" ? C.red : C.ink; x.fillText(tier.label.toUpperCase(), M, y);
      font(400, 30, false); x.fillStyle = C.muted; x.textAlign = "right"; x.fillText(`${left} left of ${inT.length}`, W - M, y); x.textAlign = "left";
      for (let i = 0; i < inT.length && i < 40; i++) { x.fillStyle = i < inT.length - left ? (tier.id === "ultra" ? C.red : C.ink) : C.hair; x.fillRect(M + i * 23, y + 18, 15, 30); }
      y += 92;
    }
    stamp[2] = plat?.earned ? "PLATINUM" : "IN PROGRESS";
  }
  // the stamp
  x.save(); x.translate(stamp[0], stamp[1]); x.rotate(-0.1); x.scale(0.8, 0.8);
  x.strokeStyle = C.red; x.lineWidth = 6; x.strokeRect(-160, -54, 320, 108);
  font(900, 54); x.fillStyle = C.red; x.textAlign = "center"; x.fillText(stamp[2], 0, 16);
  x.restore(); x.textAlign = "left";
  font(700, 26, false); x.fillStyle = C.muted; x.fillText("platinumtrophyguide.vercel.app", M, H - 70);

  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  const f = new File([blob], file.replace(/[^\w-]+/g, "-").toLowerCase() + ".png", { type: "image/png" });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (err) { if (err.name === "AbortError") return; } }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast("Image saved");
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
const KEYS = [["/", "Search"], ["J / K", "Next / previous trophy or game"], ["P", "Pin the selected trophy"], ["N", "Note on the selected trophy"], ["M", "Mark it missable"], ["B", "Back to the games list"], ["?", "Show or hide this list"]];
function toggleKeys(force) {
  let el = document.getElementById("keys");
  if (el && force !== true) { el.remove(); return; }
  if (el) return;
  el = document.createElement("div");
  el.id = "keys"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Keyboard shortcuts");
  el.innerHTML = `<h2>Shortcuts</h2><dl>${KEYS.map(([k, l]) => `<div><dt><kbd>${k}</kbd></dt><dd>${l}</dd></div>`).join("")}</dl><button class="btn bare" id="keysClose">Close</button>`;
  document.body.append(el);
  document.getElementById("keysClose").onclick = () => el.remove();
}
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const tgt = e.target;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName) || tgt.isContentEditable) { if (e.key === "Escape") tgt.blur(); return; }
  const k = e.key.toLowerCase();
  if (e.key === "Escape") document.getElementById("keys")?.remove();
  else if (e.key === "?") toggleKeys();
  else if (e.key === "/") {
    const f = document.getElementById("tq") || document.getElementById("gameSearch") || document.getElementById("landName") || (!topSearch.hidden && document.getElementById("topName"));
    if (f) { e.preventDefault(); f.focus(); }
  } else if (k === "j" || k === "k") {
    const rows = [...app.querySelectorAll(".trophy, .grow-row")];
    if (!rows.length) return;
    e.preventDefault();
    const cur = rows.indexOf(document.activeElement?.closest?.(".trophy, .grow-row"));
    const el = rows[Math.max(0, Math.min(rows.length - 1, cur < 0 ? 0 : cur + (k === "j" ? 1 : -1)))];
    if (el.classList.contains("trophy")) el.tabIndex = -1;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
  } else if (k === "p" || k === "n" || k === "m") {
    const row = document.activeElement?.closest?.(".trophy");
    if (row) { e.preventDefault(); row.querySelector(`[data-act="${{ p: "pin", n: "note", m: "missable" }[k]}"]`)?.click(); }
  } else if (k === "b" && state.title && document.getElementById("backBtn")) showPlayer();
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

const params = new URLSearchParams(location.search);
const startGame = decodeURIComponent(location.hash.slice(1));
if (params.get("demo")) {
  startDemo();
  const t = startGame && DEMO_TITLES.find((x) => x.npCommunicationId === startGame);
  if (t) showGame(t);
} else if (params.get("player") && LIVE) {
  showLoading("player");
  try {
    await openPlayer(params.get("player"));
    const t = startGame && state.titles.find((x) => x.npCommunicationId === startGame);
    t ? showGame(t) : showPlayer();
  } catch (e) { showLanding(params.get("player"), e.message); }
} else showLanding();
