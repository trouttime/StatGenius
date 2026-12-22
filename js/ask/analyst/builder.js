// Stat builder: any measure, filtered by any stack of conditions ("success rate on third down, when leading, on deep passes"),
// worked out for every team from the real plays, so a brand-new stat can be created from the question. Nothing here is written by a model.
import { teamName } from '../describe.js';
import { METRICS, goodWhenHigh } from './teams.js';
import { FILTERS, filterKeys, testsFor, restrict, FILTER_WORDS, lastN } from './conditions.js';
export { FILTERS, filterKeys, testsFor, restrict };


const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);

// Measures: the shared ones plus a few more that only make sense once stacked.
export const BUILD_METRICS = {
  ...METRICS,
  ypp: { label: 'yards per play', unit: 'yds', pick: (p) => SCRIM.has(p.playType) && p.yards != null, val: (p) => p.yards, min: 40 },
  runrate: { label: 'run rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.playType === 'run' ? 100 : 0), min: 40, neutral: true },
  passrate: { label: 'pass rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.playType === 'run' ? 0 : 100), min: 40, neutral: true },
  firstdown: { label: 'first-down rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.firstDown || p.touchdown ? 100 : 0), min: 40 },
  comp: { label: 'completion rate', unit: '%', pick: (p) => p.playType === 'pass', val: (p) => (p.complete ? 100 : 0), min: 30 },
  ypa: { label: 'yards per pass attempt', unit: 'yds', pick: (p) => p.playType === 'pass' && p.yards != null, val: (p) => p.yards, min: 30 },
  ypc: { label: 'yards per carry', unit: 'yds', pick: (p) => p.playType === 'run' && p.yards != null, val: (p) => p.yards, min: 25 },
  negative: { label: 'negative play rate', unit: '%', pick: (p) => SCRIM.has(p.playType) && p.yards != null, val: (p) => (p.yards < 0 ? 100 : 0), min: 40, flip: true },
  stuff: { label: 'stuff rate', unit: '%', pick: (p) => p.playType === 'run' && p.yards != null, val: (p) => (p.yards <= 0 ? 100 : 0), min: 25, flip: true },
  adot: { label: 'average depth of target', unit: 'yds', pick: (p) => p.playType === 'pass' && p.airYards != null, val: (p) => p.airYards, min: 30, neutral: true },
  yac: { label: 'yards after the catch per completion', unit: 'yds', pick: (p) => p.playType === 'pass' && p.complete && p.yac != null, val: (p) => p.yac, min: 25 },
  pressure: { label: 'pressure rate', unit: '%', pick: (p) => p.playType === 'pass' || p.playType === 'sack', val: (p) => ((p.defenders || []).some((d) => 'shq'.includes(d.code)) || p.playType === 'sack' ? 100 : 0), min: 30, flip: true },
  rating: { label: 'passer rating', unit: 'rating', rating: true, pick: (p) => p.playType === 'pass', val: () => 0, min: 40 },
  deeprate: { label: 'rate of passes thrown 20+ air yards', unit: '%', pick: (p) => p.playType === 'pass' && p.airYards != null, val: (p) => (p.airYards >= 20 ? 100 : 0), min: 30, neutral: true },
  goforit: { label: 'go-for-it rate', unit: '%', pick: (p) => p.down === 4 && (SCRIM.has(p.playType) || p.playType === 'punt' || p.playType === 'fg'), val: (p) => (SCRIM.has(p.playType) ? 100 : 0), min: 10, neutral: true },
  interceptions: { label: 'interception rate', unit: '%', pick: (p) => p.playType === 'pass' || p.playType === 'sack', val: (p) => (p.interception ? 100 : 0), min: 30, flip: true },
};
const METRIC_SYN = { rush: 'rush', run: 'rush', rushing: 'rush', passing: 'pass', yards: 'ypp', yardage: 'ypp', 'yards per play': 'ypp', 'completion rate': 'comp', 'completion percentage': 'comp', 'yards per attempt': 'ypa', 'yards per carry': 'ypc', 'negative plays': 'negative', stuffs: 'stuff', 'pressure rate': 'pressure', 'pass rate': 'passrate', 'run rate': 'passrate', tds: 'points', touchdowns: 'points', convert: 'conversion', conversions: 'conversion', 'success rate': 'success', explosives: 'explosive', 'explosive plays': 'explosive', giveaways: 'turnovers', 'first downs': 'firstdown', ints: 'interceptions' };
export const metricKey = (m) => { const s = String(m || '').toLowerCase().trim(); return BUILD_METRICS[s] ? s : METRIC_SYN[s] || 'epa'; };

const fmt = (m, v) => (m.unit === 'rating' ? v.toFixed(1) : m.unit === 'EPA' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : m.unit === 'yds' ? `${v.toFixed(2)} yards` : `${v.toFixed(1)}%`);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
// A real answer that says the sample is too small: it should be shown, not fall through to a different reading.
const thin = (headline) => ({ headline, notes: ['Too few plays fit to say anything reliable. Try fewer conditions or the whole season.'], plays: [] });
const MIN_RANK = 12; const MIN_TEAM = 8;

const BYG = {
  quarter: [['1st quarter', 'q1'], ['2nd quarter', 'q2'], ['3rd quarter', 'q3'], ['4th quarter', 'q4']],
  down: [['1st down', 'first'], ['2nd down', 'second'], ['3rd down', 'third'], ['4th down', 'fourth']],
  half: [['first half', 'firsthalf'], ['second half', 'secondhalf']],
  month: [['September', 'september'], ['October', 'october'], ['November', 'november'], ['December', 'december']],
  distance: [['short yardage', 'short'], ['medium distance', 'medium'], ['long distance', 'long']],
};
const labelOf = (keys) => keys.map((k) => FILTERS[k][0]).join(', ');

const RATE = (a) => { const [att, comp, yds, td, ints] = a; const c = (x) => Math.max(0, Math.min(2.375, x)); return ((c((comp / att - 0.3) * 5) + c((yds / att - 3) * 0.25) + c((td / att) * 20) + c(2.375 - (ints / att) * 25)) / 6) * 100; };
const addA = (a, p) => { a[0] += 1; a[1] += p.complete ? 1 : 0; a[2] += p.yards || 0; a[3] += p.touchdown ? 1 : 0; a[4] += p.interception ? 1 : 0; };
const avgOf = (m, ps) => { if (m.rating) { const a = [0, 0, 0, 0, 0]; ps.forEach((p) => addA(a, p)); return RATE(a); } return ps.reduce((x, p) => x + m.val(p), 0) / ps.length; };
const accV = (m, e) => (m.rating ? RATE(e.a) : e.s / e.n);
function perTeam(plays, side, m, tests) {
  const acc = new Map();
  for (const p of plays) {
    const t = side === 'offense' ? p.offense : p.defense;
    if (!t || !m.pick(p) || !tests.every((f) => f(p))) continue;
    const e = acc.get(t) || { s: 0, n: 0, a: [0, 0, 0, 0, 0] }; e.s += m.val(p); e.n += 1; if (m.rating) addA(e.a, p); acc.set(t, e);
  }
  return acc;
}

// The stat name a fan would say, built from its parts.
export function nameOf(team, side, metric, keys) {
  const m = BUILD_METRICS[metric];
  const base = `${m.label}${side === 'defense' && !m.flip && !m.neutral ? ' allowed' : ''}`;
  return `${team ? `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}` : ''}${base}${keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''}`.replace(/\s+/g, ' ').trim();
}

export function runBuilder(args, { teamCode, plays: all, teams, followed, live }) {
  const plays = restrict(all, args);
  const metric = metricKey(args.metric); const m = BUILD_METRICS[metric];
  const side = args.side === 'defense' ? 'defense' : 'offense';
  const keys = filterKeys(args.filters);
  const isLive = args.scope === 'live';
  const team = teamCode(args.team) || (isLive || !args.league ? followed : null);
  if (!team && !args.league) return none('Which team? Try a team name.');
  if (args.split) return runVersus(args, { m, metric, side, keys, plays, teams, team, teamCode, followed });
  const tests = testsFor(keys, plays, teams, side);
  const title = nameOf(null, side, metric, keys);
  const mine = (side === 'offense' ? (p) => p.offense === team : (p) => p.defense === team);
  const own = !team ? [] : plays.filter(mine).filter((p) => m.pick(p) && tests.every((f) => f(p)));
  const acc = perTeam(plays, side, m, tests);
  const rows = teams.map((t) => ({ team: t, ...(acc.get(t) ? { value: accV(m, acc.get(t)), n: acc.get(t).n } : {}) })).filter((r) => r.value != null && r.n >= MIN_RANK);
  const goodHigh = m.neutral ? true : metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip;
  rows.sort((a, b) => (goodHigh ? b.value - a.value : a.value - b.value)); rows.forEach((r, i) => { r.rank = i + 1; });
  const lgAvg = rows.length ? rows.reduce((a, r) => a + r.value, 0) / rows.length : null;
  const span = args.last ? ` (last ${args.last} games)` : args.since ? ` (since week ${args.since})` : '';
  const notes = [`Built from this season’s regular-season plays${span}: ${title}. ${m.neutral ? 'Ranked from highest to lowest.' : 'Rank 1 is best.'} A team needs at least ${MIN_RANK} plays in the situation to be ranked.`, ...(m.unit === 'EPA' ? ['EPA (expected points added) measures how much each play changed the team’s chance to score.'] : [])];

  if (isLive) {
    const lp = (live?.plays || []).filter((p) => (side === 'offense' ? p.offense : p.defense) === team && m.pick(p) && tests.every((f) => f(p)));
    if (!live || !live.plays?.length) return none('There’s no live game for that team right now.');
    if (lp.length < 3) return thin(`Only ${lp.length} play${lp.length === 1 ? '' : 's'} so far fit ${title}, which is too few to say anything.`);
    const v = avgOf(m, lp); const season = rows.find((r) => r.team === team);
    return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}today: ${m.label} ${keys.map((k) => FILTERS[k][0]).join(', ')} is ${fmt(m, v)} over ${lp.length} plays${season ? `, against ${fmt(m, season.value)} for the season (${ord(season.rank)} of ${rows.length})` : ''}.`,
      line: 'A handful of plays can swing this a lot.', table: { head: ['', 'Value', 'Plays'], rows: [['Today', fmt(m, v), lp.length], ...(season ? [['Season', fmt(m, season.value), season.n]] : [])] }, notes, plays: [] };
  }

  if (!team) {
    if (!rows.length) return none(`Not enough plays fit ${title} to rank teams.`);
    return { headline: `${teamName(rows[0].team)} ${m.neutral ? 'are highest' : 'lead the league'} in ${title}: ${fmt(m, rows[0].value)} over ${rows[0].n} plays.`, line: `${rows.length} teams ranked.${lgAvg == null ? '' : ` League average ${fmt(m, lgAvg)}.`}`,
      table: { head: ['#', 'Team', m.label, 'Plays'], rows: rows.slice(0, 10).map((r) => [r.rank, teamName(r.team), fmt(m, r.value), r.n]) }, notes, plays: [] };
  }
  if (args.by === 'game' && team && m.rating) return none('I can’t show passer rating game by game yet; try EPA or yards per attempt.');
  if (args.by === 'game' && team) {
    const g = new Map();
    for (const p of own) { const e = g.get(p.week) || { week: p.week, opp: side === 'offense' ? p.defense : p.offense, s: 0, n: 0 }; e.s += m.val(p); e.n += 1; g.set(p.week, e); }
    const games = [...g.values()].filter((e) => e.n >= 3).sort((a, b) => a.week - b.week);
    if (games.length < 4) return none(`${teamName(team)} don’t have enough games with that situation to show a trend (${games.length}).`);
    const vals = games.map((e) => e.s / e.n); const recent = vals.slice(-3); const early = vals.slice(0, -3);
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length; const d = avg(recent) - avg(early);
    const small = m.unit === 'EPA' ? 0.05 : m.unit === 'yds' ? 0.25 : 3;
    const up = (m.neutral || (metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip)) ? d > 0 : d < 0;
    return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}${keys.length ? ` ${labelOf(keys)}` : ''}: ${fmt(m, avg(recent))} over the last 3 games against ${fmt(m, avg(early))} before that${Math.abs(d) < small ? ', so basically steady' : up ? ', so it is getting better' : ', so it is getting worse'}.`,
      line: `Based on ${games.length} games where the situation came up.`, table: { head: ['Week', 'Opponent', m.label, 'Plays'], rows: games.map((e) => [e.week, e.opp, fmt(m, e.s / e.n), e.n]) }, notes: [...notes, 'Single games in a narrow situation have few plays; look at the pattern, not one week.'], plays: [] };
  }
  if (BYG[args.by] && team) {
    const rowsBy = [];
    for (const [label, k] of BYG[args.by]) {
      const f = FILTERS[k][1]; const mine2 = own.filter(f);
      if (mine2.length < MIN_TEAM) continue;
      const v2 = avgOf(m, mine2);
      const a2 = perTeam(plays, side, m, [...tests, f]); const lg = teams.filter((t) => a2.get(t) && a2.get(t).n >= MIN_RANK).map((t) => ({ t, v: accV(m, a2.get(t)) }));
      lg.sort((a, b) => (goodHigh ? b.v - a.v : a.v - b.v)); const rk = lg.findIndex((x) => x.t === team) + 1;
      rowsBy.push({ label, v: v2, n: mine2.length, rk: rk ? `${ord(rk)} of ${lg.length}` : '-' });
    }
    if (rowsBy.length < 2) return thin(`${teamName(team)} don’t have enough plays in each ${args.by} to compare.`);
    const sorted = [...rowsBy].sort((a, b) => (goodHigh ? b.v - a.v : a.v - b.v));
    return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}${keys.length ? ` ${labelOf(keys)}` : ''} by ${args.by}: best in the ${sorted[0].label} (${fmt(m, sorted[0].v)}), worst in the ${sorted[sorted.length - 1].label} (${fmt(m, sorted[sorted.length - 1].v)}).`,
      line: 'Rank is against every team in that same spot.', table: { head: [args.by[0].toUpperCase() + args.by.slice(1), m.label, 'Plays', 'League rank'], rows: rowsBy.map((r) => [r.label, fmt(m, r.v), r.n, r.rk]) }, notes, plays: [] };
  }
  const me = rows.find((r) => r.team === team);
  const v = own.length >= MIN_TEAM ? avgOf(m, own) : null;
  if (v == null) return thin(`${teamName(team)} only have ${own.length} play${own.length === 1 ? '' : 's'} that fit ${title}, which is too few to rank.${keys.some((k) => ['cold', 'wind', 'hot'].includes(k)) ? ' Weather readings are only in the data for some games, and none of them fit yet.' : ''}`);
  const weeks = [...new Set(own.map((p) => p.week))].sort((a, b) => a - b); const from = weeks[Math.max(0, weeks.length - 3)];
  const rc = own.filter((p) => p.week >= from); const rv = rc.length >= MIN_TEAM && weeks.length >= 4 ? avgOf(m, rc) : null;
  const near = me ? rows.slice(Math.max(0, me.rank - 3), me.rank + 2) : rows.slice(0, 5);
  const oc = teamCode(args.other); const oth = oc && oc !== team ? rows.find((r) => r.team === oc) : null;
  const delta = `${lgAvg == null ? '' : ` The league average is ${fmt(m, lgAvg)}.`}${oth ? ` ${teamName(oc)}: ${fmt(m, oth.value)} over ${oth.n} plays (${ord(oth.rank)}).` : oc ? ` ${teamName(oc)} don’t have enough plays there.` : ''}`;
  return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}${side === 'defense' && !m.flip && !m.neutral ? ' allowed' : ''}${keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : ''}: ${fmt(m, v)} over ${own.length} plays${me ? `, ${ord(me.rank)} of ${rows.length}${m.neutral ? ' highest' : ''}` : ''}.`,
    line: `${delta.trim()}${rv != null ? ` Over their last 3 games: ${fmt(m, rv)} (${rc.length} plays).` : ''}`.trim(),
    table: { head: ['#', 'Team', m.label, 'Plays'], rows: near.map((r) => [r.rank, teamName(r.team), fmt(m, r.value), r.n]) },
    notes: own.length < 30 ? [...notes, `Only ${own.length} plays fit, so treat it as a lean, not a fact.`] : notes, plays: [] };
}

