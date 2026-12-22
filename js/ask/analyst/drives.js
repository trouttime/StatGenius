// Drive-level stats: points per drive, yards per drive, three-and-out rate, scoring-drive rate, turnovers per drive.
// A drive counts under a condition when its first play fits it ("drives that start after a turnover, when trailing").
import { teamName } from '../describe.js';
import { filterKeys, testsFor, restrict, FILTERS, FILTER_WORDS } from './conditions.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
export const DRIVE_METRICS = {
  points: { label: 'points per drive', unit: 'pts', high: true, val: (d) => d.pts },
  yards: { label: 'yards per drive', unit: 'yds', high: true, val: (d) => d.yds },
  scoring: { label: 'scoring-drive rate', unit: '%', high: true, val: (d) => (d.pts > 0 ? 100 : 0) },
  threeout: { label: 'three-and-out rate', unit: '%', high: false, val: (d) => (d.threeOut ? 100 : 0) },
  turnover: { label: 'turnover-per-drive rate', unit: '%', high: false, val: (d) => (d.turnover ? 100 : 0) },
  start: { label: 'average starting field position', unit: 'yl', high: true, val: (d) => d.start },
  tdrate: { label: 'touchdown-drive rate', unit: '%', high: true, val: (d) => (d.tdd ? 100 : 0) },
  fgrate: { label: 'field-goal-drive rate', unit: '%', high: true, val: (d) => (d.fgd ? 100 : 0) },
  puntrate: { label: 'punting-drive rate', unit: '%', high: false, val: (d) => (d.punt ? 100 : 0) },
  plays: { label: 'plays per drive', unit: 'plays', high: true, val: (d) => d.n },
};
export const DRIVE_TOOLS = {
  drive_stat: 'Drive-level stat ranked across the league. args: { team?, side: offense|defense, metric: points|yards|scoring|tdrate|fgrate|puntrate|threeout|turnover|plays, filters: conditions at the start of the drive (same words as custom_stat), last?: N games, by?: game (trend) }',
};
const fmt = (m, v) => (m.unit === 'yl' ? `their own ${v.toFixed(1)} yard line` : m.unit === '%' ? `${v.toFixed(1)}%` : m.unit === 'pts' ? `${v.toFixed(2)} points` : m.unit === 'yds' ? `${v.toFixed(1)} yards` : `${v.toFixed(1)} plays`);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;

