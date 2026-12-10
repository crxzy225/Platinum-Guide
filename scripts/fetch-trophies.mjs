// Fetches public trophy data for the players in players.json and saves it as
// JSON files under data/, which GitHub Pages then serves to the app.
//
// Runs in GitHub Actions (see .github/workflows/update-trophies.yml) with the
// secret PSN_NPSSO. Needs Node 20+ and no packages.
//
//   PSN_NPSSO=... node scripts/fetch-trophies.mjs

import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";

const ROOT = process.env.TROPHY_ROOT || process.cwd();
const DATA = join(ROOT, "data");
const REFRESH_DAYS = 7; // re-read unchanged games this often, so rarity % stays fresh
const LANG = process.env.PSN_LANG || "en-US";

const AUTH_BASE = "https://ca.account.sony.com/api/authz/v3/oauth";
const TROPHY_BASE = "https://m.np.playstation.com/api/trophy";
const PROFILE_BASE = "https://us-prof.np.community.playstation.net/userProfile/v1/users";
const CLIENT_BASIC = "MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=";
const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const REDIRECT_URI = "com.scee.psxandroid.scecompcall://redirect";
const SCOPE = "psn:mobile.v2.core psn:clientapp";

async function signIn(npsso) {
  const qs = new URLSearchParams({ access_type: "offline", client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code", scope: SCOPE });
  const res = await fetch(`${AUTH_BASE}/authorize?${qs}`, { headers: { Cookie: `npsso=${npsso}` }, redirect: "manual" });
  const code = new URL((res.headers.get("location") || "").replace(REDIRECT_URI, "https://x/")).searchParams.get("code");
  if (!code) throw new Error("PSN sign-in failed: the PSN_NPSSO secret has probably expired. Get a fresh one and update the secret.");
  const tok = await fetch(`${AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${CLIENT_BASIC}` },
    body: new URLSearchParams({ code, redirect_uri: REDIRECT_URI, grant_type: "authorization_code", token_format: "jwt" }),
  });
  const data = await tok.json();
  if (!data.access_token) throw new Error("PSN token exchange failed");
  return data.access_token;
}

let token;
async function get(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, "Accept-Language": LANG } });
    if (res.status === 429 || res.status >= 500) { await sleep(2000 * (attempt + 1)); continue; }
    if (!res.ok) { const err = new Error(`${res.status} for ${url}`); err.status = res.status; throw err; }
    return res.json();
  }
  throw new Error(`Gave up on ${url}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const readJson = async (p, d) => { try { return JSON.parse(await readFile(p, "utf8")); } catch { return d; } };
async function writeJson(p, v) { await mkdir(dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(v) + "\n"); }
async function ageDays(p) { try { return (Date.now() - (await stat(p)).mtimeMs) / 864e5; } catch { return Infinity; } }

const KEEP = ["trophyId", "trophyType", "trophyName", "trophyDetail", "trophyIconUrl", "trophyHidden", "trophyGroupId", "earned", "earnedDateTime", "trophyEarnedRate", "trophyRare", "progress", "progressRate", "progressedDateTime", "trophyProgressTargetValue"];
const pick = (o) => Object.fromEntries(KEEP.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

async function fetchPlayer(onlineId) {
  const fields = "onlineId,accountId,avatarUrls";
  const { profile } = await get(`${PROFILE_BASE}/${encodeURIComponent(onlineId)}/profile2?fields=${fields}`);
  const accountId = String(profile.accountId);
  const dir = join(DATA, "players", profile.onlineId.toLowerCase());

  const titles = [];
  for (let offset = 0; ; offset += 200) {
    const page = await get(`${TROPHY_BASE}/v1/users/${accountId}/trophyTitles?limit=200&offset=${offset}`);
    titles.push(...page.trophyTitles);
    if (titles.length >= page.totalItemCount || !page.trophyTitles.length) break;
  }

  const old = await readJson(join(dir, "titles.json"), { titles: [] });
  const oldStamp = new Map(old.titles.map((t) => [t.npCommunicationId, t.lastUpdatedDateTime]));
  let fetched = 0;
  for (const t of titles) {
    const file = join(dir, "games", `${t.npCommunicationId}.json`);
    const changed = oldStamp.get(t.npCommunicationId) !== t.lastUpdatedDateTime;
    if (!changed && (await ageDays(file)) < REFRESH_DAYS) continue;
    const svc = t.npServiceName === "trophy" ? "?npServiceName=trophy" : "";
    const id = encodeURIComponent(t.npCommunicationId);
    const [defs, mine] = await Promise.all([
      get(`${TROPHY_BASE}/v1/npCommunicationIds/${id}/trophyGroups/all/trophies${svc}`),
      get(`${TROPHY_BASE}/v1/users/${accountId}/npCommunicationIds/${id}/trophyGroups/all/trophies${svc}`),
    ]);
    const earned = new Map(mine.trophies.map((x) => [x.trophyId, x]));
    await writeJson(file, { trophies: defs.trophies.map((d) => pick({ ...d, ...earned.get(d.trophyId) })) });
    fetched++;
    await sleep(250); // be gentle with Sony
  }

  await writeJson(join(dir, "titles.json"), { fetchedAt: new Date().toISOString(), titles });
  const avatar = (profile.avatarUrls || []).find((a) => a.size === "l") || profile.avatarUrls?.[0];
  console.log(`${profile.onlineId}: ${titles.length} games, ${fetched} updated`);
  return { onlineId: profile.onlineId, accountId, avatarUrl: avatar?.avatarUrl || "", games: titles.length, fetchedAt: new Date().toISOString() };
}

async function main() {
  const npsso = process.env.PSN_NPSSO?.trim();
  if (!npsso) throw new Error("Set the PSN_NPSSO secret first (see README).");
  const players = ((await readJson(join(ROOT, "players.json"), {})).players || []).filter((p) => p && p !== "YourPSNName");
  if (!players.length) { console.log("::warning::No players in players.json yet, so there's nothing to fetch."); return; }
  token = await signIn(npsso);

  const index = await readJson(join(DATA, "index.json"), { players: [] });
  const byName = new Map(index.players.map((p) => [p.onlineId.toLowerCase(), p]));
  let failures = 0;
  for (const name of players) {
    try { const p = await fetchPlayer(name); byName.set(p.onlineId.toLowerCase(), p); }
    catch (e) {
      failures++;
      const why = e.status === 403 ? "trophies are private" : e.status === 404 ? "no such user" : e.message;
      console.warn(`Skipped ${name}: ${why}`);
    }
  }
  const wanted = new Set(players.map((p) => p.toLowerCase()));
  await writeJson(join(DATA, "index.json"), { updatedAt: new Date().toISOString(), players: [...byName.values()].filter((p) => wanted.has(p.onlineId.toLowerCase())) });
  if (failures === players.length) process.exit(1);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
