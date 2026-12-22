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
  points: { name: 'points', on: 'offense', test: (p) => !p.interception && !p.fumbleLost && ((p.touchdown && SCRIM.has(p.playType)) || (p.playType === 'fg' && /\bis good\b/i.test(p.desc || ''))), w: (p) => (p.playType === 'fg' ? 3 : 7) },
  scores: { name: 'scoring plays (touchdowns and made field goals)', on: 'offense', test: (p) => !p.interception && !p.fumbleLost && ((p.touchdown && SCRIM.has(p.playType)) || (p.playType === 'fg' && /\bis good\b/i.test(p.desc || ''))) },
  goforit: { name: 'fourth-down go-for-it plays', on: 'offense', test: (p) => p.down === 4 && SCRIM.has(p.playType) },
  fgmiss: { name: 'field goals missed', on: 'offense', test: (p) => p.playType === 'fg' && !/\bis good\b/i.test(p.desc || '') },
  fgmade: { name: 'field goals made', on: 'offense', test: (p) => p.playType === 'fg' && /\bis good\b/i.test(p.desc || ''), dist: (p) => Number((/(\d+) yards?/.exec(p.desc || '') || [])[1]) || 0 },
  rushyards: { name: 'rushing yards', on: 'offense', test: (p) => p.playType === 'run' || p.playType === 'scramble', w: (p) => p.yards || 0 },
  passyards: { name: 'passing yards', on: 'offense', test: (p) => p.playType === 'pass' && !!p.complete, w: (p) => p.yards || 0 },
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
    if (!c.test(p) || (min && !(c.dist ? c.dist(p) >= min : big(min)(p))) || !tests.every((f) => f(p))) continue;
    tot.set(t, (tot.get(t) || 0) + (c.w ? c.w(p) : 1));
  }
  const rows = teams.filter((t) => games.get(t)?.size).map((t) => ({ team: t, n: tot.get(t) || 0, g: games.get(t).size })).map((r) => ({ ...r, per: r.n / r.g }));
  rows.sort((a, b) => b.per - a.per); rows.forEach((r, i) => { r.rank = i + 1; });
  if (args.league) {
    if (args.fewest) rows.reverse(); rows.forEach((r, i) => { r.rank = i + 1; });
    const top = rows[0]; const lw = `${min ? `${min}+ yard ` : ''}${c.name}${side === 'defense' && c.on === 'offense' ? (['turnovers', 'fumbles'].includes(args.measure) ? ' forced' : ' allowed') : ''}${keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''}`;
    return { headline: `${teamName(top.team)}${side === 'defense' && c.on === 'offense' ? ' defense' : ''} ${args.fewest ? 'have the fewest' : 'have the most'} ${lw}: ${top.n} in ${top.g} games (${top.per.toFixed(2)} per game).`, line: `Next: ${rows.slice(1, 4).map((r) => `${teamName(r.team)} ${r.per.toFixed(2)}`).join(', ')}.`,
      table: { head: ['#', 'Team', 'Total', 'Per game'], rows: rows.slice(0, 8).map((r) => [r.rank, teamName(r.team), r.n, r.per.toFixed(2)]) }, notes: ['Built from this season’s regular-season plays, per game.'], plays: [] };
  }
  const me = rows.find((r) => r.team === team); if (!me) return none('Which team? Try a team name.');
  const avg = rows.reduce((a, r) => a + r.per, 0) / rows.length;
  const cond = [min ? `${min}+ yard` : '', keys.length ? keys.map((k) => FILTERS[k][0]).join(', ') : ''].filter(Boolean);
  const verb = side === 'defense' && c.on === 'offense' ? (['turnovers', 'fumbles'].includes(args.measure) ? 'forced' : 'allowed') : '';
  const what = `${min ? `${min}+ yard ` : ''}${c.name}${verb ? ` ${verb}` : ''}${keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''}`;
  return { headline: `${teamName(team)}${side === 'defense' && c.on === 'offense' ? ' defense' : ''}: ${me.n} ${what}, ${me.per.toFixed(2)} per game over ${me.g} games.`,
    line: `That is ${ord(me.rank)} most of ${rows.length} teams per game; the league average is ${avg.toFixed(2)} per game.`,
    table: { head: ['#', 'Team', 'Total', 'Per game'], rows: rows.filter((r) => Math.abs(r.rank - me.rank) <= 2 || r.rank <= 1).map((r) => [r.rank, teamName(r.team), r.n, r.per.toFixed(2)]) },
    notes: ['Built from this season’s regular-season plays. Sacks and interceptions are counted for the team that made them unless you ask about the ones allowed or thrown.' ], plays: [] };
}

