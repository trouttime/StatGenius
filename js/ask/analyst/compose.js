// What a team's yards, touchdowns and points are made of: run vs pass, and ground vs air per game.
import { teamName } from '../describe.js';
import { gamesOf } from './gametable.js';

export function parseCompose(lc) {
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
