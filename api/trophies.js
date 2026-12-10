// GET /api/trophies?accountId=...&game=NPWR..._00&svc=trophy|trophy2
// -> { trophies: [...] }: the game's trophy list merged with what the player earned
import { TROPHY_BASE, ACCOUNT_ID, NP_ID, psnGet, json, privateOr, langOf } from "../lib/psn.js";

const KEEP = ["trophyId", "trophyType", "trophyName", "trophyDetail", "trophyIconUrl", "trophyHidden", "trophyGroupId", "earned", "earnedDateTime", "trophyEarnedRate", "trophyRare", "progress", "progressRate", "progressedDateTime", "trophyProgressTargetValue"];
const pick = (o) => Object.fromEntries(KEEP.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const accountId = q.get("accountId") || "", game = q.get("game") || "";
  if (!ACCOUNT_ID.test(accountId) || !NP_ID.test(game)) return json({ error: "Bad request" }, 400);
  const svc = q.get("svc") === "trophy" ? "?npServiceName=trophy" : "";
  try {
    const [defs, mine, groupsRes] = await Promise.all([
      psnGet(`${TROPHY_BASE}/v1/npCommunicationIds/${game}/trophyGroups/all/trophies${svc}`, langOf(req)),
      psnGet(`${TROPHY_BASE}/v1/users/${accountId}/npCommunicationIds/${game}/trophyGroups/all/trophies${svc}`, langOf(req)),
      psnGet(`${TROPHY_BASE}/v1/npCommunicationIds/${game}/trophyGroups${svc}`, langOf(req)),
    ]);
    if (!defs.ok) return privateOr(defs, "Game");
    if (!mine.ok) return privateOr(mine, "Player");
    const earned = new Map((await mine.json()).trophies.map((t) => [t.trophyId, t]));
    const trophies = (await defs.json()).trophies.map((d) => pick({ ...d, ...earned.get(d.trophyId) }));
    // Base game is group "default"; DLC packs are "001", "002", ...
    const groups = groupsRes.ok
      ? ((await groupsRes.json()).trophyGroups || []).map((g) => ({ id: g.trophyGroupId, name: g.trophyGroupName }))
      : [];
    return json({ trophies, groups }, 200, 300);
  } catch (e) { return json({ error: e.message }, 502); }
}
