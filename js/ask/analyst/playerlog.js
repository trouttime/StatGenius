// A game log for every player (rushing, receiving, passing and touchdown lines per game), so questions about a player's games share one table:
// "how many games has Gibbs rushed for 100 yards", "who is our most consistent receiver", "how many games did Goff throw 3 touchdowns".
const KEYS = ['rushatt', 'rushyds', 'rushtd', 'tgt', 'rec', 'recyds', 'rectd', 'passatt', 'passcomp', 'passyds', 'passtd', 'ints'];
export function buildPlayerLog(plays) {
  const g = new Map(); const seen = new Set();
  const row = (who, p) => { if (!who?.id) return null; const k = `${who.id}|${p.gameId}`; let e = g.get(k); if (!e) { e = { id: who.id, name: who.name, team: p.offense, week: p.week, opp: p.defense, gameId: p.gameId }; for (const f of KEYS) e[f] = 0; g.set(k, e); } return e; };
  for (const p of plays) {
    const key = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.offense}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(key)) continue; seen.add(key);
    const td = !!p.touchdown && !p.interception && !p.fumbleLost;
    if (p.playType === 'run' || p.playType === 'scramble') { const r = row(p.rusher || p.passer, p); if (r) { r.rushatt += 1; r.rushyds += p.yards || 0; if (td) r.rushtd += 1; } }
    else if (p.playType === 'pass') {
      const q = row(p.passer, p); if (q) { q.passatt += 1; if (p.complete) { q.passcomp += 1; q.passyds += p.yards || 0; } if (td) q.passtd += 1; if (p.interception) q.ints += 1; }
      const r = row(p.receiver, p); if (r) { r.tgt += 1; if (p.complete) { r.rec += 1; r.recyds += p.yards || 0; if (td) r.rectd += 1; } }
    }
  }
  return [...g.values()].map((e) => ({ ...e, td: e.rushtd + e.rectd + e.passtd, scrimyds: e.rushyds + e.recyds }));
}
const cache = new WeakMap();
export const logOf = (plays) => { if (!cache.has(plays)) cache.set(plays, buildPlayerLog(plays)); return cache.get(plays); };
