// Any "A per B" stat built from parts: a count (explosive plays, touchdowns, sacks, turnovers, yards...) over a base (plays, dropbacks, carries,
// first downs, drives...) under any conditions. "Touchdowns per red zone play", "sacks per dropback on third down", "explosive plays per drive".
import { teamName } from '../describe.js';
import { filterKeys, testsFor, restrict, FILTERS, FILTER_WORDS } from './conditions.js';
import { COUNTS } from './counts.js';
import { buildDrives } from './drives.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const BASES = {
  plays: ['play', (p) => SCRIM.has(p.playType)], dropbacks: ['dropback', (p) => p.playType === 'pass' || p.playType === 'sack' || p.playType === 'scramble'],
  attempts: ['pass attempt', (p) => p.playType === 'pass'], carries: ['carry', (p) => p.playType === 'run'], firstdowns: ['first down gained', (p) => !!p.firstDown && SCRIM.has(p.playType)],
  touchdowns: ['touchdown', (p) => !!p.touchdown], completions: ['completion', (p) => p.playType === 'pass' && !!p.complete],
};
const NUM = { ...COUNTS, yards: { name: 'yards', on: 'offense', test: (p) => SCRIM.has(p.playType) && p.playType !== 'sack', w: (p) => p.yards || 0 } };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const DRIVE_NUM = { points: (d) => d.pts, touchdowns: (d) => (d.tdd ? 1 : 0), yards: (d) => d.yds, plays: (d) => d.n, turnovers: (d) => (d.turnover ? 1 : 0), scores: (d) => (d.pts > 0 ? 1 : 0), explosive: (d) => d.expl, sacks: (d) => d.sacks, firstdowns: (d) => d.fd };

export const RATIO_TOOLS = {
  ratio_stat: 'Divide one count by another under any conditions: touchdowns per red zone play, sacks per dropback on third down, explosive plays per drive. args: { num: explosive|touchdowns|sacks|interceptions|turnovers|fumbles|firstdowns|conversions|scores|points|yards|plays, den: plays|dropbacks|attempts|carries|firstdowns|touchdowns|completions|drives, filters: "third,trailing" (same words as custom_stat), side?: offense|defense, team?, league?: true, fewest?: true, pct?: true }',
};
export function runRatio(args, { teamCode, plays: all, teams, followed }) {
  const num = NUM[args.num]; const den = args.den === 'drives' ? 'drives' : BASES[args.den]; if (!num || !den) return none('I can divide counts like touchdowns, sacks, explosive plays or yards by plays, dropbacks, carries, first downs or drives.');
  const plays = restrict(all, args); const keys = filterKeys(args.filters); const side = args.side === 'defense' ? 'defense' : args.side === 'offense' ? 'offense' : num.on;
  const team = teamCode(args.team) || followed; const tests = testsFor(keys, plays, teams, side); const acc = new Map();
  const add = (t, n, d) => { const e = acc.get(t) || { n: 0, d: 0 }; e.n += n; e.d += d; acc.set(t, e); };
  if (den === 'drives') {
    const f = DRIVE_NUM[args.num]; if (!f) return none('Per-drive stats work for points, touchdowns, yards, plays, turnovers and scores.');
    for (const d of buildDrives(plays)) { const t = side === 'offense' ? d.offense : d.defense; if (t && tests.every((x) => x(d.first))) add(t, f(d), 1); }
  } else {
    for (const p of plays) { const t = side === 'offense' ? p.offense : p.defense; if (!t || !tests.every((x) => x(p))) continue; const inDen = den[1](p); const inNum = num.test(p); if (!inDen && !inNum) continue; add(t, inNum ? (num.w ? num.w(p) : 1) : 0, inDen ? 1 : 0); }
  }
  const pct = !!args.pct; const rows = teams.filter((t) => acc.get(t)?.d >= (keys.length ? 15 : 40)).map((t) => ({ team: t, v: acc.get(t).n / acc.get(t).d * (pct ? 100 : 1), n: acc.get(t).n, d: acc.get(t).d }));
  rows.sort((a, b) => b.v - a.v); rows.forEach((r, i) => { r.rank = i + 1; });
  const dn = den === 'drives' ? 'drive' : den[0]; const f = (v) => (pct ? `${v.toFixed(1)}%` : v.toFixed(2));
  const cond = keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''; const lab = `${num.name} per ${dn}${cond}`;
  const sd = side === 'defense' && num.on === 'offense' ? ' allowed' : '';
  if (args.league) { if (args.fewest) rows.reverse(); const t = rows[0]; if (!t) return none('Not enough plays fit that to rank teams.'); return { headline: `${teamName(t.team)}${sd ? ' defense' : ''} ${args.fewest ? 'have the lowest' : 'have the highest'} ${lab}${sd}: ${f(t.v)} (${t.n} over ${t.d}).`, line: `Next: ${rows.slice(1, 4).map((r) => `${teamName(r.team)} ${f(r.v)}`).join(', ')}.`, table: { head: ['#', 'Team', 'Value', 'Count', 'Base'], rows: rows.slice(0, 8).map((r, i) => [i + 1, teamName(r.team), f(r.v), r.n, r.d]) }, notes: ['Built from this season’s regular-season plays and drives.'], plays: [] }; }
  const me = rows.find((r) => r.team === team); if (!me) return none(`${teamName(team)} don’t have enough plays that fit for that stat.`);
  const avg = rows.reduce((a, r) => a + r.v, 0) / rows.length;
  return { headline: `${teamName(team)}${sd ? ' defense' : ''} ${lab}${sd}: ${f(me.v)} (${me.n} over ${me.d}), ${ord(me.rank)} highest of ${rows.length}.`, line: `The league average is ${f(avg)}.`,
    table: { head: ['#', 'Team', 'Value'], rows: rows.filter((r) => Math.abs(r.rank - me.rank) <= 2 || r.rank === 1).map((r) => [r.rank, teamName(r.team), f(r.v)]) }, notes: ['Built from this season’s regular-season plays and drives. Rank 1 is the highest value.'], plays: [] };
}

