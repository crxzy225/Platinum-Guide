// GET /api/titles?accountId=... -> { titles: [...] } (every game with trophies)
import { TROPHY_BASE, ACCOUNT_ID, psnGet, json, privateOr, langOf } from "../lib/psn.js";

export async function GET(req) {
  const accountId = new URL(req.url).searchParams.get("accountId") || "";
  if (!ACCOUNT_ID.test(accountId)) return json({ error: "Bad accountId" }, 400);
  try {
    const titles = [];
    for (let offset = 0; offset < 5000; offset += 200) {
      const res = await psnGet(`${TROPHY_BASE}/v1/users/${accountId}/trophyTitles?limit=200&offset=${offset}`, langOf(req));
      if (!res.ok) return privateOr(res, "Player");
      const page = await res.json();
      titles.push(...page.trophyTitles);
      if (titles.length >= page.totalItemCount || !page.trophyTitles.length) break;
    }
    return json({ fetchedAt: new Date().toISOString(), titles }, 200, 300);
  } catch (e) { return json({ error: e.message }, 502); }
}
