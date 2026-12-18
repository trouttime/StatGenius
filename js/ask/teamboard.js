// "Which team runs the ball best in the cold on the road?", "which defense is best on 3rd and long in primetime?":
// every team's plays, every condition applied, then ranked. Small samples are held to a minimum and flagged.
import { applyFilters, linkPrevious } from '../engine/query.js';
import { teamName, filtersPhrase } from './describe.js';
import { TEAMS } from '../data/teams.js';
import { toCode } from '../data/liveadapter.js';

const ASK = /^(which|what) (nfl )?(team|offense|defense|defence|club|unit)s?\b|^who (has|is|runs|passes|throws|plays|stops|defends)\b.{0,30}\b(best|worst|most|least|better)\b|^(best|worst|top) (team|offense|defense|run game|rushing attack|passing game|pass defense|run defense)s?\b|\b(rank|ranking|leaderboard) (of )?(the )?(teams|offenses|defenses)\b|^which team\b|^who\b.{0,15}\bbest (run game|rushing attack|passing game|offense|defense)\b/;
export function detectTeamBoard(t, { first, teams }) {
  if (first || teams > 0 || !ASK.test(t)) return null;
  const defense = /\b(defen[cs]e|defend\w*|stops?|allow\w*|against the (run|pass)|pass rush|run (d|defense))\b/.test(t);
  const run = /\b(run(s|ning)?( the ball)?|rush\w*|ground game|yards per carry|ypc)\b/.test(t);
  const pass = /\b(pass(es|ing)?|throw\w*|air|yards per (attempt|dropback)|completion|qb play)\b/.test(t);
  const metric = /\bepa\b/.test(t) ? 'epa' : /\bsuccess|efficien\w*|consistent\b/.test(t) ? 'success' : /\bcompletion\b/.test(t) ? 'comp'
    : /\b(big plays?|explosive|chunk)\b/.test(t) ? 'explosive' : /\b(touchdowns?|score|scoring)\b/.test(t) ? 'td' : /\b(sacks?|pressure)\b/.test(t) ? 'sack'
      : /\b(3rd|third) down\b/.test(t) && /\bconver\w*\b/.test(t) ? 'firstDown' : /\byards per play|ypp\b/.test(t) ? 'ypp' : run ? 'ypc' : pass ? 'ypa' : 'epa';
  const worst = /\b(worst|least|bad|weakest)\b/.test(t);
  return { side: defense ? 'defense' : 'offense', metric, kind: run ? 'run' : pass ? 'pass' : null, worst };
}

