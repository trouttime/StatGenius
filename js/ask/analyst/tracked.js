// Tracked-stat tools: splits by direction/down/formation, what stands out about a team, and why a team's results changed.
// Works on the season's plays, a recent game or two, or the live game's plays. The code finds the numbers; nothing is written by a model.
import { teamName } from '../describe.js';
import { DIMS, splitBy, teamPlays, scopeGames, standouts, bucketOrder, sentence, fmtEpa, phrase } from './splits.js';

export const TRACKED_TOOLS = {
  tracked_splits: 'A team’s stats split by direction, depth, down, formation, quarter or score, against the league. args: { team: "DET", side: "offense"|"defense", dim: "run"|"pass"|"depth"|"down"|"formation"|"quarter"|"score", scope: "season"|"last"|"live" }',
  standouts: 'What stands out most about a team: its biggest strengths and weak spots against the league. args: { team: "DET", side: "offense"|"defense", scope: "season"|"last"|"live" }',
  why_analysis: 'Why a team’s results changed: recent games or one game against the season, and the biggest drivers. args: { team: "DET", games: 3, opp: "MIN" }',
};

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const NOTE = 'Numbers are averages over real plays (EPA = expected points added). A split with few plays can swing; gaps are only flagged when they are bigger than normal noise.';

// Plays for the question's scope: the season, the last game, or the live game (from ctx.live).
function scoped(all, team, side, args, live) {
  const mine = teamPlays(all, team, side);
  if (args.scope === 'live') {
    const lp = (live?.plays || []).filter((p) => (side === 'offense' ? p.offense : p.defense) === team);
    return { plays: lp, label: 'in the game right now', empty: !lp.length };
  }
  if (args.scope === 'last') { const { inScope, weeks } = scopeGames(mine, { games: Math.max(1, Number(args.games) || 1) }); return { plays: inScope, label: Number(args.games) > 1 ? `over the last ${args.games} games` : 'in the last game', empty: !inScope.length, weeks }; }
  return { plays: mine, label: 'this season', empty: !mine.length };
}

