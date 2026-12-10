// How "easy" a trophy is. Kept separate so it is easy to change and test.
//
// Default: the share of players who earned it (PSN's trophyEarnedRate).
// If the player rates a trophy themselves (1 = trivial ... 5 = brutal),
// that rating is blended in at 40%, so personal judgement can move a trophy
// up or down without throwing away the community signal.

export const TIERS = [
  { id: "easy", label: "Quick wins", min: 50, cls: "r-easy", hint: "Most players get these" },
  { id: "mid", label: "Steady progress", min: 20, cls: "r-mid", hint: "Some effort or a bit of play time" },
  { id: "hard", label: "Challenging", min: 5, cls: "r-hard", hint: "Skill, grind or a missable" },
  { id: "ultra", label: "Ultra rare", min: 0, cls: "r-ultra", hint: "The real platinum wall" },
];

export function earnedRate(trophy) {
  const r = parseFloat(trophy.trophyEarnedRate);
  return Number.isFinite(r) ? r : 0;
}

export function tierFor(rate) {
  return TIERS.find((t) => rate >= t.min) || TIERS[TIERS.length - 1];
}

/** Score from 0 (hardest) to 100 (easiest). */
export function easeScore(trophy, personalDifficulty) {
  const rate = earnedRate(trophy);
  if (!personalDifficulty) return rate;
  const personal = (5 - personalDifficulty) * 25; // 1 -> 100, 5 -> 0
  return rate * 0.6 + personal * 0.4;
}

const TYPE_ORDER = { bronze: 0, silver: 1, gold: 2, platinum: 3 };

export function sortTrophies(trophies, mode, notes = {}) {
  const list = [...trophies];
  const ease = (t) => easeScore(t, notes[t.trophyId]?.difficulty);
  const byId = (a, b) => a.trophyId - b.trophyId;
  switch (mode) {
    case "easiest": return list.sort((a, b) => ease(b) - ease(a) || byId(a, b));
    case "hardest": return list.sort((a, b) => ease(a) - ease(b) || byId(a, b));
    case "recent": {
      const when = (t) => (t.earned && t.earnedDateTime ? Date.parse(t.earnedDateTime) : 0);
      return list.sort((a, b) => when(b) - when(a) || ease(b) - ease(a));
    }
    case "nearly":
      return list.sort((a, b) => (progressOf(b)?.pct ?? -1) - (progressOf(a)?.pct ?? -1) || ease(b) - ease(a));
    case "value": return list.sort((a, b) => valueScore(b, notes[b.trophyId]?.difficulty) - valueScore(a, notes[a.trophyId]?.difficulty) || byId(a, b));
    case "type": return list.sort((a, b) => TYPE_ORDER[a.trophyType] - TYPE_ORDER[b.trophyType] || ease(b) - ease(a));
    default: return list.sort(byId);
  }
}

// PSN-style trophy points.
export const POINTS = { bronze: 15, silver: 30, gold: 90, platinum: 300 };

/** Rough difficulty label for a game, from how many players got the platinum. */
export function outlookLabel(platRate) {
  if (platRate >= 30) return { label: "Easy platinum", cls: "r-easy" };
  if (platRate >= 10) return { label: "Moderate", cls: "r-mid" };
  if (platRate >= 3) return { label: "Hard", cls: "r-hard" };
  return { label: "Very hard", cls: "r-ultra" };
}

/** Progress towards an unearned trophy (PS5 games only), or null. */
export function progressOf(t) {
  const target = Number(t.trophyProgressTargetValue);
  if (t.earned || !target) return null;
  const cur = Math.min(Number(t.progress) || 0, target);
  const pct = Number.isFinite(Number(t.progressRate)) ? Math.round(Number(t.progressRate)) : Math.round((cur / target) * 100);
  return { cur, target, pct: Math.max(0, Math.min(100, pct)) };
}

// Bands for progress bars and the "Nearly done" sort.
export const PROGRESS_BANDS = [
  { id: "p75", min: 75, label: "Almost there", hint: "75% or more done", cls: "pb-75" },
  { id: "p50", min: 50, label: "Over halfway", hint: "50–74% done", cls: "pb-50" },
  { id: "p25", min: 25, label: "Making progress", hint: "25–49% done", cls: "pb-25" },
  { id: "p0", min: 0, label: "Just started", hint: "under 25% done", cls: "pb-0" },
];
export const bandFor = (pct) => PROGRESS_BANDS.find((b) => pct >= b.min);

