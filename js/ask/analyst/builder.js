// Stat builder: any measure, filtered by any stack of conditions ("success rate on third down, when leading, on deep passes"),
// worked out for every team from the real plays, so a brand-new stat can be created from the question. Nothing here is written by a model.
import { teamName } from '../describe.js';
import { METRICS, goodWhenHigh } from './teams.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const dirOf = (p) => p.runLocation || p.passLocation || null;

// Conditions that can be stacked. Every condition is a plain test on one play.
export const FILTERS = {
  first: ['on 1st down', (p) => p.down === 1], second: ['on 2nd down', (p) => p.down === 2], third: ['on 3rd down', (p) => p.down === 3], fourth: ['on 4th down', (p) => p.down === 4],
  early: ['on early downs', (p) => p.down === 1 || p.down === 2], late_down: ['on 3rd or 4th down', (p) => p.down >= 3],
  q1: ['in the 1st quarter', (p) => p.quarter === 1], q2: ['in the 2nd quarter', (p) => p.quarter === 2], q3: ['in the 3rd quarter', (p) => p.quarter === 3], q4: ['in the 4th quarter', (p) => p.quarter === 4],
  firsthalf: ['in the first half', (p) => p.quarter <= 2], secondhalf: ['in the second half', (p) => p.quarter >= 3 && p.quarter <= 4],
  leading: ['when leading', (p) => p.scoreDiff > 0], trailing: ['when trailing', (p) => p.scoreDiff < 0], tied: ['when tied', (p) => p.scoreDiff === 0],
  close: ['in one-score games', (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) <= 8], blowout: ['in blowouts (17+ points)', (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) >= 17],
  redzone: ['in the red zone', (p) => p.yardline100 != null && p.yardline100 <= 20], goalline: ['inside the 5', (p) => p.yardline100 != null && p.yardline100 <= 5],
  ownhalf: ['in their own half', (p) => p.yardline100 != null && p.yardline100 > 50], opphalf: ['past midfield', (p) => p.yardline100 != null && p.yardline100 <= 50],
  short: ['needing 2 or fewer yards', (p) => p.toGo != null && p.toGo <= 2], medium: ['needing 3 to 7 yards', (p) => p.toGo != null && p.toGo >= 3 && p.toGo <= 7], long: ['needing 8 or more yards', (p) => p.toGo != null && p.toGo >= 8],
  shotgun: ['from shotgun', (p) => p.shotgun === true], undercenter: ['under center', (p) => p.shotgun === false],
  left: ['to the left', (p) => dirOf(p) === 'left'], middle: ['up the middle', (p) => dirOf(p) === 'middle'], right: ['to the right', (p) => dirOf(p) === 'right'],
  deep: ['on deep passes', (p) => p.playType === 'pass' && p.passLength === 'deep'], shortpass: ['on short passes', (p) => p.playType === 'pass' && p.passLength === 'short'],
  home: ['at home', () => true], away: ['on the road', () => true], afterwin: ['after a win', () => true], afterloss: ['after a loss', () => true],
  twomin: ['in two-minute situations', (p) => (p.quarter === 2 || p.quarter === 4) && p.clockSec != null && p.clockSec <= 120], nohuddle: ['in no-huddle', (p) => p.noHuddle === true],
  cold: ['in the cold (40°F or below)', (p) => p.tempF != null && p.tempF <= 40], wind: ['in the wind (15+ mph)', (p) => p.windMph != null && p.windMph >= 15], dome: ['in domes', (p) => p.roof === 'dome' || p.roof === 'closed'], outdoors: ['outdoors', (p) => p.roof === 'outdoors'],
  primetime: ['in prime time', (p) => p.primetime === true], division: ['in division games', (p) => p.division === true],
  vsgood: ['against strong opponents (top 10 unit)', () => true], vsbad: ['against weak opponents (bottom 10 unit)', () => true],
  run: ['on runs', (p) => p.playType === 'run'], pass: ['on passes', (p) => p.playType === 'pass' || p.playType === 'sack' || p.playType === 'scramble'],
};
const SYN = { '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', 'first down': 'first', 'second down': 'second', 'third down': 'third', 'fourth down': 'fourth', 'early downs': 'early', 'red zone': 'redzone', redzone: 'redzone',
  'goal line': 'goalline', 'goal-line': 'goalline', 'fourth quarter': 'q4', '4th quarter': 'q4', '1st quarter': 'q1', 'first quarter': 'q1', '2nd quarter': 'q2', 'second quarter': 'q2', '3rd quarter': 'q3', 'third quarter': 'q3',
  'first half': 'firsthalf', 'second half': 'secondhalf', '1st half': 'firsthalf', '2nd half': 'secondhalf', 'one score': 'close', 'close game': 'close', 'close games': 'close', 'under center': 'undercenter', 'short yardage': 'short', 'third and long': 'long', 'long yardage': 'long',
  'deep pass': 'deep', 'good defenses': 'vsgood', 'on the road': 'away', 'at home': 'home', 'two minute': 'twomin', 'two-minute': 'twomin', 'no huddle': 'nohuddle', 'no-huddle': 'nohuddle', 'in the cold': 'cold', 'in the wind': 'wind', 'prime time': 'primetime', 'division games': 'division', 'bad defenses': 'vsbad', 'deep passes': 'deep', 'short pass': 'shortpass', 'short passes': 'shortpass', 'to the left': 'left', 'to the right': 'right', 'up the middle': 'middle', behind: 'trailing', ahead: 'leading', up: 'leading', down: 'trailing' };
