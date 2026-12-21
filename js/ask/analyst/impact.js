// Player value and injury impact, computed only from the app's own data:
//   value  = what he adds per game when he plays (EPA from his plays + defensive events, scaled by how much he is on the field)
//   impact = value over a replacement, times the chance he misses the game (from his status).
// Units are points per game. This is a model with stated assumptions, not a fact: the answer always says how it was built.

// Chance a player does not play, by ESPN status.
export const MISS = { Out: 1, 'Injured Reserve': 1, Suspension: 1, Doubtful: 0.9, Questionable: 0.35 };

// Offensive linemen and other players with no play-by-play stats are valued by snaps alone: a full-time starter is
// assumed to add this many points per game over his backup. Everyone else is valued from what he does on the field.
export const STARTER_VALUE = { T: 0.35, OT: 0.35, G: 0.25, OG: 0.25, C: 0.3, OL: 0.28, TE: 0.3, FB: 0.1, K: 0.25, P: 0.1 };
// How much of a player's value a replacement is assumed to cover. A backup quarterback is far worse than a backup tackle.
export const REPLACEMENT = { QB: 0.45, RB: 0.35, WR: 0.35, TE: 0.35, DEFAULT: 0.3 };
const OFF_POS = new Set(['QB', 'RB', 'FB', 'WR', 'TE', 'T', 'OT', 'G', 'OG', 'C', 'OL']);

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\b(jr|sr|ii|iii|iv)\b/g, '').replace(/\s+/g, ' ').trim();

// plays: every REG play of the season for all teams. totals: season/<year>.json players [[id,name,pos,team,stats]].
// Returns Map(playerId -> { off, def, usage, games, value }) in points per game played.
export function playerValues(plays, totals) {
  const events = new Map(); // defender code -> { sum, n } of the offense's EPA on plays carrying that code
  let all = 0; let n = 0;
  for (const p of plays) {
    if (p.epa == null) continue;
    all += p.epa; n += 1;
    for (const d of p.defenders || []) { const e = events.get(d.code) || { sum: 0, n: 0 }; e.sum += p.epa; e.n += 1; events.set(d.code, e); }
  }
  const base = all / (n || 1);
  const codeValue = (c) => { const e = events.get(c); return e && e.n >= 15 ? Math.max(0, base - e.sum / e.n) : 0; };
  const off = new Map(); const dfn = new Map(); const teamSnaps = new Map(); const gameSets = new Map();
  for (const p of plays) {
    if (p.epa == null || !p.offense) continue;
    teamSnaps.set(p.offense, (teamSnaps.get(p.offense) || 0) + 1);
    (gameSets.get(p.offense) || gameSets.set(p.offense, new Set()).get(p.offense)).add(p.gameId);
    const pass = p.playType === 'pass';
    // The passer owns the whole dropback (a backup quarterback's own EPA is handled by the replacement level); a target is credited 40% of his catch.
    if (p.passer) off.set(p.passer.id, (off.get(p.passer.id) || 0) + p.epa);
    if (p.receiver) off.set(p.receiver.id, (off.get(p.receiver.id) || 0) + p.epa * (pass && p.passer ? 0.4 : 1));
    if (p.rusher) off.set(p.rusher.id, (off.get(p.rusher.id) || 0) + p.epa);
    for (const d of p.defenders || []) { const v = codeValue(d.code); if (v) dfn.set(d.id, (dfn.get(d.id) || 0) + v); }
  }
  const out = new Map();
  for (const [id, , pos, team, st] of totals) {
    const games = Math.max(1, st.games || 1);
    const offSnaps = st.osn || 0; const defSnaps = st.dsn || 0;
    const perGame = (offSnaps + defSnaps) / games;
    const typical = teamSnaps.get(team) ? teamSnaps.get(team) / Math.max(1, gameSets.get(team)?.size || 15) : 62; // offensive snaps a team plays per game
    const usage = Math.min(1, perGame / (typical || 62));
    const fromPlays = Math.max(0, (off.get(id) || 0)) / games + 0.5 * Math.max(0, (dfn.get(id) || 0)) / games;
    const fromSnaps = (STARTER_VALUE[pos] || 0) * usage;
    // Production tells us more than snaps for anyone who touches the ball or makes tackles; linemen only have snaps.
    const value = STARTER_VALUE[pos] && !(off.get(id) || dfn.get(id)) ? fromSnaps : Math.max(fromPlays, fromSnaps);
    out.set(id, { id, pos, team, games, usage, value, side: OFF_POS.has(pos) ? 'offense' : 'defense' });
  }
  return out;
}

// injuries: fetchInjuries() rows. Returns [{ team, total, rank, items: [{ name, pos, status, value, impact, usage, part }] }], worst first.
export function injuryImpact(injuries, players, values, teamCodes) {
  const byName = new Map();
  for (const p of players) if (p.last >= new Date().getFullYear() - 1) { const k = norm(p.name); (byName.get(k) || byName.set(k, []).get(k)).push(p); }
  const byEspn = new Map(players.filter((p) => p.espn).map((p) => [String(p.espn), p]));
  const teams = new Map(teamCodes.map((c) => [c, []]));
  for (const i of injuries) {
    const w = MISS[i.status];
    if (!w || !teams.has(i.team)) continue;
    const cands = byEspn.get(String(i.espn)) ? [byEspn.get(String(i.espn))] : byName.get(norm(i.name)) || [];
    const p = cands.find((x) => x.team === i.team) || cands[0];
    const v = p && values.get(p.id);
    if (!v || v.value < 0.04) continue;
    const rep = REPLACEMENT[v.pos] ?? REPLACEMENT.DEFAULT;
    teams.get(i.team).push({ name: p.name, pos: v.pos, status: i.status, usage: v.usage, value: v.value, impact: v.value * (1 - rep) * w, part: i.part || null, back: i.back || null });
  }
  const rows = [...teams].map(([team, items]) => ({ team, items: items.sort((a, b) => b.impact - a.impact), total: items.reduce((a, b) => a + b.impact, 0) }));
  rows.sort((a, b) => b.total - a.total);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
