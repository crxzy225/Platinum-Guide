// GET /api/titles?accountId=... -> { titles: [...] } (every game with trophies)
import { TROPHY_BASE, ACCOUNT_ID, psnGet, json, privateOr, langOf } from "../lib/psn.js";

// Only what the app shows, to keep big profiles small.
const KEEP = ["npCommunicationId", "npServiceName", "trophyTitleName", "trophyTitleIconUrl", "trophyTitlePlatform", "progress", "definedTrophies", "earnedTrophies", "lastUpdatedDateTime"];
const slim = (t) => Object.fromEntries(KEEP.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));

export async function GET(req) {
  const accountId = new URL(req.url).searchParams.get("accountId") || "";
  if (!ACCOUNT_ID.test(accountId)) return json({ error: "Bad accountId" }, 400);
  try {
    const page = (offset) => psnGet(`${TROPHY_BASE}/v1/users/${accountId}/trophyTitles?limit=800&offset=${offset}`, langOf(req));
    const first = await page(0);
    if (!first.ok) return privateOr(first, "Player");
    const head = await first.json();
    const total = Math.min(head.totalItemCount || 0, 8000);
    const rest = [];
    for (let offset = 800; offset < total; offset += 800) rest.push(page(offset));
    const pages = await Promise.all(rest);
    const titles = [...head.trophyTitles];
    for (const res of pages) { if (!res.ok) return privateOr(res, "Player"); titles.push(...(await res.json()).trophyTitles); }
    return json({ fetchedAt: new Date().toISOString(), titles: titles.map(slim) }, 200, 300);
  } catch (e) { return json({ error: e.message }, 502); }
}
