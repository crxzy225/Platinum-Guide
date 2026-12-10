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