const NUMW = [['explosive', /\bexplosive (plays?|runs?|passes)\b|\bbig plays?\b/], ['touchdowns', /\btouchdowns?\b|\btds\b/], ['sacks', /\bsacks?\b|\bsacked\b/], ['interceptions', /\binterceptions?\b|\bpicks?\b/], ['turnovers', /\bturnovers?\b|\bgiveaways?\b/],
  ['fumbles', /\bfumbles?\b/], ['firstdowns', /\bfirst downs?\b/], ['conversions', /\bconversions?\b/], ['scores', /\bscoring plays\b|\bscores\b/], ['points', /\bpoints\b/], ['yards', /\byards\b/], ['plays', /\bplays\b/]];
const DENW = [['drives', /\bper (?:(?!game\b)\w+ ){0,3}?(drive|possession|series)\b/], ['dropbacks', /\bper (?:(?!game\b)\w+ ){0,3}?(dropback|drop back)\b/], ['attempts', /\bper (?:(?!game\b)\w+ ){0,3}?(pass attempt|attempt|pass|throw)\b/], ['carries', /\bper (?:(?!game\b)\w+ ){0,3}?(carry|rush|run)\b/], ['firstdowns', /\bper first down\b/],
  ['touchdowns', /\bper touchdown\b/], ['completions', /\bper (?:(?!game\b)\w+ ){0,3}?(completion|catch|reception)\b/], ['plays', /\bper (?:(?!game\b)\w+ ){0,3}?(play|snap|scrimmage play)\b/]];
