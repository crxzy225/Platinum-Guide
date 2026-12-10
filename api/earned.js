// GET /api/earned?accountId=...&games=NPWR00001_00:5,NPWR00002_00:4
// -> { games: { NPWR00001_00: [{ id, type, rate, date }] } }
// What a player earned in up to 40 games: type, rarity and date only (no names).
// Used for the platinum cabinet and the year in review. ":4" marks a PS4-or-older list.
import { TROPHY_BASE, ACCOUNT_ID, NP_ID, psnGet, json } from "../lib/psn.js";

const MAX = 40, AT_ONCE = 8;

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const accountId = q.get("accountId") || "";
  const games = (q.get("games") || "").split(",").filter(Boolean).slice(0, MAX).map((g) => g.split(":"));
  if (!ACCOUNT_ID.test(accountId) || !games.length || games.some(([id]) => !NP_ID.test(id))) return json({ error: "Bad request" }, 400);
  const out = {};
  try {
    for (let i = 0; i < games.length; i += AT_ONCE) {
      await Promise.all(games.slice(i, i + AT_ONCE).map(async ([id, gen]) => {
        const svc = gen === "4" ? "?npServiceName=trophy" : "";
        const r = await psnGet(`${TROPHY_BASE}/v1/users/${accountId}/npCommunicationIds/${id}/trophyGroups/all/trophies${svc}`);
        if (!r.ok) return;
        out[id] = (await r.json()).trophies.filter((t) => t.earned).map((t) => ({
          id: t.trophyId, type: t.trophyType, rate: t.trophyEarnedRate ?? null, date: t.earnedDateTime || null,
        }));
      }));
    }
    return json({ games: out }, 200, 1800);
  } catch (e) { return json({ error: e.message }, 502); }
}