// Drives from plays: first scrimmage play (for the condition tests) plus what the drive added up to.
export function buildDrives(plays) {
  const g = new Map();
  for (const p of plays) { if (p.drive == null) continue; const k = `${p.gameId}|${p.offense}|${p.drive}`; if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  const out = [];
  for (const list of g.values()) {
    list.sort((a, b) => (b.gameSecLeft ?? 0) - (a.gameSecLeft ?? 0));
    const scrim = list.filter((p) => SCRIM.has(p.playType)); if (!scrim.length) continue;
    const last = [...list].reverse().find((p) => p.playType !== 'kneel' && p.playType !== 'spike');
    const td = list.some((p) => p.touchdown); const fg = list.some((p) => p.playType === 'fg' && /\bis good\b/i.test(p.desc || ''));
    out.push({ first: scrim[0], start: scrim[0].yardline100 != null ? 100 - scrim[0].yardline100 : null, offense: scrim[0].offense, defense: scrim[0].defense, week: scrim[0].week, n: scrim.length, yds: scrim.reduce((a, p) => a + (p.yards || 0), 0), pts: td ? 7 : fg ? 3 : 0,
      tdd: td, fgd: fg, expl: scrim.filter((p) => (p.playType === 'run' && p.yards >= 10) || (p.playType === 'pass' && p.complete && p.yards >= 20)).length, sacks: scrim.filter((p) => p.playType === 'sack').length, fd: scrim.filter((p) => p.firstDown).length, punt: last?.playType === 'punt',
      turnover: list.some((p) => p.interception || p.fumbleLost), threeOut: last?.playType === 'punt' && scrim.length <= 3 });
  }
  return out;
}

export function runDrives(args, { teamCode, plays: all, teams, followed }) {
  const plays = restrict(all, args); const m = DRIVE_METRICS[args.metric] || DRIVE_METRICS.points;
  const side = args.side === 'defense' ? 'defense' : 'offense'; const keys = filterKeys(args.filters);
  const team = teamCode(args.team) || followed;
  const tests = testsFor(keys, plays, teams, side);
  const drives = buildDrives(plays).filter((d) => tests.every((f) => f(d.first)) && (args.metric !== 'start' || d.start != null));
  if (args.by === 'game') {
    const g = new Map();
    for (const d of drives) { if ((side === 'offense' ? d.offense : d.defense) !== team) continue; const e = g.get(d.week) || { week: d.week, opp: side === 'offense' ? d.defense : d.offense, s: 0, n: 0 }; e.s += m.val(d); e.n += 1; g.set(d.week, e); }
    const games = [...g.values()].filter((e) => e.n >= 3).sort((a, b) => a.week - b.week);
    if (games.length < 4) return { headline: `${teamName(team)} don’t have enough games to show a drive trend.`, notes: [], plays: [], empty: true };
    const vals = games.map((e) => e.s / e.n); const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const rec = avg(vals.slice(-3)); const early = avg(vals.slice(0, -3)); const d = rec - early;
    const small = m.unit === '%' ? 3 : m.unit === 'pts' ? 0.25 : 0.4; const up = (side === 'offense' ? m.high : !m.high) ? d > 0 : d < 0;
    return { headline: `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}: ${fmt(m, rec)} over the last 3 games against ${fmt(m, early)} before that${Math.abs(d) < small ? ', so basically steady' : up ? ', so it is getting better' : ', so it is getting worse'}.`,
      line: `Based on ${games.length} games.`, table: { head: ['Week', 'Opponent', m.label, 'Drives'], rows: games.map((e) => [e.week, e.opp, fmt(m, e.s / e.n), e.n]) }, notes: ['Single games have only a handful of drives; look at the pattern, not one week.'], plays: [] };
  }
  if (args.total) {
    const tot = new Map(); const gm = new Map(); for (const d of buildDrives(plays)) { const t = side === 'offense' ? d.offense : d.defense; const s = gm.get(t) || new Set(); s.add(d.week); gm.set(t, s); }
    for (const d of drives) { const t = side === 'offense' ? d.offense : d.defense; tot.set(t, (tot.get(t) || 0) + m.val(d)); }
    const rows = teams.filter((t) => gm.get(t)?.size).map((t) => ({ team: t, v: tot.get(t) || 0, g: gm.get(t).size })).map((r) => ({ ...r, per: r.v / r.g })).sort((a, b) => b.per - a.per); rows.forEach((r, i) => { r.rank = i + 1; });
    const me = rows.find((r) => r.team === team); if (!me) return { headline: 'Which team? Try a team name.', notes: [], plays: [], empty: true };
    const cond = keys.length ? ` on drives that start ${keys.map((k) => FILTERS[k][0].replace(/^on drives after/, 'after')).join(', ')}` : '';
    return { headline: `${teamName(team)}${side === 'defense' ? ' defense' : ''}: ${me.v} ${m.unit === 'pts' ? 'points' : m.label}${side === 'defense' ? ' allowed' : ''}${cond}, ${me.per.toFixed(2)} per game over ${me.g} games.`, line: `That is ${ord(me.rank)} most of ${rows.length} teams per game; the league average is ${(rows.reduce((a, r) => a + r.per, 0) / rows.length).toFixed(2)}.`,
      table: { head: ['#', 'Team', 'Total', 'Per game'], rows: rows.filter((r) => Math.abs(r.rank - me.rank) <= 2 || r.rank === 1).map((r) => [r.rank, teamName(r.team), r.v, r.per.toFixed(2)]) }, notes: ['Points are 7 for a touchdown and 3 for a made field goal; defensive scores aren’t counted. A drive counts for a condition when its first play fits it.'], plays: [] };
  }
  const acc = new Map();
  for (const d of drives) { const t = side === 'offense' ? d.offense : d.defense; const e = acc.get(t) || { s: 0, n: 0 }; e.s += m.val(d); e.n += 1; acc.set(t, e); }
  const min = keys.length ? 8 : 20;
  const rows = teams.filter((t) => acc.get(t)?.n >= min).map((t) => ({ team: t, value: acc.get(t).s / acc.get(t).n, n: acc.get(t).n }));
  const goodHigh = side === 'offense' ? m.high : !m.high;
  rows.sort((a, b) => (goodHigh ? b.value - a.value : a.value - b.value)); rows.forEach((r, i) => { r.rank = i + 1; });
  const cond = keys.length ? ` on drives that start ${keys.map((k) => FILTERS[k][0].replace(/^on drives after/, 'after')).join(', ')}` : '';
  const name = `${teamName(team)} ${side === 'defense' ? 'defense ' : ''}${m.label}${side === 'defense' ? (['threeout', 'turnover'].includes(args.metric) ? ' forced' : ' allowed') : ''}${cond}`.replace(/\s+/g, ' ');
  const me = rows.find((r) => r.team === team);
  const mine = acc.get(team);
  if (!me) return { headline: `${teamName(team)} only have ${mine?.n || 0} drive${mine?.n === 1 ? '' : 's'} that fit ${m.label}${cond}, which is too few to rank.`, notes: ['Too few drives fit to say anything reliable. Try fewer conditions.'], plays: [] };
  const avg = rows.reduce((a, r) => a + r.value, 0) / rows.length;
  const around = rows.filter((r) => Math.abs(r.rank - me.rank) <= 2);
  return { headline: `${name}: ${fmt(m, me.value)} over ${me.n} drives${m.unit === '%' ? ` (${Math.round(me.value * me.n / 100)} of ${me.n})` : ''}, ${ord(me.rank)} of ${rows.length}.`, line: `The league average is ${fmt(m, avg)}.`,
    table: { head: ['#', 'Team', m.label, 'Drives'], rows: around.map((r) => [r.rank, teamName(r.team), fmt(m, r.value), r.n]) },
    notes: [`Built from this season’s regular-season drives. A drive counts for a condition when its first play fits it. Points are 7 for a touchdown and 3 for a made field goal; defensive scores aren’t counted. Rank 1 is best; teams need at least ${min} drives.`, 'A three-and-out is a drive of three or fewer plays that ends in a punt.'], plays: [] };
}

const DWORDS = [
  ['tdrate', /\b(drives?|possessions?|series)\b.*\b(end|ends|ended|finish|result)\w* (in|with) (a )?(touchdowns?|tds?)\b|\btouchdown.drive (rate|percentage)\b/], ['fgrate', /\b(drives?|possessions?|series)\b.*\b(end|ends|ended|finish|result)\w* (in|with) (a )?(field goals?|fgs?)\b|\bfield.goal.drive (rate|percentage)\b/], ['puntrate', /\b(drives?|possessions?|series)\b.*\b(end|ends|ended|finish|result)\w* (in|with) (a )?punts?\b|\bpunt(ing)?.drive (rate|percentage)\b/],
  ['points', /\bpoints per drive\b|\bscor\w+ (average )?per drive\b|\bppd\b|\bper (possession|series)\b/], ['yards', /\byards per drive\b/], ['threeout', /\b(three|3).?and.?outs?\b/], ['scoring', /\b(scored|score|scoring) on (our |their |the )?(opening|first|every|each|\w+) drives?\b|\bscoring drives?\b|\bdrive (scoring|success) rate\b|\bdrives? (end|ending) in (a )?(score|points|touchdown)\b/],
  ['start', /\b(starting|start) (field )?position\b|\bwhere (do )?(our |their |the )?drives? (start|begin)\b|\baverage (drive )?start\b|\bstart(ing)? spot\b|\bstart (our|their) drives?\b/], ['turnover', /\bturnovers? per drive\b|\bdrives? (end|ending) in (a )?turnover\b/], ['plays', /\bplays per drive\b|\bdrive length\b|\blong drives\b/],
];
export function parseDrive(lc) {
  let metric = (DWORDS.find(([, re]) => re.test(lc)) || [])[0];
  if (!metric && /\b(drives?|possessions?|series)\b/.test(lc) && /\bturnover (rate|percentage)\b|\bturn(s|ing)? it over\b/.test(lc)) metric = 'turnover';
  if (!metric && /\bdrives? (are |is )?(getting|got|gotten) (longer|shorter)\b/.test(lc)) metric = 'plays';
  if (!metric && /\bpoints\b/.test(lc) && /\b(off|after) (a |an |of |our |their )?(turnovers?|takeaways?|giveaways?)\b/.test(lc)) metric = 'points';
  if (!metric && /\bdrives? (that |which )?(start|begin|started|began)\b|\bon drives\b|\bdrives (after|following)\b/.test(lc)) metric = 'points';
  if (!metric) return null;
  const filters = FILTER_WORDS.filter(([, re]) => re.test(lc)).map(([k]) => k);
  const side = /\b(defense|defence|allow\w*|they give up|gives? up|forc\w+|opponents?|against us|we (stop|get)|(do )?we force)\b/.test(lc) ? 'defense' : 'offense';
  const last = (lc.match(/\b(?:last|past|previous|recent) (\d{1,2}) games?\b/) || [])[1];
  const by = /\b(getting|got|gotten) (better|worse|longer|shorter)\b|\btrend\w*\b|\blately\b|\brecently\b|\bgame by game\b|\bweek by week\b/.test(lc) ? 'game' : undefined;
  const total = /\bhow many points\b|\btotal points\b/.test(lc) && metric === 'points' ? true : undefined;
  return { total, metric, filters: filters.join(','), side, last: last ? Number(last) : undefined, by };
}

// "How many drives of 10 plays or more do we have", "what is our longest drive": counts and the longest drives, by plays or by yards.
export function runDriveLong(args, { teamCode, plays: all, teams, followed }) {
  const plays = restrict(all, args); const side = args.side === 'defense' ? 'defense' : 'offense'; const team = teamCode(args.team) || followed;
  const mine = buildDrives(plays).filter((d) => (side === 'offense' ? d.offense : d.defense) === team); const tn = teamName(team);
  if (mine.length < 10) return { headline: `${tn} don’t have enough drives for that.`, notes: [], plays: [], empty: true };
  const by = args.by === 'yards' ? 'yds' : 'n'; const lab = by === 'yds' ? 'yards' : 'plays';
  const opp = (d) => (side === 'offense' ? d.defense : d.offense);
  if (args.minPlays) {
    const hit = mine.filter((d) => d[by] >= args.minPlays); const pts = hit.reduce((a, d) => a + d.pts, 0);
    return { headline: `${tn}${side === 'defense' ? ' defense' : ''}: ${hit.length} of ${mine.length} drives went ${args.minPlays}+ ${lab}, and they produced ${pts} points.`, line: hit.length ? `${Math.round(hit.filter((d) => d.pts > 0).length / hit.length * 100)}% of them ended in points.` : '',
      notes: ['Built from this season’s regular-season drives. Points are 7 for a touchdown and 3 for a made field goal.'], plays: [] };
  }
  const top = [...mine].sort((a, b) => b[by] - a[by]).slice(0, 5);
  return { headline: `${tn}${side === 'defense' ? ' defense' : ''} longest drive${side === 'defense' ? ' allowed' : ''} by ${lab}: ${top[0][by]} ${lab} in Week ${top[0].week} against ${opp(top[0])}${top[0].pts ? `, ending in ${top[0].pts} points` : ''}.`,
    table: { head: ['Week', 'Opponent', 'Plays', 'Yards', 'Points'], rows: top.map((d) => [d.week, opp(d), d.n, d.yds, d.pts]) }, notes: ['Built from this season’s regular-season drives.'], plays: [] };
}
export function parseDriveLong(lc) {
  if (!/\bdrives?\b/.test(lc)) return null;
  const side = /\b(defense|defence|allow\w*|against us|opponents?)\b/.test(lc) ? 'defense' : undefined; const by = /\byards?\b/.test(lc) && !/\bplays?\b/.test(lc) ? 'yards' : undefined;
  const m = lc.match(/\bdrives? of (\d{1,2})\+? (plays?|yards?)\b(?: or (?:more|longer))?|\b(\d{1,2})\+?[- ](play|yard) drives?\b/);
  const my = lc.match(/\b(?:went|gained|covered|of|with)\s+(\d{2,3})\+?\s+yards?(?: or more)?\b/); if (!m && my && /\bhow many|number of|count\b/.test(lc)) return { side, by: 'yards', minPlays: Number(my[1]) };
  if (m && /\bhow many|number of|count\b/.test(lc)) return { side, by: (m[2] || m[4] || '').startsWith('y') ? 'yards' : undefined, minPlays: Number(m[1] || m[3]) };
  if (/\b(longest|biggest|most (plays|yards))\b/.test(lc)) return { side, by };
  return null;
}
