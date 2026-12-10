import { DEMO_TITLES, DEMO_TROPHIES } from "./demo-data.js";
import { parseTrophyText } from "./importer.js";
import { TIERS, POINTS, PROGRESS_BANDS, earnedRate, easeScore, tierFor, sortTrophies, outlookLabel, progressOf, bandFor } from "./ranking.js";

// ---------- storage ----------
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("pp:" + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("pp:" + k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem("pp:" + k),
};

// ---------- live search (when hosted with the /api functions, e.g. on Vercel) ----------
const LIVE = await fetch("api/ping", { cache: "no-store" })
  .then((r) => r.ok && (r.headers.get("content-type") || "").includes("json"))
  .catch(() => false);
async function apiGet(path) {
  const res = await fetch(path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}

// ---------- saved trophy data (GitHub Pages fallback) ----------
// A scheduled GitHub Action (scripts/fetch-trophies.mjs) saves each player's
// public trophies as JSON under data/. The app only reads those files.
const dataGet = async (path) => {
  const res = await fetch("data/" + path, { cache: "no-cache" });
  if (!res.ok) throw Object.assign(new Error(`Missing data/${path}`), { status: res.status });
  return res.json();
};
let indexPromise;
const loadIndex = (fresh) => ((fresh || !indexPromise) ? (indexPromise = dataGet("index.json").catch(() => ({ players: [] }))) : indexPromise);

// Where "request a player" sends people: this site's GitHub repo.
const REPO = (() => {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/);
  const repo = location.pathname.split("/").filter(Boolean)[0];
  return m && repo ? `https://github.com/${m[1]}/${repo}` : "https://github.com/crxzy225/Platinum-Guide";
})();
const requestUrl = (name) => `${REPO}/issues/new?title=${encodeURIComponent("Add player: " + name)}&body=${encodeURIComponent("Please add this PSN player to Platinum Planner. Just press Submit: a bot does the rest and replies here in about 2 minutes.")}`;

const state = {
  mode: "home", // "home" (search page), "live" (a player is open) or "demo" (sample games)
  user: null,   // the player being viewed: kept in memory and the URL only, never saved
  view: { sort: "easiest", hideEarned: true, types: new Set(["bronze", "silver", "gold"]), q: "", pinnedOnly: false },
};

const dir = () => "players/" + state.user.onlineId.toLowerCase() + "/";

async function choosePlayer(name, fresh) {
  if (LIVE) {
    const user = await apiGet("api/user?name=" + encodeURIComponent(name));
    await apiGet("api/titles?accountId=" + user.accountId); // fails early if their trophies are private
    state.user = user;
    return;
  }
  const { players } = await loadIndex(fresh);
  const p = players.find((x) => x.onlineId.toLowerCase() === name.toLowerCase());
  if (!p) throw Object.assign(new Error("not tracked"), { notTracked: name });
  state.user = p;
}

// ---------- games pasted in by the player ----------
const getImports = () => store.get("imports", []);
const saveImports = (list) => store.set("imports", list);
const isImported = (title) => title.npCommunicationId.startsWith("IMP-");
function asTitle(g) {
  const rest = g.trophies.filter((t) => t.trophyType !== "platinum");
  const got = rest.filter((t) => t.earned).length;
  return { npCommunicationId: g.id, trophyTitleName: g.name, trophyTitlePlatform: "Added by you", progress: rest.length ? Math.round((got / rest.length) * 100) : 0 };
}

async function loadTitles() {
  return [...getImports().map(asTitle), ...(await loadBaseTitles())];
}

async function loadBaseTitles() {
  if (state.mode === "demo") return DEMO_TITLES.map((t) => ({ ...t, trophyTitlePlatform: "Sample · " + t.trophyTitlePlatform }));
  const data = LIVE ? await apiGet("api/titles?accountId=" + state.user.accountId) : await dataGet(dir() + "titles.json");
  state.fetchedAt = data.fetchedAt;
  return data.titles;
}

async function loadTrophies(title) {
  if (isImported(title)) return getImports().find((g) => g.id === title.npCommunicationId).trophies;
  if (state.mode === "demo") return DEMO_TROPHIES[title.npCommunicationId];
  if (LIVE) {
    const q = new URLSearchParams({ accountId: state.user.accountId, game: title.npCommunicationId, svc: title.npServiceName || "trophy2" });
    const data = await apiGet("api/trophies?" + q);
    state.groups = data.groups || [];
    return data.trophies;
  }
  try { return (await dataGet(dir() + "games/" + encodeURIComponent(title.npCommunicationId) + ".json")).trophies; }
  catch { throw new Error("This game's trophies haven't been saved yet. They'll appear after the next update."); }
}

function ago(iso) {
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

// ---------- per-game notes (pins, personal difficulty, missable) ----------
const notesKey = (title) => "notes:" + title.npCommunicationId;
const getNotes = (title) => store.get(notesKey(title), {});
function setNote(title, trophyId, patch) {
  const notes = getNotes(title);
  notes[trophyId] = { ...notes[trophyId], ...patch };
  store.set(notesKey(title), notes);
}

// ---------- guides ----------
function guideLinks(game, trophy) {
  const q = (s) => encodeURIComponent(s);
  const g = (site) => `https://www.google.com/search?q=${q(`site:${site} "${game}" "${trophy}"`)}`;
  return [
    ["YouTube", `https://www.youtube.com/results?search_query=${q(`${game} ${trophy} trophy guide`)}`],
    ["PowerPyx", g("powerpyx.com")],
    ["PSNProfiles", g("psnprofiles.com")],
    ["PlayStationTrophies", g("playstationtrophies.org")],
  ];
}
function roadmapLinks(game) {
  const q = encodeURIComponent;
  return [
    ["Trophy roadmap", `https://www.google.com/search?q=${q(`${game} trophy guide roadmap`)}`],
    ["Missable trophies", `https://www.google.com/search?q=${q(`${game} missable trophies`)}`],
  ];
}

// ---------- rendering ----------
const app = document.getElementById("app");
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ICON = { bronze: "🥉", silver: "🥈", gold: "🥇", platinum: "🏆" };

function updateBadge() {
  document.getElementById("modeBadge").textContent = state.mode === "demo" ? "Sample games" : state.mode === "live" ? state.user.onlineId : "";
  document.getElementById("modeBadge").hidden = state.mode === "home";
}

// ---------- game list helpers ----------
const sumT = (o, plat) => o ? (o.bronze || 0) + (o.silver || 0) + (o.gold || 0) + (plat ? o.platinum || 0 : 0) : null;
function trophiesLeft(t) {
  const def = sumT(t.definedTrophies), got = sumT(t.earnedTrophies);
  return def == null || got == null ? null : Math.max(0, def - got);
}
const platEarned = (t) => (t.earnedTrophies?.platinum || 0) > 0;
const hasPlat = (t) => (t.definedTrophies?.platinum || 0) > 0;
const isDone = (t) => platEarned(t) || t.progress >= 100;
// Games still chasing a platinum come first, fewest trophies left first.
function chaseKey(t) {
  const left = trophiesLeft(t) ?? 999;
  if (isDone(t)) return 100000 + left;
  return (hasPlat(t) ? 0 : 10000) + left;
}

function profileHeader() {
  const u = state.user;
  if (state.mode !== "live" || !u) return "";
  const s = u.trophySummary, e = s?.earnedTrophies;
  return `<div class="profile">
    ${u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="" />` : `<span class="ph">👤</span>`}
    <div style="flex:1;min-width:0">
      <div class="pname">${esc(u.onlineId)}</div>
      ${s ? `<div class="muted" style="font-size:14px">Level ${esc(s.level)}${s.progress != null ? ` · ${esc(s.progress)}% to next` : ""}</div>` : ""}
      ${e ? `<div class="counts" style="margin-top:4px">
        <span><span class="dot platinum"></span>${e.platinum}</span><span><span class="dot gold"></span>${e.gold}</span>
        <span><span class="dot silver"></span>${e.silver}</span><span><span class="dot bronze"></span>${e.bronze}</span></div>` : ""}
    </div>
    <button class="ghost" id="shareBtn" type="button">Copy link</button>
  </div>`;
}

function showLanding() {
  state.mode = "home"; state.user = null; state.title = null;
  updateBadge();
  history.replaceState(null, "", location.pathname);
  app.innerHTML = `
    <section class="landing">
      <h1>Find any PlayStation player's trophies</h1>
      <p class="muted">Type a PSN username to see their games, with every trophy sorted from easiest to hardest and a guide for each one.</p>
      <form id="landSearch" class="landsearch">
        <input id="landName" placeholder="PSN username" maxlength="16" autocomplete="off" spellcheck="false" autocapitalize="off" enterkeyhint="search" />
        <button class="primary">Search</button>
      </form>
      <p id="landErr" class="error" hidden></p>
      <p class="muted small">🔒 Searches aren't saved on this device or anywhere else. The player's trophies need to be public.</p>
      <ul class="feats">
        <li><strong>Easiest first</strong>: trophies grouped into quick wins, steady, challenging and ultra rare.</li>
        <li><strong>Closest to platinum</strong>: see which games you're nearest to finishing.</li>
        <li><strong>Progress, points and missables</strong>: PS5 progress bars, trophy points, missable alerts and notes.</li>
        <li><strong>Compare with a friend</strong>: see what they've earned that you haven't.</li>
      </ul>
      <button class="ghost" id="tryDemo" type="button">Try it with sample games</button>
    </section>`;
  const f = document.getElementById("landSearch"), err = document.getElementById("landErr");
  f.onsubmit = async (e) => {
    e.preventDefault();
    const name = document.getElementById("landName").value.trim();
    err.hidden = true;
    if (!/^[A-Za-z0-9_-]{3,16}$/.test(name)) { err.textContent = "PSN usernames are 3–16 letters, numbers, - or _."; err.hidden = false; return; }
    const btn = f.querySelector("button"); btn.disabled = true; btn.textContent = "Searching…";
    try { await choosePlayer(name, true); state.mode = "live"; updateBadge(); showHome(); }
    catch (e2) {
      err.hidden = false;
      if (e2.notTracked) err.innerHTML = `<strong>${esc(name)}</strong> isn't on this site yet. <a href="${esc(requestUrl(name))}" target="_blank" rel="noopener">Request them on GitHub</a>.`;
      else err.textContent = e2.message;
    } finally { btn.disabled = false; btn.textContent = "Search"; }
  };
  document.getElementById("tryDemo").onclick = () => { state.mode = "demo"; updateBadge(); showHome(); };
  document.getElementById("landName").focus();
}

