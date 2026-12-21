// Tracked stats: split a team's plays by direction, depth, down, formation, quarter or score, and compare each split with
// the league and with the team's own earlier games. Pure functions on play objects; every number is a plain average.

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// Each dimension: which plays it applies to, the bucket a play falls in, and how to say a bucket in plain words.
export const DIMS = {
  run: { label: 'run direction', min: 20, pick: (p) => p.playType === 'run' && p.runLocation, key: (p) => p.runLocation, say: (k, off) => (off ? `running ${k === 'middle' ? 'up the middle' : `to the ${k}`}` : `runs ${k === 'middle' ? 'up the middle' : `to the ${k}`}`), per: 'carry' },
  pass: { label: 'pass direction', min: 20, pick: (p) => p.playType === 'pass' && p.passLocation, key: (p) => p.passLocation, say: (k, off) => (off ? `throwing to the ${k}` : `passes to the ${k}`), per: 'pass' },
  depth: { label: 'pass depth', min: 20, pick: (p) => p.playType === 'pass' && p.passLength, key: (p) => p.passLength, say: (k) => `${k} passes`, per: 'pass' },
  down: { label: 'down', min: 30, pick: (p) => SCRIM.has(p.playType) && p.down >= 1 && p.down <= 4, key: (p) => String(p.down), say: (k) => `on ${ord(Number(k))} down`, per: 'play' },
  formation: { label: 'formation', min: 30, pick: (p) => (p.playType === 'run' || p.playType === 'pass') && p.shotgun != null, key: (p) => (p.shotgun ? 'shotgun' : 'under center'), say: (k) => `from ${k}`, per: 'play' },
  quarter: { label: 'quarter', min: 30, pick: (p) => SCRIM.has(p.playType) && p.quarter >= 1 && p.quarter <= 4, key: (p) => String(p.quarter), say: (k) => `in the ${ord(Number(k))} quarter`, per: 'play' },
  score: { label: 'score', min: 30, pick: (p) => SCRIM.has(p.playType) && p.scoreDiff != null, key: (p) => (p.scoreDiff > 0 ? 'leading' : p.scoreDiff < 0 ? 'trailing' : 'tied'), say: (k) => `when ${k}`, per: 'play' },
};
const ORDER = { run: ['left', 'middle', 'right'], pass: ['left', 'middle', 'right'], depth: ['short', 'deep'], down: ['1', '2', '3', '4'], formation: ['shotgun', 'under center'], quarter: ['1', '2', '3', '4'], score: ['leading', 'tied', 'trailing'] };

const EPA_SD = 1.3; // typical spread of EPA on one play; used only to tell a real gap from noise

// Average per bucket for plays that carry `dim`. Returns Map(bucket -> { n, epa, ypp, success }).
export function splitBy(plays, dim) {
  const d = DIMS[dim]; const m = new Map();
  for (const p of plays) {
    if (p.epa == null || !d.pick(p)) continue;
    const k = d.key(p); const e = m.get(k) || { n: 0, epa: 0, yds: 0, win: 0 };
    e.n += 1; e.epa += p.epa; e.yds += p.yards || 0; e.win += p.success ? 1 : 0; m.set(k, e);
  }
  for (const e of m.values()) { e.ypp = e.yds / e.n; e.epa /= e.n; e.success = e.win / e.n; }
  return m;
}

// plays: every play of the league. Offense or defense of `team`, in `scope` ({ games: N, opp?, live? }) or the whole season.
export function teamPlays(plays, team, side) { return plays.filter((p) => (side === 'offense' ? p.offense : p.defense) === team); }

// The last N games (or the game against `opp`) of a team, from its own plays. Returns { inScope, rest, games }.
export function scopeGames(mine, { games, opp } = {}) {
  const g = new Map();
  for (const p of mine) if (!g.has(p.gameId)) g.set(p.gameId, { id: p.gameId, week: p.week });
  const order = [...g.values()].sort((a, b) => a.week - b.week);
  let pick;
  if (opp) { const hit = [...order].reverse().find((x) => mine.some((p) => p.gameId === x.id && (p.offense === opp || p.defense === opp))); pick = hit ? [hit] : []; }
  else pick = order.slice(-Math.max(1, Number(games) || 1));
  const ids = new Set(pick.map((x) => x.id));
  return { inScope: mine.filter((p) => ids.has(p.gameId)), rest: mine.filter((p) => !ids.has(p.gameId)), weeks: pick.map((x) => x.week) };
}

// Where `mine` differs from `base` by more than noise. base is a list of plays (league or the team's earlier games).
// Returns rows sorted by how surprising the gap is: { dim, key, n, epa, ypp, baseEpa, baseYpp, z }.
export function standouts(mine, base, dims = Object.keys(DIMS)) {
  const out = [];
  for (const dim of dims) {
    const a = splitBy(mine, dim); const b = splitBy(base, dim); const d = DIMS[dim];
    for (const [key, e] of a) {
      const o = b.get(key);
      if (!o || e.n < d.min * (mine.length < 400 ? 0.5 : 1) || o.n < d.min) continue;
      out.push({ dim, key, n: e.n, epa: e.epa, ypp: e.ypp, success: e.success, baseEpa: o.epa, baseYpp: o.ypp, baseN: o.n, z: (e.epa - o.epa) / (EPA_SD / Math.sqrt(e.n)) });
    }
  }
  return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
}

// How a bucket reads for one side: offense "running to the left", defense "against runs to the left" / "on 3rd down".
export function phrase(dim, key, side) {
  const d = DIMS[dim];
  if (side === 'offense') return d.say(key, true);
  return ['run', 'pass', 'depth'].includes(dim) ? `against ${d.say(key, false)}` : d.say(key, false);
}
export const bucketOrder = (dim) => ORDER[dim];
const s2 = (x) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;
export const fmtEpa = s2;

// One plain sentence for a row. side: 'offense' or 'defense'; name: team name.
export function sentence(r, side, name, against = 'the league') {
  const d = DIMS[r.dim]; const off = side === 'offense';
  const unit = d.per === 'play' ? 'yards per play' : `yards per ${d.per}`;
  const subject = off ? `${name} ${phrase(r.dim, r.key, side)}` : `${name} defense ${phrase(r.dim, r.key, side)}`;
  return `${subject}: ${r.ypp.toFixed(1)} ${unit} and ${s2(r.epa)} EPA per play on ${r.n} plays, versus ${r.baseYpp.toFixed(1)} and ${s2(r.baseEpa)} for ${against}.`;
}
