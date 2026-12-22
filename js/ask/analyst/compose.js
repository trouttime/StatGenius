// What a team's yards, touchdowns and points are made of: run vs pass, and ground vs air per game.
import { teamName } from '../describe.js';
import { gamesOf } from './gametable.js';

export function parseCompose(lc) {
  if (/\b(pace|tempo|seconds per play|seconds a play|how fast do we|plays per game|how many plays do we run per game|snaps per game|time of possession|possession per game)\b/.test(lc) && !/\b(when|vs|against|league|rank|he|his|goff|gibbs|in|on|at|during|after|before|explosive|third|first|second|fourth|quarter|half|today|tonight|live|now|yesterday|last night)\b/.test(lc.replace(/\bplays per game\b/, ''))) return { mode: 'pace', side: 'offense' };
  if (/^(who|which player|which (rb|wr|qb|te|running|receiver|quarterback))\b|\b(who has|which player|which team)\b/.test(lc) && !/\bwhich quarter\b/.test(lc)) return null;
  const qm = lc.match(/\bwhich quarter\b.*\b(score|scores|scored|allow|allows|allowed|give up|gives up)\b.*\b(most|fewest|least|best|worst)\b|\bwhich quarter\b.*\b(most|fewest|least)\b.*\bpoints?\b/);
  if (qm && !/\b(he|his|goff|gibbs|brown)\b/.test(lc)) { const defn = /\b(allow\w*|give\w* up|gave up|defense|opponents?)\b/.test(lc); return { mode: 'quarter', side: defn ? 'defense' : 'offense', fewest: /\b(fewest|least|worst)\b/.test(lc) !== defn && /\b(fewest|least|worst)\b/.test(lc) ? true : /\b(fewest|least)\b/.test(lc) }; }
  if (/\b(career|since 20\d\d|all.time|ever|history|last year|league|nfl)\b|\b(he|his|goff|gibbs|brown)\b/.test(lc)) return null;
  const side = /\b(allow\w*|against us|opponents?|defense|give up|gave up)\b/.test(lc) ? 'defense' : 'offense';
  let what = /\btouchdowns?\b|\btds?\b/.test(lc) ? 'td' : /\byards\b/.test(lc) ? 'yards' : null; if (!what) return null;
  const run = /\b(run|runs|running|rushing|ground|rush)\b/.test(lc); const pass = /\b(pass|passes|passing|air|throw|throwing|through the air)\b/.test(lc);
  if (!run && !pass) return null;
  if (/\b(share|percent|percentage|%|fraction|how much of|what part)\b/.test(lc) && !/\bper game\b/.test(lc)) return { what, side, mode: 'share', part: run && !pass ? 'run' : pass && !run ? 'pass' : 'run' };
  if (/\bper game\b|\bon the ground vs\b|\bvs\.? (through )?the air\b|\bground (or|vs\.?|versus|and) (the )?air\b|\bair (or|vs\.?|versus) (the )?ground\b/.test(lc) && what === 'yards') return { what, side, mode: 'pergame' };
  return null;
}
export function runCompose(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const tn = teamName(team); const defn = args.side === 'defense';
  if (args.mode === 'quarter') { const defn = args.side === 'defense'; const seen = new Set(); const by = { 1: 0, 2: 0, 3: 0, 4: 0 }; const games = new Set();
    for (const p of plays) { if ((defn ? p.defense : p.offense) !== team) continue; games.add(p.gameId); const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k); if (!(p.quarter in by)) continue;
      if (p.touchdown && !p.interception && !p.fumbleLost && (p.playType === 'run' || p.playType === 'pass' || p.playType === 'scramble')) by[p.quarter] += 7; else if (p.playType === 'fg' && /\bis good\b/i.test(p.desc || '')) by[p.quarter] += 3; }
    const g = games.size || 1; const rows = [1, 2, 3, 4].map((q) => [q, by[q] / g]).sort((a, b) => (args.fewest ? a[1] - b[1] : b[1] - a[1])); const lab = defn ? 'allow' : 'score';
    return { headline: `${tn} ${lab} ${args.fewest ? 'the fewest' : 'the most'} points in the ${['', '1st', '2nd', '3rd', '4th'][rows[0][0]]} quarter: ${rows[0][1].toFixed(1)} per game.`, line: [1, 2, 3, 4].map((q) => `Q${q} ${(by[q] / g).toFixed(1)}`).join(' · '), table: { head: ['Quarter', `Points ${defn ? 'allowed' : 'scored'} per game`], rows: [1, 2, 3, 4].map((q) => [`Q${q}`, (by[q] / g).toFixed(1)]) }, notes: ['Points are 7 per touchdown and 3 per made field goal in regulation, so they can differ slightly from the final score (extra points, safeties, return scores are not counted).'], plays: [] }; }
  if (args.mode === 'pace') { const mine = gamesOf(plays).filter((g) => g.team === team); if (!mine.length) return { headline: 'I don’t have those games.', notes: [], plays: [], empty: true };
    const pl = mine.reduce((a, g) => a + g.plays, 0); const tp = mine.reduce((a, g) => a + g.top, 0);
    return { headline: `${tn} run ${(pl / mine.length).toFixed(1)} offensive plays a game and hold the ball ${(tp / mine.length).toFixed(1)} minutes, about ${(tp * 60 / pl).toFixed(1)} seconds of possession per play.`, line: `${mine.length} games.`, notes: ['Possession time is estimated from drive clocks, so treat the seconds-per-play number as approximate.'], plays: [] }; }
  if (args.mode === 'pergame') { const gs = gamesOf(plays).filter((g) => g.team === (defn ? g.team : team)); const mine = gs.filter((g) => g.team === team); if (!mine.length) return { headline: 'I don’t have those games.', notes: [], plays: [], empty: true };
    const key = (k) => mine.reduce((a, g) => a + g[k], 0) / mine.length; const rv = key('rushyards'); const pv = key('passyards');
    return { headline: `${tn} average ${rv.toFixed(1)} rushing yards and ${pv.toFixed(1)} passing yards per game (${mine.length} games): ${((rv / (rv + pv)) * 100).toFixed(0)}% on the ground.`, line: 'Passing yards are completed-pass yards (sack yards not subtracted).', notes: [], plays: [] }; }
  const seen = new Set(); let ry = 0; let py = 0; let rt = 0; let pt = 0;
  for (const p of plays) { if ((defn ? p.defense : p.offense) !== team) continue; const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k);
    const td = !!p.touchdown && !p.interception && !p.fumbleLost && !(defn ? false : false);
    if (p.playType === 'run' || p.playType === 'scramble') { ry += p.yards || 0; if (td) rt += 1; } else if (p.playType === 'pass' && p.complete) { py += p.yards || 0; if (td) pt += 1; } }
  const [a, b, un] = args.what === 'td' ? [rt, pt, 'touchdowns'] : [ry, py, 'yards']; const tot = a + b; if (!tot) return { headline: 'There is nothing to split yet.', notes: [], plays: [], empty: true };
  const part = args.part === 'run' ? a : b; const lab = args.part === 'run' ? 'rushing' : 'passing';
  return { headline: `${(part / tot * 100).toFixed(1)}% of ${defn ? `the ${un} ${tn} allow` : `${tn === 'Lions' ? 'the Lions’' : `${tn}’s`} ${un}`} come from ${lab}: ${part} of ${tot}.`, line: `Rushing ${a} · Passing ${b}.`, table: { head: ['', 'Rushing', 'Passing'], rows: [[un, a, b], ['Share', `${(a / tot * 100).toFixed(1)}%`, `${(b / tot * 100).toFixed(1)}%`]] }, notes: ['Offensive touchdowns on scrimmage plays only (no returns).'], plays: [] };
}
