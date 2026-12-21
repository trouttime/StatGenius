// More analysis tools beyond injuries: team rankings in any situation, a team's strengths and weaknesses, head-to-head,
// trends, and player value rankings. Same rule as the rest: the model names the tool, this code computes every number.
import { TEAMS } from '../../data/teams.js';
import { toCode } from '../../data/liveadapter.js';
import { teamName } from '../describe.js';
import { REPLACEMENT } from './impact.js';
import { METRICS, SITUATIONS, rankTeams, teamValue, goodWhenHigh, show, gameLog } from './teams.js';

export const MORE_TOOLS = {
  team_rank: 'Rank all 32 teams on one measure, maybe in one situation. args: { metric: "epa"|"pass"|"rush"|"success"|"explosive"|"turnovers"|"sacks"|"conversion"|"points", side: "offense"|"defense", situation?: "early"|"third"|"redzone"|"late"|"close"|"trailing", team?: "DET", n? }',
  team_profile: 'A team’s strengths and weaknesses: where it ranks in the league on offense and defense. args: { team: "DET" }',
  team_compare: 'Two teams side by side on offense and defense. args: { team: "DET", other: "CHI", side?: "offense"|"defense" }',
  team_trend: 'Is a team getting better or worse: its offense and defense game by game against its season average. args: { team: "DET", games?: 5 }',
  player_rank: 'Rank players by how much they add per game, for one team or position. args: { team?: "DET", pos?: "QB", side?: "offense"|"defense", n?: 10 }',
  player_compare: 'Compare two players by what they add per game and how much they play. args: { player: "Jahmyr Gibbs", other: "Bijan Robinson" }',
};

const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const EPA_NOTE = 'EPA (expected points added) measures how much each play changed the team’s chance to score; it is computed from this season’s regular-season plays.';
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// "DET", "Lions", "Detroit", "detroit lions" -> "DET".
export function teamCode(x, teams) {
  const s = String(x || '').trim().toLowerCase();
  if (!s) return null;
  const t = TEAMS.find((t) => [toCode(t.abbr), t.abbr, t.name, t.city, `${t.city} ${t.name}`].some((k) => k.toLowerCase() === s));
  const code = t ? toCode(t.abbr) : null;
  return code && teams.includes(code) ? code : null;
}

export function findPlayer(meta, season, name) {
  const s = String(name || '').toLowerCase().trim();
  if (!s) return null;
  const live = meta.players.filter((x) => x.last >= season);
  const exact = live.filter((x) => x.name.toLowerCase() === s);
  const part = live.filter((x) => x.name.toLowerCase().split(' ').slice(-1)[0] === s.split(' ').slice(-1)[0] && (s.includes(' ') ? x.name.toLowerCase().startsWith(s[0]) : true));
  return (exact.length ? exact : part).sort((a, b) => (b.vol || 0) - (a.vol || 0))[0] || null;
}

const SIDE_LABEL = { offense: 'offense', defense: 'defense' };

