// GET /api/rarest?accountId=... -> { trophies: [{ name, detail, type, rate, icon, game, earnedAt }] }
// The rarest trophies a player has earned across their 12 most recently played games.
import { TROPHY_BASE, ACCOUNT_ID, psnGet, json, privateOr, langOf } from "../lib/psn.js";

const GAMES = 12, SHOW = 8;

export async function GET(req) {
  const accountId = new URL(req.url).searchParams.get("accountId") || "";
  if (!ACCOUNT_ID.test(accountId)) return json({ error: "Bad accountId" }, 400);
  const lang = langOf(req);
  try {
    const tRes = await psnGet(`${TROPHY_BASE}/v1/users/${accountId}/trophyTitles?limit=${GAMES}&offset=0`, lang);
    if (!tRes.ok) return privateOr(tRes, "Player");
    const titles = (await tRes.json()).trophyTitles.filter((t) => Object.values(t.earnedTrophies || {}).some((n) => n > 0));
    const svc = (t) => (t.npServiceName === "trophy" ? "?npServiceName=trophy" : "");

    // What the player earned in each game, with how rare each trophy is.
    const earnedLists = await Promise.all(titles.map(async (t) => {
      const r = await psnGet(`${TROPHY_BASE}/v1/users/${accountId}/npCommunicationIds/${t.npCommunicationId}/trophyGroups/all/trophies${svc(t)}`, lang);
      if (!r.ok) return [];
      return (await r.json()).trophies.filter((x) => x.earned).map((x) => ({ ...x, title: t }));
    }));
    const top = earnedLists.flat()
      .filter((x) => x.trophyEarnedRate != null)
      .sort((a, b) => parseFloat(a.trophyEarnedRate) - parseFloat(b.trophyEarnedRate))
      .slice(0, SHOW);

    // Names and icons come from each game's trophy list.
    const games = [...new Map(top.map((x) => [x.title.npCommunicationId, x.title])).values()];
    const defs = new Map(await Promise.all(games.map(async (t) => {
      const r = await psnGet(`${TROPHY_BASE}/v1/npCommunicationIds/${t.npCommunicationId}/trophyGroups/all/trophies${svc(t)}`, lang);
      const list = r.ok ? (await r.json()).trophies : [];
      return [t.npCommunicationId, new Map(list.map((d) => [d.trophyId, d]))];
    })));

    const trophies = top.map((x) => {
      const d = defs.get(x.title.npCommunicationId)?.get(x.trophyId) || {};
      return {
        name: d.trophyName || "Trophy", detail: d.trophyDetail || "", type: d.trophyType || x.trophyType,
        rate: x.trophyEarnedRate, icon: d.trophyIconUrl || "", earnedAt: x.earnedDateTime || null,
        game: x.title.trophyTitleName, gameId: x.title.npCommunicationId,
      };
    });
    return json({ trophies }, 200, 3600);
  } catch (e) { return json({ error: e.message }, 502); }
}
