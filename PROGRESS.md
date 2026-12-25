# Progress

## Phase 1 (2026-12-17): done
Live tab: team picker (32 NFL + 68 college), 10 s refresh with pause/backoff/pull-to-refresh, run direction
map, target share, drive chart, leaders, win probability, no-game screen, sample mode, service worker.

## Phase 2 (2026-12-17): built
Done: `tools/build_data.py` (nflverse 2010–2026), GitHub Actions build and Pages deploy, loader, expected-points table,
query engine, Ask tab (parser, follow-ups, interpretation chips, did-you-mean, receipts, miss log with export in
settings), bio answers, college and no-stats fallback to the current game, offline caching.

Tests: `npm test` or `tests/run.html`. 148 play/stat checks, 103 question checks and 25 made-up-stat checks pass.
Verified against the raw nflverse files, outside the app: Goff passer rating 101.3 indoors / 92.2 outdoors
(2010–2026), Gibbs 5.3 yards per carry outside / 5.7 inside.
The question checks were written alongside the parser, so they show nothing regressed, not how well it handles new
phrasing. Use the exported miss log to add real ones.

## More stats (2026-12-17)
Records, scores, standings, schedule, weeks, holidays, stadiums, points, fumbles, penalties, kicking, punting,
returns, takeaways, snaps, defender game logs, league ranks and leaders, contracts, injuries, college history.
New: `tools/build_extra.py`, `tools/build_cfb.py`, `js/ask/facts/`. The build now runs daily.
Checked against the raw files: Lions 10-3, 90 penalties, Bates 22/25, Fox 47.1, Goff 3,573 yards, Gibbs 114 points.
Indiana vs Purdue 2026 carries, yards and pass attempts match ESPN's box score apart from the sack convention.

## All Power 4 + Notre Dame, and made-up stats (2026-12-17)
- College: 68 schools (`js/data/schools.js`), 2021 on, with defense, kicking, punting, penalties and conference standings.
  Indiana vs Purdue 2026 defense, field goals and punts were spot-checked against ESPN's box score; IU penalties
  match, Purdue shows 6 against ESPN's 7. Most other schools were not checked against a box score.
- Made-up stats (`js/ask/custom/`): ratios, sums, differences, shares of team, rates, per-game, pace, by season/game,
  head to head, leaderboards, and saved definitions ("define grind score as ..."). Pattern matching, not AI: it only
  builds from the quantities listed in `catalog.js`, with + - × and one division, plus number weights
  ("6 times touchdowns plus 0.1 times yards"). × applies before + and -. No brackets. Saved names stay on that phone.
- Checked against raw files: Gibbs 1,879 scrimmage yards, 315 touches, 260 of 357 carries, 24 first downs on
  63 red zone carries; Hoover 25 TD passes.

## Changes from the spec
- Data is built and deployed by the Action, not committed (about 715 MB, too big to commit. GitHub Pages allows 1 GB. Past 950 MB the build drops college history by itself: ACC, then Big 12, then SEC. The Big Ten and Notre Dame always stay (`fit_space` in `tools/build_data.py`)).
- Data is cached by the service worker (versioned URLs), not IndexedDB.

## Not yet verified
- Any real live game, in either tab. Live paths were tested with faked and replayed responses only.
- iPhone: Add to Home Screen, pull-to-refresh, dictation. Tested only in desktop Chromium at phone size.
- The GitHub workflow itself. Its steps were rehearsed here from a clean copy, but not run on GitHub.
- Live tests: Indiana at BYU, Fri Dec 18, 6:00 PM Mountain; Lions at Vikings, Sun Dec 20, 6:20 PM Mountain.

## Limits
- College: Power 4 and Notre Dame only, 2021 on. Run/pass direction is recorded from 2025 (about half of 2025),
  gaps never. No college injuries, salaries or snap counts. Sacks are not counted as college carries (NFL convention),
  so official college rushing totals differ. Upcoming college games are only on the Live tab.
- Made-up stat leaderboards cover a season, not a single game. Across all of college, situation filters (3rd down,
  red zone) need a conference or team.
- Injuries are NFL only, read live from ESPN. Contracts come from OverTheCap via nflverse and can lag.
- Totals from weekly files don't include a game in progress.
- Standings ties use division record then point difference, not the full NFL tiebreakers.
- Fantasy and betting questions are declined (spec).
- Live plays have no air yards, so no aDOT; live EPA is estimated and labelled so.
- Defenders: totals and game logs, no down/distance splits.
- Weather is missing for most 2026 outdoor games (answers say how many games were left out).
- NFL play data starts in 2010.

## Next
- Phase 3: "Track this live" pins (optional family sharing).
- No-game screen could now show season stats from the built data.

## ESPN notes
- Work from the browser: summary, team roster, team schedule, athlete bio (hometown). `site.api.../teams` does not.
- College schedule needs `season=` and `seasontype=`.
- Reviewed plays keep both rulings in `text`: NFL final ruling follows "play was REVERSED"; college old ruling is in "(Original Play: ...)".
- ESPN can repeat a dead-ball penalty as its own entry (counted once for yards).
- Athlete `displayDOB` can be day/month/year; ages come from nflverse birth dates.

## Session: team stats and full retest (Dec 17)
- Team layer: js/ask/team/{metrics,detect,answer}.js answers team questions (quarter/half points, 3rd/4th down, red zone, points per drive, time of possession, turnover margin, takeaways, sacks, penalties, pass rate, explosive plays, EPA, success rate, yards per play/carry, rushing/passing/total yards, first downs, points). Offense, defense, rankings, comparisons, records, stat sheets, game-level filters.
- NFL-only: points per drive, time of possession, quarter points, two-point rate, punting average. College has no source for these.
- tools/build_team.py computes NFL team-game numbers from play-by-play; official yardage comes from nflverse team stats (laterals).
- Verified: 2,496 team values (32 teams, 2024-2026) match an independent pandas calculation; NFL matches ESPN box scores on 3rd/4th down, yards, rushing, penalties, turnovers, possession, red zone (8/8 team-games). First downs differ by 1 in 3/8 and one drive count by 1 (ESPN counts a few extra).
- College fixes (errors that predated this session): turnovers now come from the source's int_turnover/pos_fumble_lost columns; yardage from yds_rushed/yds_receiving/yds_sacked; college sacks count as rushing (NCAA rule, matches ESPN); penalty yards recorded (yds_penalty). Verified against 8 ESPN college box scores: yards, rushing, turnovers, penalties, 4th downs all match; first downs and 3rd downs are off by 1 in 2 of 8 games.
- Tests: 148/148 plays and stats, 116/116 questions, 25/25 made-up stats; UI, offline and probe runs clean.
- Not verified: a real live game, a real iPhone, GitHub workflow on GitHub.