const MEASURES = [
  ['fgmiss', /\b(field goals?|fgs?) (we |they |has |have |did )?(missed|misses|blocked|no good)\b|\bmissed (field goals?|fgs?)\b|\bmiss\w* (a |any )?(field goals?|fgs?)\b|\bhow many (field goals?|fgs?) (have|did) \w+ (missed|miss)\b/], ['fgmade', /\bfield goals?\b|\bfgs\b/], ['goforit', /\b(gone|go|going|went|goes) for (it|them)\b|\b(gone|go|going|went|goes) for\b(?= in\b)|\bfourth.down attempts?\b|\battempts? on fourth\b/], ['scores', /\bhow many times (have|did|do|has) (we|they|the \w+) (score|scored)\b(?!.*\bdrive)/],
  ['rushyards', /\b(rushing|rush) yards\b|\byards (did we|have we|do we|they) (gain|get|run|rush)\w* on the ground\b|\bon the ground\b/], ['passyards', /\bpassing yards\b|\byards (did we|have we|do we|they) (gain|get|throw)\w* (through the air|passing)\b|\bthrough the air\b/], ['points', /\bpoints\b/],
  ['explosive', /\b(explosive|big) plays?\b|\b\d+\+? yards? (plays?|runs?|passes|gains?|completions?)\b|\bplays? of \d+\+? yards?\b/], ['conversions', /\bconversions?\b|\bconverted\b|\bconvert\b/], ['firstdowns', /\bfirst downs?\b(?! (and|or))/],
  ['plays', /\bhow many (offensive |total )?plays\b(?! of)/], ['touchdowns', /\b(touchdowns?|tds)\b/], ['sacks', /\bsacks?\b|\bsacked\b/], ['interceptions', /\b(interceptions?|picks)\b/], ['fumbles', /\bfumbles?\b/], ['turnovers', /\b(turnovers?|giveaways?|takeaways?)\b|\bturn(s|ed|ing)? (it|the ball) over\b/], ['runs', /\b(runs|rushes|rushing attempts|carries)\b/], ['passes', /\b(passes|pass attempts|throws|dropbacks)\b/], ['plays', /\bplays\b/],
];
export function parseCount(lc, opt = {}) {
  const lg = opt.league && /\b(most|fewest|least|lowest|highest)\b/.test(lc);
  if (!(lg || /\b(how many|number of|total|count)\b/.test(lc) || (/\bper game\b/.test(lc) && /\b(points|yards)\b/.test(lc))) || /\b(vs\.?|versus|compare\w*|or)\b/.test(lc) || /\bper (drive|possession|series|play|carry|attempt|catch|target)\b|\b(rate|percent\w*|average|avg)\b/.test(lc)) return null;
  const measure = (lg && /\bruns? the (most|least)\b/.test(lc) ? 'runs' : lg && /\b(throws?|passes) the (most|least)\b/.test(lc) ? 'passes' : (MEASURES.find(([, re]) => re.test(lc)) || [])[0]); if (!measure) return null;
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc)).map(([k]) => k).filter((k) => !(measure === 'plays' && k === 'run' && /\bplays\b.*\b(we|they) run\b/.test(lc)) && !(measure === 'goforit' && k === 'fourth') && !(measure === 'runs' && k === 'run') && !(measure === 'passes' && k === 'pass'));
  const my = lc.match(/\b(\d{2})\+? yards?\b|\b(\d{2}) (plus|\+|or more)\b/); const minYards = (measure === 'explosive' || measure === 'fgmade') && my ? Number(my[1] || my[2]) : undefined;
  const defOwn0 = ['interceptions', 'sacks', 'fumbles', 'turnovers'].includes(measure) && /\b(our|the lions'?|their|the) defen[sc]e\b/.test(lc) && /\b(have|has|get|got|record\w*|make|made|come up with|produce\w*)\b/.test(lc) && !/\b(allow\w*|against)\b/.test(lc);
  if (!filters.length && !minYards && !opt.league && !defOwn0 && !['plays', 'fgmade', 'fgmiss'].includes(measure)) return null;
  if (new Set(filters).size < filters.length) return null;
  if (measure === 'points' && filters.includes('afterturnover')) return null;
  const allowSide = /\b(sacks?|sacked|interceptions?|picks|turnovers?|takeaways?|giveaways?|fumbles?)\b/.test(lc);
  const off = allowSide && /\b(we|they|us|our)\b.*\b(allow\w*|take|taken|throw|threw|thrown|give|gave|lose|lost|commit\w*|suffer\w*)\b|\bsacked\b|\bgiveaways?\b/.test(lc);
  const defw = /\b(forc\w+|allow\w*|give up|gave up|gives up|against us|opponents?|defen[sc]e)\b/.test(lc) && !allowSide;
  const defOwn = allowSide && /\b(our|the lions'?|their|the) defen[sc]e\b/.test(lc) && /\b(have|has|get|got|record\w*|make|made|come up with|produce\w*)\b/.test(lc);
  const side = /\bforc\w+\b/.test(lc) || defOwn ? 'defense' : defw ? 'defense' : off ? 'offense' : /\b(takeaways?)\b/.test(lc) ? 'defense' : undefined;
  const fewest = /\b(fewest|least|lowest)\b/.test(lc) || undefined;
  return { fewest, measure: measure === 'turnovers' && /\btakeaways?\b/.test(lc) ? 'turnovers' : measure, filters: filters.join(','), minYards, side: measure === 'turnovers' && /\btakeaways?\b/.test(lc) ? 'defense' : side };
}

// "What percent of our third downs are third and long": the share of one set of plays that also fits a second condition.
export function runShare(args, { teamCode, plays: all, teams, followed }) {
  const plays = restrict(all, args); const side = args.side === 'defense' ? 'defense' : 'offense'; const team = teamCode(args.team) || followed;
  const bk = filterKeys(args.base); const nk = filterKeys(args.part);
  if (!nk.length) return none('I need to know what share you mean, like “what percent of our third downs are third and long”.');
  const bt = testsFor(bk, plays, teams, side); const nt = testsFor(nk, plays, teams, side);
  let base = 0; let part = 0; const lg = new Map();
  for (const p of plays) {
    const t = side === 'offense' ? p.offense : p.defense; if (!t || !SCRIM.has(p.playType) || !bt.every((f) => f(p))) continue;
    const e = lg.get(t) || { b: 0, n: 0 }; e.b += 1; if (nt.every((f) => f(p))) e.n += 1; lg.set(t, e);
  }
  const rows = teams.filter((t) => lg.get(t)?.b >= 30).map((t) => ({ team: t, v: lg.get(t).n / lg.get(t).b * 100 })).sort((a, b) => b.v - a.v); rows.forEach((r, i) => { r.rank = i + 1; });
  const me = lg.get(team); const r = rows.find((x) => x.team === team);
  if (!me || me.b < 10) return none(`${teamName(team)} don’t have enough plays for that.`);
  const bl = bk.length ? bk.map((k) => FILTERS[k][0]).join(', ') : 'all plays'; const nl = nk.map((k) => FILTERS[k][0]).join(', ');
  return { headline: `${(me.n / me.b * 100).toFixed(1)}% of ${teamName(team)}${side === 'defense' ? ' defensive' : ''} plays (${bl}) are ${nl} (${me.n} of ${me.b}).`, line: r ? `That is ${ord(r.rank)} highest of ${rows.length} teams; the league average is ${(rows.reduce((a, x) => a + x.v, 0) / rows.length).toFixed(1)}%.` : '',
    notes: ['Built from this season’s regular-season runs, passes and sacks.'], plays: [] };
}
export function parseShare(lc) {
  const m = lc.match(/\b(what|how much) (percent|percentage|share|fraction|portion|proportion)( of the time)? of (our|their|the|all)? ?(.+?) (are|were|is|come|came|end|go|happen|occur|happens) (on |in |when |at |after )?(.+)$/);
  if (!m) return null;
  const A = m[5]; const B = `${m[7] || ''}${m[8]}`;
  const ka = FILTER_WORDS.filter(([, re]) => re.test(A)).map(([k]) => k); let kb = FILTER_WORDS.filter(([, re]) => re.test(B)).map(([k]) => k);
  if (/\b(runs?|rushes|rushing plays?|carries)\b/.test(B) && !kb.includes('run')) kb.push('run');
  if (/\b(passes|pass plays|throws|dropbacks?)\b/.test(B) && !kb.includes('pass')) kb.push('pass');
  kb = kb.filter((k) => !ka.includes(k));
  if (!kb.length) return null;
  const base = ka;
  if (/\bdrives?\b/.test(A)) return null;
  const sideDef = /\b(allow\w*|against us|opponents?)\b/.test(lc);
  return { base: base.join(','), part: kb.join(','), side: sideDef ? 'defense' : undefined };
}
