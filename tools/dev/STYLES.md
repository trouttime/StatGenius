# Question styles for the unattended improvement runs

Each run takes the first style not marked done, adds a generator family for it to `tools/dev/fuzz2.mjs` (or a new
`tools/dev/fuzz-<style>.mjs`), runs it on 300-600 generated questions, fixes what the bot misreads or answers badly, and marks it
done here with the before/after pass rate. Rules for every run: see "Rules" at the bottom.

1. [x] Defenses under conditions (2026-12-18, `tools/dev/fuzz-defense.mjs`: 60.2% → 99.8% of 600) — team defense and individual defenders with 2-4 stacked conditions ("how do the Lions defend the run on 3rd and short in the cold", "Hutchinson pressures on the road in the 4th quarter when leading").
2. [x] Named games and opponents (2026-12-18, `tools/dev/fuzz-games.mjs`: 64.2% → 99.5% of 600) — "vs the Packers", "in week 9", "the last time they played Minnesota", "in the playoffs", "in the Thanksgiving game", stacked with situations.
3. [~] in progress — Trends — last N games, first half of the season vs second half, month by month, week over week, "is he getting better", "since the bye".
4. [x] Thresholds and streaks with conditions (2026-12-18, `tools/dev/fuzz-thresholds.mjs`: 8.0% → 99.8% of 600) — "how many games with 100+ rushing yards at home", "longest streak with a TD", "first time since", "games with 3+ sacks in primetime".
5. [ ] Made-up formulas with conditions — "touchdowns per red zone trip in the cold", "yards per target minus his season average on 3rd down", "explosive plays per game when trailing", ratios of two stats under a condition.
6. [ ] Live-game conversation — "how's Gibbs doing today compared to his season", "what's their 3rd down rate this game vs the year", "who's been the best player today", using the sample game.
7. [ ] College — Indiana, Michigan, Big Ten teams and players with layered conditions.
8. [ ] Messy wording on top of layered questions — typos, slang, missing words, run-ons ("lions run gaem cold n road 4th qtr how good").
9. [ ] Team vs team history with conditions — "Lions vs Packers in December", "how do the Lions do against the NFC North at home".
10. [ ] Why questions with conditions — "why are the Lions worse on the road in the cold", "what makes Gibbs better in the 4th quarter".

## Rules
- Never change `.github/` or `.gitignore`. `rm -f data` before every commit.
- A run may only push when ALL of these pass: `node tests/node.js`, `node tools/dev/fuzz.mjs 600` (≥ 99%), `node tools/dev/fuzz2.mjs 600` (≥ 98%), `node tools/dev/perturb.mjs` (≥ 99.5%), plus the new style's generator at a better rate than before. Run them with `DATA=/home/claude/nfl`.
- Every number in an answer must come from code over real data. Honest "I can't" beats a plausible wrong number.
- Keep files under ~400 lines; bump the cache name in `sw.js` and add new files to its SHELL; add a short section to PROGRESS.md.
- Add the questions that failed (and now pass) to `tests/questions.json` when the small test data has the players involved.


## 2026-12-18 tough round (fuzz3.mjs, 1,200 questions)
- Families: trend, formula, college, messy wording, head-to-head, why-with-condition, kitchen-sink.
- First run 84.1% → 99.9%. Regression lock (golden.mjs) held 5,736/5,736 readings unchanged; golden set now includes the fuzz3 questions.
- Remaining: genuinely ambiguous surnames (Willis, Ward, Murphy, Hughes, Jones).

## 2026-12-18 harder round (fuzz4.mjs, 1,200)
- Families: stack, order, negate, defender, followup, honest, compare2, cfbplayer. First run 83.2% → 99.8%.
- The regression check caught 23 changed readings mid-round (Tomlinson 2006, Mahomes vs Stroud, "rush the passer" defenders); all fixed before shipping.