export function parseRatio(lc) {
  const den = (DENW.find(([, re]) => re.test(lc)) || [])[0]; if (!den) return null;
  const head = lc.split(/\bper\b/)[0];
  const num = (NUMW.find(([, re]) => re.test(head)) || [])[0]; if (!num) return null;
  if ((num === 'yards' && ['plays', 'carries', 'attempts', 'completions'].includes(den)) || (['points', 'yards'].includes(num) && den === 'drives' && !/\bhow many\b/.test(lc) && false) || (num === 'points' && den === 'drives') || (num === 'yards' && den === 'drives') || (num === 'turnovers' && den === 'drives')) return null;
  if (num === den || (num === 'plays' && den === 'plays')) return null;
  const filters = FILTER_WORDS.filter(([, re]) => re.test(lc)).map(([k]) => k).filter((k) => !(k === 'first' && (num === 'firstdowns' || den === 'firstdowns')));
  if (new Set(filters).size < filters.length) return null;
  const defw = /\b(allow\w*|give up|gives up|gave up|against us|opponents?|defen[sc]e)\b/.test(lc); const forced = /\bforc\w+\b|\btakeaways?\b/.test(lc);
  const side = forced || defw ? 'defense' : (num === 'sacks' || num === 'interceptions' || num === 'fumbles') && /\b(we|us|our|they|their)\b.*\b(allow|take|taken|throw|threw|lose|lost)\w*\b|\bsacked\b/.test(lc) ? 'offense' : undefined;
  return { num, den, filters: filters.join(','), side, pct: /\b(percent\w*|rate|share)\b/.test(lc) || undefined, fewest: /\b(fewest|least|lowest)\b/.test(lc) || undefined };
}

// Game-level scoring: "which opponent scored the most against us", "what was our highest-scoring game", "fewest points we allowed in a game".
export function runGamePoints(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const g = new Map();
  for (const d of buildDrives(plays)) {
    if (d.offense !== team && d.defense !== team) continue; const k = d.week; const e = g.get(k) || { week: d.week, opp: d.offense === team ? d.defense : d.offense, pf: 0, pa: 0 };
    if (d.offense === team) e.pf += d.pts; else e.pa += d.pts; g.set(k, e);
  }
  const rows = [...g.values()]; if (rows.length < 4) return none('I don’t have enough finished games for that.');
  const key = args.dir === 'against' ? 'pa' : 'pf'; rows.sort((a, b) => (args.fewest ? a[key] - b[key] : b[key] - a[key]) || a.week - b.week);
  const t = rows[0]; const lab = args.dir === 'against' ? 'points allowed' : 'points scored'; const res = (e) => `${e.pf}-${e.pa}`;
  return { headline: `${args.fewest ? 'Fewest' : 'Most'} ${lab} by ${teamName(team)} in a game: ${t[key]}, in Week ${t.week} against ${t.opp} (${res(t)}).`, line: `Next: ${rows.slice(1, 4).map((e) => `${e.opp} ${e[key]} (Week ${e.week})`).join(', ')}.`,
    table: { head: ['Week', 'Opponent', 'Points for', 'Points against'], rows: rows.slice(0, 6).map((e) => [e.week, e.opp, e.pf, e.pa]) }, notes: ['Points here are 7 per touchdown and 3 per made field goal from the drives, so they can differ by a point or two from final scores (missed extra points, two-point tries, defensive scores).'], plays: [] };
}
export function parseGamePoints(lc) {
  if (/\bwhich team\b/.test(lc) && (/\bper game\b|\bdifferential\b|\bpoint diff\b|\bscoring margin\b/.test(lc) || /\b(allows?|scores?|gives? up) the (most|fewest|least)\b/.test(lc))) return null;
  if (!/\b(which|what) (opponent|team|game)\b|\b(highest|lowest|most|fewest) .*\bin a (single )?game\b|\bhighest.scoring game\b/.test(lc) || !/\bpoints?\b|\bscored?\b|\bscoring\b/.test(lc)) return null;
  if (/\b(league|nfl|every team|each team)\b/.test(lc)) return null;
  if (/\b(we|lions) (have |has )?scored? the (most|fewest|least) (points )?(against|on)\b/.test(lc)) return { dir: 'for', fewest: /\b(fewest|least)\b/.test(lc) || undefined };
  const against = /\bagainst us\b|\ballow\w*|\bgave up\b|\bgive up\b|\bopponent\w*\b.*\bscored?\b|\b(which|what) (opponent|team) (has |have )?scored\b/.test(lc);
  return { dir: against ? 'against' : 'for', fewest: /\b(fewest|lowest|least)\b/.test(lc) || undefined };
}
