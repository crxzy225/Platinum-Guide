# Platinum Planner

A small web app for chasing platinums without getting overwhelmed. Pick a player, pick a game, and see the trophies you still need, grouped from easiest to hardest, with one-click guide searches for each.

## What it does

- Lists every game on a public PSN profile with its trophy progress, refreshed every 6 hours.
- For each game, sorts the trophies you still need from easiest to hardest and puts them in four groups: **Quick wins** (50%+ of players have it), **Steady progress** (20–50%), **Challenging** (5–20%) and **Ultra rare** (under 5%).
- Shows "Next up": your 5 easiest trophies still to earn.
- Lets you rate trophies yourself (1 Trivial to 5 Brutal). Your rating counts for 40% of the ease score, so a trophy that is rare but easy for you moves up.
- Has a pin "Focus list", a "Missable" tag, filters by trophy type, search, and a way to hide earned trophies.
- Hides the details of hidden trophies until you choose to show them.
- Links each trophy to guide searches on YouTube, PowerPyx, PSNProfiles and PlayStationTrophies, and links the game's roadmap and missable-trophy guides.
- **Add a game by pasting**: copy a game's trophy page from a site such as PSNProfiles (works on a phone), paste it in, and tick trophies off as you earn them. No account or server needed (`importer.js`).
- Has a demo mode with made-up games, so it works before anything is connected.

Pins, ratings and tags are saved in the browser (localStorage).

## How it works

```
GitHub Action (every 6 h)  ──►  Sony PSN trophy API
        │ saves JSON to data/
        ▼
GitHub Pages site  ──►  your browser reads data/*.json
```

There is no server. A scheduled GitHub Action (`.github/workflows/site.yml`) runs `scripts/fetch-trophies.mjs`. That script signs in to PSN, reads the public trophies of every username in `players.json`, saves them under `data/`, and republishes the site. The app only reads those files.

Sony has no official trophy API for outside apps, so the script uses the same unofficial endpoints as the open-source [psn-api](https://github.com/achievements-app/psn-api) library. Those always need a signed-in account. That's the **PSN_NPSSO** repo secret. GitHub keeps it encrypted, and it is never put in the site or the data.

**Trade-offs**
- **Data is up to 6 hours old.** For an update right away, use Actions → "Update trophies and publish site" → Run workflow.
- **Anyone can add a player**: searching an unknown username offers a "Request on GitHub" button. It opens a pre-filled issue, and the Action adds the player, fetches their trophies and replies in about 2 minutes (needs a free GitHub account). Players are stored in `players.json`, and their trophies must be public (PS5: Settings → Users and Accounts → Privacy → Gaming → Trophies → Anyone).
- **The NPSSO expires after about 2 months.** When the Action fails with "PSN sign-in failed", get a new one and update the secret.
- **A spare PSN account is safest** for the secret. Sony doesn't officially support this method. Many trophy sites use it and bans seem rare.
- Free GitHub Pages needs a public repo. The saved data is only what's already public on PSN.

## Live search for anyone (Vercel)

Hosted on Vercel, the site searches **any** public PSN username live. Visitors don't sign in or request anything. The small functions in `api/` ask Sony at the moment of the search, using the `PSN_NPSSO` environment variable, and the token never reaches the browser.

1. Go to [vercel.com](https://vercel.com) → **Continue with GitHub** → **Add New… → Project** → import this repo (Framework: Other, no build command).
2. Under **Environment Variables**, add `PSN_NPSSO` with the spare account's npsso value.
3. Click **Deploy**. Search any username, or share a link like `https://<your-site>.vercel.app/?player=SomeName`.

The app checks `api/ping`. On Vercel it uses live search, and on GitHub Pages it falls back to the saved-data and request flow.

## Run it locally

```bash
npx http-server . -p 8080    # open http://localhost:8080 (shows demo data until data/ exists)
PSN_NPSSO=... node scripts/fetch-trophies.mjs   # optional: fetch real data locally
```

## Set it up (about 5 minutes)

1. **Repo:** put this folder in a public GitHub repo on the `main` branch.
2. **Players:** edit `players.json` and replace `YourPSNName` with your PSN username (add more if you like).
3. **Secret:** sign in at playstation.com, then open https://ca.account.sony.com/api/v1/ssocookie and copy the `npsso` value. In the repo, go to **Settings → Secrets and variables → Actions → New repository secret**, name it `PSN_NPSSO`, and paste the value.
4. **Pages:** go to **Settings → Pages → Source: GitHub Actions**.
5. **Go:** go to **Actions → Update trophies and publish site → Run workflow**. When it's green, your site is at `https://<you>.github.io/<repo>/`.

## Files

| File | Purpose |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The app (no build step) |
| `ranking.js` | How "easiest" is worked out. Change it here. |
| `demo-data.js` | Made-up sample games |
| `importer.js` | Turns pasted trophy-page text into a trophy list |
| `players.json` | PSN usernames to track |
| `scripts/player-request.mjs` | Handles "Add player: name" issues |
| `scripts/fetch-trophies.mjs` | Fetches trophy data from PSN (Node 20+, no packages) |
| `api/*.js`, `lib/psn.js` | Live search functions (Vercel) |
| `.github/workflows/site.yml` | Runs the fetch every 6 hours and publishes to Pages |
| `data/` | Saved trophy data (written by the Action) |

## Ideas for later

- Pull per-trophy difficulty or time from a guide site, if one offers a feed or permission.
- Sync pins and ratings across devices.
- Split DLC trophy groups from the base game.
