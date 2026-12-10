# Platinum Planner

Look up any PlayStation player and work towards platinums without getting overwhelmed: every trophy sorted from easiest to hardest, with guides, PS5 progress, points, missable warnings and a printable checklist.

Live site: https://platinumtrophyguide.vercel.app

## Features

- **Search any public PSN username.** Searches are never saved; the player lives only in the link (`?player=Name#GAME_ID`).
- **Player page:** profile card, rarest trophies from recent games, and games sortable by recent, closest to platinum, progress or A–Z, with platform, has-platinum and hide-finished filters.
- **Game page:** platinum outlook, next 5 easiest trophies (plus "Pick one"), missable alert, and trophies grouped into quick wins, steady, challenging and ultra rare. Other views: nearly done (PS5 progress bands), recently earned and game order. There's also a DLC split, compare with a friend, a focus list, your own difficulty rating, notes, spoiler control and a printable checklist.
- Light and dark mode follow the device. Installable as an app (manifest + service worker). Sample games at `?demo=1`.

Notes, pins and ratings are stored only in the browser (localStorage).

## How it works

```
Browser ──► Vercel: static site + api/*.js ──► Sony PSN trophy API
```

Sony has no official trophy API for outside apps. `lib/psn.js` uses the same unofficial endpoints as [psn-api](https://github.com/achievements-app/psn-api), signed in with the `PSN_NPSSO` environment variable: the token of a spare PSN account. The token never reaches the browser. Answers are cached at Vercel's edge for 5 minutes (1 hour for profiles and rarest trophies).

| Endpoint | Returns |
| --- | --- |
| `api/user?name=` | accountId, avatar, level, trophy counts |
| `api/titles?accountId=` | every game with trophies |
| `api/trophies?accountId=&game=&svc=` | a game's trophies merged with what the player earned, plus DLC groups |
| `api/rarest?accountId=` | rarest earned trophies across the 12 most recent games |
| `api/earned?accountId=&games=ID:5,ID:4` | earned trophies (type, rarity, date) for up to 40 games; used by the platinum cabinet and year wrapped |
| `api/playtime?accountId=` | hours played per PS4/PS5 game (PSN game history; fails if the player hides it) |

Trophy endpoints accept `&lang=fr-FR` etc. for trophy names in another language.
| `api/ping` | lets the page know live search is available |

**Upkeep:** the NPSSO expires after about 2 months. Get a fresh one from https://ca.account.sony.com/api/v1/ssocookie while signed in to the spare account, then update `PSN_NPSSO` in Vercel → Settings → Environment Variables and redeploy.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app (no build step) |
| `ranking.js` | How "easiest", progress bands and points work |
| `demo-data.js` | Sample games |
| `api/`, `lib/psn.js` | Vercel functions |
| `manifest.webmanifest`, `sw.js`, `icons/` | Install as an app |
| `.github/workflows/site.yml` | Static GitHub Pages copy (links to the live site) |
