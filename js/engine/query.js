// Runs a query object (spec 6a) against plays. No text handling here.
import { STADIUMS } from '../ask/filters.js';
import { statLine, redZoneDrives, isRushPlay, isExplosive, sum } from './metrics.js';

const SCRIMMAGE = new Set(['run', 'pass', 'sack', 'scramble', 'kneel', 'spike']);

export function rolePlays(plays, subject, role) {
  if (!subject) return plays.filter((p) => SCRIMMAGE.has(p.playType));
  if (subject.kind === 'team') {
    const side = role === 'defense' ? 'defense' : 'offense';
    return plays.filter((p) => p[side] === subject.id && SCRIMMAGE.has(p.playType));
  }
  const id = subject.id;
  if (role === 'passer') return plays.filter((p) => p.passer?.id === id && ['pass', 'sack', 'spike'].includes(p.playType));
  if (role === 'receiver') return plays.filter((p) => p.receiver?.id === id && p.playType === 'pass');
  return plays.filter((p) => p.rusher?.id === id && isRushPlay(p));
}

const inSet = (v, want) => (Array.isArray(want) ? want.includes(v) : v === want);
export function isHoliday(date, name) {
  if (!date) return false;
  const [y, m, d] = date.split('-').map(Number);
  if (name === 'christmas') return m === 12 && (d === 25 || d === 24);
  if (name === 'newyear') return (m === 1 && d === 1) || (m === 12 && d === 31);
  return m === 11 && d >= 22 && d <= 28 && new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 4;
}

export function atStadium(stadium, said) {
  const names = STADIUMS.find(([s]) => s === said)?.[1] || [said];
  return !!stadium && names.some((n) => stadium.toLowerCase().includes(n));
}

// "After a Goff completion": each play is linked to the snap before it on the same drive (see linkPrevious).
export function afterMatch(prev, v) {
  if (!prev) return false;
  if (v.type === 'pass' && !['pass', 'sack', 'spike'].includes(prev.playType)) return false;
  if (v.type === 'passOnly' && prev.playType !== 'pass') return false;
  if (v.type === 'run' && !isRushPlay(prev)) return false;
  if (v.type === 'sack' && prev.playType !== 'sack') return false;
  if (v.complete != null && (prev.playType !== 'pass' || !!prev.complete !== v.complete || prev.interception)) return false;
  if (v.by && ![prev.passer?.id, prev.rusher?.id, prev.receiver?.id].includes(v.by)) return false;
  if (v.firstDown && !prev.firstDown) return false;
  if (v.explosive && !isExplosive(prev)) return false;
  if (v.negative && !((prev.yards ?? 0) <= 0 && prev.playType !== 'pass' || prev.playType === 'sack' || prev.playType === 'pass' && !prev.complete)) return false;
  if (v.loss && !((prev.yards ?? 0) < 0)) return false;
  if (v.minYards != null && !((prev.yards ?? 0) >= v.minYards && (prev.playType !== 'pass' || prev.complete))) return false;
  return true;
}

// Sets p.prev to the play just before p by the same offense on the same drive (null for a drive's first snap).
export function linkPrevious(plays) {
  const games = new Map();
  plays.forEach((p, i) => { const k = `${p.gameId}|${p.offense}`; if (!games.has(k)) games.set(k, []); games.get(k).push([p, i]); });
  for (const list of games.values()) {
    list.sort((a, b) => (a[0].quarter - b[0].quarter) || ((b[0].clockSec ?? 0) - (a[0].clockSec ?? 0)) || a[1] - b[1]);
    let last = null;
    for (const [p] of list) {
      p.prev = last && last.drive === p.drive && last.drive != null ? last : null;
      if (['run', 'pass', 'sack', 'scramble'].includes(p.playType)) last = p;
    }
  }
  return plays;
}

