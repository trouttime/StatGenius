// Situation reports: red zone, fourth-down decisions, pressure, turnovers and drive efficiency. Each one is a short list of
// measures; every measure is computed for all 32 teams so the team can be ranked, and for its last 3 games to show a trend.
import { teamName } from '../describe.js';
import { scopeGames } from './splits.js';

export const SITU_TOOLS = {
  redzone_report: 'A team’s red-zone offense and defense: touchdown rate per trip, passing, EPA, ranked in the league. args: { team: "DET" }',
  fourth_down: 'A team’s fourth-down decisions: how often it goes for it, how often it converts, and punts when it could have gone. args: { team: "DET" }',
  pressure: 'Sacks taken and sacks made, ranked in the league, with the last 3 games. args: { team: "DET" }',
  turnovers: 'Giveaways and takeaways per game, ranked in the league, with the last 3 games. args: { team: "DET" }',
  drives: 'Drive efficiency: three-and-outs, touchdowns per drive, plays per drive, on offense and defense. args: { team: "DET" }',
};

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const PASSY = new Set(['pass', 'sack', 'scramble']);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const f2 = (v) => v.toFixed(2);
const f1 = (v) => v.toFixed(1);
const sg = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;

const ratio = (hit, pick, min) => (plays) => { let n = 0; let h = 0; for (const p of plays) if (pick(p)) { n += 1; if (hit(p)) h += 1; } return n >= min ? { v: h / n, n } : null; };
const mean = (val, pick, min) => (plays) => { let n = 0; let s = 0; for (const p of plays) if (pick(p) && val(p) != null) { n += 1; s += val(p); } return n >= min ? { v: s / n, n } : null; };
const games = (plays) => new Set(plays.map((p) => p.gameId)).size;
const perGame = (count) => (plays) => { const g = games(plays); let c = 0; for (const p of plays) c += count(p); return g ? { v: c / g, n: g } : null; };
const count = (pick, min) => (plays) => { let n = 0; for (const p of plays) if (pick(p)) n += 1; return n >= min ? { v: n, n } : null; };

// Drives: group a team's plays by game and drive number; each returns one number per drive.
function driveStat(test) {
  return (plays) => {
    const d = new Map();
    for (const p of plays) { if (p.drive == null) continue; const k = `${p.gameId}:${p.drive}`; (d.get(k) || d.set(k, []).get(k)).push(p); }
    let n = 0; let h = 0;
    for (const list of d.values()) { if (!list.some((p) => SCRIM.has(p.playType))) continue; n += 1; if (test(list)) h += 1; }
    return n >= 25 ? { v: h / n, n } : null;
  };
}
const threeOut = (l) => l.filter((p) => SCRIM.has(p.playType)).length <= 3 && l.some((p) => p.playType === 'punt') && !l.some((p) => p.firstDown || p.touchdown);
const scored = (l) => l.some((p) => p.touchdown && !p.interception && !p.fumbleLost);
const rzTrip = (l) => l.some((p) => SCRIM.has(p.playType) && p.yardline100 != null && p.yardline100 <= 20);
const rzTrips = (hit) => (plays) => {
  const d = new Map();
  for (const p of plays) { if (p.drive == null) continue; const k = `${p.gameId}:${p.drive}`; (d.get(k) || d.set(k, []).get(k)).push(p); }
  let n = 0; let h = 0;
  for (const l of d.values()) if (rzTrip(l)) { n += 1; if (hit(l)) h += 1; }
  return n >= 12 ? { v: h / n, n } : null;
};
const driveLen = (plays) => {
  const d = new Map();
  for (const p of plays) { if (p.drive == null || !SCRIM.has(p.playType)) continue; const k = `${p.gameId}:${p.drive}`; d.set(k, (d.get(k) || 0) + 1); }
  return d.size >= 25 ? { v: [...d.values()].reduce((a, b) => a + b, 0) / d.size, n: d.size } : null;
};

const RZ = (p) => SCRIM.has(p.playType) && p.yardline100 != null && p.yardline100 <= 20;
const GO = (p) => p.down === 4 && p.toGo <= 3 && p.yardline100 <= 60 && (SCRIM.has(p.playType) || p.playType === 'punt' || p.playType === 'fg');
const TURN = (p) => (p.interception ? 1 : 0) + (p.fumbleLost ? 1 : 0);

