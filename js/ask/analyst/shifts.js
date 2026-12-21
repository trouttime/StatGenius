// Two more tracked stats, both from plays only: who is getting more or less work lately, and how a team's play-calling
// tendencies compare with the league. The code finds every number; nothing is written by a model.
import { teamName } from '../describe.js';
import { teamPlays, scopeGames } from './splits.js';

export const SHIFT_TOOLS = {
  usage_shift: 'Whose carries and targets are rising or falling lately for a team, against earlier games. args: { team: "DET", games?: 3 }',
  tendencies: 'A team’s play-calling habits (pass rate, shotgun, deep shots, fourth-down aggression) against the league. args: { team: "DET" }',
};

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const PASSY = new Set(['pass', 'sack', 'scramble']);
const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);

// Share of a team's carries (or targets) each player had, for a set of plays.
function shares(plays, kind) {
  const m = new Map(); let total = 0;
  for (const p of plays) {
    const who = kind === 'carries' ? (p.playType === 'run' ? p.rusher : null) : (p.playType === 'pass' ? p.receiver : null);
    if (!who) continue;
    total += 1; m.set(who.id, (m.get(who.id) || 0) + 1);
  }
  return { m, total };
}

// Tendencies: each returns the numerator/denominator test for one play list.
const TEND = [
  { key: 'neutral', label: 'Pass rate in neutral situations (1st/2nd down, within 8 points, first three quarters)', pick: (p) => SCRIM.has(p.playType) && (p.down === 1 || p.down === 2) && p.quarter <= 3 && p.scoreDiff != null && Math.abs(p.scoreDiff) <= 8, hit: (p) => PASSY.has(p.playType) },
  { key: 'first', label: 'Pass rate on first down', pick: (p) => SCRIM.has(p.playType) && p.down === 1, hit: (p) => PASSY.has(p.playType) },
  { key: 'third', label: 'Pass rate on third down', pick: (p) => SCRIM.has(p.playType) && p.down === 3, hit: (p) => PASSY.has(p.playType) },
  { key: 'gun', label: 'Shotgun share', pick: (p) => p.playType === 'run' || p.playType === 'pass', hit: (p) => !!p.shotgun },
  { key: 'deep', label: 'Deep-pass share of throws', pick: (p) => p.playType === 'pass' && p.passLength, hit: (p) => p.passLength === 'deep' },
  { key: 'fourth', label: 'Go-for-it rate on fourth down', pick: (p) => p.down === 4 && (SCRIM.has(p.playType) || p.playType === 'punt' || p.playType === 'fg'), hit: (p) => SCRIM.has(p.playType) },
];
const rate = (plays, t) => { let n = 0; let h = 0; for (const p of plays) if (t.pick(p)) { n += 1; if (t.hit(p)) h += 1; } return { n, v: n ? h / n : null }; };

export function runShifts(name, args, { teamCode, plays, meta }) {
  const team = teamCode(args.team);
  if (!team) return none('Which team? Try a team name.');
  const nm = teamName(team);
  const mine = teamPlays(plays, team, 'offense');

  if (name === 'usage_shift') {
    const k = Math.min(Math.max(Number(args.games) || 3, 2), 6);
    const { inScope, rest, weeks } = scopeGames(mine, { games: k });
    if (rest.length < 100 || !inScope.length) return none('I need a few more games to see who is trending.');
    const names = new Map(meta.players.map((p) => [p.id, p.name]));
    const rows = [];
    for (const kind of ['carries', 'targets']) {
      const a = shares(inScope, kind); const b = shares(rest, kind);
      for (const [id, n] of a.m) {
        const before = (b.m.get(id) || 0) / (b.total || 1); const now = n / (a.total || 1);
        if (a.total < 15 || (b.m.get(id) || 0) < 8 && n < 8) continue;
        rows.push({ id, kind, before, now, d: now - before, n });
      }
      for (const [id, nb] of b.m) if (!a.m.has(id) && nb / (b.total || 1) >= 0.12 && a.total >= 15) rows.push({ id, kind, before: nb / b.total, now: 0, d: -nb / b.total, n: 0 });
    }
    rows.sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
    const top = rows.filter((r) => Math.abs(r.d) >= 0.07).slice(0, 5);
    if (!top.length) return { headline: `${nm} are using the same players in about the same way over the last ${k} games.`, notes: ['Compares each player’s share of the team’s carries and targets in the last games with every game before.'], plays: [] };
    const say = (r) => `${names.get(r.id) || 'A player'}: ${pct(r.now)} of ${nm} ${r.kind} in the last ${k} games, ${r.d > 0 ? 'up' : 'down'} from ${pct(r.before)} before`;
    return { headline: `${say(top[0])}.`, line: top[1] ? `${say(top[1])}.` : '',
      table: { head: ['Player', 'Share of', 'Before', `Last ${k}`, 'Change'], rows: top.map((r) => [names.get(r.id) || r.id, r.kind, pct(r.before), pct(r.now), `${r.d > 0 ? '+' : ''}${Math.round(r.d * 100)} pts`]) },
      notes: ['Share of the team’s designed runs (carries) or passes thrown (targets). Injuries, game script and blowouts all move these numbers.'], plays: [] };
  }

  if (name === 'tendencies') {
    const others = plays.filter((p) => p.offense !== team);
    const teams = [...new Set(plays.map((p) => p.offense))].filter(Boolean);
    const rows = TEND.map((t) => {
      const a = rate(mine, t); const b = rate(others, t);
      if (a.v == null || b.v == null || a.n < 20) return null;
      const all = teams.map((c) => rate(plays.filter((p) => p.offense === c), t).v).filter((v) => v != null).sort((x, y) => y - x);
      return { label: t.label, v: a.v, lg: b.v, n: a.n, rank: all.findIndex((v) => v <= a.v) + 1, of: all.length };
    }).filter(Boolean);
    if (!rows.length) return none('There isn’t enough data for that yet.');
    const big = [...rows].sort((x, y) => Math.abs(y.v - y.lg) - Math.abs(x.v - x.lg))[0];
    return { headline: `${nm}: ${big.label.toLowerCase()} is ${pct(big.v)} against ${pct(big.lg)} for the rest of the league (${ord(big.rank)} of ${big.of}).`, line: 'Rank 1 is the highest rate in the league.',
      table: { head: ['Tendency', 'Team', 'League', 'Rank', 'Plays'], rows: rows.map((r) => [r.label, pct(r.v), pct(r.lg), `${r.rank} of ${r.of}`, r.n]) },
      notes: ['These describe how the team calls plays, not whether it works. Game situation changes them a lot, which is why the first row only counts neutral situations.'], plays: [] };
  }
  return null;
}