const sd = (p, side) => (side === 'defense' ? -p.scoreDiff : p.scoreDiff);
const TESTS = {
  after: (p, v) => afterMatch(p.prev, v),
  week: (p, v) => p.week === v,
  weekMin: (p, v) => p.week >= v, weekMax: (p, v) => p.week <= v,
  holiday: (p, v) => isHoliday(p.date, v),
  stadium: (p, v) => atStadium(p.stadium, v),
  team: (p, v) => p.offense === v,
  playType: (p, v) => (v === 'run' ? isRushPlay(p) : ['pass', 'sack', 'spike'].includes(p.playType)),
  runLocation: (p, v) => p.playType === 'run' && inSet(p.runLocation, v),
  runGap: (p, v) => p.playType === 'run' && inSet(p.runGap, v),
  passLength: (p, v) => p.passLength === v,
  passLocation: (p, v) => p.passLocation === v,
  down: (p, v) => inSet(p.down, v),
  toGoMin: (p, v) => p.toGo >= v,
  toGoMax: (p, v) => p.toGo <= v,
  quarter: (p, v) => inSet(p.quarter, v),
  half: (p, v) => (v === 1 ? p.quarter <= 2 : p.quarter === 3 || p.quarter === 4),
  redZone: (p) => p.yardline100 <= 20,
  insideYd: (p, v) => p.yardline100 <= v,
  // Plays store the offense's score difference; a defense leads when the offense trails.
  trailBy: (p, v, side) => p.scoreDiff != null && sd(p, side) <= -v,
  leadBy: (p, v, side) => p.scoreDiff != null && sd(p, side) >= v,
  closeGame: (p, v) => p.scoreDiff != null && Math.abs(p.scoreDiff) <= v,
  goalLine: (p) => p.yardline100 <= 5,
  goalToGo: (p) => p.toGo >= p.yardline100,
  twoMinute: (p) => (p.quarter === 2 || p.quarter === 4) && p.clockSec <= 120,
  scoreState: (p, v, side) => p.scoreDiff != null && (v === 'leading' ? sd(p, side) > 0 : v === 'trailing' ? sd(p, side) < 0 : p.scoreDiff === 0),
  shotgun: (p, v) => p.shotgun === v,
  noHuddle: (p, v) => p.noHuddle === v,
  home: (p, v, side) => (side === 'defense' ? !p.isHome : p.isHome) === v,
  roof: (p, v) => (v === 'indoor' ? ['dome', 'closed'] : ['outdoors', 'open']).includes(p.roof),
  surface: (p, v) => !!p.surface && (v === 'grass' ? /grass/.test(p.surface) : !/grass/.test(p.surface)),
  tempMax: (p, v) => p.tempF != null && p.tempF <= v,
  tempMin: (p, v) => p.tempF != null && p.tempF >= v,
  windMin: (p, v) => p.windMph != null && p.windMph >= v,
  opponent: (p, v, side) => (side === 'defense' ? p.offense : p.defense) === v,
  division: (p) => p.division,
  primetime: (p) => p.primetime === true, weekday: (p, v) => p.weekday === v,
  month: (p, v) => (Array.isArray(v) ? v.includes(p.month) : p.month === v),
  kickoff: (p, v) => p.kickoff === v,
  afterBye: (p, v, side) => (p.restDays?.[side === 'defense' ? p.defense : p.offense] ?? 0) >= 13,
  playoffs: (p) => p.seasonType !== 'REG',
  round: (p, v) => p.seasonType === v,
  afterLoss: (p, v, side) => p.prevResult?.[side === 'defense' ? p.defense : p.offense] === 'L',
  afterWin: (p, v, side) => p.prevResult?.[side === 'defense' ? p.defense : p.offense] === 'W',
  marginWin: (p, v, side) => (p.margin?.[side === 'defense' ? p.defense : p.offense] ?? -Infinity) >= v,
  marginLoss: (p, v, side) => (p.margin?.[side === 'defense' ? p.defense : p.offense] ?? Infinity) <= -v,
  result: (p, v, side) => { const m = p.margin?.[side === 'defense' ? p.defense : p.offense]; return m != null && (v === 'W' ? m > 0 : v === 'L' ? m < 0 : m === 0); },
  yardsMin: (p, v) => (p.playType !== 'pass' || p.complete) && p.yards >= v,
  yardsMax: (p, v) => p.yards <= v,
  explosive: (p) => isExplosive(p),
  touchdown: (p) => p.touchdown && !p.interception && !p.fumbleLost,
};

// A filter value may be a set ("against the Packers, Bears and Vikings"): any member counts.
const passes = (test, p, v, role) => (Array.isArray(v) ? v.some((one) => test(p, one, role)) : test(p, v, role));
TESTS.not = (p, v, role) => !Object.entries(v).every(([k, val]) => TESTS[k] && passes(TESTS[k], p, val, role));

export function applyFilters(plays, filters, role) {
  return Object.entries(filters).reduce((list, [k, v]) => list.filter((p) => passes(TESTS[k], p, v, role)), plays);
}

export function gameList(plays) {
  const seen = new Map();
  for (const p of plays) if (!seen.has(p.gameId)) seen.set(p.gameId, `${p.season}-${String(p.week).padStart(2, '0')}`);
  return [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([id]) => id);
}

