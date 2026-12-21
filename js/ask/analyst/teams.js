// Team-level analysis on plays: every number is a plain average over real plays, filtered to a situation.
// Rank 1 is always "best": for offense higher is better, for defense lower (what the opponent got) is better.

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);

// Situations a fan might name. Each is a filter over one play.
export const SITUATIONS = {
  all: { label: '', test: () => true },
  early: { label: 'on early downs', test: (p) => p.down === 1 || p.down === 2 },
  third: { label: 'on third down', test: (p) => p.down === 3 },
  fourth: { label: 'on fourth down', test: (p) => p.down === 4 },
  redzone: { label: 'in the red zone', test: (p) => p.yardline100 != null && p.yardline100 <= 20 },
  late: { label: 'in the fourth quarter', test: (p) => p.quarter === 4 },
  close: { label: 'in close games (within 8 points)', test: (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) <= 8 },
  trailing: { label: 'when trailing', test: (p) => p.scoreDiff != null && p.scoreDiff < 0 },
  leading: { label: 'when leading', test: (p) => p.scoreDiff != null && p.scoreDiff > 0 },
};

// Metrics. higherBetter is from the offense's point of view; min is the smallest number of plays worth ranking.
export const METRICS = {
  epa: { label: 'EPA per play', unit: 'EPA', pick: (p) => SCRIM.has(p.playType) && p.epa != null, val: (p) => p.epa, min: 40 },
  pass: { label: 'EPA per pass play', unit: 'EPA', pick: (p) => (p.playType === 'pass' || p.playType === 'sack' || p.playType === 'scramble') && p.epa != null, val: (p) => p.epa, min: 30 },
  rush: { label: 'EPA per rush', unit: 'EPA', pick: (p) => p.playType === 'run' && p.epa != null, val: (p) => p.epa, min: 25 },
  success: { label: 'success rate', unit: '%', pick: (p) => SCRIM.has(p.playType) && p.success != null, val: (p) => (p.success ? 100 : 0), min: 40 },
  explosive: { label: 'explosive play rate', unit: '%', pick: (p) => (p.playType === 'pass' || p.playType === 'run') && p.yards != null, val: (p) => ((p.playType === 'pass' && p.yards >= 20) || (p.playType === 'run' && p.yards >= 10) ? 100 : 0), min: 40 },
  turnovers: { label: 'turnover rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.interception || p.fumbleLost ? 100 : 0), min: 40, flip: true },
  sacks: { label: 'sack rate', unit: '%', pick: (p) => p.playType === 'pass' || p.playType === 'sack', val: (p) => (p.playType === 'sack' ? 100 : 0), min: 30, flip: true },
  conversion: { label: 'conversion rate', unit: '%', pick: (p) => (p.down === 3 || p.down === 4) && SCRIM.has(p.playType), val: (p) => (p.firstDown || p.touchdown ? 100 : 0), min: 15 },
  points: { label: 'touchdown rate', unit: '%', pick: (p) => SCRIM.has(p.playType), val: (p) => (p.touchdown ? 100 : 0), min: 40 },
};

// For one team and side, the average of a metric over a situation. Returns { value, n } or null when there is too little to say.
export function teamValue(plays, team, side, metric, situation = 'all') {
  const m = METRICS[metric]; const s = SITUATIONS[situation];
  let sum = 0; let n = 0;
  for (const p of plays) {
    if ((side === 'offense' ? p.offense : p.defense) !== team || !m.pick(p) || !s.test(p)) continue;
    sum += m.val(p); n += 1;
  }
  return n >= Math.min(m.min, situation === 'all' ? m.min : Math.ceil(m.min / 2)) ? { value: sum / n, n } : null;
}

// Is a higher number good for this team? Defence wants the opponent's number low; offence wants its own high — except for
// bad things (turnovers, sacks), where the sides swap.
export const goodWhenHigh = (metric, side) => (side === 'offense') !== !!METRICS[metric].flip;

// Every team's value, ranked best first.
export function rankTeams(plays, teams, side, metric, situation = 'all') {
  const high = goodWhenHigh(metric, side);
  const rows = teams.map((team) => ({ team, ...(teamValue(plays, team, side, metric, situation) || {}) })).filter((r) => r.value != null);
  rows.sort((a, b) => (high ? b.value - a.value : a.value - b.value));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

// Format a metric value for people.
export const show = (metric, v) => (METRICS[metric].unit === 'EPA' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : `${v.toFixed(1)}%`);

// A team's EPA per play in each game, in week order, for offense and defense: used to see who is trending.
export function gameLog(plays, team) {
  const g = new Map();
  for (const p of plays) {
    if (!SCRIM.has(p.playType) || p.epa == null) continue;
    const side = p.offense === team ? 'off' : p.defense === team ? 'def' : null;
    if (!side) continue;
    const e = g.get(p.gameId) || { gameId: p.gameId, week: p.week, opp: side === 'off' ? p.defense : p.offense, off: { s: 0, n: 0 }, def: { s: 0, n: 0 } };
    e[side].s += p.epa; e[side].n += 1; g.set(p.gameId, e);
  }
  return [...g.values()].sort((a, b) => a.week - b.week).map((e) => ({ week: e.week, opp: e.opp, off: e.off.n ? e.off.s / e.off.n : null, def: e.def.n ? e.def.s / e.def.n : null }));
}
