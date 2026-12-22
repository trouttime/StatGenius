// One row per team per game, with numbers a fan might ask about (points, yards, turnovers, time of possession, biggest lead, opponent quality).
// Everything is built from plays, so any new question about "games where ..." can reuse it instead of getting its own code.
const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const lost = (p) => !!(p.interception || p.fumbleLost);
const gsl = (p) => p.gameSecLeft ?? 0;
const made = (p) => p.playType === 'fg' && /\bis good\b/i.test(p.desc || '');

export function buildGameTable(plays) {
  const by = new Map(); const seen = new Set();
  for (const p of plays) {
    if (!p.gameId) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.offense}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k);
    if (!by.has(p.gameId)) by.set(p.gameId, []); by.get(p.gameId).push(p);
  }
  const rows = [];
  for (const [id, list] of by) {
    const teams = [...new Set(list.flatMap((p) => [p.offense, p.defense]).filter(Boolean))]; if (teams.length !== 2) continue;
    const ordered = [...list].sort((a, b) => gsl(b) - gsl(a)); const half = ordered.find((p) => p.quarter === 3 && p.scoreDiff != null); const first = ordered.find((p) => p.scoreDiff != null && p.scoreDiff !== 0);
    for (const T of teams) {
      const m = list.find((p) => p.margin?.[T] != null)?.margin[T]; if (m == null) continue; const O = teams.find((x) => x !== T);
      const mine = list.filter((p) => p.offense === T); const theirs = list.filter((p) => p.defense === T); const sc = mine.filter((p) => SCRIM.has(p.playType)); const view = (p) => (p.offense === T ? p.scoreDiff : -p.scoreDiff);
      const pts = (ps) => ps.reduce((a, p) => a + (made(p) ? 3 : p.touchdown && !lost(p) ? 7 : 0), 0);
      const def = list.filter((p) => p.defense === T && p.touchdown && lost(p)).length * 7; const oDef = list.filter((p) => p.offense === T && p.touchdown && lost(p)).length * 7;
      const pf = pts(mine) + def; const pa = pts(theirs) + oDef;
      const diffs = list.filter((p) => p.scoreDiff != null).map(view); const drives = new Map();
      for (const p of mine) { if (p.drive == null || !SCRIM.has(p.playType)) continue; const e = drives.get(p.drive) || { a: gsl(p), b: gsl(p) }; e.a = Math.max(e.a, gsl(p)); e.b = Math.min(e.b, gsl(p)); drives.set(p.drive, e); }
      const third = sc.filter((p) => p.down === 3);
      rows.push({ id, week: list[0].week, team: T, opp: O, home: list.some((p) => p.offense === T && p.isHome === true) || list.some((p) => p.defense === T && p.isHome === false), margin: m, win: m > 0, pf, pa,
        yards: sc.reduce((a, p) => a + (p.yards || 0), 0), rushyards: sc.filter((p) => p.playType === 'run' || p.playType === 'scramble').reduce((a, p) => a + (p.yards || 0), 0), passyards: sc.filter((p) => p.playType === 'pass' && p.complete).reduce((a, p) => a + (p.yards || 0), 0),
        plays: sc.length, turnovers: mine.filter(lost).length, takeaways: theirs.filter(lost).length, sacks: mine.filter((p) => p.playType === 'sack').length, sacksmade: theirs.filter((p) => p.playType === 'sack').length,
        explosive: mine.filter((p) => (p.playType === 'pass' && p.complete && p.yards >= 20) || (p.playType === 'run' && p.yards >= 10)).length, thirdrate: third.length >= 6 ? third.filter((p) => p.firstDown || p.touchdown).length / third.length * 100 : null,
        top: [...drives.values()].reduce((a, d) => a + (d.a - d.b) + 5, 0) / 60, maxlead: Math.max(0, ...diffs), maxdeficit: Math.max(0, ...diffs.map((d) => -d)),
        pf1h: pts(mine.filter((p) => p.quarter <= 2)), pa1h: pts(theirs.filter((p) => p.quarter <= 2)),
        halfdiff: half ? view(half) : null, scoredfirst: first ? view(first) > 0 : null });
    }
  }
  const rec = new Map(); for (const r of rows) { const e = rec.get(r.team) || { w: 0, n: 0 }; e.w += r.win ? 1 : 0; e.n += 1; rec.set(r.team, e); }
  for (const r of rows) { const e = rec.get(r.opp); r.oppwin = e ? e.w / e.n : null; }
  return rows;
}
// Cached per plays array so repeated questions in one session don't rebuild it.
const cache = new WeakMap();
export function gamesOf(plays) { if (!cache.has(plays)) cache.set(plays, buildGameTable(plays)); return cache.get(plays); }