// Narrow role plays to the scope. ctx: { season, live }.
export function applyScope(plays, scope, ctx) {
  if (scope.kind === 'season') return plays.filter((p) => p.season === (scope.season || ctx.season));
  if (scope.kind === 'seasons') return plays.filter((p) => p.season >= scope.from && p.season <= (scope.to || ctx.season));
  if (scope.kind === 'lastN') {
    const keep = new Set(gameList(plays).slice(-scope.n));
    return plays.filter((p) => keep.has(p.gameId));
  }
  if (scope.kind === 'game') return plays.filter((p) => p.gameId === scope.gameId);
  return plays;
}

// Receivers' share of their team's attempts in the same games.
export function targetShare(targets, teamPlays) {
  const games = new Set(targets.map((p) => p.gameId));
  const att = teamPlays.filter((p) => games.has(p.gameId) && p.playType === 'pass').length;
  return att ? (100 * targets.length) / att : null;
}

export const LEADER_STATS = {
  touches: (l) => l.length, carries: (l) => l.length, targets: (l) => l.length,
  yards: (l) => sum(l.filter((p) => p.playType !== 'pass' || p.complete), (p) => p.yards),
  tds: (l) => l.filter((p) => p.touchdown).length,
  explosive: (l) => l.filter(isExplosive).length,
  firstDowns: (l) => l.filter((p) => p.firstDown).length,
  catches: (l) => l.filter((p) => p.complete).length,
};

// Who on a team has the most of something. `who` limits it to ball carriers or receivers.
export function leaders(plays, stat, who) {
  const map = new Map();
  const add = (player, p) => {
    if (!player) return;
    const row = map.get(player.id) || map.set(player.id, { id: player.id, name: player.name, plays: [] }).get(player.id);
    row.plays.push(p);
  };
  for (const p of plays) {
    if (who !== 'receiver' && who !== 'passer' && isRushPlay(p) && p.playType !== 'kneel') add(p.rusher, p);
    if (who === 'passer') { if (p.playType === 'pass') add(p.passer, p); continue; }
    if (who !== 'rusher' && p.playType === 'pass') add(p.receiver, p);
  }
  return [...map.values()].map((r) => ({ ...r, value: LEADER_STATS[stat](r.plays) }))
    .sort((a, b) => b.value - a.value || b.plays.length - a.plays.length);
}

// Conditions on the whole game. "The last 5 games vs the Vikings" means the last five meetings, and "the last time they played on
// Thanksgiving" the last Thanksgiving game, so these narrow the games before the last N are taken.
const GAME_KEYS = ['opponent', 'home', 'week', 'weekMin', 'weekMax', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'month', 'primetime', 'division',
  'playoffs', 'round', 'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'weekday', 'kickoff', 'result'];
export function scopedPlays(plays, q, ctx) {
  let base = rolePlays(plays, q.subject, q.role);
  if (q.scope.kind === 'lastN') base = applyFilters(base, Object.fromEntries(Object.entries(q.filters).filter(([k]) => GAME_KEYS.includes(k))), q.role);
  return applyScope(base, q.scope, ctx);
}

export function runQuery(plays, q, ctx) {
  const scoped = scopedPlays(plays, q, ctx);
  const list = applyFilters(scoped, q.filters, q.role);
  const line = statLine(list, q.role);
  return {
    plays: list, line, sample: line.n + (q.role === 'passer' ? line.sacks : 0), lowSample: line.n < 10,
    games: gameList(list).length, redZone: q.subject?.kind === 'team' ? redZoneDrives(scoped) : playerRedZone(scoped, q.role),
    // Plays that cannot be judged because the condition was never recorded.
    unknown: (q.filters.tempMax != null || q.filters.tempMin != null || q.filters.windMin != null)
      ? gameList(scoped.filter((p) => p.tempF == null && !['dome', 'closed'].includes(p.roof))).length : 0,
  };
}

// A player has no drives of his own: count his plays inside the 20 and how many ended in a touchdown.
function playerRedZone(plays, role) {
  const inside = plays.filter((p) => p.yardline100 <= 20 && (p.playType === 'pass' || p.playType === 'run'));
  const tds = inside.filter((p) => p.touchdown && !p.interception && !p.fumbleLost).length;
  return { trips: inside.length, tds, rate: inside.length ? Math.round(1000 * tds / inside.length) / 10 : null, plays: true, role };
}
