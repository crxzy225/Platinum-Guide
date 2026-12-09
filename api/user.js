// GET /api/user?name=OnlineID -> { onlineId, accountId, avatarUrl, trophySummary }
import { PROFILE_BASE, ONLINE_ID, psnGet, json, privateOr } from "../lib/psn.js";

export async function GET(req) {
  const name = new URL(req.url).searchParams.get("name")?.trim() || "";
  if (!ONLINE_ID.test(name)) return json({ error: "That doesn't look like a PSN username." }, 400);
  try {
    const fields = "onlineId,accountId,avatarUrls,trophySummary(@default,level,progress,earnedTrophies)";
    const res = await psnGet(`${PROFILE_BASE}/${encodeURIComponent(name)}/profile2?fields=${encodeURIComponent(fields)}`);
    if (!res.ok) return res.status === 404 ? json({ error: `No PSN user called "${name}".` }, 404) : privateOr(res, "Player");
    const { profile } = await res.json();
    const avatar = (profile.avatarUrls || []).find((a) => a.size === "l") || profile.avatarUrls?.[0];
    return json({ onlineId: profile.onlineId, accountId: String(profile.accountId), avatarUrl: avatar?.avatarUrl || "", trophySummary: profile.trophySummary || null }, 200, 3600);
  } catch (e) { return json({ error: e.message }, 502); }
}