## Smarter Ask (Dec 17)
- New js/ask/smart.js: streaks, margins, N+ yard games, starters, plain-English glossary (EPA, success rate, passer rating…), team overview.
- "Last week" scope; Yes/No answers; defender quarter/half splits (tools/build_defense.py); PFR advanced stats 2018+ (contact, broken tackles, pressure, coverage); records when scoring first / leading at halftime / winning the turnover battle / gaining N yards; head-to-head instead of predictions; honest "I didn’t understand" and "I can’t do that (no data)" replies.
- Project is now 102 files (spec said under 100; user approved going beyond the spec). Data 727 MB (limit 950 MB).

## Composable questions + optional on-device model (Dec 17, later)
- Every filter now accepts a set of values, so conditions stack: `opponent: ['GB','CHI','MIN']`, `month: [12,1,2]`.
  "Lions record in the winter against the Packers, Bears and Vikings" → 22-15, with a per-opponent breakdown table.
  Checked against the raw game list with pandas: 22-15, 37 games, 903 PF, 796 PA.
- Parser reads lists ("the Packers, Bears and Vikings"), divisions ("against the NFC North"),
  month lists ("in December and January") and season parts (winter, late in the season, early season).
- Position leaders without "who": "Lions leading receiver", "top rusher". "Main QB" routes to the starter answer.
- Stopwords grew: filter vocabulary (winter, late, months, quarters) and vague nouns (guy, tackler) were being
  typo-matched to players — "winter" was matching Danny Pinter, "guy" Lawrence Guy, "tackler" Tyrique Tucker.
- Optional on-device language model (js/ask/llm.js, js/ask/smartmode.js), off by default, opt-in from the Ask tab.
  WebLLM from a CDN, Llama-3.2-1B (≈880 MB, falls back to SmolLM2-360M), weights from the HuggingFace CDN so the
  repo stays well under the 1 GB Pages limit. It NEVER produces numbers: it only rewords an unusual question into
  wording the rule parser already handles, the reword is shown to the user, and the stats still come from the data.
  It only runs when the rules come up empty or could only give the generic team line.
  Guard rails in checkRewrite (tests/llm-suite.js, 20 cases): single line, short, no invented names — any capitalised
  name not in the question must be a current player on the followed team, so it can't swap in another team's star.
- NOT verified: the model's own output quality. This sandbox has no WebGPU and no access to the model host, so only
  the plumbing and the accept/reject layer are tested. First real run will be on the phone.

## Quieter smart wording, refresh feedback, last play + field (Dec 17, evening)
- Smart wording no longer loads or downloads anything on launch. If the phone opted in before, the saved copy is
  woken only when a question stumps the rules (`wake()` in llm.js, cache-only via WebLLM `hasModelInCache`).
  If iOS cleared the saved copy, the row quietly goes back to "off"; it never re-downloads unasked.
  Opting in now also asks the browser for persistent storage so iOS is less likely to clear it.
- Refresh button: spins while working, turns green "Updated" for 2 s, red "Couldn't refresh" on failure.
  Only taps and pull-to-refresh show it (not the quiet 10-second polling). Hook: `makePoller(task, { busy })`.
  Refresh no longer blanks the screen unless you were looking at an older game.
- Live tab: new "Last play" card (js/live/lastplay.js, pure model in playmodel.js, tests/playmodel-suite.js).
  ESPN-style field (away end zone left, home right), the player who moved the ball labelled, first-down (yellow)
  and line-of-scrimmage (blue) lines for the next snap, and the play in a box. A new play slides the player across
  the field once; redraws of the same play show the end; a Replay button runs it again. Runs, scrambles, sacks,
  catches animate; punts/kickoffs arc the ball; incompletions and interceptions show the QB and throw line.
  Positions are computed from ESPN's own yard lines, not guessed, and checked in tests.
- Data stays at ~783 MB (limit 950 MB). No conferences dropped; fit_space still drops ACC, Big 12, SEC in that order if needed.
- tools/dev/ui_play.py is the browser test for this; ui_*.py honour CHROME=/path/to/chrome.
- Not verified: a real live game (needs a Lions game on), a real iPhone, the on-device model on a phone.

## Round 2 (Dec 17, later)
- Refresh keeps you on the game you're viewing. A "Today" chip appears (only when viewing an older game) to go back.
- Smart wording: turning it off and on again now says "already saved, uses no data" instead of "downloading" (llm.isSaved(), set after the first successful download).
- Win-probability questions ("Lions win probability against the Vikings") now answer from ESPN's game page: sportsbook spread/moneyline/over-under,
  no-vig market chance (computed in code from the moneylines), and ESPN FPI. Live games use ESPN's live win probability. tests/odds-suite.js (12 cases).
  Real data checked 2026-12-17 for DET @ MIN: DraftKings MIN -4.5, ML +179/-215, O/U 44.5; ESPN's FPI predictor showed 49.7/49.9, which disagrees with the market (the answer says so).
- Finding for the big-download idea: from a github.io page, raw.githubusercontent.com and huggingface.co allow browser downloads (CORS ok);
  GitHub Release assets do NOT (blocked). Files in the repo are capped at 100 MB each.

## Round 3 (Dec 17)
- Tracked stats: Ask answers get "Add to live game page"; Live shows a Tracked stats card (js/live/tracked.js, trackprompt.js, ask/instance.js). Team metrics use live twins (convRate, rzTdRate, sacks).
- Smarter Ask, as families rather than one-offs:
  - Record conditions: after a win/loss, won/lost by N+ (filters afterWin/afterLoss/marginWin/marginLoss, game-level and play-level via withHistory).
  - Shares: "pass rate on 1st down", "what percent of Goff's throws go deep", "how often Gibbs runs left" (js/ask/share.js, metric 'share').
  - Leaders without "who": "most targets on the team".
- Round 3b (same day), all general families:
  - Last meeting / series history / last N vs an opponent (lastN narrows by opponent first).
  - Comeback (biggest deficit overcome in a win, comeback.js), sack rate (rates.js), record when a player hits a mark (recordwhen.js), "how many games over N yards".
  - Weekday filter (Thursdays), 1st/2nd and N, "how much do they run", average win/loss margin, defense "give up per play".
  - Honest declines: double teams, screens/RPOs, starting field position. CPOE removed from the missing list (it is in the data).
  - STOPWORDS: punt/kick words and weekday names no longer match player names; no cross-league guess after a decline.
  - "Try next" chips under answers (followups.js); tools/dev/ui_chips.py.