export async function runMore(name, args, { teams, plays, values, meta, season }) {
  const metric = METRICS[args.metric] ? args.metric : 'epa';
  const side = args.side === 'defense' ? 'defense' : 'offense';
  const situation = SITUATIONS[args.situation] ? args.situation : 'all';
  const team = teamCode(args.team, teams);

  if (name === 'team_rank') {
    const rows = rankTeams(plays, teams, side, metric, situation);
    if (!rows.length) return none('There isn’t enough data for that yet.');
    const where = SITUATIONS[situation].label;
    const what = `${METRICS[metric].label} ${side === 'defense' && !METRICS[metric].flip ? 'allowed ' : ''}${where}`.trim();
    const note = [EPA_NOTE, 'Rank 1 is best. Defence is ranked by what opponents got against it.'];
    if (team) {
      const r = rows.find((x) => x.team === team);
      if (!r) return none(`I don’t have enough plays for ${teamName(team)} there.`);
      const near = rows.slice(Math.max(0, r.rank - 3), r.rank + 2);
      return { headline: `${teamName(team)} rank ${ord(r.rank)} of ${rows.length} in ${what}: ${show(metric, r.value)}.`, line: `Best is ${teamName(rows[0].team)} at ${show(metric, rows[0].value)}; ${rows.length === r.rank ? 'they are last' : `worst is ${teamName(rows.at(-1).team)} at ${show(metric, rows.at(-1).value)}`}.`,
        table: { head: ['#', 'Team', METRICS[metric].label, 'Plays'], rows: near.map((x) => [x.rank, teamName(x.team), show(metric, x.value), x.n]) }, notes: note, plays: [] };
    }
    const n = Math.min(Math.max(Number(args.n) || 10, 3), 32);
    const top = rows.slice(0, n);
    return { headline: `${teamName(top[0].team)} lead the league in ${what}: ${show(metric, top[0].value)}.`, line: `Ranking ${rows.length} teams; rank 1 is best.`,
      table: { head: ['#', 'Team', METRICS[metric].label, 'Plays'], rows: top.map((x) => [x.rank, teamName(x.team), show(metric, x.value), x.n]) }, notes: note, plays: [] };
  }

  if (name === 'team_profile') {
    if (!team) return none('Which team? Try a team name.');
    const checks = [['Offense', 'offense', 'epa', 'all'], ['Passing', 'offense', 'pass', 'all'], ['Rushing', 'offense', 'rush', 'all'], ['Third down', 'offense', 'conversion', 'third'], ['Red zone', 'offense', 'points', 'redzone'], ['Explosive plays', 'offense', 'explosive', 'all'],
      ['Defense', 'defense', 'epa', 'all'], ['Pass defense', 'defense', 'pass', 'all'], ['Run defense', 'defense', 'rush', 'all'], ['Third-down defense', 'defense', 'conversion', 'third'], ['Red-zone defense', 'defense', 'points', 'redzone'], ['Forcing turnovers', 'defense', 'turnovers', 'all']];
    const out = [];
    for (const [label, sd, m, sit] of checks) {
      const rows = rankTeams(plays, teams, sd, m, sit); const r = rows.find((x) => x.team === team);
      if (r) out.push({ label, rank: r.rank, of: rows.length, value: show(m, r.value), unit: METRICS[m].label });
    }
    if (!out.length) return none('There isn’t enough data for that team yet.');
    const by = [...out].sort((a, b) => a.rank - b.rank);
    const best = by.slice(0, 2); const worst = by.slice(-2).reverse();
    return { headline: `${teamName(team)}’ best areas are ${best.map((x) => `${x.label.toLowerCase()} (${ord(x.rank)})`).join(' and ')}; the weakest are ${worst.map((x) => `${x.label.toLowerCase()} (${ord(x.rank)})`).join(' and ')}.`,
      line: 'League rank among 32 teams, 1 is best.', table: { head: ['Area', 'Rank', 'Measure', 'Value'], rows: out.map((x) => [x.label, `${ord(x.rank)} of ${x.of}`, x.unit, x.value]) }, notes: [EPA_NOTE, 'Defence is ranked by what opponents got against it.'], plays: [] };
  }

  if (name === 'team_compare') {
    const other = teamCode(args.other, teams);
    if (!team || !other) return none('Which two teams? Try two team names.');
    const rows = []; let a = 0; let b = 0;
    for (const [label, sd, m, sit] of [['Offense', 'offense', 'epa', 'all'], ['Passing', 'offense', 'pass', 'all'], ['Rushing', 'offense', 'rush', 'all'], ['Third down', 'offense', 'conversion', 'third'], ['Defense', 'defense', 'epa', 'all'], ['Pass defense', 'defense', 'pass', 'all'], ['Run defense', 'defense', 'rush', 'all']]) {
      const all = rankTeams(plays, teams, sd, m, sit); const x = all.find((r) => r.team === team); const y = all.find((r) => r.team === other);
      if (!x || !y || (args.side && sd !== args.side)) continue;
      const high = goodWhenHigh(m, sd); const xw = high ? x.value > y.value : x.value < y.value;
      if (xw) a += 1; else b += 1;
      rows.push([label, `${show(m, x.value)} (${ord(x.rank)})`, `${show(m, y.value)} (${ord(y.rank)})`, xw ? teamName(team) : teamName(other)]);
    }
    if (!rows.length) return none('There isn’t enough data to compare them.');
    return { headline: `${a === b ? 'Even' : a > b ? teamName(team) : teamName(other)}${a === b ? '' : ` come out ahead in ${Math.max(a, b)} of ${rows.length} areas`}${a === b ? `: ${a}–${b} across ${rows.length} areas` : ''}.`, line: 'Each area is a league-wide EPA or rate measure; better side named on the right.',
      table: { head: ['Area', teamName(team), teamName(other), 'Better'], rows }, notes: [EPA_NOTE], plays: [] };
  }

  if (name === 'team_trend') {
    if (!team) return none('Which team? Try a team name.');
    const log = gameLog(plays, team);
    if (log.length < 4) return none('There aren’t enough games yet to see a trend.');
    const k = Math.min(Math.max(Number(args.games) || 4, 2), Math.floor(log.length / 2));
    const avg = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
    const season = { off: avg(log.map((g) => g.off).filter((x) => x != null)), def: avg(log.map((g) => g.def).filter((x) => x != null)) };
    const recent = log.slice(-k);
    const r = { off: avg(recent.map((g) => g.off).filter((x) => x != null)), def: avg(recent.map((g) => g.def).filter((x) => x != null)) };
    const dOff = r.off - season.off; const dDef = season.def - r.def; // positive = better
    const word = (d) => (Math.abs(d) < 0.03 ? 'about the same' : d > 0 ? 'better' : 'worse');
    return { headline: `Over the last ${k} games the ${teamName(team)} offense is ${word(dOff)} than their season average (${r.off >= 0 ? '+' : ''}${f2(r.off)} vs ${season.off >= 0 ? '+' : ''}${f2(season.off)} EPA per play) and the defense is ${word(dDef)} (${f2(r.def)} vs ${f2(season.def)} allowed).`,
      line: 'For the defense, lower is better.', table: { head: ['Week', 'Opp', 'Off EPA', 'Def EPA allowed'], rows: log.slice(-Math.max(k, 6)).map((g) => [g.week, g.opp, g.off == null ? '—' : f2(g.off), g.def == null ? '—' : f2(g.def)]) },
      notes: [EPA_NOTE, 'Small samples swing a lot from game to game.'], plays: [] };
  }

  if (name === 'player_rank') {
    const pos = args.pos ? String(args.pos).toUpperCase() : null;
    let list = [...values.values()].filter((v) => (!team || v.team === team) && (!pos || v.pos === pos) && (!args.side || v.side === args.side) && v.value > 0 && v.usage >= 0.25);
    list.sort((a, b) => b.value * (1 - (REPLACEMENT[b.pos] ?? REPLACEMENT.DEFAULT)) - a.value * (1 - (REPLACEMENT[a.pos] ?? REPLACEMENT.DEFAULT)));
    if (!list.length) return none('I couldn’t rank players for that.');
    const n = Math.min(Math.max(Number(args.n) || 10, 3), 25);
    const byId = new Map(meta.players.map((p) => [p.id, p]));
    const rows = list.slice(0, n).map((v, i) => { const p = byId.get(v.id); return [i + 1, p?.name || v.id, v.pos, v.team, f1(v.value * (1 - (REPLACEMENT[v.pos] ?? REPLACEMENT.DEFAULT))), `${Math.round(v.usage * 100)}%`]; });
    return { headline: `${rows[0][1]} adds the most${team ? ` for ${teamName(team)}` : ''}${pos ? ` among ${pos}s` : ''}: about ${rows[0][4]} points per game over a replacement.`, line: 'Ranked by points per game added over a replacement player.',
      table: { head: ['#', 'Player', 'Pos', 'Team', 'Adds / game', 'On field'], rows }, notes: ['Value = EPA per game from his plays and tackles (snaps for linemen) over a replacement-level player. A model, not a league stat.'], plays: [] };
  }

  if (name === 'player_compare') {
    const a = findPlayer(meta, season, args.player); const b = findPlayer(meta, season, args.other);
    const va = a && values.get(a.id); const vb = b && values.get(b.id);
    if (!va || !vb) return none('I couldn’t find both players. Try full names.');
    const net = (v) => v.value * (1 - (REPLACEMENT[v.pos] ?? REPLACEMENT.DEFAULT));
    const [hi, lo] = net(va) >= net(vb) ? [a, b] : [b, a];
    return { headline: `${hi.name} adds more per game than ${lo.name}: about ${f1(net(values.get(hi.id)))} to ${f1(net(values.get(lo.id)))} points over a replacement.`, line: 'Both numbers are per game played this regular season.',
      table: { head: ['Player', 'Pos', 'Team', 'Adds / game', 'On field'], rows: [a, b].map((p) => { const v = values.get(p.id); return [p.name, v.pos, v.team, f1(net(v)), `${Math.round(v.usage * 100)}%`]; }) },
      notes: ['Value = EPA per game from his plays and tackles over a replacement-level player; different positions are not perfectly comparable.'], plays: [] };
  }
  return null;
}
