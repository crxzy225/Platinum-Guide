// Handles "Add player: <name>" issues (see .github/workflows/site.yml).
//
//   node scripts/player-request.mjs add     -> validates the name, adds it to players.json
//   node scripts/player-request.mjs finish  -> after the fetch, writes the reply comment
//
// The issue title is untrusted, so it only arrives through the ISSUE_TITLE
// environment variable and is checked against a strict pattern.

import { readFile, writeFile, appendFile } from "node:fs/promises";

const MAX_PLAYERS = 300;
const mode = process.argv[2];
const title = process.env.ISSUE_TITLE || "";
const raw = title.replace(/^\s*add player\s*:\s*/i, "").trim();
const valid = /^[A-Za-z0-9_-]{3,16}$/.test(raw);
const name = valid ? raw : "";

const readJson = async (p, d) => { try { return JSON.parse(await readFile(p, "utf8")); } catch { return d; } };
const out = (k, v) => appendFile(process.env.GITHUB_OUTPUT || "/dev/null", `${k}<<EOF_X\n${v}\nEOF_X\n`);

if (mode === "add") {
  if (!valid) {
    await out("ok", "false");
    await out("reply", "That doesn't look like a PSN username (3–16 letters, numbers, `-` or `_`). Please open a new request with the exact Online ID.");
  } else {
    const cfg = await readJson("players.json", { players: [] });
    const players = (cfg.players || []).filter((p) => p !== "YourPSNName");
    if (!players.some((p) => p.toLowerCase() === name.toLowerCase())) {
      if (players.length >= MAX_PLAYERS) {
        await out("ok", "false");
        await out("reply", "This site is tracking the maximum number of players right now, so it can't add more.");
        process.exit(0);
      }
      players.push(name);
    }
    await writeFile("players.json", JSON.stringify({ players }, null, 2) + "\n");
    await out("ok", "true");
    await out("name", name);
  }
} else if (mode === "finish") {
  const index = await readJson("data/index.json", { players: [] });
  const found = index.players.find((p) => p.onlineId.toLowerCase() === name.toLowerCase());
  if (found) {
    await out("reply", `Added **${found.onlineId}** with ${found.games} games. The site updates in about a minute; search the name again there. Trophies refresh every 6 hours.`);
  } else {
    // Couldn't load them (private or no such user): take them back off the list.
    const cfg = await readJson("players.json", { players: [] });
    await writeFile("players.json", JSON.stringify({ players: cfg.players.filter((p) => p.toLowerCase() !== name.toLowerCase()) }, null, 2) + "\n");
    await out("reply", `Couldn't load **${name}**. Either there's no PSN user with that name, or their trophies are private. To make them public on PS5: Settings → Users and Accounts → Privacy → Gaming → Trophies → Anyone. Then open a new request.`);
  }
}