// ---------------------------------------------------------------------------
// Trophy tags, guessed from the trophy's name and description.
// ---------------------------------------------------------------------------
export const TAGS = [
  { id: "online", label: "Online", re: /\bonline\b|multiplayer|\bpvp\b|\branked\b|\bco-?op\b|\blobby\b|leaderboard|\bclan\b|\bversus\b|other players/i },
  { id: "collectible", label: "Collectible", re: /\bcollect(ible|ibles)?\b|\bfind (all|every)\b|\b(all|every) (the )?\d* ?\w* ?(collectibles|records|notes|relics|chests|secrets|documents|lanterns|feathers|shards|outfits|photos|cards)\b|\bfill (the )?(whole )?(journal|codex|compendium|bestiary)/i },
  { id: "difficulty", label: "Difficulty", re: /\b(hard|hardest|nightmare|veteran|expert|insane|legendary|grounded|survivor|crushing|master) (mode|difficulty)\b|\bon (hard|nightmare|veteran|expert|legendary|grounded|crushing)\b|without (dying|fainting|taking (any )?damage|being (hit|seen|detected))|\bno damage\b|\bdeathless\b|\bs-?rank\b|\bpermadeath\b|\bunder \d+ (minutes|seconds)/i },
  { id: "grind", label: "Grind", re: /\b\d{3,}\b|\b\d{1,3},\d{3}\b|\b(reach|hit) (level|rank) \d+|\bmax(imum|ed)? (out|level|rank|friendship)\b|\bfully upgrade|\b(all|every) (upgrades|skills|weapons|outfits|deliveries)\b|\bplay for \d+ hours|\b5 stars on (every|\d+)/i },
  { id: "story", label: "Story", re: /\b(complete|finish|beat) (the )?(story|game|prologue|campaign|episode|chapter \d+|act \w+)\b|\bchapter \d+\b|\bending\b|\bcredits\b/i },
];
export const tagsFor = (t) => TAGS.filter((g) => g.re.test(`${t.trophyName || ""}. ${t.trophyDetail || ""}`)).map((g) => g.id);
export const tagLabel = (id) => TAGS.find((g) => g.id === id)?.label || id;

/** "Best value": trophy points weighted by how easy it is. Cheap golds float up. */
export const valueScore = (t, difficulty) => (POINTS[t.trophyType] || 0) * Math.max(easeScore(t, difficulty), 0.5);

/**
 * Pace from the dates a player earned trophies in one game, or null if too little to go on.
 * Rarer trophies count as more work: each trophy weighs 1 + ln(100 / rarity), so a 50% trophy
 * weighs about 1.7 and a 2% trophy about 4.9. Earned work per day predicts the remaining work.
 */
export const effort = (t) => 1 + Math.log(100 / Math.max(earnedRate(t), 0.5));
export function paceFor(trophies, now = Date.now()) {
  const base = trophies.filter((t) => t.trophyType !== "platinum" && (t.trophyGroupId || "default") === "default");
  const done = base.filter((t) => t.earned && Number.isFinite(Date.parse(t.earnedDateTime)));
  const todo = base.filter((t) => !t.earned);
  if (done.length < 3 || !todo.length) return null;
  const dates = done.map((t) => Date.parse(t.earnedDateTime)).sort((a, b) => a - b);
  const first = dates[0], last = dates[dates.length - 1];
  const days = Math.max(1, (last - first) / 864e5);
  const perDay = done.reduce((n, t) => n + effort(t), 0) / days;
  const daysLeft = Math.max(1, todo.reduce((n, t) => n + effort(t), 0) / perDay);
  const paused = (now - last) / 864e5 > 45;
  // Still playing: carry on from the last trophy. Paused: count from today.
  const eta = (paused ? now : now) + daysLeft * 864e5;
  return { left: todo.length, last, paused, daysLeft: Math.round(daysLeft), eta };
}

/** Trophy points needed per PSN level (the system used since 2020). */
export const pointsPerLevel = (level) => (level < 100 ? 60 : level < 200 ? 90 : 450 * Math.floor(level / 100 - 1));

/** Same game, different platform version ("stack"). */
export const stackKey = (name = "") => name.toLowerCase().replace(/[™®©]/g, "").replace(/\((ps4|ps5|ps3|ps vita|playstation ?\d)\)|\b(ps4|ps5)( (&|and) (ps4|ps5))?\s*$/g, "").replace(/\btrophies\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