// Two situations side by side: "are we better when leading or trailing".
function runVersus(args, { m, metric, side, keys, plays, teams, team }) {
  if (!team) return none('Which team? Try a team name.');
  const [a, b] = filterKeys(args.split);
  if (!a || !b) return none('I need two situations to compare.');
  const one = (k) => {
    const ks = [...new Set([...keys, k])]; const tests = testsFor(ks, plays, teams, side); const acc = perTeam(plays, side, m, tests);
    const rows = teams.map((t) => ({ team: t, ...(acc.get(t) ? { value: accV(m, acc.get(t)), n: acc.get(t).n } : {}) })).filter((r) => r.value != null && r.n >= MIN_RANK);
    const good = m.neutral ? true : metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip;
    rows.sort((x, y) => (good ? y.value - x.value : x.value - y.value)); rows.forEach((r, i) => { r.rank = i + 1; });
    const me = rows.find((r) => r.team === team); const avg = rows.length ? rows.reduce((t, r) => t + r.value, 0) / rows.length : null;
    return { k, me, avg, total: rows.length };
  };
  const A = one(a); const B = one(b);
  if (!A.me || !B.me) return thin(`${teamName(team)} don’t have enough plays in both situations (${A.me ? B.k : A.k}) to compare.`);
  const diff = A.me.value - B.me.value; const unit = m.unit === 'EPA' ? '' : m.unit === 'yds' ? ' yards' : ' points';
  const dv = m.unit === 'EPA' ? `${Math.abs(diff).toFixed(2)} EPA` : m.unit === 'yds' ? `${Math.abs(diff).toFixed(2)} yards` : `${Math.abs(diff).toFixed(1)} points`;
  const better = (m.neutral || (metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip)) ? diff > 0 : diff < 0;
  const lead = Math.abs(diff) < (m.unit === 'EPA' ? 0.03 : m.unit === 'yds' ? 0.15 : 1.5);
  const shared = keys.length ? ` ${labelOf(keys)}` : '';
  return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}${shared}: ${fmt(m, A.me.value)} ${FILTERS[a][0]} (${ord(A.me.rank)} of ${A.total}) against ${fmt(m, B.me.value)} ${FILTERS[b][0]} (${ord(B.me.rank)} of ${B.total}).`,
    line: lead ? 'That is about the same in both situations.' : `${better ? `Better ${FILTERS[a][0]}` : `Better ${FILTERS[b][0]}`}, by ${dv}${unit ? '' : ''}.`,
    table: { head: ['Situation', m.label, 'Plays', 'League rank', 'League avg'], rows: [[FILTERS[a][0], fmt(m, A.me.value), A.me.n, ord(A.me.rank), A.avg == null ? '—' : fmt(m, A.avg)], [FILTERS[b][0], fmt(m, B.me.value), B.me.n, ord(B.me.rank), B.avg == null ? '—' : fmt(m, B.avg)]] },
    notes: ['Built from this season’s regular-season plays. Smaller samples swing more.'], plays: [] };
}

// A made-up index: several measures (each with its own conditions) turned into z-scores and averaged, so a fan can invent "clutch rating".
// parts: "success@third+trailing, explosive@q4, turnovers" ; the sign flips for measures where lower is better.
export function runIndex(args, { teamCode, plays, teams, followed }) {
  const side = args.side === 'defense' ? 'defense' : 'offense';
  const parts = String(args.parts || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4).map((x) => { const [mk, ks] = x.split('@'); const metric = metricKey(mk); return { metric, keys: filterKeys(ks ? ks.split('+') : []) }; });
  if (parts.length < 2) return none('Name at least two measures to combine, like “success rate on third down and explosive plays in the fourth quarter”.');
  const team = teamCode(args.team) || followed;
  const cols = parts.map(({ metric, keys }) => {
    const m = BUILD_METRICS[metric]; const acc = perTeam(plays, side, m, testsFor(keys, plays, teams, side));
    const vals = new Map(teams.filter((t) => acc.get(t) && acc.get(t).n >= MIN_RANK).map((t) => [t, accV(m, acc.get(t))]));
    const xs = [...vals.values()]; const mean = xs.reduce((a, b) => a + b, 0) / (xs.length || 1); const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length || 1)) || 1;
    const good = m.neutral ? true : metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip;
    return { metric, keys, m, vals, mean, sd, sign: good ? 1 : -1 };
  });
  const rows = teams.map((t) => { const zs = cols.map((c) => (c.vals.has(t) ? c.sign * (c.vals.get(t) - c.mean) / c.sd : null)); return zs.every((z) => z != null) ? { team: t, z: zs.reduce((a, b) => a + b, 0) / zs.length, zs } : null; }).filter(Boolean);
  if (!rows.length) return none('Not enough plays to build that index for any team.');
  rows.sort((a, b) => b.z - a.z); rows.forEach((r, i) => { r.rank = i + 1; r.score = Math.round(Math.max(1, Math.min(99, 50 + r.z * 25))); });
  const me = rows.find((r) => r.team === team); const label = String(args.name || '').slice(0, 40) || 'Custom index';
  const near = me ? rows.slice(Math.max(0, me.rank - 3), me.rank + 2) : rows.slice(0, 5);
  const desc = cols.map((c) => `${c.m.label}${c.keys.length ? ` ${labelOf(c.keys)}` : ''}`).join(' + ');
  const head = me ? `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}rank ${ord(me.rank)} of ${rows.length} on ${label}: ${me.score} out of 100 (50 is average).` : `${teamName(rows[0].team)} lead on ${label}: ${rows[0].score} out of 100.`;
  return { headline: head, line: me ? cols.map((c, i) => `${c.m.label}${c.keys.length ? ` ${labelOf(c.keys)}` : ''}: ${fmt(c.m, c.vals.get(team))} (${me.zs[i] >= 0 ? 'above' : 'below'} average)`).join('; ') + '.' : '',
    table: { head: ['#', 'Team', 'Index', ...cols.map((c) => c.m.label)], rows: near.map((r) => [r.rank, teamName(r.team), r.score, ...cols.map((c) => fmt(c.m, c.vals.get(r.team)))]) },
    notes: [`${label} is an average of how far each part sits above or below the league (in standard deviations): ${desc}. It is a new stat made from your question, not an official one, and every part counts equally.`], plays: [] };
}

// Read a stat out of plain words: which measure, which stacked conditions, which side. Returns null unless it is a real build.
const METRIC_WORDS = [
  ['success', /\bsuccess rate\b/], ['explosive', /\bexplosive( play)?s?( rate)?\b|\bbig plays?\b/], ['conversion', /\bconversion( rate)?\b|\bconvert\w*\b/], ['turnovers', /\bturn(s|ing)? it over\b|\bturnover( rate)?s?\b|\bgiveaways?\b/], ['sacks', /\bsack rate\b|\bsacks? (we |they )?(allow|take|give up|surrender)\w*\b|\bsacks? (do )?(we|they) (allow|take|give up|surrender)\b|\bget sacked\b|\bsacked\b/], ['pressure', /\bpass rush\b/], ['interceptions', /\binterception rate\b|\bint rate\b/],
  ['points', /\btouchdown rate\b|\btd rate\b|\bscoring rate\b|\bscore more\b|\bscores? (more )?touchdowns\b/], ['rating', /\bpasser rating\b|\bqb rating\b|\bquarterback rating\b|(?<!(power|team|true|real|overall|defensive|offensive|strength|elo) )\brating\b/], ['ypa', /\byards per (pass )?attempt\b|\bypa\b/], ['ypc', /\byards per (carry|rush)\b|\bypc\b/], ['comp', /\bcompletion (rate|percentage|pct)\b|\bcomp(letion)? ?%/], ['negative', /\bnegative (play|yardage)s?( rate)?\b|\bloss(es)? of yards? rate\b/], ['stuff', /\bstuff(ed)? rate\b|\bstuffed rate\b|\bget stuffed\b|\bgets stuffed\b|\bstuffed\b/], ['adot', /\bthrow(s|ing)? (deeper|shorter|the deepest|deep(est)?)\b|\bdeeper\b|\bdeepest\b|\badot\b|\baverage depth of target\b|\bair yards per (attempt|throw)\b/], ['deeprate', /\b(percent\w*|how often|share|rate)\b.*\b(passes|throws?|attempts)\b.*\b(20|twenty)\+? (or more )?(air )?yards\b|\b(percent\w*|how often)\b.*\b(travel|go|thrown|throws?)\b.*\b(20|twenty)\+? (or more )?air yards\b/], ['explosive', /\b(percent\w*|how often|share)\b.*\b(runs|carries|rushes)\b.*\b(go|gain|went|goes|gains)\b.*\b(for )?(10|ten)\+? (or more )?yards\b/], ['yacsum', /\b(how many|total|most|more|fewest|least)\b.*\byards after (the )?catch\b|\byards after (the )?catch (total|so far)\b/], ['yac', /\byac\b|\byards after (the )?catch\b/], ['pressure', /\bpressure rate\b|\bhow often (do )?(we|they) (pressure|get pressure)\b/], ['ypp', /\byards per (play|try)\b|\bypp\b/], ['passrate', /\bpass rate\b|\b(do )?(we|they) (pass|throw) (more|less|a lot more|so much more)\b|\bpass more\b|\bthrow more\b|\bhow often (do )?(we|they) (pass|throw)\b|\bpass(ing)? percentage\b/], ['firstdown', /\bfirst.?down rate\b/],
  ['passrate', /\bhow often (do )?(we|they) (pass|throw)\b|\bhow much (do )?(we|they) (pass|throw)\b|\bpass rate\b|\bpass more\b|\bthrow more\b/], ['runrate', /\brun rate\b|\bhow often (do )?(we|they) run\b|\bhow much (do )?(we|they) run\b|\brun more\b/], ['yardsum', /\b(most|more|fewest|least) (receiving |rushing |passing )?yards\b/], ['tdsum', /\b(most|more) (receiving |rushing |passing )?(touchdowns|tds)\b/], ['goforit', /\bgo(es|ing)? for it\b|\bgo.for.it\b|\bfourth.down (aggression|attempts?)\b/], ['count', /\b(most|more|fewest|least) (\w+ ){0,3}?(targets|carries|touches|rushes|rushing attempts|pass attempts|dropbacks|receptions|catches)\b/],
  ['pass', /\bpassing (offen[sc]e|game|attack)\b|\bpass (offen[sc]e|defen[sc]e)\b|\bsecondary\b/], ['rush', /\brushing (offen[sc]e|game|attack)\b|\brun (game|defen[sc]e)\b|\bground game\b/],
  ['rush', /\bepa (per|on|for) (rush|run|carry)\b|\brushing epa\b|\brun(ning)? epa\b/], ['pass', /\bepa (per|on|for) (pass|dropback|throw)\b|\bpassing epa\b/], ['epa', /\bepa\b|\bexpected points\b|\befficien\w+\b/],
];
export const metricOf = (lc) => (METRIC_WORDS.find(([, re]) => re.test(lc)) || [])[0];
export function parseBuild(lc, opt = {}) {
  if (/\bpass rushers?\b/.test(lc)) return null;
  const lcm = lc.replace(/\b(after|off) (a |an |the |our |their )?(defensive |offensive )?(turnover|takeaway|giveaway|interception|fumble)s?\b/g, ' ');
  let metric = (METRIC_WORDS.find(([, re]) => re.test(lcm)) || [])[0];
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc) && !((metric === 'passrate' || metric === 'runrate') && (k === 'run' || k === 'pass'))).map(([k]) => k);
  if (filters.includes('deep') || filters.includes('shortpass')) { const i = filters.indexOf('pass'); if (i >= 0) filters.splice(i, 1); }
  // "How do we do on third and long when down by a touchdown": no measure named, so use EPA per play (efficiency).
  const ROLEW = /\b(quarterbacks?|qbs?|throwers?|running ?backs?|backs|rbs?|receivers?|wideouts?|wrs?|tight ends?)\b|\b(best|top|worst|leading) (back|receiver|rb|wr|wideout|tight end|qb)\b|\b(who|which)\b.*\b(on our team|on the team|for us|do we have|we have)\b|\b(who|which \w+) (has|have|had|leads?|gets?) (the )?(most|more|fewest) (\w+ ){0,3}?(targets|receptions|catches|carries|touchdowns|rushing attempts)\b/;
  const CMP = /\b(compare|compared (to|with)|stack up|versus|vs\.?)\b|\bhow much (better|worse)\b|\b(better|worse)\b.*\bthan\b/.test(lc);
  const stat2 = /\b(offen[sc]e|defen[sc]e)\b/.test(lc);
  const guessed = !metric && !/\bhow (many|much|far|long)\b(?! (better|worse))/.test(lc) && filters.length >= 1 && (filters.length >= 2 || opt.force || ROLEW.test(lc) || CMP || filters.some((k) => !['first', 'second', 'early', 'third', 'fourth', 'redzone', 'q4', 'close', 'trailing', 'leading'].includes(k))) && (CMP || /\b(how|better|worse|dangerous|stronger|weaker|perform\w*|efficien\w*|good|bad|doing|best|worst|top)\b/.test(lc) || (stat2 && (filters.length >= 2 || filters.some((k) => !['first', 'second', 'early', 'third', 'fourth', 'redzone', 'q4', 'close', 'trailing', 'leading'].includes(k))))) && (/\b(we|our|us|they|their|offen[sc]e|defen[sc]e|team|teams)\b/.test(lc) || ROLEW.test(lc) || !!opt.hasPlayer || (!!opt.hasTeam && !/\b(yards?|touchdowns?|tds?|points|attempts?|carries|completions?|receptions?|catches|tackles?|wins?|losses|record)\b/.test(lc)));
  if (guessed) metric = 'epa';
  if (['count', 'yardsum', 'tdsum', 'yacsum'].includes(metric) && !ROLEW.test(lc) && !opt.hasPlayer) return null;
  const byk = (lc.match(/\b(?:by|each|every|per) (quarter|down|half|month|distance)\b/) || [])[1];
  if (!metric || (!filters.length && !byk && !((opt.force || opt.hasPlayer) && ['yacsum', 'explosive', 'deeprate', 'adot', 'ypa', 'ypc', 'comp', 'yac', 'rating', 'goforit', 'runrate', 'passrate'].includes(metric)))) return null;
  const novel = /\bsacks? (do )?(we|they) (allow|take|give up)\b/.test(lc) || ['goforit', 'rating', 'comp', 'ypa', 'ypc', 'negative', 'stuff', 'adot', 'yac', 'yacsum', 'deeprate', 'explosive', 'pressure'].includes(metric) || filters.some((k) => !['first', 'second', 'early', 'third', 'fourth', 'redzone', 'q4', 'close', 'trailing', 'leading'].includes(k));
  if (!byk && !ROLEW.test(lc) && !CMP && filters.length < 2 && !novel && !lastN(lc) && !/\bsince week \d/.test(lc) && !opt.force) return null; // one common situation is already a team ranking
  if (new Set(filters).size < filters.length) return null;
  const FAM = [['home', 'away'], ['grass', 'turf'], ['cold', 'dome'], ['afterwin', 'afterloss'], ['wins', 'losses'], ['primetime', 'sunday'], ['leading', 'trailing', 'tied', 'close', 'blowout'], ['firsthalf', 'secondhalf', 'q1', 'q2', 'q3', 'q4'], ['first', 'second', 'third', 'fourth', 'early'], ['shotgun', 'undercenter'], ['left', 'middle', 'right'], ['deep', 'shortpass'], ['run', 'pass'], ['vsgood', 'vsbad']];
  const versus = (/\bcompare\b.*\band\b/.test(lc) || /\b(or|vs\.?|versus|compared (to|with)|than|against|better|worse|difference)\b/.test(lc.replace(/\bagainst (good|top|elite|strong|tough|great|better|bad|weak|poor|worst|soft|terrible|bottom|worse)\b/g, '')));
  const fam = versus ? FAM.find((f) => f.filter((k) => filters.includes(k)).length === 2) : null;
  const split = fam ? fam.filter((k) => filters.includes(k)).join(',') : null;
  const shared = split ? filters.filter((k) => !split.split(',').includes(k)) : filters;
  const worst = /\b(worst|lowest|get stuffed|gets stuffed|most stuffed)\b/.test(lc) || (/\bmost\b/.test(lc) && ['negative', 'stuff', 'turnovers', 'interceptions'].includes(metric)) || undefined;
  const lowDef = /\b(allow\w*|defen[sc]es?)\b/.test(lc) && /\b(lowest|fewest|least)\b/.test(lc) && !BUILD_METRICS[metric]?.flip && !BUILD_METRICS[metric]?.neutral;
  return { metric, worst: lowDef ? undefined : worst, filters: shared.join(','), split, side: /\bsacks? (do )?(we|they) (allow|take|give up)|\bsacks allowed\b|\bsack rate allowed\b|\bget sacked\b/.test(lc) ? 'offense' : /\b(defense|defence|allow\w*|against us|(?<!(division|conference|good|bad|weak|strong|top|tough) )opponents?(?!.? (territory|half|side))|opposing|they give up|gives? up|pass rush|secondary)\b/.test(lc) ? 'defense' : 'offense', scope: /\b(today|right now|this game|tonight|so far|currently|live)\b/.test(lc) ? 'live' : 'season', last: lastN(lc), since: (lc.match(/\bsince week (\d{1,2})\b/) || [])[1], by: byk || (/\b(week by week|game by game|each week|every week|by week|by game|over the season|over time|has .* (changed|improved|gotten)|(getting|got|gotten) (better|worse)|trend(ing)?|lately|recently)\b/.test(lc) ? 'game' : undefined) };
}

// "Combine third-down success and fourth-quarter explosive plays into one rating": each part gets its own measure and conditions.
export function parseIndex(lc) {
  if (!/\b(combine\w*|blend\w*|composite|my own (stat|rating|index)|(create|make|build|invent|design) (a|an|me a|my own)? ?(new )?(stat|rating|index|score|metric)|clutch (rating|score|index)|index of|rating (of|from|based on))\b/.test(lc)) return null;
  const segs = lc.split(/\b(?:and|plus|with|,|along with|together with)\b|,/).map((x) => x.trim()).filter(Boolean);
  const parts = [];
  for (const seg of segs) {
    const metric = (METRIC_WORDS.find(([, re]) => re.test(seg)) || [])[0];
    if (!metric) continue;
    const ks = FILTER_WORDS.filter(([k, re]) => re.test(seg) && !(metric === 'passrate' && (k === 'run' || k === 'pass'))).map(([k]) => k);
    parts.push(`${metric}${ks.length ? `@${ks.join('+')}` : ''}`);
  }
  if (parts.length < 2) return null;
  return { parts: parts.slice(0, 4).join(','), side: /\b(defense|defence|allow\w*)\b/.test(lc) ? 'defense' : 'offense', name: /\bclutch\b/.test(lc) ? 'Clutch rating' : undefined };
}

// Defender leaderboards: "who has the most sacks on third down when we trail", counted from the defenders listed on each play.
const DEF_STATS = [['sacks', /\bsacks?\b/], ['pressures', /\bpass rush(er|ers|ing)?\b|\bpressures?\b|\bqb hits?\b|\bhits? on the (qb|quarterback)\b/], ['tfl', /\btackles? for (a )?loss\b|\btfls?\b/], ['ints', /\binterceptions?\b|\bpicks?\b/], ['pd', /\bpasses defended\b|\bpass breakups?\b|\bpass deflections?\b/], ['ff', /\bforced fumbles?\b|\bstrip sacks?\b/], ['tackles', /\btackles?\b/]];
export function parseDefender(lc) {
  if (!/\b(who|which|most|leaders?|leads?|top|best|rank\w*|all)\b/.test(lc) && !/\bhow many (forced fumbles?|pass breakups?|passes defended|tackles for (a )?loss|qb hits|pressures)\b/.test(lc)) return null;
  const stat = (DEF_STATS.find(([, re]) => re.test(lc)) || [])[0] || (/\b(ball\w*|balling|cooking|going off|eating|dominat\w*|wrecking|making plays|playing (the )?best)\b/.test(lc) && /\b(defen[sc]e|defender|defensive|d.?line|linebacker|secondary)\b/.test(lc) ? 'pressures' : undefined);
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc) && !['run', 'pass'].includes(k)).map(([k]) => k);
  if (!stat || (!filters.length && !/\b(our|we|us|lions|league|nfl|defenders?|defensive players?|linebackers?|corner\w*|safet\w+|d.?line\w*)\b/.test(lc))) return null;
  return { stat, filters: filters.join(','), last: lastN(lc), since: (lc.match(/\bsince week (\d{1,2})\b/) || [])[1] };
}
