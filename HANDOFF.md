# Film Room / StatGenius — handoff

Everything a fresh chat needs to pick this up. Written 2026-12-17.

## What it is

A Detroit Lions stat tracker and question-answering app, built as a Christmas gift
(deadline **Dec 24, 2026**). Two tabs: **Live** (live/last game tracker) and **Ask**
(a chatbot that answers football stat questions). It is an installable iPhone PWA.

- **Repo:** `trouttime/StatGenius` (GitHub, public)
- **Live app:** https://trouttime.github.io/StatGenius/
- **Owner:** Hayden. Timezone America/Boise (UTC-07:00).

## Hard rules from the original spec

These still hold unless Hayden says otherwise:

- **$0 to run.** No paid APIs, no server, no keys in the client. EXCEPTION (Hayden approved, Dec 21): an optional free Cloudflare Worker (`worker/ask.js`) rewords questions with a hosted model — see "Smart reading" below. The app works without it.
- Static **vanilla JS ES modules, no build step**, plain CSS, GitHub Pages.
- Installable iPhone PWA, works offline.
- No official team logos.
- No betting or fantasy features: the app declines parlays, picks, "should I bet" and fantasy. EXCEPTION (Hayden approved, Dec 17): win-chance questions show ESPN's posted betting line, moneyline-implied chances and ESPN FPI for the next game, read live from ESPN's game page (js/ask/odds.js). Information only, never advice.
- **Every number must come from code operating on real data.** Nothing invented, nothing from a model.
- Keep files under ~400 lines; don't rewrite whole files for small changes; update `PROGRESS.md`.

Hayden has explicitly approved going beyond the original spec to make Ask smarter.
The one thing added beyond spec is an **optional on-device** language model (local inference,
free, no key, off by default) — see below.

## Getting set up in a new session

```bash
# 1. Clone (use the add_repo tool first if the repo isn't attached)
git clone https://github.com/trouttime/StatGenius.git
cd StatGenius

# 2. Build the data (NOT in the repo — it's gitignored, ~730 MB, takes 10-15 min)
pip install pandas pyarrow --break-system-packages
python tools/build_data.py --out /path/to/nfl/data --cache /path/to/nfl/cache

# 3. Tests (no data needed)
node tests/node.js        # 148 plays/stats + 134 questions + 25 made-up stats + 20 model rewrites

# 4. Ask the engine real questions (needs the built data)
echo '["gibbs yards this season"]' > /tmp/q.json
DATA=/path/to/nfl node tools/dev/try.mjs /tmp/q.json

# 5. Browser tests (need the data symlinked into the project root)
ln -sfn /path/to/nfl/data data
python tools/dev/ui_ui.py     # Live tab, mocked ESPN
python tools/dev/ui_ask.py    # Ask tab
python tools/dev/ui_sw.py     # service worker + offline
python tools/dev/ui_smart.py  # the on-device-model row
rm -f data                    # ALWAYS remove it again; never commit the symlink
```

`python3 -I` for scripts that read downloaded data.

## Deployment

GitHub Actions workflow `.github/workflows/data.yml` ("Build stats and publish"):
rebuilds the data, packages the site, deploys to Pages. Triggers: **push to main**,
**daily cron `17 12 * * *`**, and manual dispatch. A build takes about 4 minutes.
Pages source is set to "GitHub Actions" (already configured).

**Reading build failures.** GitHub's log UI needs a sign-in and the API is blocked from
the sandbox, so the workflow force-pushes the last 200 log lines to an orphan branch:

```bash
git fetch --depth=1 origin build-log && git show FETCH_HEAD:build.log
```

**After any push, tell Hayden to fully close and reopen the app twice** — once to download
the update, once to switch to it (service worker cache).

### Deployment gotchas (both have bitten us)

1. `.gitignore` must be `/data/` and `/site/` with **leading slashes**. A bare `data/`
   also ignores `js/data/*.js` and the build fails with `FileNotFoundError: js/data/schools.js`.
2. When syncing from a working copy into the clone, **do not clobber `.github/` or `.gitignore`**.
   This happened once; caught and fixed before it broke a build. Diff them before committing.
3. Data size: site is **783 MB**; the GitHub Pages limit is 1 GB. `fit_space` drops conferences
   past 950 MB in the order ACC, Big 12, SEC. **Big Ten and Notre Dame must always stay.**

## Sandbox limits to expect

- **GitHub API is blocked** through the proxy (`gh` fails, 403). Use git over HTTPS and the
  `build-log` branch trick. Hayden has to do GitHub UI clicks himself.
- **Claude in Chrome is not available**; only the built-in browser pane works, and it is not
  signed in to GitHub. It can read public pages and the live site.
- **ESPN and the live site are not reachable from the shell** — only from the browser tool.
- **No WebGPU and no access to the model host**, so the on-device model itself cannot be
  tested here. Only its plumbing and accept/reject layer are tested.

## How Ask works (no AI in the main path)

`question → parser → query object → engine → answer`

