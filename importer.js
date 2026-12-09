// Turns pasted text into a trophy list.
//
// Built for text copied from a game's trophy page on a site such as
// PSNProfiles (select all → copy on a phone), but it is forgiving: any text
// where each trophy has a name, an optional description and a "12.3%" rarity
// works. One trophy per line also works: "Trophy name - 12.3%".
// Pasting the JSON this app saves (data/players/.../games/*.json) works too.

const TYPES = ["platinum", "gold", "silver", "bronze"];
const RATE = /(\d{1,3}(?:[.,]\d+)?)\s*%/;
const DATE = /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/i;
const NOISE = /^(common|uncommon|rare|very rare|ultra rare|missable|online|hidden|secret|earned|unearned|locked|unlocked|achieved|\d+(?:\s*\/\s*\d+)?|[\d:]+\s*(?:am|pm)?|(?:bronze|silver|gold|platinum)(?:\s+trophy)?)$/i;

export function parseTrophyText(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const data = JSON.parse(trimmed);
    const list = Array.isArray(data) ? data : data.trophies;
    if (!Array.isArray(list)) throw new Error("That JSON has no trophies list.");
    return list.map((t, i) => ({ trophyId: t.trophyId ?? i, trophyType: t.trophyType || "bronze", trophyName: t.trophyName || `Trophy ${i + 1}`, trophyDetail: t.trophyDetail || "", trophyEarnedRate: String(t.trophyEarnedRate ?? "0"), earned: !!t.earned }));
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const trophies = [];
  let block = [];
  for (const line of lines) {
    const m = line.match(RATE);
    if (!m) { block.push(line); continue; }
    const before = line.slice(0, m.index).replace(/[\s\-–—|:•·]+$/, "").trim();
    if (before && !NOISE.test(before)) block.push(before);
    const t = toTrophy(block, parseFloat(m[1].replace(",", ".")), trophies.length);
    if (t) trophies.push(t);
    block = [];
  }
  if (!trophies.length) throw new Error("Couldn't find any trophies. Each trophy needs a rarity like 12.3%.");
  return trophies;
}

function toTrophy(block, rate, id) {
  const earned = block.some((l) => DATE.test(l) || /^(earned|unlocked|achieved)\b.{0,25}$/i.test(l));
  const typeLine = block.map((l) => l.toLowerCase().replace(/\s+trophy$/, "")).find((l) => TYPES.includes(l));
  let type = typeLine || "bronze";
  const text = block.filter((l) => !NOISE.test(l) && !DATE.test(l) && l.length > 1);
  // Keep the last name/description pair in the block: earlier lines are usually page chrome.
  const useful = text.slice(-2);
  if (!useful.length) return null;
  const [name, detail = ""] = useful.length === 2 ? useful : [useful[0], ""];
  if (/\b(all|every)\b.*\btroph(y|ies)\b/i.test(detail) && rate < 30) type = "platinum";
  return { trophyId: id, trophyType: type, trophyName: name, trophyDetail: detail, trophyEarnedRate: String(rate), earned };
}