export const filterKeys = (x) => [...new Set((Array.isArray(x) ? x : String(x || '').toLowerCase().split(/[,;|]+|\s+and\s+/)).map((s) => String(s).trim().toLowerCase()).map((s) => (FILTERS[s] ? s : SYN[s] || s)).filter((k) => FILTERS[k]))].slice(0, 5);

// Measures: the shared ones plus a few more that only make sense once stacked.
export const BUILD_METRICS = {
  ...METRICS,
  ypp: { label: 'yards per play', unit: 'yds', pick: (p) => SCRIM.has(p.playType) && p.yards != null, val: (p) => p.yards, min: 40 },
  passrate: { label: 'pass rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.playType === 'run' ? 0 : 100), min: 40, neutral: true },
  firstdown: { label: 'first-down rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.firstDown || p.touchdown ? 100 : 0), min: 40 },
  interceptions: { label: 'interception rate', unit: '%', pick: (p) => p.playType === 'pass' || p.playType === 'sack', val: (p) => (p.interception ? 100 : 0), min: 30, flip: true },
};
const METRIC_SYN = { rush: 'rush', run: 'rush', rushing: 'rush', passing: 'pass', yards: 'ypp', yardage: 'ypp', 'yards per play': 'ypp', 'pass rate': 'passrate', 'run rate': 'passrate', tds: 'points', touchdowns: 'points', convert: 'conversion', conversions: 'conversion', 'success rate': 'success', explosives: 'explosive', 'explosive plays': 'explosive', giveaways: 'turnovers', 'first downs': 'firstdown', ints: 'interceptions' };
export const metricKey = (m) => { const s = String(m || '').toLowerCase().trim(); return BUILD_METRICS[s] ? s : METRIC_SYN[s] || 'epa'; };

const fmt = (m, v) => (m.unit === 'EPA' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : m.unit === 'yds' ? `${v.toFixed(2)} yards` : `${v.toFixed(1)}%`);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
// A real answer that says the sample is too small: it should be shown, not fall through to a different reading.
const thin = (headline) => ({ headline, notes: ['Too few plays fit to say anything reliable. Try fewer conditions or the whole season.'], plays: [] });
const MIN_RANK = 12; const MIN_TEAM = 8;

// Opponent-quality filters need to know how good each opponent's unit is: rank 1 = best, from EPA over the whole season.
function opponentRank(plays, teams, side) {
  const opp = side === 'offense' ? 'defense' : 'offense';
  const acc = perTeam(plays, opp, BUILD_METRICS.epa, []);
  const rows = teams.filter((t) => acc.get(t)).map((t) => ({ t, v: acc.get(t).s / acc.get(t).n })).sort((a, b) => (opp === 'defense' ? a.v - b.v : b.v - a.v));
  return new Map(rows.map((r, i) => [r.t, i + 1]));
}
// The play tests for a list of condition keys, with opponent filters filled in.
export function testsFor(keys, plays, teams, side) {
  const needs = keys.some((k) => k === 'vsgood' || k === 'vsbad');
  const rk = needs ? opponentRank(plays, teams, side) : null;
  return keys.map((k) => {
    if (k === 'home' || k === 'away') return (p) => (side === 'offense' ? p.isHome : !p.isHome) === (k === 'home');
    if (k === 'afterwin' || k === 'afterloss') return (p) => p.prevResult?.[side === 'offense' ? p.offense : p.defense] === (k === 'afterwin' ? 'W' : 'L');
    if (side === 'defense' && (k === 'leading' || k === 'trailing')) return (p) => (k === 'leading' ? p.scoreDiff < 0 : p.scoreDiff > 0); // scoreDiff is the offense's view; "when trailing" is about the team asked about
    if (k === 'vsgood') return (p) => (rk.get(side === 'offense' ? p.defense : p.offense) || 99) <= 10;
    if (k === 'vsbad') return (p) => (rk.get(side === 'offense' ? p.defense : p.offense) || 0) >= teams.length - 9;
    return FILTERS[k][1];
  });
}
// Only the games in range: the last N weeks of the data, or since a week number.
export function restrict(plays, args) {
  const last = Number(args.last) || 0; const since = Number(args.since) || 0;
  if (!last && !since) return plays;
  let max = 0; for (const p of plays) if (p.week > max) max = p.week;
  const from = since || max - last + 1;
  return plays.filter((p) => p.week >= from);
}
const labelOf = (keys) => keys.map((k) => FILTERS[k][0]).join(', ');

function perTeam(plays, side, m, tests) {
  const acc = new Map();
  for (const p of plays) {
    const t = side === 'offense' ? p.offense : p.defense;
    if (!t || !m.pick(p) || !tests.every((f) => f(p))) continue;
    const e = acc.get(t) || { s: 0, n: 0 }; e.s += m.val(p); e.n += 1; acc.set(t, e);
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
  const rows = teams.map((t) => ({ team: t, ...(acc.get(t) ? { value: acc.get(t).s / acc.get(t).n, n: acc.get(t).n } : {}) })).filter((r) => r.value != null && r.n >= MIN_RANK);
  const goodHigh = m.neutral ? true : metric in METRICS ? goodWhenHigh(metric, side) : (side === 'offense') !== !!m.flip;
  rows.sort((a, b) => (goodHigh ? b.value - a.value : a.value - b.value)); rows.forEach((r, i) => { r.rank = i + 1; });
  const lgAvg = rows.length ? rows.reduce((a, r) => a + r.value, 0) / rows.length : null;
  const span = args.last ? ` (last ${args.last} games)` : args.since ? ` (since week ${args.since})` : '';
  const notes = [`Built from this season’s regular-season plays${span}: ${title}. ${m.neutral ? 'Ranked from highest to lowest.' : 'Rank 1 is best.'} A team needs at least ${MIN_RANK} plays in the situation to be ranked.`, ...(m.unit === 'EPA' ? ['EPA (expected points added) measures how much each play changed the team’s chance to score.'] : [])];

  if (isLive) {
    const lp = (live?.plays || []).filter((p) => (side === 'offense' ? p.offense : p.defense) === team && m.pick(p) && tests.every((f) => f(p)));
    if (!live || !live.plays?.length) return none('There’s no live game for that team right now.');
    if (lp.length < 3) return thin(`Only ${lp.length} play${lp.length === 1 ? '' : 's'} so far fit ${title}, which is too few to say anything.`);
    const v = lp.reduce((a, p) => a + m.val(p), 0) / lp.length; const season = rows.find((r) => r.team === team);
    return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}today: ${m.label} ${keys.map((k) => FILTERS[k][0]).join(', ')} is ${fmt(m, v)} over ${lp.length} plays${season ? `, against ${fmt(m, season.value)} for the season (${ord(season.rank)} of ${rows.length})` : ''}.`,
      line: 'A handful of plays can swing this a lot.', table: { head: ['', 'Value', 'Plays'], rows: [['Today', fmt(m, v), lp.length], ...(season ? [['Season', fmt(m, season.value), season.n]] : [])] }, notes, plays: [] };
  }

  if (!team) {
    if (!rows.length) return none(`Not enough plays fit ${title} to rank teams.`);
    return { headline: `${teamName(rows[0].team)} ${m.neutral ? 'are highest' : 'lead the league'} in ${title}: ${fmt(m, rows[0].value)} over ${rows[0].n} plays.`, line: `${rows.length} teams ranked.${lgAvg == null ? '' : ` League average ${fmt(m, lgAvg)}.`}`,
      table: { head: ['#', 'Team', m.label, 'Plays'], rows: rows.slice(0, 10).map((r) => [r.rank, teamName(r.team), fmt(m, r.value), r.n]) }, notes, plays: [] };
  }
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
  const me = rows.find((r) => r.team === team);
  const v = own.length >= MIN_TEAM ? own.reduce((a, p) => a + m.val(p), 0) / own.length : null;
  if (v == null) return thin(`${teamName(team)} only have ${own.length} play${own.length === 1 ? '' : 's'} that fit ${title}, which is too few to rank.`);
  const weeks = [...new Set(own.map((p) => p.week))].sort((a, b) => a - b); const from = weeks[Math.max(0, weeks.length - 3)];
  const rc = own.filter((p) => p.week >= from); const rv = rc.length >= MIN_TEAM && weeks.length >= 4 ? rc.reduce((a, p) => a + m.val(p), 0) / rc.length : null;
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
    const rows = teams.map((t) => ({ team: t, ...(acc.get(t) ? { value: acc.get(t).s / acc.get(t).n, n: acc.get(t).n } : {}) })).filter((r) => r.value != null && r.n >= MIN_RANK);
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
    const vals = new Map(teams.filter((t) => acc.get(t) && acc.get(t).n >= MIN_RANK).map((t) => [t, acc.get(t).s / acc.get(t).n]));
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
const FILTER_WORDS = [
  ['first', /\b(1st|first) downs?\b/], ['second', /\b(2nd|second) downs?\b/], ['third', /\b(3rd|third)[- ]downs?\b|\bthird and\b|\b3rd and\b/], ['fourth', /\b(4th|fourth) downs?\b/], ['early', /\bearly downs?\b/],
  ['q1', /\b(1st|first) quarter\b/], ['q2', /\b(2nd|second) quarter\b/], ['q3', /\b(3rd|third) quarter\b/], ['q4', /\b(4th|fourth) quarter\b|\bin the fourth\b|\bcrunch time\b/],
  ['firsthalf', /\b(1st|first) half\b/], ['secondhalf', /\b(2nd|second) half\b/],
  ['leading', /\b(when|while|if|or|vs\.?|versus|than|and) (we.re |they.re |we are |they are )?(leading|ahead|winning|up)\b|\bwith (a|the) lead\b/], ['trailing', /\b(when|while|if|or|vs\.?|versus|than|and) (we.re |they.re |we are |they are )?(trailing|behind|losing)\b|\bor down\b|\bplaying from behind\b/], ['tied', /\bwhen tied\b|\btied game\b/],
  ['close', /\b(one|1)[- ]score\b|\bclose games?\b|\bwithin (one|a) score\b/], ['blowout', /\bblowouts?\b|\bgarbage time\b/],
  ['goalline', /\bgoal.?line\b|\binside the (5|five)\b/], ['redzone', /\bred.?zone\b/], ['ownhalf', /\b(own|their) (half|side of the field)\b/],
  ['short', /\bshort.yardage\b|\bthird and short\b|\b(2|two) (yards )?or (less|fewer)\b/], ['long', /\blong.yardage\b|\b(third|3rd|2nd|second) and long\b|\b(8|eight) (yards )?or more\b/],
  ['shotgun', /\bshotgun\b/], ['undercenter', /\bunder center\b/],
  ['left', /\b(to|off|toward) the left\b|\bleft (side|gap|end|tackle|guard)\b/], ['middle', /\bup the middle\b|\bbetween the tackles\b/], ['right', /\b(to|off|toward) the right\b|\bright (side|gap|end|tackle|guard)\b/],
  ['run', /\b(we|they) (run|rush)\b|\bruns? (to|up|off|from|on|when|in)\b|\brushes\b|\bcarries\b|\brushing\b/], ['pass', /\b(we|they) (pass|throw)\b|\bpass(es|ing)? (to|on|when|in|from)\b|\bthrows? (to|on|when|in)\b/],
  ['home', /\bat home\b|\bhome games?\b/], ['away', /\bon the road\b|\baway games?\b|\bon the road\b|\bwhen (we|they) travel\b/], ['twomin', /\btwo.?minute\b|\b2.?minute\b|\bend of (the )?(half|game)\b|\bhurry.?up\b/], ['nohuddle', /\bno.?huddle\b/],
  ['cold', /\b(in )?(the )?cold\b|\bfreezing\b/], ['wind', /\bin the wind\b|\bwindy\b/], ['dome', /\bin (a )?domes?\b|\bindoors?\b/], ['outdoors', /\boutdoors?\b|\bin the open\b/], ['primetime', /\bprime.?time\b|\bsunday night\b|\bmonday night\b|\bthursday night\b|\bnight games?\b/], ['division', /\bdivision(al)? (games?|opponents?|rivals?)\b|\bin the division\b/],
  ['afterwin', /\bafter (a )?(win|winning)\b|\bcoming off (a )?win\b/], ['afterloss', /\bafter (a )?(loss|losing)\b|\bcoming off (a )?loss\b/],
  ['vsgood', /\bagainst (good|top|elite|strong|tough|great|better)( (10|ten))? (defenses?|offenses?|teams?|units?|opponents?)\b|\bvs\.? (good|top|elite|strong) (defenses?|offenses?|teams?)\b/], ['vsbad', /\bagainst (bad|weak|poor|worst|soft|terrible|bottom|worse)( (10|ten))? (defenses?|offenses?|teams?|units?|opponents?)\b|\bvs\.? (bad|weak|poor) (defenses?|offenses?|teams?)\b/],
  ['deep', /\bdeep (passes|pass|balls?|shots?|throws?)\b|\bdeep\b/], ['shortpass', /\bshort (passes|pass|throws?)\b/],
];
const METRIC_WORDS = [
  ['success', /\bsuccess rate\b/], ['explosive', /\bexplosive( play)?s?( rate)?\b|\bbig plays?\b/], ['conversion', /\bconversion( rate)?\b|\bconvert\w*\b/], ['turnovers', /\bturnover( rate)?s?\b|\bgiveaways?\b/], ['sacks', /\bsack rate\b/], ['interceptions', /\binterception rate\b|\bint rate\b/],
  ['points', /\btouchdown rate\b|\btd rate\b|\bscoring rate\b/], ['ypp', /\byards per (play|attempt|try)\b|\bypp\b/], ['passrate', /\bpass rate\b|\bhow often (do )?(we|they) (pass|throw)\b|\brun rate\b|\bpass(ing)? percentage\b/], ['firstdown', /\bfirst.?down rate\b/],
  ['rush', /\bepa (per|on|for) (rush|run|carry)\b|\brushing epa\b|\brun(ning)? epa\b/], ['pass', /\bepa (per|on|for) (pass|dropback|throw)\b|\bpassing epa\b/], ['epa', /\bepa\b|\bexpected points\b|\befficien\w+\b/],
];
const NUMS = { two: 2, three: 3, four: 4, five: 5, six: 6, few: 3, couple: 2 };
const lastN = (lc) => { const m = lc.match(/\b(?:last|past|previous|recent) (\d{1,2}|two|three|four|five|six|few|couple(?: of)?) (?:games?|weeks?)\b/); if (!m) return undefined; const k = m[1].replace(/ of$/, ''); return Number(k) || NUMS[k]; };
export function parseBuild(lc) {
  const metric = (METRIC_WORDS.find(([, re]) => re.test(lc)) || [])[0];
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc) && !(metric === 'passrate' && (k === 'run' || k === 'pass'))).map(([k]) => k);
  if (filters.includes('deep') || filters.includes('shortpass')) { const i = filters.indexOf('pass'); if (i >= 0) filters.splice(i, 1); }
  if (!metric || !filters.length) return null;
  const novel = filters.some((k) => !['first', 'second', 'early', 'third', 'fourth', 'redzone', 'q4', 'close', 'trailing', 'leading'].includes(k));
  if (filters.length < 2 && !novel && !lastN(lc) && !/\bsince week \d/.test(lc)) return null;
  if (new Set(filters).size < filters.length) return null; // one common situation is already a team ranking
  const FAM = [['leading', 'trailing', 'tied', 'close', 'blowout'], ['firsthalf', 'secondhalf', 'q1', 'q2', 'q3', 'q4'], ['first', 'second', 'third', 'fourth', 'early'], ['shotgun', 'undercenter'], ['left', 'middle', 'right'], ['deep', 'shortpass'], ['run', 'pass'], ['vsgood', 'vsbad']];
  const versus = /\b(or|vs\.?|versus|compared (to|with)|than|against|better|worse|difference)\b/.test(lc.replace(/\bagainst (good|top|elite|strong|tough|great|better|bad|weak|poor|worst|soft|terrible|bottom|worse)\b/g, ''));
  const fam = versus ? FAM.find((f) => f.filter((k) => filters.includes(k)).length === 2) : null;
  const split = fam ? fam.filter((k) => filters.includes(k)).join(',') : null;
  const shared = split ? filters.filter((k) => !split.split(',').includes(k)) : filters;
  return { metric, filters: shared.join(','), split, side: /\b(defense|defence|allow\w*|against us|opponents?|opposing|they give up|gives? up)\b/.test(lc) ? 'defense' : 'offense', scope: /\b(today|right now|this game|tonight|so far|currently|live)\b/.test(lc) ? 'live' : 'season', last: lastN(lc), since: (lc.match(/\bsince week (\d{1,2})\b/) || [])[1], by: /\b(week by week|game by game|each week|every week|by week|by game|over the season|over time|has .* (changed|improved|gotten)|(getting|got|gotten) (better|worse)|trend(ing)?|lately|recently)\b/.test(lc) ? 'game' : undefined };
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
const DEF_STATS = [['sacks', /\bsacks?\b/], ['pressures', /\bpressures?\b|\bqb hits?\b|\bhits? on the (qb|quarterback)\b/], ['tfl', /\btackles? for (a )?loss\b|\btfls?\b/], ['ints', /\binterceptions?\b|\bpicks?\b/], ['pd', /\bpasses defended\b|\bpass breakups?\b|\bpass deflections?\b/], ['ff', /\bforced fumbles?\b|\bstrip sacks?\b/], ['tackles', /\btackles?\b/]];
export function parseDefender(lc) {
  if (!/\b(who|which|most|leaders?|leads?|top|best|rank\w*|all)\b/.test(lc)) return null;
  const stat = (DEF_STATS.find(([, re]) => re.test(lc)) || [])[0];
  const filters = FILTER_WORDS.filter(([k, re]) => re.test(lc) && !['run', 'pass'].includes(k)).map(([k]) => k);
  if (!stat || !filters.length) return null;
  return { stat, filters: filters.join(','), last: lastN(lc), since: (lc.match(/\bsince week (\d{1,2})\b/) || [])[1] };
}
