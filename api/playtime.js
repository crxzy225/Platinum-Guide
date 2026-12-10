// GET /api/playtime?accountId=... -> { titles: [{ name, platform, minutes, plays, first, last, image }] }
// Hours played per game (PS4 and PS5). Players can hide this in their PSN privacy settings.
import { ACCOUNT_ID, psnGet, json } from "../lib/psn.js";

const BASE = "https://m.np.playstation.com/api/gamelist/v2/users";
const PAGE = 200, MAX_PAGES = 5;

const minutesOf = (d = "") => {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?$/.exec(d);
  return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60) : 0;
};

export async function GET(req) {
  const accountId = new URL(req.url).searchParams.get("accountId") || "";
  if (!ACCOUNT_ID.test(accountId)) return json({ error: "Bad accountId" }, 400);
  try {
    const out = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await psnGet(`${BASE}/${accountId}/titles?categories=ps4_game,ps5_native_game&limit=${PAGE}&offset=${page * PAGE}`);
      if (r.status === 403 || r.status === 404) return json({ error: "This player keeps their game history private, so playtime isn't available.", private: true }, 403, 600);
      if (!r.ok) return json({ error: `PSN said ${r.status}` }, 502);
      const data = await r.json();
      for (const t of data.titles || []) out.push({
        name: t.name || t.localizedName || "", platform: t.category === "ps5_native_game" ? "PS5" : "PS4",
        minutes: minutesOf(t.playDuration), plays: t.playCount || 0,
        first: t.firstPlayedDateTime || null, last: t.lastPlayedDateTime || null, image: t.imageUrl || "",
      });
      if (!data.nextOffset || (data.titles || []).length < PAGE) break;
    }
    return json({ titles: out }, 200, 1800);
  } catch (e) { return json({ error: e.message }, 502); }
}
