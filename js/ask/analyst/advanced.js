// Advanced team stats built by combining several measures: an opponent-adjusted, injury-adjusted power rating, pass rate over
// expected (what a team does against what an average team does in the same spot), havoc rate, and a matchup edge between two teams.
import { teamName } from '../describe.js';
import { splitBy, DIMS } from './splits.js';

export const ADV_TEAM_TOOLS = {
  power_rating: 'Opponent-adjusted team rating in points per game, with and without current injuries, for all 32 teams. args: { team?: "DET", n?: 10 }',
  proe: 'Pass rate over expected: how often a team passes compared with an average team in the same down, distance, score and quarter. args: { team: "DET" }',
  havoc: 'Havoc rate: sacks, tackles for loss, interceptions and fumbles per play, for defense and offense. args: { team?: "DET" }',
  matchup: 'Where one team’s offense matches up best and worst against another team’s defense, by run direction and pass type. args: { team: "DET", opp: "CHI" }',
};

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const PASSY = new Set(['pass', 'sack', 'scramble']);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const sg = (v, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const rankOf = (rows, key, desc = true) => { const s = [...rows].sort((a, b) => (desc ? b[key] - a[key] : a[key] - b[key])); const m = new Map(); s.forEach((r, i) => m.set(r.team, i + 1)); return m; };

// Opponent-adjusted EPA: each play's EPA is shifted by how generous (or stingy) that opponent usually is, twice over.
export function adjustedRatings(plays, teams) {
  const ps = plays.filter((p) => SCRIM.has(p.playType) && p.epa != null && p.offense && p.defense);
  if (!ps.length) return null;
  const lg = ps.reduce((a, p) => a + p.epa, 0) / ps.length;
  let off = new Map(teams.map((t) => [t, 0])); let def = new Map(teams.map((t) => [t, 0])); // deviations from league average
  for (let round = 0; round < 3; round++) {
    const so = new Map(); const sd = new Map(); const no = new Map(); const nd = new Map();
    for (const p of ps) {
      so.set(p.offense, (so.get(p.offense) || 0) + p.epa - lg - (def.get(p.defense) || 0)); no.set(p.offense, (no.get(p.offense) || 0) + 1);
      sd.set(p.defense, (sd.get(p.defense) || 0) + p.epa - lg - (off.get(p.offense) || 0)); nd.set(p.defense, (nd.get(p.defense) || 0) + 1);
    }
    off = new Map(teams.map((t) => [t, (so.get(t) || 0) / (no.get(t) || 1)])); def = new Map(teams.map((t) => [t, (sd.get(t) || 0) / (nd.get(t) || 1)]));
  }
  const gp = new Map(); for (const p of ps) (gp.get(p.offense) || gp.set(p.offense, new Set()).get(p.offense)).add(p.gameId);
  const perGame = ps.length / Math.max(1, new Set(ps.map((p) => `${p.gameId}:${p.offense}`)).size);
  const rows = teams.map((t) => ({ team: t, off: off.get(t) * perGame, def: -def.get(t) * perGame, games: gp.get(t)?.size || 0 })).filter((r) => r.games > 0);
  rows.forEach((r) => { r.rating = r.off + r.def; });
  // Strength of schedule: the average rating of the opponents each team faced.
  const rt = new Map(rows.map((r) => [r.team, r.rating])); const opps = new Map();
  for (const p of ps) { if (!opps.has(p.offense)) opps.set(p.offense, new Set()); opps.get(p.offense).add(`${p.gameId}|${p.defense}`); }
  for (const r of rows) { const l = [...(opps.get(r.team) || [])].map((x) => rt.get(x.split('|')[1])).filter((v) => v != null); r.sos = l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; }
  return rows;
}

// Expected pass rate from the situation, learned from every team's plays.
const bucket = (p) => `${p.down}|${p.toGo <= 2 ? 0 : p.toGo <= 6 ? 1 : p.toGo <= 10 ? 2 : 3}|${p.scoreDiff <= -9 ? 0 : p.scoreDiff < 0 ? 1 : p.scoreDiff === 0 ? 2 : p.scoreDiff <= 8 ? 3 : 4}|${p.quarter >= 4 ? 4 : p.quarter === 2 ? 2 : 1}`;
export function passOverExpected(plays, teams) {
  const ps = plays.filter((p) => SCRIM.has(p.playType) && p.down >= 1 && p.down <= 4 && p.toGo != null && p.scoreDiff != null && p.quarter);
  const tot = new Map(); const pas = new Map();
  for (const p of ps) { const k = bucket(p); tot.set(k, (tot.get(k) || 0) + 1); if (PASSY.has(p.playType)) pas.set(k, (pas.get(k) || 0) + 1); }
  const by = new Map(teams.map((t) => [t, { s: 0, n: 0, a: 0, e: 0, rs: 0, rn: 0 }]));
  const weeks = [...new Set(ps.map((p) => p.week))].sort((a, b) => a - b); const recentFrom = weeks[Math.max(0, weeks.length - 3)];
  for (const p of ps) {
    const k = bucket(p); const exp = tot.get(k) >= 30 ? pas.get(k) / tot.get(k) : null;
    const t = by.get(p.offense); if (exp == null || !t) continue;
    const act = PASSY.has(p.playType) ? 1 : 0; t.n += 1; t.a += act; t.e += exp;
    if (p.week >= recentFrom) { t.rn += 1; t.rs += act - exp; }
  }
  return teams.map((team) => { const t = by.get(team); return t.n >= 200 ? { team, actual: t.a / t.n, expected: t.e / t.n, proe: (t.a - t.e) / t.n, recent: t.rn ? t.rs / t.rn : null, n: t.n } : null; }).filter(Boolean);
}

function havocRows(plays, teams) {
  const mk = () => new Map(teams.map((t) => [t, { n: 0, sack: 0, tfl: 0, take: 0 }]));
  const d = mk(); const o = mk();
  for (const p of plays) {
    if (!SCRIM.has(p.playType)) continue;
    const add = (m, t) => { const e = m.get(t); if (!e) return; e.n += 1; if (p.playType === 'sack') e.sack += 1; else if (p.playType === 'run' && p.yards < 0) e.tfl += 1; if (p.interception || p.fumbleLost) e.take += 1; };
    add(d, p.defense); add(o, p.offense);
  }
  const fin = (m) => teams.map((team) => { const e = m.get(team); return e.n >= 200 ? { team, rate: (e.sack + e.tfl + e.take) / e.n, sack: e.sack / e.n, tfl: e.tfl / e.n, take: e.take / e.n, n: e.n } : null; }).filter(Boolean);
  return { defense: fin(d), offense: fin(o) };
}

export async function runAdvanced(name, args, { teamCode, plays, teams, injury, liveOpp }) {
  const team = teamCode(args.team);
  const nm = team ? teamName(team) : null;

  if (name === 'power_rating') {
    const rows = adjustedRatings(plays, teams);
    if (!rows) return none('There isn’t enough data yet.');
    for (const r of rows) { r.drag = injury?.get(r.team) || 0; r.adj = r.rating - r.drag; }
    const rk = rankOf(rows, 'rating'); const rka = rankOf(rows, 'adj');
    rows.sort((a, b) => b.rating - a.rating);
    const row = (r) => [rk.get(r.team), teamName(r.team), sg(r.off), sg(r.def), sg(r.rating), injury ? sg(-r.drag) : '—', injury ? `${sg(r.adj)} (${ord(rka.get(r.team))})` : '—', sg(r.sos)];
    const head = ['#', 'Team', 'Offense', 'Defense', 'Rating', 'Injuries', 'With injuries', 'Schedule'];
    const notes = ['Rating = points per game better than an average team, from every play’s EPA adjusted for the quality of the opponent it came against. Injuries subtract the injury-impact model. “Schedule” is the average rating of the opponents faced.', 'Offense and defense are each in points per game above average; the sum is the rating.'];
    if (team) {
      const r = rows.find((x) => x.team === team);
      if (!r) return none('I don’t have enough games for that team.');
      const idx = rows.indexOf(r);
      return { headline: `${nm} rate ${ord(rk.get(team))} of ${rows.length}: ${sg(r.rating)} points per game better than average once opponents are accounted for${injury ? `; ${sg(r.adj)} (${ord(rka.get(team))}) after injuries` : ''}.`,
        line: `Offense ${sg(r.off)}, defense ${sg(r.def)}; their schedule has been ${r.sos > 0.3 ? 'tougher' : r.sos < -0.3 ? 'easier' : 'about average'} than most (${sg(r.sos)}).`, table: { head, rows: rows.slice(Math.max(0, idx - 2), idx + 3).map(row) }, notes, plays: [] };
    }
    const n = Math.min(Math.max(Number(args.n) || 10, 3), 32);
    return { headline: `${teamName(rows[0].team)} are the best team once opponents are accounted for: ${sg(rows[0].rating)} points per game better than average.`, line: injury ? `With current injuries the top is ${teamName([...rows].sort((a, b) => b.adj - a.adj)[0].team)}.` : '', table: { head, rows: rows.slice(0, n).map(row) }, notes, plays: [] };
  }

  if (name === 'proe') {
    const rows = passOverExpected(plays, teams);
    const r = rows.find((x) => x.team === team);
    if (!r) return none('Which team? Try a team name.');
    const rk = rankOf(rows, 'proe');
    const way = Math.abs(r.proe) < 0.01 ? 'about as often as' : r.proe > 0 ? 'more often than' : 'less often than';
    return { headline: `${nm} pass ${way} an average team in the same situations: ${pct(r.actual)} against ${pct(r.expected)} expected (${sg(r.proe * 100)} points), ${ord(rk.get(team))} of ${rows.length} most pass-heavy.`,
      line: r.recent != null ? `Over the last 3 weeks: ${sg(r.recent * 100)} points.` : '',
      table: { head: ['Team', 'Actual pass rate', 'Expected', 'Over expected', 'Rank'], rows: [...rows].sort((a, b) => b.proe - a.proe).filter((x) => Math.abs(rk.get(x.team) - rk.get(team)) <= 2 || rk.get(x.team) <= 2).map((x) => [teamName(x.team), pct(x.actual), pct(x.expected), sg(x.proe * 100), rk.get(x.team)]) },
      notes: ['Expected pass rate comes from what all 32 teams did in the same down, distance, score range and quarter, so a team that trails a lot isn’t called pass-happy just for that.'], plays: [] };
  }

  if (name === 'havoc') {
    const { defense, offense } = havocRows(plays, teams);
    const rd = rankOf(defense, 'rate'); const ro = rankOf(offense, 'rate', false);
    if (!team) { const top = [...defense].sort((a, b) => b.rate - a.rate).slice(0, 10); return { headline: `${teamName(top[0].team)} have the highest defensive havoc rate: ${pct(top[0].rate)} of plays.`, line: 'Sacks, tackles for loss on runs, interceptions and lost fumbles, per play.', table: { head: ['#', 'Team', 'Havoc', 'Sacks', 'TFL', 'Takeaways'], rows: top.map((r, i) => [i + 1, teamName(r.team), pct(r.rate), pct(r.sack), pct(r.tfl), pct(r.take)]) }, notes: [], plays: [] }; }
    const d = defense.find((x) => x.team === team); const o = offense.find((x) => x.team === team);
    if (!d || !o) return none('There isn’t enough data for that team.');
    return { headline: `${nm} defense causes havoc on ${pct(d.rate)} of plays (${ord(rd.get(team))} of ${defense.length}); their offense suffers it on ${pct(o.rate)} (${ord(ro.get(team))} best of ${offense.length}).`,
      line: 'Havoc = sacks, run plays for a loss, interceptions and lost fumbles, as a share of plays.',
      table: { head: ['Side', 'Havoc', 'Sacks', 'Run TFL', 'Takeaways/giveaways', 'Rank'], rows: [['Defense (causes)', pct(d.rate), pct(d.sack), pct(d.tfl), pct(d.take), ord(rd.get(team))], ['Offense (suffers)', pct(o.rate), pct(o.sack), pct(o.tfl), pct(o.take), `${ord(ro.get(team))} best`]] },
      notes: ['Passes broken up are not in the data, so this counts only the plays listed above.'], plays: [] };
  }

  if (name === 'matchup') {
    const opp = teamCode(args.opp) || liveOpp;
    if (!team || !opp) return none('Which two teams? Try “how do we match up with the Bears”.');
    const mine = plays.filter((p) => p.offense === team); const theirs = plays.filter((p) => p.defense === opp);
    const edges = [];
    for (const dim of ['run', 'pass', 'depth']) {
      const a = splitBy(mine, dim); const b = splitBy(theirs, dim); const lg = splitBy(plays, dim);
      for (const [k, e] of a) {
        const x = b.get(k); const l = lg.get(k); const min = DIMS[dim].min;
        if (!x || !l || e.n < min || x.n < min) continue;
        edges.push({ dim, k, off: e.epa, def: x.epa, lg: l.epa, edge: (e.epa - l.epa) + (x.epa - l.epa), n: e.n, m: x.n, offY: e.ypp, defY: x.ypp });
      }
    }
    if (!edges.length) return none('There isn’t enough data to compare them.');
    edges.sort((x, y) => y.edge - x.edge);
    const lab = (e) => DIMS[e.dim].say(e.k, true);
    const best = edges[0]; const worst = edges.at(-1);
    return { headline: `${nm}’ best matchup against ${teamName(opp)} is ${lab(best)}: they average ${sg(best.off, 2)} EPA per play there and ${teamName(opp)} allow ${sg(best.def, 2)}.`,
      line: `The toughest is ${lab(worst)}: ${sg(worst.off, 2)} for ${nm}, ${sg(worst.def, 2)} allowed by ${teamName(opp)}.`,
      table: { head: ['Play type', `${nm} EPA`, `${teamName(opp)} allow`, 'League', 'Edge'], rows: edges.map((e) => [lab(e), sg(e.off, 2), sg(e.def, 2), sg(e.lg, 2), sg(e.edge, 2)]) },
      notes: ['Edge = how far the team’s offense is above the league on that play type plus how far the opponent’s defense is above the league allowing it (positive favours the offense). Season-long numbers; injuries and game plans change it.'], plays: [] };
  }
  return null;
}