const gained = (p) => (p.playType === 'pass' && !p.complete ? 0 : p.yards || 0);
const M = {
  ypc: { label: 'yards per carry', of: gained, only: (p) => p.playType === 'run', fmt: (x) => x.toFixed(2), min: 20 },
  ypa: { label: 'yards per dropback', of: gained, only: (p) => p.playType === 'pass' || p.playType === 'sack', fmt: (x) => x.toFixed(2), min: 20 },
  ypp: { label: 'yards per play', of: gained, fmt: (x) => x.toFixed(2), min: 25 },
  epa: { label: 'EPA per play', of: (p) => p.epa ?? 0, need: (p) => p.epa != null, fmt: (x) => `${x >= 0 ? '+' : ''}${x.toFixed(3)}`, min: 25 },
  success: { label: 'success rate', of: (p) => (p.success ? 1 : 0), need: (p) => p.success != null, fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 25 },
  comp: { label: 'completion %', of: (p) => (p.complete ? 1 : 0), only: (p) => p.playType === 'pass', fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 15 },
  explosive: { label: 'big-play rate', of: (p) => ((p.playType === 'run' ? gained(p) >= 10 : gained(p) >= 20) ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 25 },
  td: { label: 'touchdowns per play', of: (p) => (p.touchdown ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 25 },
  sack: { label: 'sack rate', of: (p) => (p.playType === 'sack' ? 1 : 0), only: (p) => p.playType === 'pass' || p.playType === 'sack', fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 20 },
  firstDown: { label: 'conversion rate', of: (p) => (p.firstDown || p.touchdown ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, min: 15 },
};
// For these, less is better for the offense.
const LOWER_IS_BETTER = new Set(['sack']);

export async function teamBoardAnswer(q, env) {
  const one = await board(q, env, q.scope?.kind === 'career' || q.scope?.kind === 'seasons' ? 5 : 1);
  // Nothing qualifies this season (cold road games are rare before December): look across five seasons and say so.
  if (one.empty && !(q.scope?.kind === 'career' || q.scope?.kind === 'seasons')) {
    const wide = await board(q, env, 5);
    if (!wide.empty) { wide.headline = `Not enough this season, so across the last five: ${wide.headline.charAt(0).toLowerCase()}${wide.headline.slice(1)}`; return wide; }
  }
  return one;
}

async function board(q, { store, season, followed }, span) {
  const b = q.board; const m = M[b.metric];
  const scrim = (p) => ['run', 'pass', 'sack', 'scramble'].includes(p.playType);
  const codes = TEAMS.map((t) => toCode(t.abbr)).filter(Boolean);
  const years = Array.from({ length: span }, (_, i) => season - i);
  const lists = await Promise.all(codes.map(async (c) => [c, (await Promise.all(years.map((y) => store.shard(`teams/${c}_${y}`).catch(() => [])))).flat()]));
  const when = span > 1 ? `since ${years.at(-1)}` : 'this season';
  const filters = { ...q.filters };
  if (b.kind === 'run' && !['ypc'].includes(b.metric)) filters.playType = 'run';
  if (b.kind === 'pass' && !['ypa', 'comp', 'sack'].includes(b.metric)) filters.playType = 'pass';
  const rows = [];
  let considered = 0;
  for (const [code, list] of lists) {
    let mine = list.filter((p) => (b.side === 'defense' ? p.defense === code : p.offense === code) && scrim(p) && p.seasonType !== 'POST');
    if (filters.after) linkPrevious(mine);
    // Score words are said from the team's side; a defense's plays carry the offense's score.
    const f = b.side === 'defense' ? flip(filters) : filters;
    mine = applyFilters(mine, f, 'offense').filter((p) => (!m.only || m.only(p)) && (!m.need || m.need(p)));
    considered += mine.length;
    if (!mine.length) continue;
    const v = mine.reduce((a, p) => a + m.of(p), 0) / mine.length;
    rows.push({ code, n: mine.length, v });
  }
  // Rank on a value pulled toward the league average by sample size, so 30 lucky plays can't beat 100 good ones.
  const lg = rows.reduce((a, r) => a + r.v * r.n, 0) / (rows.reduce((a, r) => a + r.n, 0) || 1);
  for (const r of rows) r.rank = (r.v * r.n + lg * 40) / (r.n + 40);
  const enough = rows.filter((r) => r.n >= m.min);
  const thin = rows.length - enough.length;
  if (!enough.length) return { headline: `No team has ${m.min}+ ${b.kind === 'run' ? 'runs' : 'plays'} ${filtersPhrase(filters)} ${when}, so there’s nothing fair to rank. Loosen a condition and ask again.`, notes: [], plays: [], empty: true };
  // Best for the asker: offense wants high (sacks low), defense wants opponents low (sacks high).
  const higher = (b.side === 'defense') === LOWER_IS_BETTER.has(b.metric);
  enough.sort((x, y) => (higher ? y.rank - x.rank : x.rank - y.rank));
  if (b.worst) enough.reverse();
  const top = enough[0];
  const mineIdx = enough.findIndex((r) => r.code === followed);
  const where = filtersPhrase(filters).trim();
  const unit = b.side === 'defense' ? `${m.label} allowed` : m.label;
  const avg = enough.reduce((a, r) => a + r.v * r.n, 0) / enough.reduce((a, r) => a + r.n, 0);
  return {
    headline: `${b.worst ? 'Worst' : 'Best'} ${b.side === 'defense' ? 'defense' : 'offense'} by ${unit}${where ? ` ${where}` : ''} ${when}: the ${teamName(top.code)}, ${m.fmt(top.v)} on ${top.n} plays (league ${m.fmt(avg)}).`,
    line: `${enough.slice(1, 3).map((r, i) => `${i + 2}. ${teamName(r.code)} ${m.fmt(r.v)}`).join(', ')}.${mineIdx >= 0 ? ` The ${teamName(followed)} are ${ord(mineIdx + 1)} of ${enough.length} (${m.fmt(enough[mineIdx].v)}).` : ''}`,
    table: { head: ['', 'Team', cap(unit), 'Plays'], rows: enough.slice(0, 10).map((r, i) => [i + 1, teamName(r.code), m.fmt(r.v), r.n]).concat(mineIdx >= 10 ? [[mineIdx + 1, teamName(followed), m.fmt(enough[mineIdx].v), enough[mineIdx].n]] : []) },
    notes: [`${considered} plays across the league match every condition. Teams with fewer than ${m.min} are left out${thin ? ` (${thin} of them)` : ''}. Ranked with small samples pulled toward the league average.`, b.side === 'defense' ? 'Defense = what opponents did against them.' : null].filter(Boolean),
    plays: [],
  };
}
function flip(f) {
  const out = { ...f };
  if (f.scoreState) out.scoreState = { leading: 'trailing', trailing: 'leading', tied: 'tied' }[f.scoreState];
  if (f.trailBy != null) { out.leadBy = f.trailBy; delete out.trailBy; }
  if (f.leadBy != null) { out.trailBy = f.leadBy; delete out.leadBy; }
  if (f.home != null) out.home = !f.home;
  return out;
}
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