- `js/ask/parser.js` — question text to a query object
- `js/ask/entities.js` — finds players and teams, with typo tolerance
- `js/ask/filters.js` — phrases that narrow plays/games ("in the red zone", "in December")
- `js/ask/lexicon.js` — team words, nicknames, **STOPWORDS**
- `js/ask/facts/*` — records, schedules, player logs, leaderboards, injuries
- `js/ask/team/*` — whole-team stats, ranks, head-to-head
- `js/ask/smart.js` — streaks, margins, "N+ yard games", starters, glossary, team overview
- `js/ask/custom/*` — made-up stats ("touchdowns per touch")
- `js/engine/query.js` — play-level filtering and metrics

### Filters are set-capable (the big recent change)

Any filter value may be a **single value or an array**, and arrays mean "any of these".
This is what lets conditions stack arbitrarily:

```js
{ opponent: ['GB','CHI','MIN'], month: [12,1,2], home: true }
```

"Lions record in the winter against the Packers, Bears and Vikings"
→ *The Lions are 22-15 vs the Packers, Bears and Vikings in December, January and February
since 2010*, plus a per-opponent breakdown table.
(Verified independently against the raw game list: 22-15, 37 games, 903 PF, 796 PA.)

Set values are handled in exactly two places — `applyFilters` in `js/engine/query.js` and
`teamGames` in `js/ask/facts/games.js` — and worded by `setLabel` in `js/ask/describe.js`.

### STOPWORDS matter more than they look

The fuzzy name matcher turns ordinary words into player names. Real bugs this caused:
"winter" → Danny Pinter, "guy" → Lawrence Guy, "tackler" → Tyrique Tucker, "late" → Carnell Tate,
"biggest" → Biggers, "victory" → Victor.
**Any new filter vocabulary must be added to `STOPWORDS` in `js/ask/lexicon.js`.**

## The optional on-device model

`js/ask/llm.js` + `js/ask/smartmode.js`. **Off by default**, opt-in from a link at the bottom
of the Ask tab. WebLLM loaded from a CDN; Llama-3.2-1B (~880 MB, falls back to SmolLM2-360M);
weights come from the HuggingFace CDN so the repo stays under the Pages limit.

Design rules, which should not be relaxed:

1. **It never produces numbers.** It only rewords an odd question into wording the rule parser
   already handles. The rewrite is shown to the user ("Read as …"). Stats always come from data.
2. **It only runs when the rules come up empty** (`stumped()` in `js/ask/engine.js`), so the app
   stays instant otherwise. Hayden specifically values the speed.
3. **It cannot invent people.** `checkRewrite` rejects multi-line/long/odd output and any
   capitalised name that isn't in the question unless it's a current player on the followed team.
   20 tests in `tests/llm-suite.js`. It caught two real holes during development — keep them.

**Not verified:** the model's actual output quality on a phone, and whether iOS Safari will give
it 880 MB. If it fails to load, everything falls back to the rules automatically.

## Smart reading (remote model, added Dec 21)

Why: the rule parser gives slang a confident, empty reading. Probed Dec 21: "whos been balling out for us lately" and
"cooking out there lately" come back at confidence 0.9-1 as a team-wide lookup with no stat. **Parser `confidence` can't be trusted.**
So the remote model is consulted by *specificity* (`remote.specificity`), not confidence.

