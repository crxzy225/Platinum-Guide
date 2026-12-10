import { DEMO_TITLES, DEMO_TROPHIES } from "./demo-data.js";
import { TIERS, POINTS, PROGRESS_BANDS, earnedRate, easeScore, tierFor, sortTrophies, outlookLabel, progressOf, bandFor } from "./ranking.js";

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

const state = {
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
  trophies: (id, t) => apiGet("api/trophies?" + new URLSearchParams({ accountId: id, game: t.npCommunicationId, svc: t.npServiceName || "trophy2" })),
  rarest: (id) => apiGet("api/rarest?accountId=" + id),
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
  game: '<path d="M7 7h10a5 5 0 0 1 4.8 6.4l-1 3.4a2.6 2.6 0 0 1-4.4 1L14 16h-4l-2.4 1.8a2.6 2.6 0 0 1-4.4-1l-1-3.4A5 5 0 0 1 7 7Zm0 3v1.5H5.5V13H7v1.5h1.5V13H10v-1.5H8.5V10H7Zm9 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" fill="currentColor"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const img = (src, cls = "ph", fallback = "game") => src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" />` : `<span class="${cls}" style="display:grid;place-items:center;color:var(--muted)">${icon(fallback)}</span>`;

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
document.getElementById("brand").onclick = (e) => { e.preventDefault(); showLanding(); };

// ---------------------------------------------------------------------------
// Search page
// ---------------------------------------------------------------------------
function showLanding(prefill = "", error = "") {
  Object.assign(state, { user: null, titles: null, title: null, compare: null });
  topSearch.hidden = true;
  setUrl();
  document.title = "Platinum Planner";
  app.innerHTML = `
    <section class="landing">
      <h1>Every trophy, easiest first.</h1>
      <p class="lead">Look up any PlayStation player to see their games, the trophies they still need sorted from easiest to hardest, and a guide for each one.</p>
      ${LIVE ? `
      <form class="bigsearch" id="landSearch" role="search">
        <label class="sr" for="landName">PSN username</label>
        <input id="landName" placeholder="PSN username" value="${esc(prefill)}" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" />
        <button class="btn primary">Search</button>
      </form>
      <p class="form-error" id="landErr">${esc(error)}</p>
      <span class="privacy">${icon("lock")} Searches aren't saved. The player's trophy list needs to be public.</span>`
      : `<p class="panel notice">Player search runs on <a href="${LIVE_SITE}">${LIVE_SITE.replace("https://", "").replace(/\/$/, "")}</a>. You can still try the sample games here.</p>`}
      <div class="how">
        <div class="panel"><div class="metals"><i class="m-bronze"></i><i class="m-silver"></i><i class="m-gold"></i></div><b>Easiest first</b><p>Trophies grouped into quick wins, steady progress, challenging and ultra rare, by how many players have them.</p></div>
        <div class="panel"><div class="metals"><i class="m-platinum"></i></div><b>Closest to platinum</b><p>See which games you're nearest to finishing, with progress bars, points and missable warnings.</p></div>
        <div class="panel"><div class="metals"><i class="m-gold"></i><i class="m-platinum"></i></div><b>Plan it your way</b><p>Pin a focus list, rate difficulty yourself, add notes, compare with a friend or print a checklist.</p></div>
      </div>
      <a class="btn quiet" href="?demo=1" id="tryDemo">Try it with sample games</a>
    </section>`;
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
  state.user = { demo: true, onlineId: "Sample player", trophySummary: { level: 214, earnedTrophies: { platinum: 9, gold: 41, silver: 120, bronze: 512 } } };
  state.titles = DEMO_TITLES;
  showPlayer();
}

function showLoading(kind) {
  topSearch.hidden = !LIVE;
  app.innerHTML = kind === "player"
    ? `<div class="panel profile"><div class="avatar skel"></div><div style="flex:1"><div class="skel skel-line" style="width:40%;height:28px"></div><div class="skel skel-line" style="width:60%"></div></div></div>
       <div class="section-head"><div class="skel skel-line" style="width:120px;height:24px"></div></div>
       <div class="games">${'<div class="skel skel-game"></div>'.repeat(6)}</div>`
    : `<div class="game-hero"><div class="skel" style="width:88px;height:88px;border-radius:14px"></div><div><div class="skel skel-line" style="width:70%;height:30px"></div><div class="skel skel-line" style="width:45%"></div></div></div>
       <div class="cards">${'<div class="panel card"><div class="skel skel-line"></div><div class="skel skel-line" style="width:70%"></div></div>'.repeat(2)}</div>
       ${'<div class="panel trophy"><div class="skel" style="width:52px;height:52px"></div><div><div class="skel skel-line" style="width:50%"></div><div class="skel skel-line" style="width:80%"></div></div></div>'.repeat(5)}`;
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

  app.innerHTML = `
    <section class="panel profile">
      ${u.avatarUrl ? `<img class="avatar" src="${esc(u.avatarUrl)}" alt="" />` : `<span class="avatar">${icon("user")}</span>`}
      <div>
        <h1>${esc(u.onlineId)}</h1>
        ${s ? `<div class="level">Level ${esc(s.level)} · ${fmt(titles.length)} games${isDemo() ? " · sample data" : ""}</div>` : ""}
        ${e ? `<div class="counts" aria-label="Trophies earned">
          <span title="Platinum"><i class="dot platinum"></i>${fmt(e.platinum)}</span><span title="Gold"><i class="dot gold"></i>${fmt(e.gold)}</span>
          <span title="Silver"><i class="dot silver"></i>${fmt(e.silver)}</span><span title="Bronze"><i class="dot bronze"></i>${fmt(e.bronze)}</span></div>` : ""}
      </div>
      ${isDemo() ? "" : `<div class="actions"><button class="icon-btn" id="shareProfile" title="Copy link to this profile" aria-label="Copy link to this profile">${icon("link")}</button></div>`}
    </section>

    <div class="section-head"><h2>Rarest trophies</h2><span class="muted" style="font-size:14px">from recent games</span></div>
    <div class="shelf" id="rarest">${'<div class="panel rare"><div class="skel" style="width:44px;height:44px"></div><div><div class="skel skel-line"></div><div class="skel skel-line" style="width:60%"></div></div></div>'.repeat(4)}</div>

    <div class="section-head"><h2>Games</h2></div>
    <div class="toolbar">
      <div class="seg" role="group" aria-label="Sort games">
        ${[["recent", "Recent"], ["closest", "Closest to platinum"], ["progress", "Progress"], ["az", "A–Z"]].map(([k, l]) => `<button data-sort="${k}" aria-pressed="${v.homeSort === k}">${l}</button>`).join("")}
      </div>
    </div>
    <div class="toolbar">
      <input class="field grow" id="gameSearch" type="search" placeholder="Search games" value="${esc(v.gameQ || "")}" aria-label="Search games" />
      <select class="field" id="platSel" aria-label="Platform">
        ${[["All", "All platforms"], ["PS5", "PS5"], ["PS4", "PS4"], ["PS3", "PS3"], ["PSVITA", "Vita"]].map(([k, l]) => `<option value="${k}" ${v.platform === k ? "selected" : ""}>${l}</option>`).join("")}
      </select>
      <button class="chip" id="platOnly" aria-pressed="${!!v.platOnly}">Has platinum</button>
      <button class="chip" id="hideDone" aria-pressed="${!!v.hideDone}">Hide finished</button>
    </div>
    <div class="games" id="games"></div>`;

  const draw = () => {
    const q = (v.gameQ || "").toLowerCase(), plat = v.platform || "All";
    let list = titles.filter((t) => t.trophyTitleName.toLowerCase().includes(q) && (!v.hideDone || !isDone(t)) &&
      (plat === "All" || (t.trophyTitlePlatform || "").toUpperCase().split(/[,\s]+/).includes(plat)) && (!v.platOnly || hasPlat(t)));
    if (v.homeSort === "closest") list = [...list].sort((a, b) => chaseKey(a) - chaseKey(b));
    if (v.homeSort === "progress") list = [...list].sort((a, b) => (isDone(a) - isDone(b)) || b.progress - a.progress);
    if (v.homeSort === "az") list = [...list].sort((a, b) => a.trophyTitleName.localeCompare(b.trophyTitleName));
    document.getElementById("games").innerHTML = list.slice(0, v.gameLimit || 60).map((t) => {
      const left = trophiesLeft(t), done = isDone(t);
      return `<a class="panel game" href="#${esc(t.npCommunicationId)}" data-id="${esc(t.npCommunicationId)}">
        ${img(t.trophyTitleIconUrl)}
        <div>
          <div class="name">${esc(t.trophyTitleName)}</div>
          <div class="meta"><span>${esc((t.trophyTitlePlatform || "").replace(",", " · "))}</span>
            <span>${platEarned(t) ? `<span class="plat-badge">Platinum</span>` : left == null ? `${t.progress}%` : left === 0 ? "Complete" : `${left} left`}</span></div>
          <div class="bar ${done ? "done" : ""}"><span style="width:${t.progress}%"></span></div>
        </div>
      </a>`;
    }).join("") + (list.length > (v.gameLimit || 60) ? `<button class="btn" id="more" style="grid-column:1/-1">Show ${fmt(list.length - (v.gameLimit || 60))} more</button>` : "")
      || `<p class="empty" style="grid-column:1/-1">No games match.</p>`;
    const more = document.getElementById("more");
    if (more) more.onclick = () => { v.gameLimit = (v.gameLimit || 60) + 120; draw(); };
  };
  draw();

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
  loadRarest();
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
  if (!document.body.contains(el)) return;
  el.innerHTML = list.length ? list.map((t) => `
    <div class="panel rare" title="${esc(t.detail || "")}">
      ${t.icon ? img(t.icon) : `<span class="ph" style="display:grid;place-items:center"><i class="dot ${esc(t.type)}" style="width:18px;height:18px"></i></span>`}
      <div><div class="n">${esc(t.name)}</div><div class="g">${esc(t.game)}</div>
      <div class="r ${tierFor(parseFloat(t.rate)).cls}">${esc(t.rate)}%</div></div>
    </div>`).join("") : `<p class="muted" style="margin:0">No earned trophies to show yet.</p>`;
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
  renderGame();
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

  let list = rest.filter((t) =>
    v.types.has(t.trophyType) &&
    (!v.hideEarned || !t.earned) &&
    (!v.pinnedOnly || notes[t.trophyId]?.pinned) &&
    (!v.friendOnly || !cmp || (cmp.earned.has(t.trophyId) && !t.earned)) &&
    (!v.q || `${t.trophyName} ${t.trophyDetail} ${notes[t.trophyId]?.note || ""}`.toLowerCase().includes(v.q.toLowerCase())));
  list = sortTrophies(list, v.sort, notes);

  const section = (label, hint, cls, items) => items.length
    ? `<section class="tier"><h3 class="${cls}">${label} <small>${items.length} · ${hint}</small></h3>${items.map((t) => trophyCard(t, notes)).join("")}</section>` : "";
  let body;
  if (!list.length) body = `<p class="empty">${remaining.length ? "Nothing matches these filters." : "Every trophy here is earned. Nice work."}</p>`;
  else if (v.sort === "easiest") body = TIERS.map((tier) => section(tier.label, tier.hint, tier.cls, list.filter((t) => tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id === tier.id))).join("");
  else if (v.sort === "nearly") {
    const tracked = list.filter((t) => progressOf(t)), other = list.filter((t) => !progressOf(t));
    body = PROGRESS_BANDS.map((b) => section(b.label, b.hint, `${b.cls}-text`, tracked.filter((t) => bandFor(progressOf(t).pct).id === b.id))).join("")
      + section("No progress counter", tracked.length ? "earned, or no counter" : "progress is only tracked in PS5 games", "muted", other);
  } else body = list.map((t) => trophyCard(t, notes)).join("");

  app.innerHTML = `
    <div class="crumbs">
      <a class="btn quiet" href="./" id="backBtn" style="padding-left:4px">${icon("back")} ${esc(state.user.onlineId)}'s games</a>
      <span>
        ${isDemo() ? "" : `<button class="icon-btn" id="shareGame" title="Copy link to this game" aria-label="Copy link to this game">${icon("link")}</button>`}
        <button class="icon-btn" id="printBtn" title="Print a checklist" aria-label="Print a checklist">${icon("print")}</button>
      </span>
    </div>
    <section class="game-hero">
      ${img(title.trophyTitleIconUrl)}
      <div>
        <h1>${esc(title.trophyTitleName)}</h1>
        <div class="stats">
          <span><b>${earned}/${rest.length}</b>trophies</span>
          <span><b>${fmt(ptsGot)}</b>of ${fmt(ptsAll)} points</span>
          <span class="counts" style="margin:0;font-size:16px"><span><i class="dot gold"></i>${typeCount("gold")}</span><span><i class="dot silver"></i>${typeCount("silver")}</span><span><i class="dot bronze"></i>${typeCount("bronze")}</span></span>
        </div>
        <div class="bar bigbar ${pct === 100 ? "done" : ""}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      </div>
    </section>

    <div class="cards">
      ${plat ? `<div class="panel card">
        <h3>Platinum <a href="${roadmapUrl(title.trophyTitleName)}" target="_blank" rel="noopener" style="font-weight:500">Roadmap</a></h3>
        ${plat.earned ? `<div class="outlook-big" style="color:var(--platinum)">Earned</div>`
          : `<div class="outlook-big ${look.cls}">${look.label}</div>
             <div class="muted" style="font-size:14px;margin-top:6px">${earnedRate(plat)}% of players have it · ${ultraLeft ? `${ultraLeft} ultra-rare left` : "no ultra-rare left"}</div>
             ${hardest ? `<div style="font-size:14px;margin-top:4px">Toughest left: <strong>${esc(shownName(hardest))}</strong> <span class="muted">(${earnedRate(hardest)}%)</span></div>` : ""}`}
      </div>` : ""}
      ${next.length ? `<div class="panel card">
        <h3>Next up <button class="btn quiet" id="pickBtn" style="min-height:32px;padding:4px 8px">${icon("dice")} Pick one</button></h3>
        <ol>${next.map((t) => `<li>${esc(shownName(t))} <span class="muted">· ${earnedRate(t)}%</span></li>`).join("")}</ol>
      </div>` : ""}
      ${missables.length ? `<div class="panel card warn">
        <h3>${missables.length} missable ${missables.length > 1 ? "trophies" : "trophy"} left</h3>
        <ul>${missables.map((t) => `<li>${esc(shownName(t))}</li>`).join("")}</ul>
      </div>` : ""}
    </div>

    <div class="sticky-tools">
      <div class="toolbar" style="margin:0">
        <div class="seg" role="group" aria-label="Order">
          ${[["easiest", "Easiest"], ["nearly", "Nearly done"], ["recent", "Recently earned"], ["default", "Game order"]].map(([k, l]) => `<button data-view="${k}" aria-pressed="${v.sort === k}">${l}</button>`).join("")}
        </div>
        ${groupIds.length > 1 ? `<select class="field" id="groupSel" aria-label="Trophy group" style="min-height:40px;padding:6px 30px 6px 10px">
          ${groupIds.map((id) => `<option value="${esc(id)}" ${v.group === id ? "selected" : ""}>${esc(groupName(id))}${id === "default" ? " (platinum)" : ""}</option>`).join("")}
          <option value="all" ${v.group === "all" ? "selected" : ""}>Everything incl. DLC</option></select>` : ""}
        <input class="field grow" id="tq" type="search" placeholder="Search trophies and notes" value="${esc(v.q)}" style="min-height:40px" aria-label="Search trophies" />
      </div>
      <div class="filters">
        ${["bronze", "silver", "gold"].map((t) => `<button class="chip" data-type="${t}" aria-pressed="${v.types.has(t)}"><i class="dot ${t}"></i>${t[0].toUpperCase() + t.slice(1)}</button>`).join("")}
        <button class="chip" id="hideEarned" aria-pressed="${v.hideEarned}">Hide earned</button>
        <button class="chip" id="pinnedOnly" aria-pressed="${v.pinnedOnly}">Focus list</button>
        <button class="chip" id="spoilers" aria-pressed="${v.spoilers}">Show spoilers</button>
        ${!isDemo() && LIVE ? (cmp ? `<button class="chip" id="friendOnly" aria-pressed="${v.friendOnly}">Only ${esc(cmp.name)}'s</button>` : `<button class="chip" id="cmpOpen" aria-expanded="${!!state.cmpOpen}">Compare…</button>`) : ""}
      </div>
      ${cmp ? `<div class="compare-row"><span>Comparing with <strong>${esc(cmp.name)}</strong>: ${(() => { const n = rest.filter((t) => cmp.earned.has(t.trophyId) && !t.earned).length; return `${n} ${n === 1 ? "trophy" : "trophies"} they have that you don't`; })()}.</span><button class="btn quiet" id="cmpClear" style="min-height:32px">Stop</button></div>`
        : state.cmpOpen ? `<form class="compare-row" id="cmpForm"><input class="field" id="cmpName" placeholder="Friend's PSN username" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1;min-height:40px" /><button class="btn">Compare</button><span id="cmpErr" class="form-error" style="flex-basis:100%"></span></form>` : ""}
    </div>
    <div id="list">${body}</div>`;
  bindGame();
  if (state.highlight != null) {
    const el = document.querySelector(`.trophy[data-id="${state.highlight}"]`);
    if (el) { el.classList.add("flash"); el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }
    state.highlight = null;
  }
  if (state.cmpOpen && !cmp) document.getElementById("cmpName")?.focus();
}

function progressBar(t) {
  const pr = progressOf(t);
  if (!pr) return "";
  const band = bandFor(pr.pct);
  return `<div class="tprog"><div class="tprog-bar"><span class="${band.cls}" style="width:${pr.pct}%"></span><i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i></div>
    <div class="tprog-label"><strong style="color:var(--ink)">${fmt(pr.cur)} / ${fmt(pr.target)}</strong> · ${pr.pct}% · <span class="${band.cls}-text">${band.label}</span></div></div>`;
}

function trophyCard(t, notes) {
  const n = notes[t.trophyId] || {};
  const rate = earnedRate(t), tier = tierFor(rate), hide = masked(t), cmp = state.compare;
  const when = t.earned && t.earnedDateTime ? new Date(t.earnedDateTime).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return `
  <article class="panel trophy ${t.earned ? "earned" : ""} ${n.pinned ? "pinned" : ""}" data-id="${t.trophyId}">
    <div class="ticon ${t.trophyType}" title="${t.trophyType}">${hide ? icon("hidden") : t.trophyIconUrl ? `<img src="${esc(t.trophyIconUrl)}" alt="" loading="lazy" decoding="async" />` : `<i class="dot ${t.trophyType}" style="width:18px;height:18px"></i>`}</div>
    <div>
      ${hide ? `<button class="reveal" data-act="reveal">Hidden trophy · tap to reveal</button>` : `<div class="tname">${esc(t.trophyName)}</div>`}
      <div class="tline">
        <span class="pill ${tier.cls}">${rate}% of players</span>
        ${n.missable ? `<span class="pill miss">Missable</span>` : ""}
        ${t.earned ? `<span class="muted">Earned${when ? " " + esc(when) : ""}</span>` : ""}
        ${cmp ? (cmp.earned.has(t.trophyId) ? `<span class="pill friend">${esc(cmp.name)} has it</span>` : `<span class="muted">${esc(cmp.name)}: not yet</span>`) : ""}
      </div>
      ${hide ? "" : `<div class="tdetail">${esc(t.trophyDetail)}</div>`}
      ${progressBar(t)}
      ${n.note || state.editing === t.trophyId ? `<textarea class="note" data-act="notetext" rows="2" placeholder="Your note, e.g. do this in chapter 3" aria-label="Note">${esc(n.note || "")}</textarea>` : ""}
      ${hide ? "" : `<div class="guides">Guides: ${guideLinks(state.title.trophyTitleName, t.trophyName).map(([name, u]) => `<a href="${u}" target="_blank" rel="noopener">${name}</a>`).join("")}</div>`}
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
  </article>`;
}

function bindGame() {
  const v = state.view, title = state.title;
  document.getElementById("backBtn").onclick = (e) => { e.preventDefault(); showPlayer(); };
  document.getElementById("printBtn").onclick = printChecklist;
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
    if (btn.dataset.act === "pin") setNote(title, id, { pinned: !n.pinned });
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
