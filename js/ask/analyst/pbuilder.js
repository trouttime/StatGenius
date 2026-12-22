// Player version of the stat builder: one player (or every player at a position) on one measure under stacked conditions,
// e.g. "Gibbs success rate on 3rd down when trailing" or "which backs have the best EPA on runs to the left". Real plays only.
import { teamName } from '../describe.js';
import { FILTERS, filterKeys, testsFor, restrict } from './builder.js';

const ROLES = {
  rusher: { who: 'backs', get: (p) => p.rusher, pick: (p) => p.playType === 'run', unit: 'carries', pos: (x) => x !== 'QB' },
  passer: { who: 'quarterbacks', get: (p) => p.passer, pick: (p) => p.playType === 'pass' || p.playType === 'sack', unit: 'dropbacks' },
  receiver: { who: 'receivers', get: (p) => p.receiver, pick: (p) => p.playType === 'pass', unit: 'targets' },
};
const VALS = {
  epa: { label: 'EPA per play', unit: 'EPA', val: (p) => p.epa, ok: (p) => p.epa != null },
  success: { label: 'success rate', unit: '%', val: (p) => (p.success ? 100 : 0), ok: (p) => p.success != null },
  explosive: { label: 'explosive-play rate', unit: '%', val: (p) => (p.yards >= (p.playType === 'run' ? 10 : 20) ? 100 : 0), ok: (p) => p.yards != null },
  ypp: { label: 'yards per play', unit: 'yds', val: (p) => p.yards, ok: (p) => p.yards != null },
  points: { label: 'touchdown rate', unit: '%', val: (p) => (p.touchdown ? 100 : 0), ok: () => true },
  firstdown: { label: 'first-down rate', unit: '%', val: (p) => (p.firstDown || p.touchdown ? 100 : 0), ok: () => true },
  turnovers: { label: 'turnover rate', unit: '%', val: (p) => (p.interception || p.fumbleLost ? 100 : 0), ok: () => true, lowGood: true },
  comp: { label: 'completion rate', unit: '%', val: (p) => (p.complete ? 100 : 0), ok: (p) => p.playType === 'pass' },
  ypa: { label: 'yards per attempt', unit: 'yds', val: (p) => p.yards, ok: (p) => p.playType === 'pass' && p.yards != null },
  ypc: { label: 'yards per carry', unit: 'yds', val: (p) => p.yards, ok: (p) => p.playType === 'run' && p.yards != null },
  negative: { label: 'negative-play rate', unit: '%', val: (p) => (p.yards < 0 ? 100 : 0), ok: (p) => p.yards != null, lowGood: true },
  stuff: { label: 'stuff rate', unit: '%', val: (p) => (p.yards <= 0 ? 100 : 0), ok: (p) => p.playType === 'run' && p.yards != null, lowGood: true },
  adot: { label: 'average depth of target', unit: 'yds', val: (p) => p.airYards, ok: (p) => p.playType === 'pass' && p.airYards != null },
  yac: { label: 'yards after the catch', unit: 'yds', val: (p) => p.yac, ok: (p) => p.playType === 'pass' && p.complete && p.yac != null },
  rating: { label: 'passer rating', unit: 'rating', val: () => 0, ok: (p) => p.playType === 'pass', agg: (a) => { const [att, comp, yds, td, ints] = a; const c = (x) => Math.max(0, Math.min(2.375, x)); return ((c((comp / att - 0.3) * 5) + c((yds / att - 3) * 0.25) + c((td / att) * 20) + c(2.375 - (ints / att) * 25)) / 6) * 100; } },
  deeprate: { label: 'rate of passes thrown 20+ air yards', unit: '%', val: (p) => (p.airYards >= 20 ? 100 : 0), ok: (p) => p.playType === 'pass' && p.airYards != null },
  count: { label: 'plays', unit: 'count', val: () => 1, ok: () => true },
  yacsum: { label: 'yards after the catch', word: 'yards after the catch', unit: 'count', val: (p) => p.yac || 0, ok: (p) => p.playType === 'pass' && !!p.complete && p.yac != null },
  yardsum: { label: 'yards', word: 'yards', unit: 'count', val: (p) => p.yards || 0, ok: (p) => p.yards != null },
  tdsum: { label: 'touchdowns', word: 'touchdowns', unit: 'count', val: (p) => (p.touchdown ? 1 : 0), ok: () => true },
  conversion: { label: 'conversion rate', unit: '%', val: (p) => (p.firstDown || p.touchdown ? 100 : 0), ok: (p) => p.down === 3 || p.down === 4 },
};
const MAP = { rush: 'epa', pass: 'epa', sacks: 'epa', passrate: 'success', interceptions: 'turnovers' };
const fmt = (m, v) => (m.unit === 'count' ? String(Math.round(v)) : m.unit === 'rating' ? v.toFixed(1) : m.unit === 'EPA' ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}` : m.unit === 'yds' ? `${v.toFixed(2)} yards` : `${v.toFixed(1)}%`);
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const thin = (headline) => ({ headline, notes: ['Too few plays fit to say anything reliable. Try fewer conditions or the whole season.'], plays: [] });

export const roleFor = (lc) => (/\b(best|top|worst|leading) (back|rb)\b/.test(lc) ? 'rusher' : /\b(best|top|worst|leading) (receiver|wr|wideout|tight end)\b/.test(lc) ? 'receiver' : /\b(best|top|worst) (qb|quarterback)\b/.test(lc) ? 'passer' : null) || (/\b(quarterbacks?|qbs?|passers?|throwers?|signal.?callers?)\b/.test(lc) ? 'passer' : /\b(receivers?|wideouts?|wrs?|tight ends?|tes?|targets?|pass.?catchers?)\b/.test(lc) ? 'receiver' : /\b(running ?backs?|backs|rbs?|rushers?|runners?|ball.?carriers?)\b/.test(lc) ? 'rusher' : null);

export function runPlayerBuilder(args, { plays: all, teams, meta, followed, teamCode }) {
  if (args.split && args.player && !args._raw) {
    const parts = args.split.split(',').map((k) => runPlayerBuilder({ ...args, split: undefined, _raw: true, filters: [args.filters, k].filter(Boolean).join(',') }, { plays: all, teams, meta, followed, teamCode }));
    if (parts.some((x) => !x.me)) return none(`${args.player} doesn’t have enough plays in both situations to compare.`);
    const [a, b] = parts; const lab = (x, k) => FILTERS[k][0];
    const ks = args.split.split(',');
    return { headline: `${a.me.name} ${a.V.label}: ${fmt(a.V, a.me.value)} ${lab(a, ks[0])} over ${a.me.n} ${a.R.unit}, against ${fmt(b.V, b.me.value)} ${lab(b, ks[1])} over ${b.me.n}.`,
      line: `Ranks ${ord(a.me.rank)} of ${a.rows.length} ${a.R.who} ${lab(a, ks[0])} and ${ord(b.me.rank)} of ${b.rows.length} ${lab(b, ks[1])}.`,
      table: { head: ['Situation', a.V.label, a.R.unit, 'Rank'], rows: [[lab(a, ks[0]), fmt(a.V, a.me.value), a.me.n, ord(a.me.rank)], [lab(b, ks[1]), fmt(b.V, b.me.value), b.me.n, ord(b.me.rank)]] }, notes: a.notes, plays: [] };
  }
  const plays = restrict(all, args);
  const role = ROLES[args.role] ? args.role : 'rusher'; const R = ROLES[role];
  const metricKey = VALS[args.metric] ? args.metric : MAP[args.metric] || 'epa'; const V = VALS[metricKey];
  const keys = filterKeys(args.filters);
  // A defensive filter list makes no sense for a player; the side is always the offense.
  const tests = testsFor(keys, plays, teams, 'offense');
  const acc = new Map();
  for (const p of plays) {
    const pl = R.get(p);
    if (!pl || !R.pick(p) || !V.ok(p) || !tests.every((f) => f(p))) continue;
    const e = acc.get(pl.id) || { id: pl.id, name: pl.name, team: p.offense, s: 0, n: 0 };
    e.s += V.val(p); e.n += 1; acc.set(pl.id, e);
    if (V.agg) { e.a = e.a || [0, 0, 0, 0, 0]; e.a[0] += 1; e.a[1] += p.complete ? 1 : 0; e.a[2] += p.yards || 0; e.a[3] += p.touchdown ? 1 : 0; e.a[4] += p.interception ? 1 : 0; }
  }
  const byId = new Map(meta.players.map((p) => [p.id, p]));
  const min = V.unit === 'count' ? 1 : keys.length ? (role === 'passer' ? 25 : 15) : role === 'passer' ? 200 : 60;
  const mkRows = (lo) => [...acc.values()].filter((e) => e.n >= lo && (!R.pos || R.pos(byId.get(e.id)?.pos))).map((e) => ({ ...e, name: byId.get(e.id)?.name || e.name, team: byId.get(e.id)?.team || e.team, value: V.agg ? V.agg(e.a) : V.unit === 'count' ? e.s : e.s / e.n }));
  let rows = mkRows(min); let small = false;
  if (!rows.length && keys.length && !args.player && min > 6) { rows = mkRows(6); small = rows.length > 0; }
  rows.sort((a, b) => ((!!V.lowGood !== !!args.worst) ? a.value - b.value : b.value - a.value)); rows.forEach((r, i) => { r.rank = i + 1; });
  const cond = keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : '';
  const stat = `${V.unit === 'count' ? (V.word || R.unit) : V.label}${cond}`;
  const notes = [...(small ? ['Few players have many plays in this spot, so this uses 6 or more. Small samples swing a lot.'] : []), `Built from this season’s regular-season plays; ${R.who} need at least ${min} ${R.unit}${keys.length ? ' in that situation' : ''} to be ranked. ${V.lowGood ? 'Rank 1 is the lowest.' : 'Rank 1 is the highest.'}`, ...(V.unit === 'EPA' ? ['EPA (expected points added) measures how much each play changed the team’s chance to score.'] : [])];
  if (!rows.length) return none(`No ${R.who} have ${min}+ ${R.unit}${cond ? ` ${cond.trim()}` : ''} yet, so I can’t rank them.`);

  if (args.player) {
    const nm = String(args.player).toLowerCase(); const last = nm.split(' ').at(-1);
    const me = rows.find((r) => r.name.toLowerCase() === nm) || rows.find((r) => r.name.toLowerCase().split(' ').at(-1) === last);
    if (!me && args._raw) return { me: null };
    if (!me) {
      const raw = [...acc.values()].find((e) => (byId.get(e.id)?.name || e.name || '').toLowerCase().split(' ').at(-1) === last);
      return raw ? thin(`${byId.get(raw.id)?.name || raw.name} only has ${raw.n} ${R.unit}${cond ? ` ${cond.trim()}` : ''}${raw.n >= 3 ? ` (${fmt(V, raw.s / raw.n)})` : ''}, which is too few to rank.`) : none(`I don’t see any ${R.unit} for that player${cond ? ` ${cond.trim()}` : ''}.`);
    }
    if (args._raw) return { me, V, R, rows, notes };
    const names = [...new Set([args.other, ...(args.others || [])].filter(Boolean))];
    if (names.length >= 2) {
      const find3 = (n) => { const l = String(n).toLowerCase().split(' ').at(-1); return rows.find((r) => r.name.toLowerCase().split(' ').at(-1) === l); };
      const group = [me, ...names.map(find3).filter((x) => x && x.id !== me.id)].sort((a, b) => (V.lowGood ? a.value - b.value : b.value - a.value));
      const missing = names.filter((n) => !find3(n));
      return { headline: `${stat}: ${group.map((r) => `${r.name} ${fmt(V, r.value)} (${r.n})`).join(', ')}.`, line: `${group[0].name} is best of the ${group.length}.${missing.length ? ` ${missing.join(' and ')} ${missing.length > 1 ? 'have' : 'has'} too few ${R.unit} in that spot to count.` : ''}`,
        table: { head: ['Player', 'Team', V.label, R.unit, 'Rank'], rows: group.map((r) => [r.name, r.team, fmt(V, r.value), r.n, ord(r.rank)]) }, notes, plays: [] };
    }
    const find = (n) => { const q = String(n || '').toLowerCase(); const l = q.split(' ').at(-1); return rows.find((r) => r.name.toLowerCase() === q) || rows.find((r) => r.name.toLowerCase().split(' ').at(-1) === l); };
    const two = args.other ? find(args.other) : null;
    if (args.other && !two) { const raw = [...acc.values()].find((e) => (byId.get(e.id)?.name || e.name || '').toLowerCase().split(' ').at(-1) === String(args.other).toLowerCase().split(' ').at(-1)); return thin(`${me.name} ${stat}: ${fmt(V, me.value)} over ${me.n} ${R.unit} (${ord(me.rank)} of ${rows.length}). ${raw ? `${byId.get(raw.id)?.name || raw.name} only has ${raw.n} ${R.unit} in that spot, too few to compare` : `I don’t see ${args.other} in that spot`}.`); }
    if (args.other && two && two.id !== me.id) {
      const hi = V.lowGood ? me.value < two.value : me.value > two.value;
      return { headline: `${me.name} ${stat}: ${fmt(V, me.value)} over ${me.n} ${R.unit} (${ord(me.rank)} of ${rows.length}); ${two.name}: ${fmt(V, two.value)} over ${two.n} (${ord(two.rank)}).`,
        line: `${hi ? me.name : two.name} is ahead${V.unit === '%' ? ` by ${Math.abs(me.value - two.value).toFixed(1)} points` : ''}.`,
        table: { head: ['Player', 'Team', V.label, R.unit, 'Rank'], rows: [me, two].map((r) => [r.name, r.team, fmt(V, r.value), r.n, ord(r.rank)]) }, notes, plays: [] };
    }
    const near = rows.slice(Math.max(0, me.rank - 3), me.rank + 2);
    return { headline: `${me.name} ${stat}: ${fmt(V, me.value)} over ${me.n} ${R.unit}, ${ord(me.rank)} of ${rows.length} ${R.who}.`,
      line: `Best is ${rows[0].name} at ${fmt(V, rows[0].value)}${rows.at(-1).name === me.name ? '; he is last.' : `; lowest is ${rows.at(-1).name} at ${fmt(V, rows.at(-1).value)}.`}`,
      table: { head: ['#', 'Player', 'Team', V.label, R.unit], rows: near.map((r) => [r.rank, r.name, r.team, fmt(V, r.value), r.n]) }, notes, plays: [] };
  }
  const t = teamCode(args.team);
  const pool = t ? rows.filter((r) => r.team === t) : rows;
  if (!pool.length) return none(`No ${teamName(t)} ${R.who} have enough ${R.unit} for that.`);
  const top = pool.slice(0, 8);
  return { headline: `${top[0].name}${t ? ` leads ${teamName(t)} ${R.who}` : ' leads the league'} in ${stat}: ${fmt(V, top[0].value)} over ${top[0].n} ${R.unit}.`,
    line: `${rows.length} ${R.who} ranked${t ? `; ${teamName(t)}’s best is ${ord(top[0].rank)} overall` : ''}.`,
    table: { head: ['#', 'Player', 'Team', V.label, R.unit], rows: top.map((r) => [r.rank, r.name, r.team, fmt(V, r.value), r.n]) }, notes, plays: [] };
}

// Counting stats for defenders under stacked conditions, from the defenders listed on each play (s sack, h half sack, q QB hit, l tackle for loss, i interception, d pass defended, f forced fumble, t/a tackle).
const DEF = {
  sacks: ['sacks', (c) => (c.includes('s') ? 1 : c.includes('h') ? 0.5 : 0)], pressures: ['sacks and QB hits', (c) => (c.includes('s') ? 1 : c.includes('h') ? 0.5 : 0) + (c.includes('q') ? 1 : 0)],
  tfl: ['tackles for loss', (c) => (c.includes('l') ? 1 : 0)], ints: ['interceptions', (c) => (c.includes('i') ? 1 : 0)], pd: ['passes defended', (c) => (c.includes('d') ? 1 : 0)],
  ff: ['forced fumbles', (c) => (c.includes('f') ? 1 : 0)], tackles: ['tackles', (c) => (c.includes('t') || c.includes('a') ? 1 : 0)],
};
export function runDefenderBuilder(args, { plays: all, teams, followed, teamCode }) {
  const plays = restrict(all, args);
  const [label, score] = DEF[args.stat] || DEF.sacks;
  const keys = filterKeys(args.filters);
  const tests = testsFor(keys, plays, teams, 'defense');
  if (!plays.some((p) => p.defenders)) return none('Defender-by-play data is still being built. Try again after tonight’s data update.');
  const acc = new Map();
  for (const p of plays) {
    if (!p.defenders || !tests.every((f) => f(p))) continue;
    for (const d of p.defenders) { const v = score(d.code || ''); if (!v) continue; const e = acc.get(d.id) || { id: d.id, name: d.name, team: p.defense, n: 0 }; e.n += v; acc.set(d.id, e); }
  }
  const t = teamCode(args.team);
  let rows = [...acc.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)); rows.forEach((r, i) => { r.rank = i + 1; });
  if (t) rows = rows.filter((r) => r.team === t);
  const cond = keys.length ? ` ${keys.map((k) => FILTERS[k][0]).join(', ')}` : '';
  if (!rows.length) return none(`No one has any ${label}${cond}.`);
  const top = rows.slice(0, 8); const fmtN = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return { headline: `${top[0].name} has the most ${label}${cond}${t ? ` on the ${teamName(t)}` : ' in the league'}: ${fmtN(top[0].n)}.`, line: `${top[1] ? `Next: ${top.slice(1, 4).map((r) => `${r.name} ${fmtN(r.n)}`).join(', ')}.` : ''}`,
    table: { head: ['#', 'Player', 'Team', label], rows: top.map((r) => [r.rank, r.name, r.team, fmtN(r.n)]) },
    notes: ['Counted from the defenders listed on each play this season. These are totals, not rates, so players who play more snaps have an edge. Half sacks count as 0.5.'], plays: [] };
}
