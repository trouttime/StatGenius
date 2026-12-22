// "How many" questions under stacked conditions: how many 20-yard plays in the second half, how many sacks on third down,
// how many touchdowns when trailing. Totals and per-game, ranked across the league.
import { teamName } from '../describe.js';
import { FILTERS, filterKeys, testsFor, restrict, FILTER_WORDS } from './conditions.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const big = (n) => (p) => SCRIM.has(p.playType) && p.playType !== 'sack' && (p.yards || 0) >= n;
export const COUNTS = {
  plays: { name: 'plays', on: 'offense', test: (p) => SCRIM.has(p.playType) },
  explosive: { name: 'explosive plays (runs of 10+, completions of 20+)', on: 'offense', test: (p) => (p.playType === 'run' && p.yards >= 10) || (p.playType === 'pass' && p.complete && p.yards >= 20) },
  touchdowns: { name: 'touchdowns', on: 'offense', test: (p) => !!p.touchdown },
  firstdowns: { name: 'first downs', on: 'offense', test: (p) => !!p.firstDown && SCRIM.has(p.playType) },
  conversions: { name: 'conversions', on: 'offense', test: (p) => (p.down === 3 || p.down === 4) && SCRIM.has(p.playType) && !!(p.firstDown || p.touchdown) },
  sacks: { name: 'sacks', on: 'defense', test: (p) => p.playType === 'sack' },
  turnovers: { name: 'turnovers', on: 'offense', test: (p) => !!(p.interception || p.fumbleLost) },
  interceptions: { name: 'interceptions', on: 'defense', test: (p) => !!p.interception },
  fumbles: { name: 'fumbles lost', on: 'offense', test: (p) => !!p.fumbleLost },
  runs: { name: 'runs', on: 'offense', test: (p) => p.playType === 'run' },
  passes: { name: 'passes', on: 'offense', test: (p) => p.playType === 'pass' },
};
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });

export function runCount(args, { teamCode, plays: all, teams, followed }) {
  const c = COUNTS[args.measure]; if (!c) return none('I can count plays, explosive plays, touchdowns, first downs, conversions, sacks, turnovers, interceptions and fumbles.');
  const plays = restrict(all, args); const keys = filterKeys(args.filters);
  const side = args.side === 'defense' || args.side === 'offense' ? args.side : c.on;
  const team = teamCode(args.team) || followed;
  const tests = testsFor(keys, plays, teams, side);
  const min = Number(args.minYards) || 0;
  const tot = new Map(); const games = new Map();
  for (const p of plays) {
    const t = side === 'offense' ? p.offense : p.defense; if (!t) continue;
    const g = games.get(t) || new Set(); g.add(p.gameId); games.set(t, g);
    if (!c.test(p) || (min && !big(min)(p)) || !tests.every((f) => f(p))) continue;
    tot.set(t, (tot.get(t) || 0) + 1);
  }
  const rows = teams.filter((t) => games.get(t)?.size).map((t) => ({ team: t, n: tot.get(t) || 0, g: games.get(t).size })).map((r) => ({ ...r, per: r.n / r.g }));
  rows.sort((a, b) => b.per - a.per); rows.forEach((r, i) => { r.rank = i + 1; });
  const me = rows.find((r) => r.team === team); if (!me) return none('Which team? Try a team name.');
  const avg = rows.reduce((a, r) => a + r.per, 0) / rows.length;
  const cond = [min ? `${min}+ yard` : '', keys.length ? keys.map((k) => FILTERS[k][0]).join(', ') : ''].filter(Boolean);
  const verb = side === 'defense' && c.on === 'offense' ? 'allowed' : '';
  const what = `${min ? `${min}+ yard ` : ''}${c.name}${verb ? ` ${verb}` : ''}${keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''}`;
  return { headline: `${teamName(team)}${side === 'defense' && c.on === 'offense' ? ' defense' : ''}: ${me.n} ${what}, ${me.per.toFixed(2)} per game over ${me.g} games.`,
    line: `That is ${ord(me.rank)} most of ${rows.length} teams per game; the league average is ${avg.toFixed(2)} per game.`,
    table: { head: ['#', 'Team', 'Total', 'Per game'], rows: rows.filter((r) => Math.abs(r.rank - me.rank) <= 2 || r.rank <= 1).map((r) => [r.rank, teamName(r.team), r.n, r.per.toFixed(2)]) },
    notes: ['Built from this season’s regular-season plays. Sacks and interceptions are counted for the team that made them unless you ask about the ones allowed or thrown.' ], plays: [] };
}

const MEASURES = [
  ['explosive', /\b(explosive|big) plays?\b|\b\d+\+? yards? (plays?|runs?|passes|gains?|completions?)\b/], ['conversions', /\bconversions?\b|\bconverted\b|\bconvert\b/], ['firstdowns', /\bfirst downs?\b(?! (and|or))/],
  ['touchdowns', /\b(touchdowns?|tds)\b/], ['sacks', /\bsacks?\b/], ['interceptions', /\b(interceptions?|picks)\b/], ['fumbles', /\bfumbles?\b/], ['turnovers', /\b(turnovers?|giveaways?|takeaways?)\b/], ['runs', /\b(runs|rushes|rushing attempts|carries)\b/], ['passes', /\b(passes|pass attempts|throws|dropbacks)\b/], ['plays', /\bplays\b/],
];
export function parseCount(lc) {
  if (!/\b(how many|number of|total|count)\b/.test(lc) || /\b(vs\.?|versus|compare\w*|or)\b/.test(lc)) return null;
  const measure = (MEASURES.find(([, re]) => re.test(lc)) || [])[0]; if (!measure) return null;
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc)).map(([k]) => k).filter((k) => !(measure === 'runs' && k === 'run') && !(measure === 'passes' && k === 'pass'));
  const my = lc.match(/\b(\d{2})\+? yards?\b/); const minYards = measure === 'explosive' && my ? Number(my[1]) : undefined;
  if (!filters.length && !minYards) return null;
  if (new Set(filters).size < filters.length) return null;
  const allowSide = /\b(sacks?|interceptions?|picks|turnovers?|takeaways?|giveaways?|fumbles?)\b/.test(lc);
  const off = allowSide && /\b(we|they|us|our)\b.*\b(allow\w*|take|taken|throw|threw|thrown|give|gave|lose|lost|commit\w*|suffer\w*)\b|\bsacked\b|\bgiveaways?\b/.test(lc);
  const defw = /\b(allow\w*|give up|gave up|gives up|against us|opponents?|defen[sc]e)\b/.test(lc) && !allowSide;
  const side = defw ? 'defense' : off ? 'offense' : /\b(takeaways?)\b/.test(lc) ? 'defense' : undefined;
  return { measure: measure === 'turnovers' && /\btakeaways?\b/.test(lc) ? 'turnovers' : measure, filters: filters.join(','), minYards, side: measure === 'turnovers' && /\btakeaways?\b/.test(lc) ? 'defense' : side };
}