## All-time history (Dec 17)
- `seed/alltime_leaders.json`: career leader lists (Wikipedia, through week 14 of 2026). Copied to `data/history/leaders.json` by `tools/build_history.py`. Refresh the seed by hand later (or add a parser).
- `data/history/games.json`: every game 1920-2009 (NFLelo for 1920-1998, nfldata 1999-2009), franchise codes are today's. `js/ask/history.js` joins it with `meta/games` when a team question says all time / ever / history / career.
- `js/ask/alltime.js`: leaders and "where does X rank all time". Answers always say what the list covers.
- Not done: player season stats before 2010 (nflverse has them from 1999), so team all-time stat leaders still start at 2010.
- Made-up stats pass (Dec 17): "A's stat minus B's stat" for two players (`spec.diff`, answer adds the gap), team count stats honor "per game" (sacks, penalties, turnovers), "EPA/success per dropback/pass play" read as pass-play filter and the answer says "on passes".
- Season history (Dec 17): `seed/annual_leaders.json` (Wikipedia annual leader lists, NFL 1932+, AAFC, AFL) -> `data/history/annual.json`; `js/ask/seasonrec.js` answers "who led the league in X in YEAR", "how many times did X lead", "last time anyone had N X in a season", "single-season record", "last Lion to lead". Only leaders are stored, so "has anyone reached N" is exact but "how many players" is not. `tools/build_history_players.py` writes `data/history/seasons.json` (every player's 1999-2009 season totals) used to extend career totals back to 1999. Still missing: every player's season line before 1999 (needs a Pro Football Reference-style source).
- Ask round (Dec 17 eve): passer-to-receiver pairs (`js/ask/pair.js`), player red-zone TD rate (no crash), "record when X scores a touchdown", "how many games has X thrown N touchdowns", and on-pace answers now compare against the target ("falls 106 short of 2,000").
- Season context (Dec 17): `js/ask/seasonctx.js` answers "first to X since…", "how rare", "compare to the league leader / Lions record" by putting a season total next to every league leader since 1932 and the franchise's seasons (leaders before 1999, everyone after). Pre-1999 non-leader seasons are not available.
- Ask round 3 (Dec 17 eve): `best.js` ("best QB/receiver/pass rusher in the NFL" lays out who leads on the numbers, passer rating computed), team points by quarter / best quarter, 1st/2nd-half points phrasing, go-for-it rate on 4th down (exact once data is rebuilt: `d4p`/`d4k` added to build_team.py; until then it uses punts + field goals and says "about"), `franchise.js` (team career leaders from 1999).
- Team 'minus opponents' differences (3rd down rate etc.), honest decline for league YAC leaders (Dec 17).
- Generality pass (Dec 17): checked new answers on other teams/players; own-team share no longer becomes an opponent filter, 'rushing yards per attempt' counts carries, record-when 'runs for/throws a touchdown' uses the right counter, compare-with-no-stat uses the player's position.
- Made-up stats: 'per 100 attempts' style scaling (spec.perN).
- League leaderboards no longer default to the followed team: 'who has the most rushing yards per game', 'best catch rate', 'top 5 RBs in yards per carry' (Dec 17).
- Every player back to 1999 (Dec 17): `js/ask/histstats.js` answers career/past-season/retired-player questions from 1999-2009 season lines + game logs (regular season); retired players are findable by name via history/players.json; pre-1999 stars are findable from the career leader lists. Fixed the 1999-2009 build: it used the regpost file, which silently dropped everyone who played in the playoffs; now uses stats_player_reg_*. Fixed a stray 'null' next to Add to live game page. Years before 2010 now parse ("in 2007").

## Faster live plays (Dec 17)
- Measured on a live game: ESPN's play-by-play list (`sports.core.api.espn.com/.../plays`) shows each new play about 21 s before the game summary the app used to poll. It needs a cache-busting `&_=` or it lags 7-9 s behind itself. `cdn.espn.com` was far staler.
- `js/data/livemerge.js` slots plays only the list has into the summary's drives (so the rest of the app is unchanged) and updates score/clock. After the first full fetch, only the last page or two (8 plays each, about 5 KB a play) are polled.
- Live polling is now every 2 s (`REFRESH_FAST_MS`), full summary re-read every 8 s (`SUMMARY_MS`). If the play list fails 3 times, it falls back to the old 10 s whole-summary refresh.
- Honest limit: ESPN's own pipeline still lags the broadcast; this removes our extra lag, not theirs. Substitutions/roster-type events are slow on every feed.
- Tests: `tests/livemerge-suite.js` (12 cases).

## Ask: game leaders and fresh live data (Dec 17)
- "Leader rushers in the 49ers LA game right now", "rushing leaders today", "who has the most receiving yards today", "leading passer in the game" all become one leader question (`gameLeaderRewrite` in entities.js). Before, "leader rushers" was read as a team total and "leading" as "while leading". Passer leaders added (`leaders(..., 'passer')`). "Best/top ... right now" without game words still means the league.
- Ask's own live fetch (`livegame.js`) now tops up ESPN's slow summary with the play list and caches for 4 s, so answers match the Live tab.
- Still to do: "who has the most X in the game" for both teams at once (it answers for the team named or followed), tackles/sacks leaders for a live game.

## Breakdowns and broken English (Dec 17)
- "49ers rushes left middle right", "runs by quarter / down / half / direction / gap", "passes by length": one column per value (`parseBreakdown` in filters.js, handled in answer.js). With no time words it means this season, or this game if that team is playing now.
- `js/ask/repair.js`: filler ("pls gimme", "can u tell me"), chat-speak (yds, tds, rn, tonite) and typos (recievers, pasing, intercptions) fixed before parsing. Deliberately conservative: only words close to a football vocabulary, never plurals/endings, never names.
- Live score: "what's the Lions score / who's winning the 49ers game" reads the live game (`live.scores`, period, clock). "In/of the game" sets game scope. "Who is leading the NFL in rushing", "top 5 rushers in the nfl" go to the league leaderboard.
- Known weak spots from the 30-question sweep: "who is better X or Y" shows only yards per carry; "most interceptions this season" with no team defaults to the followed team.

## Game situation questions and robustness harness (Dec 17, evening)
- `js/ask/gamebook.js` (intent `game`): last play, who scored last (or a named team's last TD), scoring summary, timeouts left (live), this/last drive with its plays, drive chart, box score for both teams, first downs, 3rd/4th down X of Y, sacks, touchdowns today, biggest plays / longest run / longest catch, time of possession (from the clock between plays, labelled "about"), three-and-outs, average drive start, live tackle leaders. Uses the live feed when that team is playing, otherwise both teams' plays from the team's last game.
- "Who is Goff throwing to the most (today)": target table with shares (`pair.js` topTargets). QB-to-receiver pairs now respect "today".
- Breakdowns: run vs pass split / play calling, "which side are they running to".
- Research takeaway (text-to-SQL robustness literature): rule and neural parsers both fail most on small rewordings, synonyms and typos, not on hard questions. Fixes: a synonym/repair layer before parsing, and perturbation testing. `tools/dev/perturb.mjs` rewords every test question 8 ways (filler, chat-speak, typos, caps, punctuation) and checks the reading is unchanged: 99.9% of 1,784.

## StatGenius redesign, Board, favorites, "after" conditions (Dec 17, night)
- Renamed to StatGenius (title, manifest, header). Bold dark theme in `css/theme.css` (loaded after app.css): gradient accent, glass cards, floating compact nav with a sliding pill, press-scale on every button, screen slide-in, answer pop-in, score bump on change, live-dot blink.
- Big moments (`js/live/fx.js`): touchdown, pick six, interception, fumble, field goal good/no good, safety, sack, turnover on downs, 20+ yard play flash full-screen in the scoring team's colour (confetti on scores, screen shake on turnovers). Only on new plays, never on first load. Respects reduced motion. Tap to dismiss.
- Board tab (`js/live/board.js`): score, field + last play, tracked stats for whatever game Live shows (`onLive` in tracker.js).
- Favorites bar (`js/live/favs.js`): Lions + Hoosiers by default, ＋ to add, hold to remove. Live score, clock, possession dot, down & distance, red-zone outline, from ESPN's scoreboard every 10 s while one is live. Tap opens that game (`openTeam`). ⌂ goes back to today's game (`goHome`).
- Ask on the Live page (`js/ask/mini.js`): no time words → this game. Every stat answer has This game / This season / Career chips.
- Conditions on the previous snap (`js/ask/after.js`, `afterMatch`/`linkPrevious` in query.js): "Gibbs runs to the right after a Goff completed pass or incomplete pass", "after a sack / big play / 10+ yard run / first down / tackle for loss". The snap before must be the same offense on the same drive. "After a loss/win/bye" still means the previous game.

## Brand, opening, analysis, clarifying questions, defenders (Dec 17, late)
- Logo (`icons/logo.svg`, PNGs rendered with rsvg-convert): three rising slanted bars in Lions blue, Indiana crimson, Michigan maize on Michigan navy, silver/cream baseline, white-and-maize "genius" spark. iPhone icon = icon-180.png; maskable-512 for Android.
- `css/bold.css`: Anton display face (OFL, subset woff2 in /fonts, 15 KB), tri-team gradient (`--tri`) on the wordmark, header rule, nav pill, buttons and chips, a slow three-colour aurora behind everything, gradient-edged glass cards, scoreboard sheen, tap ripples.
- Opening (`#splash` in index.html): three team-colour swipes, bars spring up, spark pops with a ring, STAT drops in letter by letter, GENIUS slides in with a flowing gradient, tagline, diagonal wipe out. ~2.7 s, once per launch, tap to skip, instant with reduced motion.
- Favorites default to Lions, Hoosiers, Wolverines, Baylor; saved lists get Michigan and Baylor once.
- Analysis (`js/ask/analyze.js`, intent `analysis`): "why is the offense sucking", "what's wrong with the defense", "how good has the run game been", "why is Goff struggling". Live game (or "today") → that game's snaps against the team's/player's own season. Season → ranked against all 32 teams from the per-game team lines, plus by-down and run-side drill-downs from plays. Honest when the premise is wrong ("by the numbers they aren't struggling…").
- Clarifying questions (`js/ask/clarify.js`): every option is a changed query that runs when tapped. Empty answers with stacked conditions offer "Without X" (each with its own answer preview) or "All seasons". A name that could be several players offers the others with what each would give. `fitYear` picks the player whose career covers the season asked ("Tomlinson in 2006" → LaDainian).
- A surname matching an active NFL player no longer jumps to a college player.
- Nicknames (CMC, Jamo, Hutch, Sauce, Puka, Megatron…); "when the Lions are losing" = trailing; "trailing/leading by N", "one-score game", "inside the 10", "2nd and short/long". "per" only means a breakdown when followed by a dimension ("per quarter"), not "yards per carry".
- Defenders on every play (build: `DEF_SLOTS` → `df` column; decode: `p.defenders`), `js/ask/defsplit.js`: "Hutchinson sacks on 3rd down when the Lions are winning", "Branch tackles in the 4th quarter", "QB hits on 3rd and long" as counts and rates per opponent dropback/snap. Needs the data rebuild (push triggers it).

## The reasoning layer (Dec 17, late night)
- `js/ask/brain.js` (methods) + `js/ask/brainanswer.js` (answers), intent `brain`. Built on the two standard "explain the data" methods: key-driver/contribution analysis (which slices explain a gap, split into mix vs rate) and key influencers (which situations make an outcome more/less likely, with two-factor combinations). 17 slicing dimensions incl. the play before, run gap, formation, score, roof, cold, opponent.
- Question kinds: `change` ("why is Gibbs's ypc down", "why is Goff worse lately" — checks the premise first), `influencers` ("what makes Gibbs good", "when is Goff at his best", "why does Goff throw so many INTs", "why are the Lions good on 3rd down"), `insights` ("find me something crazy about St. Brown"), `versus` ("why is Gibbs so much better than Montgomery"), `splitwhy` ("better at home or on the road and why", "does Gibbs do better when winning"), `result` ("why did the Lions lose" — corrects the premise from the real score, ranks the edges, lists the biggest EPA swings), `clutch` (EPA in one-score 4th quarters/OT), `withWithout` (team with vs without a player), `tendencies` (run/pass tells by situation + a predictability score from entropy).
- Small samples are shrunk toward the average before scoring; splits that are true by construction (no 20-yard gains inside the 20) are excluded.
- Analysis also answers "biggest weakness/strength". QB target questions keep their situations ("favorite on 3rd down").

## Visual pass 3: the data football (Dec 17, night)
- `js/fx3d.js`: tiny canvas 3D engine for one shape, a football of glowing data points in the teams' colours with white laces and the threads between near points. `orb()` = idle/think/pulse spinner.
- Icon (`tools/dev/make_icon.mjs` → icons/logo.svg → PNGs): the data football with three orbit rings (Lions blue, IU crimson, Michigan maize) and a genius spark, on Michigan navy with a silver rim. No more bar chart.
- Opening (`js/splash.js` + css/motion.css): warp-speed starfield → points pull into the spinning ball → laces flash with a tri-colour shockwave → ball rushes the camera → white flash → chrome STATGENIUS with an extruded shadow, glitch and light sweep → small ball above the name → wipe out. ~3.7 s, once per launch, tap to skip.
- Depth: cards tilt toward the finger and catch light there, film grain, chrome score digits with extrusion and a slam on change, the field tilted like a broadcast shot.
- Ask: the brain orb at the top spins up while it works with rotating status lines; headlines arrive word by word with numbers lit in the team gradient; table rows slide in; the first number column gets bars (`js/ask/motion.js`).

## Fixing "last game vaki vs pacheco stats" and testing against real players (Dec 17, 22:30)
- Bug: "last game … vs …" was always read as a game result, even with two players named → `twoPlayers` guard in facts/detect.js. Generic "A vs B stats" now gives each player's whole line in the headline. Game-log "no recorded stats" for a skill player falls back to the play-by-play (logs can trail by a week).
- Found by the new generator `tools/dev/fuzz.mjs`: real active players from every team, generated questions in many word orders, time spans and name forms (two-player compares, single players, teams, defenders, reasoning), checked against rules that must always hold (the named player is answered, both players compared, never a game result, a rewording is never empty when the plain wording isn't). It found and fixed: comparisons read as QB→receiver pairs; "since 2024" swapping rookies for veterans with the same surname; "numbers"/"compare"/"why" words not counted as stat talk so surnames were dropped; nickname "Knight" catching Demetrius Knight; C.J./D.J. initials; followed-team bias picking a low-volume Lion over the star asked about; position-inconsistent pairs ("Egbuka vs Fields" = Malachi). Run it after every change: 1200 questions in ~2 minutes.

## Layered questions (Dec 17, 22:45)
- `tools/dev/fuzz2.mjs`: 600 generated layered questions (teams, players, "which team") with 1-4 planted conditions each from 17 kinds (weather, wind, roof, surface, primetime, weekday, kickoff window, venue, division, month, down/distance, field zone, quarter, score/margin, formation/tempo, the play before, run direction). Rule: every planted condition must appear in what the bot read. First run 48.8% → now 99.8%.
- New: kickoff window filter (`kickoff` early/late/night from the game's ET start time); warm weather; "score is tied"; plural "one-score games"; outdoors; "outside" = run to the outside when talking runs; month lists work.
- New `js/ask/teamboard.js` (intent `teamboard`): "which team/offense/defense is best at X + conditions" ranks all 32 from their plays, sample-shrunk, falls back to five seasons when one season is too thin, and places the followed team.
- "How good/well are the X at … + conditions" now goes to the stat path (analysis ignores conditions). The "after …" clause ends at its outcome word (`afterSpan`), so conditions after it are kept. "Well" no longer typo-matches Chris Bell.
- Weather answers that come back empty explain dome games.

## Defenses under conditions (Dec 18, unattended run)
- `tools/dev/fuzz-defense.mjs`: team defenses and individual defenders (real 2026 pass rushers and tacklers) with 1-4 stacked conditions said from the defense's side, in 25 phrasings. Besides "every condition was read", it checks every play the answer counted against each condition from the defense's side (venue, score, down, quarter, zone), which catches wrong numbers, not just misreadings. 60.2% → 99.8% of 600.
- Score words were read from the offense's side for team defenses: "Lions defense when leading" counted snaps where the opponent led. `applyFilters` now reads scoreState/leadBy/trailBy from the defense's side when the role is defense (unit tests in tests/suite.js). Made-up stats on defense get the same fix.
- Defender splits (`defsplit.js`): "at home" counted road snaps (wrong side for venue); rates now count only games he played, for the team he played for then (Hutchinson's road 4th-quarter dropbacks went from 109 charged to 26 real); "rush the passer"/"pass rush" mean passes, not runs; "against the run" works with only game-level conditions; pressure questions lead with sacks and QB hits and say pressures aren't in the play-by-play; no matching snaps → an honest "No opponent runs … in games he played" instead of a row of zeros. The counted plays are now the receipts.
- Team defense answers are told from the offense's side: "Opponents ran 44 times against the Lions … (5.4 a carry, 68% successful for the offense)", "Opponents went 72 of 121 … with 19 sacks and 3 interceptions", "Opponents' success rate against the Chargers … is 46.2%", and "while they led" instead of an ambiguous "when leading".
- Reading: "Lions D", "defensive", "after halftime", "before the half", "in the 4th", "early downs", "with a lead", "lead by 7+" are understood; "when the score is tied" and "one-score games" no longer open the live scoreboard; "close games" with defense words or situations stays a condition instead of the one-score record; the fact path keeps the "after a big play" clause instead of reading it as "big plays only"; an "after …" clause no longer swallows "after halftime".
- Names: defensive words make a surname prefer the active defender, ranked by tackles and sacks ("Watt qb hits" = T.J. Watt, "Tomlinson rush the passer" = Dalvin); "pressures"/"QB hits" count as stat talk so a surname-only defender isn't dropped; "Jordan Battle" keeps his surname (it was stripped as a stadium word); "after a sack" no longer counts as a defensive word for picking the player.
- Still open: surnames that are also football words or teams ("Downs", "Houston"), Byron Murphy vs Byron Murphy II, team defense in a month defaults to every season since 2010.

## Named games and opponents (Dec 18, unattended run)
- `tools/dev/fuzz-games.mjs`: every question is built from a game that really happened (a player's game log or the schedule): opponents, "the last time they played X", last N meetings, "the Packers game", at/hosted/visited, week N (this season or another), the opener, playoffs, playoff rounds, Thanksgiving, Christmas, Monday/Sunday/Thursday night, opponent + season, "when the Cardinals played the Rams, how did McBride do", stacked with 0-2 situations. Besides "every condition was read", it checks every counted play is from that opponent/week/season/round/holiday/weekday and that a "last time" answer counts one game. 64.2% → 99.5% of 600 (before = old code on the final generator).
- "The last time they played X" was ignored whenever the question had a digit ("on 1st down"), and with a player or stat word it gave the game's score instead of his numbers ("Egbuka targets last time against the Steelers"). The last N games are now taken after the game-level conditions (opponent, holiday, round, week...), and those questions read every season, so a meeting years back is found.
- Answers name the game: "in the last meeting (Week 6 of 2026)", "over the last 3 meetings (2023 to 2026)", "in the Super Bowl of the 2023 season". Players' career spans say "in his career" instead of "since 2010".
- New: playoff rounds (`round`: wild card, divisional, conference championship, Super Bowl) in plays and records; "the Packers game" / "the game against Dallas" = the last meeting (it used to read as today's game); "at the Colts", "when he visited Seattle" = road, "when they hosted", "when the Bears came to town" = home; season opener = week 1; Monday/Sunday/Thursday Night Football and MNF/SNF/TNF ("on Monday nights"); a week number keeps the question in this season even with an opponent.
- Subjects: the team after "played/faced/hosted/visited" is the opponent ("when they play San Francisco, how did the Commanders run" was about the 49ers); a player's own team named in the question is no longer an opponent; "Kansas City" made the question college (Kansas); "both", "town", "card" were typo-matched to players (Booth, Towt, Ward); "Knight" now means Bam Knight, not Montgomery's old nickname; "Downs" is Josh Downs unless a down word comes before it.
- Readings that broke: "when leading"/"with a lead"/"most recent" no longer trigger the game-leader rewrite (it turned "Goff passing yards in his last game when leading" into a bio card) or the league-leaders answer ("Nix when leading in week 17 of 2025"); "how many yards ... on third down in the game against X" is no longer a 4th-down conversion box; "when did the Lions last play the Packers" is no longer "last play".
- Wording: team runs say "runs"/"dropbacks", not "plays"; "1 yard"; a rate with no attempts says so ("had no pass attempts ..., so there is no completion percentage (only 1 sack)") instead of "is —".
- Still open: ambiguous surnames like "Carter"; "in the Packers game" means the last meeting even if the asker meant another one; neutral-site Super Bowls are still split home/road by the schedule's nominal home team.

## Thresholds and streaks with conditions (Dec 18, unattended run)
- `tools/dev/fuzz-thresholds.mjs`: real players (QB, RB, WR/TE, defenders) and teams, a mark (100+, at least, over, under, N or fewer, "a touchdown", "without an interception", two marks at once), a mode (how many games, longest streak, current streak, "has he ... in 3 straight games", last time, first time) and 0-3 conditions (home/road, opponent, primetime, month, playoffs, division, grass/turf, dome/outdoors, after a loss, in wins/losses, MNF, a time span, and for players 4th quarter / halves / 3rd down / red zone / leading / trailing). The right answer is worked out in the generator from the raw game logs, scores and plays, so a wrong number fails, not just a misreading. 8.0% → 99.8% of 600 (before = old code on the final generator).
- New `js/ask/threshold.js` (reading) and `js/ask/thresholdanswer.js` (counting). Before, "games with N+" ignored every condition, there were no player or team-points streaks, and "how many games have the Lions scored 30+" or "had 3+ sacks" became a season total. Game conditions pick the games from the logs or schedule; in-game conditions are counted from the plays; points by quarter and defenders by down say plainly they can't be counted.
- Answers name the game and the count: "Jahmyr Gibbs has had 100+ rushing yards in 12 of his 34 home games in his career", "The last time the Lions had a 100-yard rusher was Week 12 of 2026 vs the Bears (2026-11-26): Jahmyr Gibbs, 205 yards", "Yes: Gibbs has had at least one touchdown in 6 games in a row", "No: before Week 5 of 2026 ..., the Lions also scored 40+ points in Week 14 of 2025" for "first time since". Streak answers say that only matching games count; "right now" is only said when the span reaches today.
- New conditions: `result` ("in wins", "in losses", "in games they lost") in plays, records and logs; kickoff window and wind for game logs; "divisional games" is division games again (only "divisional round/playoffs" or "the divisional game" is the playoff round).
- Names: "least" (Yeast), "prime" (Price), "recorded", "straight", "held", "wins" and others no longer match players; "in prime time" is the broadcast window, not Deion Sanders; "had an interception" only leans toward a defensive back, so Lamar Jackson is the quarterback.
- Still open: team points inside games (by quarter); defenders by down or score; "has Goff gone without an interception in his last 5 games" (a yes/no over a span) is read as a plain total; same-surname defenders ("Miller had a sack" can pick Ventrell Miller over Von Miller).
- Style 3 (trends) is still marked in progress: an earlier run claimed it and stopped without pushing. Its unfinished work was set aside unpushed.

## 2026-12-18 — Tough 1,200 round + regression lock
- New `tools/dev/fuzz3.mjs` (7 tough families) and `tools/dev/golden.mjs` (records how every past question is read; `check` fails on any change).
- Why-with-condition reasoning ("why do the Lions run better on 3rd and long", "why does Hill struggle in night games"): compares the condition with all other plays, checks the premise, names what drives the gap.
- Made-up stats over splits (month by month, first vs second half of season); week ranges (since/after/through week N); short forms (dec, qtr, redzone, in cold); one-score per-game stats; college team rows no longer read as players.
- Results: fuzz3 84.1% → 99.9%; all older suites ≥99.5%; golden 0 changed readings.

## 2026-12-18 (b) — Harder 1,200 round (fuzz4)
- New `tools/dev/fuzz4.mjs`: stacked conditions in any order, condition-first wording, negation, defenders, follow-ups, honest limits, two-player comparisons with conditions, college players.
- Negated conditions: "not in primetime", "outside the red zone", "excluding the 4th quarter", "except on 3rd down" (`filters.not`).
- Honest limits: future seasons, combine numbers, snow/rain (not in the data), players asked about before they entered the league, pre-1999 seasons.
- Typo layer no longer "fixes" real surnames (Hunter ≠ punter). Pass-rush stats lean to players who get sacks.
- College players named in full win over an NFL player matching only the surname or only a misfit position (Joe Jackson rushing → the college back).
- "and Trey McBride?" keeps the earlier conditions. "inside the 10 outdoors" is no longer an indoors-vs-outdoors split.
- fuzz4 83.2% → 99.8%; golden set 7,140 → see tests/golden.json, 0 changed readings apart from 2 accepted fixes.

## 2026-12-18 (c) — "Who is the Indiana punter" fix
- Hayden asked for the IU punter and Ask couldn't give him. Three causes, all fixed:
  - "IU" wasn't a school word, so "who is the IU punter" fell back to the followed team (Lions). Added `iu` to Indiana's words in `schools.js`.
  - A bare "Indiana punter" / "Hoosiers punter" / "who punts for Indiana" was read as a team punt ranking ("Indiana has 50 punts, tied for 38th"). `facts/detect.js` now treats "punter"/"kicker" (or "who punts/kicks for") as asking for the person unless a metric word (average, yards, percent, long, rank...) is there.
  - The answer now says who he is: "Billy Gowers is the punter for Indiana, with 50 punts in 2026."
- College punters had no punt yards, so a player's punting average read 0.0. `build_cfb.py` now records `puntyds` and `puntlong` from the source's `yds_punted` (Gowers 2026: 40.7 avg). "In 20" shows a dash for college (no landing spot in the source).
- New cases in `tests/questions.json`; `node tests/node.js` all passing. Data needs the nightly rebuild before the punting average shows in the app.

## Session: smart reading (Dec 21)
- Diagnosis: Ask is ~570 regex tests in an order-dependent ladder; the on-device model is off by default and only runs when the rules are totally stumped; parser confidence is meaningless for slang.
- Built: remote rewriter (`js/ask/remote.js`), retrieval of known-good phrasings (`js/ask/retrieve.js`, `js/ask/examples.txt`), Worker (`worker/ask.js`), engine gate by specificity, `explained()` guard. `ASK_URL` in `js/config.js` is empty until the Worker is deployed.
- Tests: 21 remote-model checks + 3 engine checks added; all suites pass (153 / 318 / 25 / 20 / 21 / 3 / 10 / 12 / 14).
- Fixed: `fonts/` was not copied by the deploy workflow.
- Not verified: real model output; the live Worker; a real phone.

## Session: smart ask rounds 2-3 and the analyst layer (Dec 21)
- Round 2: fan-speak idioms (`idioms.txt`), compound questions (`answer.also`), plain-sentence narration with number validation, clarifying questions, off-topic decline. 104-question real-data set in `tests/fanspeak.json` (about 60 clean before round 2, about 75 after).
- Round 3: name/condition guards, first-letter fuzzy rule, futures decline, "who do you mean?" without context, reset clears history. Not yet re-run on the 104 questions.
- Analyst layer (`js/ask/analyst/`): the model (or plain rules in `route.js`) names a tool, code computes every number from real plays.
  - `impact.js` + `tools.js`: player value (EPA per game, snaps for linemen) and injury impact ranking from the live ESPN injury list.
  - `teams.js` + `more.js`: team ranking on any measure in any situation (third down, red zone, late, close, trailing), team strengths/weaknesses, team compare, trend, player ranking and comparison.
  - Each game sits in both teams' shards: always take plays from the offense's own shard only.
- Worker v3 deployed (tools in the prompt, object replies stringified). Cloudflare is edited by hand through the dashboard (see HANDOFF.md).
- Tests: 'Injury impact' group now 33 checks (hand-computed values, rankings, routing).

## Session: tracked stats (Dec 21, evening)
- `splits.js` / `tracked.js`: stats split by run direction, pass direction/depth, down, formation, quarter, score, against the league or the team's own earlier games. Tools: `tracked_splits`, `standouts`, `why_analysis` (last game, last N games, a named opponent). Rules in `route.js` send "which way are we running", "what stands out", "why did we lose to X", "why can't we stop them on third down" to them.
- Live page: `PRESETS` in `js/live/tracked.js` (run direction, pass direction, stand-outs for offense and defense) can be added with one tap; any Ask answer from these tools has "Add to live game page". They recompute from the plays so far (`ask.analyze` in engine.js runs a tool directly).
- Process lesson: always work on branch `analyst` and push with `git push origin analyst:main`; never commit on `merge-tmp`.
- Tracked tab (`js/tracked/view.js`): 12 cards for the followed team (injury impact, last game drivers, where we run/throw, stand-outs, usage shifts, play-calling habits, strengths/weaknesses, who matters most, defense by down, trend), each an analyst tool. Add a card = add a line to `CARDS` plus a tool. New tools: `usage_shift`, `tendencies` (`shifts.js`).

## Advanced stats (Dec 21, evening)
- New combined stats: `power_rating` (opponent-adjusted EPA rating, minus injury impact, strength of schedule), `proe` (pass rate over expected by down/distance/score/quarter), `havoc`, `matchup` (offense vs a named opponent's defense by run/pass/depth), `qb_index`, `receiver_profile` (target/air-yards share, WOPR, RACR), `rb_profile`. Files: `analyst/advanced.js`, `analyst/players.js`. Seven new Tracked-tab cards. Composite indexes are z-score averages shown on a 50-average scale.
- Also added earlier: situ tools (redzone_report, fourth_down, pressure, turnovers, drives), live why_analysis. Model-facing TOOLS (Worker reads max 8): injury_impact, player_impact, power_rating, matchup, qb_index, receiver_profile, tracked_splits, standouts.

## Stat builder (Dec 21)
- `custom_stat` (analyst/builder.js): any measure (epa, success, explosive, conversion, turnovers, sacks, ypp, pass rate, first-down rate, TD rate, INT rate) under stacked conditions (down, quarter/half, score, field position, distance, shotgun, direction, depth), ranked across 32 teams, with last-3-games and live scope. `parseBuild` reads it from plain words in route.js; the model fills `filters` as a comma list. Live results carry a trackSpec so they can be pinned.
- Builder round 2: `split` (two situations side by side: leading vs trailing), opponent-quality conditions (vsgood/vsbad = top/bottom 10 opposing unit by season EPA), and `custom_player_stat` (analyst/pbuilder.js): one named player or every back/QB/receiver on any measure under stacked conditions. The engine passes `playerName` to the router so a named player's stacked question reaches it.
- `custom_index`: a fan-invented combined stat (2-4 measures with their own conditions, z-score average on a 50-average scale); `parseIndex` reads 'combine X and Y' from words, the model fills `parts` otherwise. Builder also has `by:'game'` (week-by-week trend).
- Builder round 3: game-condition filters (home/away, two-minute, no-huddle, cold/wind/dome, prime time, division, after win/loss), `last N games` / `since week N`, team-vs-team (`other`), player-vs-player, `defender_leaders` (sacks/pressures/TFL/INT/PD/FF/tackles under conditions). Defense-side leading/trailing is flipped (scoreDiff is the offense's view). Too-few-plays answers are real answers (thin()), not empty fallthroughs.
- Conditions moved to analyst/conditions.js (FILTERS + the words for them). Added previous-play (after a sack/explosive play/incompletion/stop/first down/run/pass), opening drive, game result (wins/losses), after a bye, surface, weekday, month, kickoff window, big lead/deficit, field-goal range, backed up, midfield, goal-to-go, run gaps (edge/off tackle/inside), throw depth by air yards. Worker tool text limit is now 1000 chars (needs a Cloudflare redeploy).

## Opponent group conditions (Dec 21)
- Stackable "against the NFC North / AFC East / NFC teams / AFC teams" conditions (`opp_*` keys in `conditions.js`, from DIVISIONS). The opponent is the other side of the ball.
- Live check of previous-play, opening drive, backed up, grass/turf, after-a-loss and defender leaderboards passed on the real site.
- Worker redeployed as version 5c477952 (tool description limit 1000, arg limit 240).
- Exact distance ("3rd and 5"), field lines ("inside the 30"), first play of a drive, short rest and heat conditions (conditions.js).
- Blitz questions now say blitzes aren't in the data and point to sacks/pressures.
- Exact score margins (up/down by 1-8, within 3/4/7/10 points or a field goal), from the asked team's view.
- New custom-stat measures: completion rate, yards per attempt/carry, negative play rate, stuff rate, average depth of target, YAC, pressure rate. custom_stat tool text compacted so the model sees all measures and conditions (tail under 900 chars).
- Player builder now also takes completion rate, yards per attempt/carry, negative-play rate, stuff rate, aDOT and YAC.
- Breakdowns: custom_stat by quarter/down/half/month/distance (team value, plays and league rank per slice).
- Questions with no measure named ("how do we do on third and long when down by a touchdown") default to EPA per play; more phrasings (run/pass defense, pass rush, sacks allowed, left or right, grass or turf, home vs road) and split pairs.
- After-a-turnover drives condition (afterturnover), compare-with-a-team phrasing without a named measure.
- Passer rating (computed from attempts, completions, yards, TDs, INTs) under any conditions in the player builder.
- Drive stats (`drives.js`, tool drive_stat): points per drive, yards per drive, scoring-drive rate, three-and-out rate, turnover rate, plays per drive. Conditions apply to the drive's first play (drives that start after a turnover, when trailing, on the road...). Ranked across the league; defense side = drives allowed/forced.
- Phrasing fixes from a live batch: close in the 4th, early or late in games, passer rating when behind, who is balling on defense, who gets stuffed the most (worst-first), weather note when no cold games exist in the data.
- Phrasing batch 3: points per possession, drives that start..., first or second down, fourth and short, home and away compare, throw short, up by a field goal, deep ball thrower.
- Drive trends (are our drives getting longer/better, three-and-outs lately): drive_stat with by=game.
- Game-level splits (gamesplit.js, tool game_split): record and average margin in games where we win the turnover battle, score first, lead/trail at halftime, run 25+, throw 40+, convert half our third downs, get 4+ sacks, allow 4+ sacks, have 5+ explosive plays.
- Comparing 3-5 players at once (compare.more): one sentence ranked by the stat, plus a table with everyone.
- Phrasing round 4 (Dec 21 night): definitions no longer hijack situation questions; 'under 2 minutes', 'opponents trailing', 'win vs lose', go-for-it rate, count leaderboards (most targets inside the 10), player split (Goff first vs third down), YAC leaderboard, rating without 'passer', player position picks the role.
- Round 5: compare 3+ players in the player builder (others), '8 or more'/'more than 7' margin thresholds (upge_N/downge_N), best back/receiver, small-sample fallback for leaderboards (min 6), second half than the first.
- Two-tier AI: js/ask/tier.js decides small vs big by code (conditions, compare words, names, length). Worker uses granite-4.0-h-micro (about 17x cheaper per input token) for small, 70B for big, falls back to small when the big model's daily allowance is gone, and escalates small->big when small finds nothing.
- Round 6: first and ten (words), over 20 yards = deep, run rate, most yards/TDs leaderboards, throw deeper, passing/rushing offense, after a defensive turnover, TEN no longer read as a team in plain words.
- Round 7: count_stat (how many X under conditions), game_rank (best/worst games), drive start position, which-team league ranks, team vs team on a condition, tied/medium/short-pass/home-vs words. Hidden tools (not in the model's list): count_stat, game_rank.

## Round 8
- share_stat ("what percent of our third downs are third and long"), league-wide count rankings ("which team has the most/fewest explosive plays"), "turn it over" count wording. Cache v71.
- League questions without a metric word (best in the fourth quarter, throws the deepest). Cache v72.
- Fixed game_rank sorting by margin (sorted on wrong field); worst loss/biggest win filter. Cache v73.
- Drive end results: tdrate, fgrate, puntrate. Cache v74.
## Round 9
- count_stat measures points/rushyards/passyards (points = 7 per TD, 3 per FG, no defensive scores); sacked wording; game_margin (hidden tool): games won/lost by one score or N points. Cache v75.
## Round 10
- Filters: togoge_N (7 or more yards to go), oppterr, 'more than a touchdown'. Counts: scores, goforit, fgmade (by distance), plays. league_record (hidden tool), our-defender leaders w/o situation, QB/WR leaderboards on epa, passer rating allowed -> team, pass more/less. Cache v76.
- yacsum (total yards after catch, player compare), pass rusher -> defender leaders, force turnovers = defense. Cache v77.
- drive_long (hidden): drives of N plays/yards, longest drive; leaderboard wording (most red zone targets), any-defender leaders. Cache v78.
- Engine: a guessed player (name not in the question) no longer blocks team questions that say we/our (field goals made by the Lions). Forced-turnover labels. Cache v79.
- (redeploy trigger after a transient Pages artifact failure)
- Fixed made-field-goal check ("No Good" was counted as good) in counts.js and drives.js, which affects drive points and fg counts. Cache v80.
- Team passer rating (allowed/by situation) via aggregated attempts; total points on drives after turnovers. Cache v81.
- player_game (best/worst single game, single-game team leaders), deep-pass share, big-run share, lowest-allowed ordering for defenses. Cache v82.
- player_game matches the first initial too (St. Brown vs C.Brown). Cache v83.
## Round 13
- ratio.js: generic 'A per B' (ratio_stat, now the 32nd visible AI tool): counts over plays/dropbacks/carries/first downs/drives under any conditions; game_points (most points against us / highest scoring game). Cache v84.
- Workflow cleanup only deletes artifacts from this or older runs (a newer run's artifact was getting deleted, failing deploys). Cache v85.

## Round 14 — game table + player log building blocks
- gametable.js: one row per team per game (pf/pa, yards, turnovers, sacks, possession, maxlead/maxdeficit, halftime diff, opponent win rate).
- gameq.js (tool game_q): counts/averages/records under any mix of conditions + thresholds; toughest/best-beaten opponent.
- playerlog.js + playerq.js (tool player_q): per-player game log; "how many games 100 yards / 3 TD" (this season), consistency / boom-or-bust among team players.
- compose.js (tool compose): share of yards/TDs from run vs pass (offense or allowed), ground vs air per game.
- Regression: compared analyst routes old (97668da) vs new over 8.5k golden questions; tightened game_q/compose guards (prime time, weather, player names, 'last time') until only intended routes changed.
- Round 15: defense/offense-strength conditions, explosive-play leader, target share, quarter points, pace.
- Round 16: player share of team totals, 'which games' lists, defense own counts, situational pass/run rate via builder, 'how are we doing on Nth down'.

## Dec 23 restyle
- Palette limited to Honolulu blue, silver, maize, Michigan blue (team chips and field colors included).
- Splash intro lighter: no blur filters, batched canvas strokes, adaptive quality.
- 3D depth layer in css/depth.css (slab cards, raised buttons, floating nav, turf plane).
- Board tab removed (Live already shows it); Tracked kept. Nav is Live / Tracked / Ask.
- Tracked tab: "Your tracked stats" (saved ones) on top, "Archived stats" below it (removing a saved stat archives it, with Restore / delete), and the auto suggestion cards now have × to dismiss (dismissed ones are not archived, since they were never saved).
- Smarter wording row now reads 'on (automatic)' whenever the cloud model is reachable; the 880 MB on-device model stays opt-in.
- FIXED: sw.js activate deleted every cache but its own, including WebLLM's model cache (webllm/*), so each update forced an 880 MB re-download. Now webllm caches are kept.
- Dec 24: 'better running or passing' routes to run-vs-pass EPA; 'home vs away' record questions now return both splits.

## Head coach salaries (Dec 25)
- Ask answers head coach pay: one coach, a team's, comparisons, division/conference, league top/bottom/average, "who is the Lions head coach". `js/ask/coaches.js`, tests in `tests/coach-suite.js`. Cache v119.
- Data is hand-kept in `js/data/coaches.js` (press estimates, 20 of 32 reported, dated December 2026). Update it after the coaching changes in January.

## Onside kicks (Dec 25)
- Ask answers onside kick success: league, all teams, one team by season, "against us". `js/ask/onside.js`, data from `tools/build_onside.py` -> `data/meta/onside.json`, tests in `tests/onside-suite.js`. Cache v120.
