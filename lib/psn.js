// Shared PSN helper for the Vercel API functions in /api.
// Signs in with the PSN_NPSSO environment variable (the spare account's token)
// and keeps the access token between requests while the function stays warm.
// The token never leaves the server.

const AUTH_BASE = "https://ca.account.sony.com/api/authz/v3/oauth";
export const TROPHY_BASE = "https://m.np.playstation.com/api/trophy";
export const PROFILE_BASE = "https://us-prof.np.community.playstation.net/userProfile/v1/users";
const CLIENT_ID = "09515159-7237-4370-9b40-3806e67c0891";
const CLIENT_BASIC = "MDk1MTUxNTktNzIzNy00MzcwLTliNDAtMzgwNmU2N2MwODkxOnVjUGprYTV0bnRCMktxc1A=";
const REDIRECT_URI = "com.scee.psxandroid.scecompcall://redirect";
const SCOPE = "psn:mobile.v2.core psn:clientapp";

let cached = null;

async function tokenRequest(params) {
  const res = await fetch(`${AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${CLIENT_BASIC}` },
    body: new URLSearchParams(params),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) throw new Error("PSN sign-in failed");
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt: Date.now() + (data.expires_in - 60) * 1000 };
}

async function accessToken() {
  if (cached && Date.now() < cached.expiresAt) return cached.accessToken;
  if (cached?.refreshToken) {
    try { cached = await tokenRequest({ refresh_token: cached.refreshToken, grant_type: "refresh_token", token_format: "jwt", scope: SCOPE }); return cached.accessToken; }
    catch { cached = null; }
  }
  const npsso = process.env.PSN_NPSSO?.trim();
  if (!npsso) throw new Error("The site owner hasn't set PSN_NPSSO yet.");
  const qs = new URLSearchParams({ access_type: "offline", client_id: CLIENT_ID, redirect_uri: REDIRECT_URI, response_type: "code", scope: SCOPE });
  const res = await fetch(`${AUTH_BASE}/authorize?${qs}`, { headers: { Cookie: `npsso=${npsso}` }, redirect: "manual" });
  const code = new URL((res.headers.get("location") || "").replace(REDIRECT_URI, "https://x/")).searchParams.get("code");
  if (!code) throw new Error("The site's PSN sign-in has expired. The owner needs to update PSN_NPSSO.");
  cached = await tokenRequest({ code, redirect_uri: REDIRECT_URI, grant_type: "authorization_code", token_format: "jwt" });
  return cached.accessToken;
}

export async function psnGet(url, lang = "en-US") {
  const call = async () => fetch(url, { headers: { Authorization: "Bearer " + (await accessToken()), "Accept-Language": lang } });
  let res = await call();
  if (res.status === 401) { cached = null; res = await call(); }
  return res;
}

export const json = (body, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": maxAge ? `public, s-maxage=${maxAge}, stale-while-revalidate=600` : "no-store" },
  });

// Trophy language comes from ?lang= so each language gets its own cached copy.
const LANG = /^[a-z]{2}(-[A-Z]{2})?$/;
export const langOf = (req) => { const l = new URL(req.url).searchParams.get("lang") || ""; return LANG.test(l) ? l : "en-US"; };
export const ACCOUNT_ID = /^\d{3,25}$/;
export const NP_ID = /^[A-Z0-9_]{6,20}$/;
export const ONLINE_ID = /^[A-Za-z0-9_-]{3,16}$/;

export function privateOr(res, what) {
  if (res.status === 403) return json({ error: "This player's trophies are private. They can make them public in PS5 Settings → Users and Accounts → Privacy → Gaming → Trophies → Anyone." }, 403);
  if (res.status === 404) return json({ error: `${what} not found.` }, 404);
  return json({ error: `PlayStation returned ${res.status}` }, 502);
}