Flow (`ask()` in `js/ask/engine.js`): rules parse -> if stumped, nothing specific was found, or the question is 7+ words ->
`js/ask/remote.js` POSTs the question, the 18 nearest known-good phrasings (`js/ask/retrieve.js`, BM25 over `js/ask/examples.txt`,
built by `tools/dev/make_examples.mjs` from `tests/golden.json`), the last 3 questions and the followed team to `CONFIG.ASK_URL`.
The Worker returns ONE rewritten line; the rule parser reads it. The rewrite is accepted only if it passes `checkRewrite`,
`explained()` (names only people/teams the question pointed to, or the followed team; refuses a rewrite that names someone the
app can't resolve) and is *more specific* than the rules' own reading. Then "Read as ..." is shown. Any failure = the rules' answer.
After a failed call the remote is skipped for 60 s.

Worker (`worker/ask.js`, `worker/wrangler.toml`): Workers AI Llama 3.3 70B by default (free allowance). Setting a secret
`ANTHROPIC_API_KEY` switches it to Claude Haiku (paid). Only accepts POSTs from trouttime.github.io (and localhost:8000), 30/min/IP.

**Deploying it needs Hayden's Cloudflare account** (cannot be done from the sandbox): dash.cloudflare.com -> Workers & Pages ->
Create -> Worker -> paste `worker/ask.js` -> Settings -> Bindings -> add **Workers AI** named `AI` -> Deploy. Copy the
`https://statgenius-ask.<name>.workers.dev` address into `ASK_URL` in `js/config.js`, push, close and reopen the app twice.

Not verified: any real model output (the model host is unreachable from the sandbox). Tests (`tests/remote-suite.js`) cover
retrieval, the request, the acceptance rules, the fallback and the engine wiring using a fake model.
Also fixed: the deploy workflow never copied `fonts/` into the site, so the Anton heading font 404'd on Pages.

## Analyst layer (Dec 21)
- `js/ask/analyst/`: `impact.js` (player value, injury impact), `teams.js` (pure team metrics and rankings), `more.js` (tool handlers), `tools.js` (`TOOLS`, `runTool`, cached season base), `route.js` (rules that pick a tool without the model).
- Engine order: injury rule route, then `analystRoute` (strengths, compare, trend, best/worst unit, most valuable), then the model path, which may return `tools` (validated in `remote.js`; descriptions must stay under 300 characters for the Worker).
- A new tool = add its description to `MORE_TOOLS`, a branch in `runMore`, tests in `tests/analyst-suite.js`, and optionally a rule in `route.js`. Redeploy the Worker only if the prompt changes (tool list comes from the app).
- Numbers are models with stated assumptions (replacement levels, linemen by snaps); every answer carries a method note.

## Data pipeline

- Source: nflverse releases + `sportsdataverse` ESPN college play-by-play.
- `tools/build_data.py` is the entry point; `build_team.py`, `build_defense.py`,
  `build_extra.py`, `build_cfb.py` do the pieces.
- Defender **quarter splits** come from `build_defense.py` (keys like `sk_q2`; half 2 = quarters 3-4;
  OT = quarter 5). Verified against weekly totals: 2024 all categories exact; 2025 one solo tackle
  off out of 9,129.
- **Advanced stats** (2018 on) come from Pro Football Reference via nflverse: yards after contact,
  broken tackles, times pressured, missed tackles, coverage.
- College: sacks count as rushing (that's how college box scores do it); direction data only from 2025.

## Known gaps / next ideas

- "Lions mascot" returns the team overview instead of "I don't know".
- "Lions chances against the Vikings this season" can still match a player (Irvin Charles)
  when only one team is named.
- "Does Goff throw more in the first half or second half" returns a rating split, not attempts.
- Leaders by quarter for defenders aren't exposed.
- "Starting quarterback" uses most attempts this season, not last game's actual starter.
- The on-device model's real-world quality is untested — first run is on Hayden's phone.

## Conventions

- Answers must be honest: say "I can't do that" or "I didn't understand" rather than
  guessing or returning a plausible-looking wrong number.
- Every stat answer is checkable; when adding one, verify it against an independent source
  (ESPN box score, or a separate pandas script over the raw data).
- Add test cases to `tests/questions.json` for every new intent.

### Advanced stats (Dec 21)
See PROGRESS.md. Rules for them live in `route.js` (before the live rules); matchup/power-rank/havoc/wopr phrasing bypasses the player-subject guard.

## Stat builder: conditions, measures, breakdowns (Dec 21)
- Conditions live in `js/ask/analyst/conditions.js` (`FILTERS` plus `FILTER_WORDS` for plain words). To add one: add a `[label, test]` to `FILTERS`, a regex to `FILTER_WORDS`, a test in `tests/analyst-suite.js`, and the key to the `custom_stat` text in `tools.js` (keep its tail under 900 chars: the Worker only shows the model that much).
- Families: downs/quarters, score (leading, trailing, upby_N, downby_N, within_N, leadbig), field (redzone, backed, inside_N, fieldgoal), distance (short/long, togo_N), formation (shotgun, nohuddle), direction/gap/depth, previous play (after*), drive (firstdrive, drivestart), game (home/away, wins/losses, afterbye, shortrest), weather/surface, calendar, opponent (vsgood/vsbad, opp_* divisions and conferences).
- Measures: `BUILD_METRICS` in `builder.js` (team) and `VALS` in `pbuilder.js` (player). Breakdowns: `BYG` in `builder.js` (by quarter/down/half/month/distance).
- Not in the data: blitzes, play action, coverage, formations, penalties. Say so plainly (see `MISSING` in `smart.js`).
- Also: drives.js (drive_stat) and gamesplit.js (game_split). The Worker shows the model at most 32 tools; there are now 31.

## Analyst building blocks added Dec 22 (read before extending)
- counts.js (count_stat), ratio.js (ratio_stat, game_points), tier.js (question complexity), gametable.js (one row per team per game), gameq.js (game_q: counts/averages/records/opponent strength), playerlog.js + playerq.js (player_q: per-player game log questions, shares, consistency, explosive leader), compose.js (compose: run/pass splits, quarters, halves, pace, offense-vs-defense, league points, top-N).
- The model sees only the first 32 tools; everything else (count_stat, game_rank, share_stat, game_margin, league_record, player_game, drive_long, game_points, game_q, player_q, compose) is a hidden tool dispatched by name from route.js.
- Guards: parsers skip questions with weather/time-slot/other-team/player words so older paths keep them. Verify with an old-vs-new route diff over tests/golden-questions.txt after adding any parser.