async function showHome() {
  if (state.mode === "home") return showLanding();
  state.title = null;
  history.replaceState(null, "", location.pathname + (state.mode === "live" && state.user ? "?player=" + encodeURIComponent(state.user.onlineId) : ""));
  app.innerHTML = `<p class="muted">Loading your games…</p>`;
  let titles;
  try { titles = await loadTitles(); }
  catch (e) { app.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  const q = store.get("homeQ", "");
  app.innerHTML = `
    ${LIVE ? `<form id="homeSearch" class="controls" style="margin-top:0"><input id="homeName" placeholder="Search a PSN username" maxlength="16" autocomplete="off" spellcheck="false" style="flex:1" /><button class="primary">Search</button></form>` : ""}
    ${profileHeader()}
    <div class="game-head"><h1>${state.mode === "live" ? esc(state.user.onlineId) + "'s games" : "Your games"}</h1><button class="primary" id="addGameBtn" type="button">＋ Add a game</button></div>
    <p class="muted">${state.mode === "demo" ? (getImports().length ? "Games you added, then made-up sample games." : "These are made-up sample games. Tap “Add a game” to paste in one of your own.") : `${titles.length} games with trophies${state.fetchedAt ? ` · updated ${ago(state.fetchedAt)}` : ""}.`}</p>
    <div class="controls">
      <input id="gameSearch" placeholder="Search games" value="${esc(q)}" style="flex:1;min-width:160px" />
      <label>Sort
        <select id="homeSort">
          <option value="recent">Recently played</option>
          <option value="closest">Closest to platinum</option>
          <option value="progress">Most progress</option>
          <option value="az">A–Z</option>
        </select>
      </label>
      <label>Platform
        <select id="platSel">
          ${["All", "PS5", "PS4", "PS3", "PSVITA"].map((x) => `<option value="${x}">${x === "PSVITA" ? "Vita" : x}</option>`).join("")}
        </select>
      </label>
      <button class="chip" id="hideDone" aria-pressed="${store.get("hideDone", false)}">Hide finished</button>
      <button class="chip" id="platOnly" aria-pressed="${store.get("platOnly", false)}">🏆 Has platinum</button>
    </div>
    <div class="games" id="games"></div>`;
  document.getElementById("homeSort").value = store.get("homeSort", "recent");
  document.getElementById("platSel").value = store.get("platform", "All");
  const draw = () => {
    const q = document.getElementById("gameSearch").value.toLowerCase();
    const sort = store.get("homeSort", "recent"), hideDone = store.get("hideDone", false);
    const platform = store.get("platform", "All"), platOnly = store.get("platOnly", false);
    let list = titles.filter((t) => t.trophyTitleName.toLowerCase().includes(q) && (!hideDone || !isDone(t)) &&
      (platform === "All" || (t.trophyTitlePlatform || "").toUpperCase().split(/[,\s·]+/).includes(platform)) &&
      (!platOnly || hasPlat(t)));
    if (sort === "closest") list = [...list].sort((a, b) => chaseKey(a) - chaseKey(b));
    if (sort === "progress") list = [...list].sort((a, b) => (isDone(a) - isDone(b)) || b.progress - a.progress);
    if (sort === "az") list = [...list].sort((a, b) => a.trophyTitleName.localeCompare(b.trophyTitleName));
    document.getElementById("games").innerHTML = list.map((t) => {
      const left = trophiesLeft(t);
      return `
      <button class="game" data-id="${esc(t.npCommunicationId)}">
        ${t.trophyTitleIconUrl ? `<img src="${esc(t.trophyTitleIconUrl)}" alt="" loading="lazy" />` : `<span class="ph">🎮</span>`}
        <span style="flex:1;min-width:0">
          <span class="name">${esc(t.trophyTitleName)}</span><br />
          <span class="muted" style="font-size:13px">${esc(t.trophyTitlePlatform)} · ${t.progress}%${left == null ? "" : platEarned(t) ? " · 🏆 Platinum" : left === 0 ? " · Complete" : ` · ${left} left`}</span>
          <span class="bar"><span style="width:${t.progress}%"></span></span>
        </span>
      </button>`;
    }).join("") || `<p class="empty">No games match.</p>`;
  };
  draw();
  document.getElementById("homeSort").onchange = (e) => { store.set("homeSort", e.target.value); draw(); };
  document.getElementById("platSel").onchange = (e) => { store.set("platform", e.target.value); draw(); };
  document.getElementById("platOnly").onclick = (e) => { const v = !store.get("platOnly", false); store.set("platOnly", v); e.target.setAttribute("aria-pressed", v); draw(); };
  document.getElementById("hideDone").onclick = (e) => { const v = !store.get("hideDone", false); store.set("hideDone", v); e.target.setAttribute("aria-pressed", v); draw(); };
  document.getElementById("addGameBtn").onclick = openImport;
  const sb = document.getElementById("shareBtn");
  if (sb) sb.onclick = async () => {
    const url = location.origin + location.pathname + "?player=" + encodeURIComponent(state.user.onlineId);
    try { await navigator.clipboard.writeText(url); sb.textContent = "Copied!"; } catch { sb.textContent = url; }
  };
  const hs = document.getElementById("homeSearch");
  if (hs) hs.onsubmit = (e) => {
    e.preventDefault();
    document.getElementById("settingsBtn").click();
    setTimeout(() => { document.getElementById("userInput").value = document.getElementById("homeName").value.trim(); document.getElementById("connectBtn").click(); }, 50);
  };
  document.getElementById("gameSearch").oninput = (e) => { store.set("homeQ", e.target.value); draw(); };
  document.getElementById("games").onclick = (e) => {
    const b = e.target.closest(".game");
    if (b) showGame(titles.find((t) => t.npCommunicationId === b.dataset.id));
  };
}

async function showGame(title) {
  state.title = title;
  history.replaceState(null, "", location.pathname + location.search + "#" + encodeURIComponent(title.npCommunicationId));
  app.innerHTML = `<p class="muted">Loading trophies…</p>`;
  state.groups = [];
  try { state.trophies = await loadTrophies(title); }
  catch (e) { app.innerHTML = `<p class="error">${esc(e.message)}</p>`; return; }
  state.revealed = new Set();
  state.compare = null; state.editing = null;
  Object.assign(state.view, { friendOnly: false, spoilers: store.get("spoilers", false) });
  const ids = [...new Set(state.trophies.map((t) => t.trophyGroupId || "default"))];
  state.view.group = ids.length > 1 ? "default" : "all";
  renderGame();
}

function renderGame() {
  const title = state.title, v = state.view, notes = getNotes(title);
  const groupIds = [...new Set(state.trophies.map((t) => t.trophyGroupId || "default"))];
  const groupName = (id) => id === "default" ? "Base game" : (state.groups.find((g) => g.id === id)?.name || `DLC ${Number(id)}`);
  const inGroup = (t) => v.group === "all" || (t.trophyGroupId || "default") === v.group;
  const all = state.trophies;
  const plat = all.find((t) => t.trophyType === "platinum");
  const rest = all.filter((t) => t.trophyType !== "platinum" && inGroup(t));
  const earned = rest.filter((t) => t.earned).length;
  const remaining = rest.filter((t) => !t.earned);
  const next = sortTrophies(remaining, "easiest", notes).slice(0, 5);
  const count = (type) => `${rest.filter((t) => t.trophyType === type && t.earned).length}/${rest.filter((t) => t.trophyType === type).length}`;

  // Trophy points (platinum counts with the base game)
  const withPlat = plat && v.group !== "all" && v.group !== "default" ? rest : [...rest, ...(plat ? [plat] : [])];
  const pts = (ts) => ts.reduce((n, t) => n + (POINTS[t.trophyType] || 0), 0);
  const ptsGot = pts(withPlat.filter((t) => t.earned)), ptsAll = pts(withPlat);

  // Platinum outlook
  const ultraLeft = remaining.filter((t) => earnedRate(t) < 5);
  const hardest = sortTrophies(remaining, "hardest", notes)[0];
  const look = plat ? outlookLabel(earnedRate(plat)) : null;

  // Missable alert: trophies you marked missable and haven't earned
  const missables = remaining.filter((t) => notes[t.trophyId]?.missable);
  const shown = (t) => (isHidden(t) && !v.spoilers ? "Hidden trophy" : t.trophyName);
  const cmp = state.compare;

  let list = rest.filter((t) =>
    v.types.has(t.trophyType) &&
    (!v.friendOnly || !cmp || (cmp.earned.has(t.trophyId) && !t.earned)) &&
    (!v.hideEarned || !t.earned) &&
    (!v.pinnedOnly || notes[t.trophyId]?.pinned) &&
    (!v.q || (t.trophyName + " " + t.trophyDetail).toLowerCase().includes(v.q.toLowerCase())));
  list = sortTrophies(list, v.sort, notes);

  let body;
  if (!list.length) body = `<p class="empty">${remaining.length ? "Nothing matches these filters." : "Every trophy earned. Nice."}</p>`;
  else if (v.sort === "easiest" || v.sort === "hardest") {
    const tiers = v.sort === "easiest" ? TIERS : [...TIERS].reverse();
    body = tiers.map((tier) => {
      const items = list.filter((t) => tierFor(easeScore(t, notes[t.trophyId]?.difficulty)).id === tier.id);
      if (!items.length) return "";
      return `<section class="tier"><h3 class="${tier.cls}">${tier.label} <span class="n">${items.length} · ${tier.hint}</span></h3>${items.map((t) => trophyCard(t, notes)).join("")}</section>`;
    }).join("");
  } else if (v.sort === "nearly") {
    const tracked = list.filter((t) => progressOf(t));
    const other = list.filter((t) => !progressOf(t));
    body = PROGRESS_BANDS.map((b) => {
      const items = tracked.filter((t) => bandFor(progressOf(t).pct).id === b.id);
      if (!items.length) return "";
      return `<section class="tier"><h3 class="${b.cls}-text">${b.label} <span class="n">${items.length} · ${b.hint}</span></h3>${items.map((t) => trophyCard(t, notes)).join("")}</section>`;
    }).join("") + (other.length ? `<section class="tier"><h3 class="muted">No progress tracked <span class="n">${other.length} · ${tracked.length ? "earned, or no counter in this game" : "progress is only tracked in PS5 games"}</span></h3>${other.map((t) => trophyCard(t, notes)).join("")}</section>` : "");
  } else body = list.map((t) => trophyCard(t, notes)).join("");

  app.innerHTML = `
    <div class="row" style="margin:0;justify-content:space-between"><button class="ghost" id="backBtn">← All games</button>
    <span class="row" style="margin:0">
      ${state.mode === "live" && !isImported(title) ? `<button class="ghost" id="shareGameBtn">🔗 Share this game</button>` : ""}
      ${isImported(title) ? `<button class="ghost" id="removeGameBtn">Remove this game</button>` : ""}
    </span></div>
    <div class="game-head" style="margin-top:12px">
      <div>
        <h1>${esc(title.trophyTitleName)}</h1>
        <div class="counts">
          <span><span class="dot bronze"></span>${count("bronze")}</span>
          <span><span class="dot silver"></span>${count("silver")}</span>
          <span><span class="dot gold"></span>${count("gold")}</span>
          ${plat ? `<span><span class="dot platinum"></span>${plat.earned ? "Platinum earned" : `Platinum: ${earnedRate(plat)}% of players`}</span>` : ""}
        </div>
      </div>
      <div style="min-width:220px">
        <div class="muted" style="font-size:14px">${earned} of ${rest.length} earned · ${remaining.length} to go</div>
        <div class="muted" style="font-size:14px">⭐ ${ptsGot.toLocaleString()} / ${ptsAll.toLocaleString()} points · ${(ptsAll - ptsGot).toLocaleString()} left</div>
        <div class="bar"><span style="width:${rest.length ? (earned / rest.length) * 100 : 0}%"></span></div>
        <div class="guides">${roadmapLinks(title.trophyTitleName).map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join("")}</div>
      </div>
    </div>

    ${missables.length ? `<div class="alert"><strong>⚠️ ${missables.length} missable ${missables.length > 1 ? "trophies" : "trophy"} still to get</strong>
      <ul>${missables.map((t) => `<li>${esc(shown(t))}</li>`).join("")}</ul></div>` : ""}

    ${look && !plat.earned ? `<div class="outlook">
      <div><span class="rarity ${look.cls}">${look.label}</span> <span class="muted">· ${earnedRate(plat)}% of players have the platinum</span></div>
      <div class="muted" style="font-size:14px;margin-top:4px">${ultraLeft.length ? `${ultraLeft.length} ultra-rare ${ultraLeft.length > 1 ? "trophies" : "trophy"} left` : "No ultra-rare trophies left"}${hardest ? ` · Toughest left: <strong style="color:var(--text)">${esc(shown(hardest))}</strong> (${earnedRate(hardest)}%)` : ""}</div>
    </div>` : ""}

    ${next.length ? `<div class="next-up"><div class="row" style="margin:0;justify-content:space-between;align-items:center"><strong>Next up: your 5 easiest wins</strong><button id="pickBtn" type="button">🎲 Pick one for me</button></div>
      <ol>${next.map((t) => `<li>${esc(shown(t))} <span class="muted">· ${earnedRate(t)}% of players</span></li>`).join("")}</ol></div>` : ""}

    ${LIVE && state.mode === "live" && !isImported(title) ? `<form class="controls" id="cmpForm">
      ${cmp ? `<span>👥 Comparing with <strong>${esc(cmp.name)}</strong>: they have ${cmp.earned.size} trophies here${cmp.earned.size ? `, ${rest.filter((t) => cmp.earned.has(t.trophyId) && !t.earned).length} that you don't` : ""}.</span>
        <button class="chip" type="button" id="friendOnly" aria-pressed="${!!v.friendOnly}">Only ones they have</button>
        <button class="ghost" type="button" id="cmpClear">Stop comparing</button>`
      : `<input id="cmpName" placeholder="Compare with a friend's username" maxlength="16" autocomplete="off" spellcheck="false" style="flex:1;min-width:160px" /><button>👥 Compare</button>`}
      <span id="cmpErr" class="error" style="font-size:14px"></span>
    </form>` : ""}

    <div class="controls">
      ${groupIds.length > 1 ? `<label>Show
        <select id="groupSel">
          ${groupIds.map((id) => `<option value="${esc(id)}" ${v.group === id ? "selected" : ""}>${esc(groupName(id))}${id === "default" ? " (counts for platinum)" : ""}</option>`).join("")}
          <option value="all" ${v.group === "all" ? "selected" : ""}>Everything incl. DLC</option>
        </select>
      </label>` : ""}
      <label>Sort
        <select id="sortSel">
          <option value="easiest">Easiest first</option>
          <option value="hardest">Hardest first</option>
          <option value="nearly">Nearly done (progress)</option>
          <option value="recent">Recently earned</option>
          <option value="type">By trophy type</option>
          <option value="default">Game order</option>
        </select>
      </label>
      ${["bronze", "silver", "gold"].map((t) => `<button class="chip" data-type="${t}" aria-pressed="${v.types.has(t)}">${ICON[t]} ${t}</button>`).join("")}
      <button class="chip" id="hideEarned" aria-pressed="${v.hideEarned}">Hide earned</button>
      <button class="chip" id="pinnedOnly" aria-pressed="${v.pinnedOnly}">📌 Focus list</button>
      <button class="chip" id="spoilers" aria-pressed="${!!v.spoilers}">👁 Show all spoilers</button>
      <span class="spacer"></span>
      <input id="tq" placeholder="Search trophies" value="${esc(v.q)}" />
    </div>
    <div id="list">${body}</div>`;

  document.getElementById("sortSel").value = v.sort;
  bindGame();
  if (state.highlight != null) {
    const el = document.querySelector(`.trophy[data-id="${state.highlight}"]`);
    if (el) { el.classList.add("flash"); el.scrollIntoView({ behavior: "smooth", block: "center" }); }
    state.highlight = null;
  }
}

const isHidden = (t) => t.trophyHidden && !t.earned;

function progressBar(t) {
  const pr = progressOf(t);
  if (!pr) return "";
  const band = bandFor(pr.pct);
  return `<div class="tprog" title="${band.label}">
    <div class="tprog-bar"><span class="${band.cls}" style="width:${pr.pct}%"></span><i style="left:25%"></i><i style="left:50%"></i><i style="left:75%"></i></div>
    <div class="tprog-label"><strong>${pr.cur.toLocaleString()} / ${pr.target.toLocaleString()}</strong> · ${pr.pct}% · <span class="${band.cls}-text">${band.label}</span></div>
  </div>`;
}

function trophyCard(t, notes) {
  const n = notes[t.trophyId] || {};
  const rate = earnedRate(t);
  const tier = tierFor(rate);
  const masked = isHidden(t) && !state.view.spoilers && !state.revealed.has(t.trophyId);
  const cmp = state.compare;
  const when = t.earned && t.earnedDateTime ? new Date(t.earnedDateTime).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  const icon = t.trophyIconUrl ? `<img src="${esc(t.trophyIconUrl)}" alt="" loading="lazy" />` : ICON[t.trophyType];
  return `
  <article class="trophy ${t.earned ? "earned" : ""} ${n.pinned ? "pinned" : ""}" data-id="${t.trophyId}">
    <div class="ticon" title="${t.trophyType}">${masked ? "❔" : icon}</div>
    <div>
      <div class="tname">
        ${masked ? `<button class="hidden-reveal" data-act="reveal">Hidden trophy · show (spoiler)</button>` : esc(t.trophyName)}
        <span class="rarity ${tier.cls}">${rate}% of players</span>
        ${n.missable ? `<span class="tag">Missable</span>` : ""}
        ${t.earned ? `<span class="muted" style="font-size:12px">✓ Earned${when ? " " + esc(when) : ""}</span>` : ""}
        ${cmp ? (cmp.earned.has(t.trophyId) ? `<span class="tag friend">👥 ${esc(cmp.name)} has it</span>` : `<span class="muted" style="font-size:12px">👥 not yet</span>`) : ""}
      </div>
      ${masked ? "" : `<div class="tdetail">${esc(t.trophyDetail)}</div>
      <div class="guides">${guideLinks(state.title.trophyTitleName, t.trophyName).map(([name, u]) => `<a href="${u}" target="_blank" rel="noopener">${name}</a>`).join("")}</div>`}
      ${progressBar(t)}
      ${n.note || state.editing === t.trophyId ? `<textarea class="note" data-act="notetext" rows="2" placeholder="Your note, e.g. do this in chapter 3">${esc(n.note || "")}</textarea>` : ""}
    </div>
    <div class="side">
      <select data-act="difficulty" title="Your own difficulty rating changes the sort">
        <option value="">My rating…</option>
        ${[1, 2, 3, 4, 5].map((d) => `<option value="${d}" ${n.difficulty == d ? "selected" : ""}>${["", "1 · Trivial", "2 · Easy", "3 · Medium", "4 · Hard", "5 · Brutal"][d]}</option>`).join("")}
      </select>
      <button data-act="pin">${n.pinned ? "📌 Unpin" : "📌 Focus"}</button>
      <button data-act="note" class="ghost">📝 ${n.note ? "Note" : "Add note"}</button>
      ${isImported(state.title) ? `<button data-act="earned">${t.earned ? "Undo earned" : "✓ Got it"}</button>` : ""}
      <button data-act="missable" class="ghost">${n.missable ? "Not missable" : "Mark missable"}</button>
    </div>
  </article>`;
}

function bindGame() {
  const v = state.view, title = state.title;
  document.getElementById("backBtn").onclick = showHome;
  const rm = document.getElementById("removeGameBtn");
  if (rm) rm.onclick = () => {
    if (rm.dataset.sure) { saveImports(getImports().filter((g) => g.id !== title.npCommunicationId)); showHome(); }
    else { rm.dataset.sure = "1"; rm.textContent = "Tap again to remove"; }
  };
  document.getElementById("sortSel").onchange = (e) => { v.sort = e.target.value; renderGame(); };
  const gs = document.getElementById("groupSel");
  if (gs) gs.onchange = (e) => { v.group = e.target.value; renderGame(); };
  document.querySelectorAll(".chip[data-type]").forEach((b) => b.onclick = () => {
    v.types.has(b.dataset.type) ? v.types.delete(b.dataset.type) : v.types.add(b.dataset.type); renderGame();
  });
  document.getElementById("hideEarned").onclick = () => { v.hideEarned = !v.hideEarned; renderGame(); };
  document.getElementById("pinnedOnly").onclick = () => { v.pinnedOnly = !v.pinnedOnly; renderGame(); };
  document.getElementById("spoilers").onclick = () => { v.spoilers = !v.spoilers; store.set("spoilers", v.spoilers); renderGame(); };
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
  const share = document.getElementById("shareGameBtn");
  if (share) share.onclick = async () => {
    const url = location.origin + location.pathname + "?player=" + encodeURIComponent(state.user.onlineId) + "#" + encodeURIComponent(title.npCommunicationId);
    try { await navigator.clipboard.writeText(url); share.textContent = "✓ Link copied"; } catch { share.textContent = url; }
  };
  const cf = document.getElementById("cmpForm");
  if (cf) {
    cf.onsubmit = async (e) => {
      e.preventDefault();
      const input = document.getElementById("cmpName"); if (!input) return;
      const name = input.value.trim(), err = document.getElementById("cmpErr");
      if (!name) return;
      err.textContent = "Loading…";
      try {
        const friend = await apiGet("api/user?name=" + encodeURIComponent(name));
        const q = new URLSearchParams({ accountId: friend.accountId, game: title.npCommunicationId, svc: title.npServiceName || "trophy2" });
        const data = await apiGet("api/trophies?" + q).catch((e2) => { throw new Error(`${friend.onlineId} hasn't played this game, or their trophies are private.`); });
        state.compare = { name: friend.onlineId, earned: new Set(data.trophies.filter((t) => t.earned).map((t) => t.trophyId)) };
        renderGame();
      } catch (e2) { err.textContent = e2.message; }
    };
    const fo = document.getElementById("friendOnly");
    if (fo) fo.onclick = () => { v.friendOnly = !v.friendOnly; renderGame(); };
    const cc = document.getElementById("cmpClear");
    if (cc) cc.onclick = () => { state.compare = null; v.friendOnly = false; renderGame(); };
  }
  const tq = document.getElementById("tq");
  tq.oninput = () => { v.q = tq.value; renderGame(); const el = document.getElementById("tq"); el.focus(); el.setSelectionRange(v.q.length, v.q.length); };
  const list = document.getElementById("list");
  list.onclick = (e) => {
    const btn = e.target.closest("[data-act]"); if (!btn || btn.tagName === "SELECT") return;
    const id = Number(btn.closest(".trophy").dataset.id), n = getNotes(title)[id] || {};
    if (btn.dataset.act === "reveal") state.revealed.add(id);
    if (btn.dataset.act === "pin") setNote(title, id, { pinned: !n.pinned });
    if (btn.dataset.act === "missable") setNote(title, id, { missable: !n.missable });
    if (btn.dataset.act === "note") state.editing = state.editing === id && !n.note ? null : id;
    if (btn.dataset.act === "earned") {
      const list = getImports(), g = list.find((x) => x.id === title.npCommunicationId);
      const t = g.trophies.find((x) => x.trophyId === id); t.earned = !t.earned;
      saveImports(list); state.trophies = g.trophies;
    }
    renderGame();
  };
  list.oninput = (e) => {
    if (e.target.dataset.act !== "notetext") return;
    setNote(title, Number(e.target.closest(".trophy").dataset.id), { note: e.target.value });
  };
  list.onchange = (e) => {
    if (e.target.dataset.act !== "difficulty") return;
    const id = Number(e.target.closest(".trophy").dataset.id);
    setNote(title, id, { difficulty: e.target.value ? Number(e.target.value) : undefined });
    renderGame();
  };
}