export function runTracked(name, args, { teamCode, plays: all, live, followed }) {
  const team = teamCode(args.team) || (args.scope === 'live' ? followed : null);
  if (!team) return none('Which team? Try a team name.');
  const nm = teamName(team);
  const side = args.side === 'defense' ? 'defense' : 'offense';

  if (name === 'tracked_splits') {
    const dim = DIMS[args.dim] ? args.dim : 'run';
    const sc = scoped(all, team, side, args, live);
    if (sc.empty) return none(args.scope === 'live' ? 'There’s no live game for that team right now.' : 'I don’t have plays for that yet.');
    const lg = splitBy(all.filter((p) => (side === 'offense' ? p.offense : p.defense) !== team), dim);
    const mine = splitBy(sc.plays, dim); const d = DIMS[dim];
    const rows = bucketOrder(dim).filter((k) => mine.has(k)).map((k) => ({ k, ...mine.get(k), base: lg.get(k) }));
    if (!rows.length) return none('There aren’t enough plays for that split yet.');
    const isLive = args.scope === 'live';
    const ok = rows.filter((r) => r.n >= (isLive ? 4 : Math.ceil(d.min / 2)));
    const good = (r) => (side === 'offense' ? r.epa - (r.base?.epa ?? 0) : (r.base?.epa ?? 0) - r.epa);
    const best = [...ok].sort((a, b) => good(b) - good(a))[0]; const worst = [...ok].sort((a, b) => good(a) - good(b))[0];
    const say = (r) => phrase(args.dim && DIMS[args.dim] ? dim : 'run', r.k, side);
    const spread = ok.length > 1 ? Math.abs(good(best) - good(worst)) : 0;
    const who = side === 'defense' ? `${nm} defense is` : `${nm} are`;
    const head = ok.length > 1 && best !== worst && spread >= 0.1
      ? `${who} best ${say(best)} (${fmtEpa(best.epa)} EPA per play, ${best.ypp.toFixed(1)} yards) and worst ${say(worst)} (${fmtEpa(worst.epa)}, ${worst.ypp.toFixed(1)}) ${sc.label}.`
      : ok.length > 1 ? `${nm} ${side === 'defense' ? 'defense' : 'offense'} is about the same in every ${d.label} ${sc.label}; the gap between the best and worst is only ${spread.toFixed(2)} EPA per play.`
      : `${nm} ${d.label} ${sc.label}: ${fmtEpa(rows[0].epa)} EPA per play on ${rows[0].n} plays.`;
    return { headline: head, line: `${side === 'offense' ? 'Offense' : 'Defense'} by ${d.label}, ${sc.label}; the league column is every other team over the whole season.`,
      table: { head: [d.label[0].toUpperCase() + d.label.slice(1), 'Plays', 'Yards/play', 'EPA/play', 'League EPA', 'Success'], rows: rows.map((r) => [r.k, r.n, r.ypp.toFixed(1), fmtEpa(r.epa), r.base ? fmtEpa(r.base.epa) : '—', `${Math.round(r.success * 100)}%`]) },
      notes: isLive ? [NOTE, 'Live splits come from only the plays so far, so a few plays can swing them.'] : [NOTE], plays: [] };
  }

  if (name === 'standouts') {
    const sides = args.side ? [side] : ['offense', 'defense'];
    const found = [];
    for (const sd of sides) {
      const sc = scoped(all, team, sd, args, live);
      if (sc.empty) continue;
      const base = all.filter((p) => (sd === 'offense' ? p.offense : p.defense) !== team);
      for (const r of standouts(sc.plays, base)) if (Math.abs(r.z) >= 1.5) found.push({ ...r, sd, label: sc.label });
    }
    found.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    const top = found.slice(0, 5);
    if (!top.length) return none(`Nothing stands out ${args.scope === 'live' ? 'in the game so far' : 'beyond normal noise'}.`);
    const good = (r) => (r.sd === 'offense' ? r.z > 0 : r.z < 0);
    return { headline: sentence(top[0], top[0].sd, nm), line: top.length > 1 ? sentence(top[1], top[1].sd, nm) : '',
      table: { head: ['Split', 'Side', 'Plays', 'EPA/play', 'League', 'Good or bad'], rows: top.map((r) => [`${DIMS[r.dim].label}: ${r.key}`, r.sd, r.n, fmtEpa(r.epa), fmtEpa(r.baseEpa), good(r) ? 'strength' : 'weak spot']) },
      notes: [NOTE, 'Ranked by how far each split is from the league, adjusted for how many plays it has.'], plays: [] };
  }

  if (name === 'why_analysis') {
    const out = []; const reasons = [];
    for (const sd of ['offense', 'defense']) {
      const mine = teamPlays(all, team, sd);
      const isLive = args.scope === 'live';
      const { inScope, rest, weeks } = isLive ? { inScope: (live?.plays || []).filter((p) => (sd === 'offense' ? p.offense : p.defense) === team), rest: mine, weeks: [] } : scopeGames(mine, { games: args.games || 1, opp: args.opp ? args.opp.toUpperCase() : null });
      if (!inScope.length || rest.length < 100) continue;
      const avg = (xs) => xs.reduce((s, p) => s + (p.epa ?? 0), 0) / (xs.length || 1);
      const now = avg(inScope.filter((p) => p.epa != null)); const before = avg(rest.filter((p) => p.epa != null));
      const delta = sd === 'offense' ? now - before : before - now; // positive = better than usual
      out.push([sd === 'offense' ? 'Offense' : 'Defense', fmtEpa(now), fmtEpa(before), delta >= 0.03 ? 'better than usual' : delta <= -0.03 ? 'worse than usual' : 'about normal']);
      for (const r of standouts(inScope, rest).filter((x) => Math.abs(x.z) >= 1.2).slice(0, 2)) reasons.push({ ...r, sd, delta, better: sd === 'offense' ? r.z > 0 : r.z < 0, weeks });
    }
    if (!out.length) return none(args.scope === 'live' ? 'There’s no live game to compare yet.' : 'I need a few more games to tell why.');
    const what = args.scope === 'live' ? 'in the game so far' : args.opp ? `against ${args.opp.toUpperCase()}` : Number(args.games) > 1 ? `over the last ${args.games} games` : 'in the last game';
    const worse = out.filter((o) => o[3] === 'worse than usual').map((o) => o[0].toLowerCase());
    const head = `${nm} ${what}: ${out.map((o) => `${o[0].toLowerCase()} ${o[3]}`).join(', ')}.`;
    const lines = reasons.filter((r) => r.n >= (args.scope === 'live' ? 6 : 15)).sort((a, b) => (a.better - b.better) || Math.abs(b.z) - Math.abs(a.z)).slice(0, 3).map((r) => `${r.better ? 'Helped' : 'Hurt'}: ${sentence(r, r.sd, nm, 'their earlier games')}`);
    return { headline: head, line: lines[0] || (worse.length ? '' : 'No single split explains it.'), table: { head: ['Unit', 'EPA/play now', 'Earlier', 'Verdict'], rows: out },
      also: lines.slice(1).map((l) => ({ said: '', headline: l, line: '' })), notes: [NOTE, 'Drivers are the splits that moved the most compared with the team’s earlier games.'], plays: [] };
  }
  return null;
}