// [label, side, higher is better, calc, format]
const REPORTS = {
  redzone_report: { title: 'red zone', rows: [
    ['Offense: touchdown rate per red-zone trip', 'offense', true, rzTrips((l) => scored(l)), pct],
    ['Offense: EPA per red-zone play', 'offense', true, mean((p) => p.epa, RZ, 25), sg],
    ['Offense: pass rate in the red zone', 'offense', null, ratio((p) => PASSY.has(p.playType), RZ, 25), pct],
    ['Defense: touchdown rate allowed per trip', 'defense', false, rzTrips((l) => scored(l)), pct],
    ['Defense: EPA allowed per red-zone play', 'defense', false, mean((p) => p.epa, RZ, 25), sg]] },
  fourth_down: { title: 'fourth-down', rows: [
    ['Go-for-it rate on 4th and 3 or less, outside own 40', 'offense', true, ratio((p) => SCRIM.has(p.playType), GO, 12), pct],
    ['Conversion rate when going for it', 'offense', true, ratio((p) => p.firstDown || p.touchdown, (p) => p.down === 4 && SCRIM.has(p.playType), 12), pct],
    ['Punts or kicks on 4th and 2 or less in opponent territory', 'offense', false, count((p) => p.down === 4 && p.toGo <= 2 && p.yardline100 <= 50 && (p.playType === 'punt' || p.playType === 'fg'), 0), (v) => `${Math.round(v)}`],
    ['Defense: opponents’ conversion rate on 4th down', 'defense', false, ratio((p) => p.firstDown || p.touchdown, (p) => p.down === 4 && SCRIM.has(p.playType), 12), pct]] },
  pressure: { title: 'pressure', rows: [
    ['Sacks taken per pass play', 'offense', false, ratio((p) => p.playType === 'sack', (p) => p.playType === 'pass' || p.playType === 'sack', 60), pct],
    ['Sacks made per opponent pass play', 'defense', true, ratio((p) => p.playType === 'sack', (p) => p.playType === 'pass' || p.playType === 'sack', 60), pct]] },
  turnovers: { title: 'turnover', rows: [
    ['Giveaways per game', 'offense', false, perGame(TURN), f2],
    ['Takeaways per game', 'defense', true, perGame(TURN), f2]] },
  drives: { title: 'drive', rows: [
    ['Offense: three-and-out rate', 'offense', false, driveStat(threeOut), pct],
    ['Offense: touchdown rate per drive', 'offense', true, driveStat(scored), pct],
    ['Offense: plays per drive', 'offense', true, driveLen, f1],
    ['Defense: three-and-out rate forced', 'defense', true, driveStat(threeOut), pct],
    ['Defense: touchdown rate allowed per drive', 'defense', false, driveStat(scored), pct]] },
};

const side = (plays, team, sd) => plays.filter((p) => (sd === 'offense' ? p.offense : p.defense) === team);

export function runSituation(name, args, { teamCode, plays, teams }) {
  const team = teamCode(args.team);
  const rep = REPORTS[name];
  if (!team || !rep) return none('Which team? Try a team name.');
  const bySide = { offense: new Map(), defense: new Map() };
  for (const sd of ['offense', 'defense']) for (const p of plays) { const k = sd === 'offense' ? p.offense : p.defense; if (k) (bySide[sd].get(k) || bySide[sd].set(k, []).get(k)).push(p); }
  const rows = [];
  for (const [label, sd, high, calc, fmt] of rep.rows) {
    const vals = teams.map((t) => [t, calc(bySide[sd].get(t) || [])]).filter(([, r]) => r);
    const mine = vals.find(([t]) => t === team)?.[1];
    if (!mine) continue;
    const lg = vals.reduce((a, [, r]) => a + r.v, 0) / vals.length;
    const sorted = vals.map(([, r]) => r.v).sort((a, b) => (high === false ? a - b : b - a));
    const rank = high == null ? null : sorted.findIndex((v) => (high === false ? v >= mine.v : v <= mine.v)) + 1;
    const recent = calc(scopeGames(bySide[sd].get(team) || [], { games: 3 }).inScope);
    rows.push({ label, mine, lg, rank, of: vals.length, fmt, recent: recent?.v, high, trend: recent && high != null ? (recent.v - mine.v) * (high === false ? -1 : 1) : 0 });
  }
  if (!rows.length) return none('There isn’t enough data for that yet.');
  const nm = teamName(team);
  const ranked = rows.filter((r) => r.rank != null && !/^Punts or kicks/.test(r.label));
  const best = [...ranked].sort((a, b) => a.rank - b.rank)[0]; const worst = [...ranked].sort((a, b) => b.rank - a.rank)[0];
  const strong = best && best.rank <= best.of / 2; const weak = worst && worst.rank > worst.of / 2;
  const small = Math.max(...rows.map((r) => Math.abs(r.trend)));
  const mover = [...ranked].sort((a, b) => Math.abs(b.trend) / (Math.abs(b.mine.v) || 1) - Math.abs(a.trend) / (Math.abs(a.mine.v) || 1))[0];
  const one = (r) => `${r.label} (${ord(r.rank)} of ${r.of}, ${r.fmt(r.mine.v)})`;
  const head = `${nm} ${rep.title} numbers: ${[strong && `strongest is ${one(best)}`, weak && best !== worst && `weakest is ${one(worst)}`].filter(Boolean).join('; ') || 'nothing is far from the league average'}.`;
  const low = (r) => r.label[0].toLowerCase() + r.label.slice(1);
  const line = mover && small > 0 && mover.recent != null ? `Last 3 games: ${low(mover)} is ${mover.fmt(mover.recent)} against ${mover.fmt(mover.mine.v)} for the season, ${mover.trend > 0 ? 'better' : 'worse'} lately.` : '';
  return { headline: head, line, table: { head: ['Measure', 'Season', 'League', 'Rank', 'Last 3', 'Sample'], rows: rows.map((r) => [r.label, r.fmt(r.mine.v), r.fmt(r.lg), r.rank ? `${ord(r.rank)} of ${r.of}` : '—', r.recent == null ? '—' : r.fmt(r.recent), r.mine.n]) },
    notes: ['Computed from this season’s regular-season plays; rank 1 is best (for pass rate there is no “better”). Small samples, like fourth downs, swing a lot.'], plays: [] };
}