// ---------- player dialog ----------
const dlg = document.getElementById("settings");
const errEl = document.getElementById("settingsError");
const showErr = (m) => { errEl.textContent = m; errEl.hidden = false; };
document.getElementById("settingsBtn").onclick = async () => {
  const { players } = LIVE ? { players: [] } : await loadIndex();
  document.getElementById("playerList").innerHTML = players.length
    ? players.map((p) => `<button type="button" class="chip" data-name="${esc(p.onlineId)}">${esc(p.onlineId)}</button>`).join("")
    : LIVE ? "" : `<span class="muted" style="font-size:14px">No players saved yet.</span>`;
  document.getElementById("userInput").value = state.user?.onlineId || "";
  errEl.hidden = true; dlg.showModal();
};
document.getElementById("playerList").onclick = (e) => {
  const b = e.target.closest("[data-name]");
  if (b) { document.getElementById("userInput").value = b.dataset.name; document.getElementById("connectBtn").click(); }
};
document.getElementById("homeBtn").onclick = showLanding;
document.getElementById("connectBtn").onclick = async () => {
  const name = document.getElementById("userInput").value.trim();
  errEl.hidden = true;
  if (!name) return showErr("Type a PSN username.");
  if (!/^[A-Za-z0-9_-]{3,16}$/.test(name)) return showErr("PSN usernames are 3–16 letters, numbers, - or _.");
  const btn = document.getElementById("connectBtn");
  btn.disabled = true; btn.textContent = "Searching…";
  try { await choosePlayer(name, true); state.mode = "live"; updateBadge(); dlg.close(); showHome(); }
  catch (e) {
    if (!e.notTracked) return showErr(e.message);
    errEl.hidden = false;
    errEl.innerHTML = `<span style="color:var(--text)"><strong>${esc(name)}</strong> isn't on this site yet.</span><br>
      <a class="reqbtn" href="${esc(requestUrl(name))}" target="_blank" rel="noopener">Request ${esc(name)} on GitHub</a><br>
      <span class="muted" style="font-size:13px">Opens a pre-filled request. Just press Submit (needs a free GitHub account). Their trophies must be public. After about 2 minutes, press Show trophies again.</span>`;
  }
  finally { btn.disabled = false; btn.textContent = "Show trophies"; }
};
document.getElementById("demoBtn").onclick = () => { state.user = null; state.mode = "demo"; updateBadge(); dlg.close(); showHome(); };

// ---------- add a game by pasting ----------
const imp = document.getElementById("importDlg");
let parsed = null;
function openImport() {
  parsed = null;
  for (const id of ["impName", "impText"]) document.getElementById(id).value = "";
  document.getElementById("impPreview").innerHTML = "";
  document.getElementById("impSave").disabled = true;
  imp.showModal();
}
function previewImport() {
  const out = document.getElementById("impPreview");
  const text = document.getElementById("impText").value;
  parsed = null; document.getElementById("impSave").disabled = true;
  if (!text.trim()) { out.innerHTML = ""; return; }
  try {
    parsed = parseTrophyText(text);
    const got = parsed.filter((t) => t.earned).length;
    out.innerHTML = `<p><strong>Found ${parsed.length} trophies</strong>${got ? `, ${got} already earned` : ""}. Check a few below, then save. You can tick off earned ones later.</p>
      <ul class="preview">${parsed.slice(0, 6).map((t) => `<li>${esc(t.trophyName)} <span class="muted">· ${esc(t.trophyEarnedRate)}%${t.earned ? " · earned" : ""}</span></li>`).join("")}${parsed.length > 6 ? `<li class="muted">…and ${parsed.length - 6} more</li>` : ""}</ul>`;
    document.getElementById("impSave").disabled = false;
  } catch (e) { out.innerHTML = `<p class="error">${esc(e.message)}</p>`; }
}
document.getElementById("impText").oninput = previewImport;
document.getElementById("impSave").onclick = () => {
  if (!parsed) return;
  const name = document.getElementById("impName").value.trim() || "My game";
  const g = { id: "IMP-" + Date.now().toString(36), name, trophies: parsed, addedAt: new Date().toISOString() };
  saveImports([g, ...getImports()]);
  imp.close();
  showGame(asTitle(g));
};

// ---------- start ----------
// Older versions saved the last player and recent searches on the device: remove them.
store.del("user"); store.del("recentPlayers");
const linked = new URLSearchParams(location.search).get("player");
if (linked) {
  try { await choosePlayer(linked, true); state.mode = "live"; } catch { /* fall through to normal start */ }
}
updateBadge();
const startId = decodeURIComponent(location.hash.slice(1));
if (startId && state.mode === "live") {
  loadTitles().then((ts) => { const t = ts.find((x) => x.npCommunicationId === startId); t ? showGame(t) : showHome(); }).catch(showHome);
} else showHome();
document.getElementById("userInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); document.getElementById("connectBtn").click(); }
});
