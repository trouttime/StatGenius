// Advanced player stats that combine several measures into one picture: a quarterback index, a receiver opportunity profile
// (target share, air-yards share, WOPR, RACR) and a running-back efficiency index (stuffs, explosive runs, success, EPA).
import { teamName } from '../describe.js';

export const ADV_PLAYER_TOOLS = {
  qb_index: 'Quarterback index: efficiency, accuracy over expected, sacks, interceptions, third-down and deep play combined, ranked. args: { team?: "DET", n?: 10 }',
  receiver_profile: 'Receiver opportunity: target share, air-yards share, WOPR, yards per air yard and yards after catch. args: { team?: "DET", n?: 8 }',
  rb_profile: 'Running-back efficiency index: stuff rate, explosive-run rate, success rate and EPA per carry combined. args: { team?: "DET", n?: 8 }',
};

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });
const pct = (v) => `${(v * 100).toFixed(1)}%`;
const sg = (v, d = 2) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const sd = (xs) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))) || 1; };
const ord = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const grab = (m, k, mk) => m.get(k) || m.set(k, mk()).get(k);

// z-scores across a cohort for each metric; sign flips the ones where lower is better. Returns an average z per row.
export function composite(rows, metrics) {
  const stats = metrics.map(([key]) => { const xs = rows.map((r) => r[key]).filter((v) => v != null); return { m: mean(xs), s: sd(xs) }; });
  for (const r of rows) {
    const zs = metrics.map(([key, sign], i) => (r[key] == null ? null : sign * ((r[key] - stats[i].m) / stats[i].s))).filter((z) => z != null);
    r.index = zs.length ? mean(zs) : 0;
  }
  return rows.sort((a, b) => b.index - a.index);
}
// An index is in standard deviations from the cohort average; show it on a 100-point scale (50 is average) for people.
const score = (z) => Math.round(Math.max(1, Math.min(99, 50 + z * 20)));

export function runPlayers(name, args, { teamCode, plays, meta }) {
  const team = teamCode(args.team);
  const byId = new Map(meta.players.map((p) => [p.id, p]));
  const nameOf = (id, fallback) => byId.get(id)?.name || fallback || id;
  const n = Math.min(Math.max(Number(args.n) || 8, 3), 20);
  const teamOf = (id, fb) => byId.get(id)?.team || fb;

  if (name === 'qb_index') {
    const m = new Map();
    for (const p of plays) {
      if (!p.passer || !['pass', 'sack'].includes(p.playType) || p.epa == null) continue;
      const e = grab(m, p.passer.id, () => ({ id: p.passer.id, team: p.offense, db: 0, epa: 0, sack: 0, int: 0, cp: [], third: [], big: 0, comp: 0, nm: p.passer.name }));
      e.db += 1; e.epa += p.epa; if (p.playType === 'sack') e.sack += 1; if (p.interception) e.int += 1;
      if (p.cpoe != null) e.cp.push(p.cpoe); if (p.down === 3) e.third.push(p.epa);
      if (p.complete) { e.comp += 1; if (p.yards >= 20) e.big += 1; }
    }
    const rows = [...m.values()].filter((e) => e.db >= 150).map((e) => ({ ...e, epaDb: e.epa / e.db, cpoe: e.cp.length > 50 ? mean(e.cp) : null, sackR: e.sack / e.db, intR: e.int / e.db, thirdEpa: e.third.length >= 25 ? mean(e.third) : null, bigR: e.big / Math.max(1, e.comp) }));
    if (rows.length < 8) return none('There aren’t enough quarterbacks with enough plays yet.');
    composite(rows, [['epaDb', 1.5], ['cpoe', 1], ['sackR', -1], ['intR', -1], ['thirdEpa', 1], ['bigR', 0.5]]);
    const shown = team ? rows.filter((r) => teamOf(r.id, r.team) === team) : rows.slice(0, n);
    if (!shown.length) return none('I don’t have a qualifying quarterback for that team.');
    const rk = new Map(rows.map((r, i) => [r.id, i + 1]));
    const top = shown[0];
    return { headline: `${nameOf(top.id, top.nm)} is ${team ? `the ${teamName(team)} quarterback and ranks` : 'the top quarterback, ranking'} ${ord(rk.get(top.id))} of ${rows.length} on the quarterback index: ${score(top.index)} out of 100 (50 is average).`,
      line: `${sg(top.epaDb)} EPA per dropback, ${top.cpoe == null ? 'no accuracy data' : `${sg(top.cpoe, 1)} completion % over expected`}, sacked on ${pct(top.sackR)} of dropbacks, interceptions on ${pct(top.intR)}.`,
      table: { head: ['#', 'Quarterback', 'Team', 'Index', 'EPA/dropback', 'CPOE', 'Sack %', 'INT %', '3rd-down EPA'], rows: shown.slice(0, n).map((r) => [rk.get(r.id), nameOf(r.id, r.nm), teamOf(r.id, r.team), score(r.index), sg(r.epaDb), r.cpoe == null ? '—' : sg(r.cpoe, 1), pct(r.sackR), pct(r.intR), r.thirdEpa == null ? '—' : sg(r.thirdEpa)]) },
      notes: ['Index = weighted average of six measures (EPA per dropback counts 1.5 times), each compared with every quarterback who has 150+ dropbacks. It rewards efficiency and accuracy, not volume, and is not a league stat.'], plays: [] };
  }

  if (name === 'receiver_profile') {
    const tg = new Map(); const rc = new Map();
    for (const p of plays) {
      if (p.playType !== 'pass' || !p.receiver) continue;
      const t = grab(tg, p.offense, () => ({ n: 0, air: 0 })); t.n += 1; t.air += Math.max(0, p.airYards || 0);
      const e = grab(rc, p.receiver.id, () => ({ id: p.receiver.id, team: p.offense, t: 0, air: 0, yds: 0, rec: 0, yac: 0, epa: 0, nm: p.receiver.name }));
      e.t += 1; e.air += Math.max(0, p.airYards || 0); e.epa += p.epa || 0; if (p.complete) { e.rec += 1; e.yds += p.yards || 0; e.yac += p.yac || 0; }
    }
    const rows = [...rc.values()].filter((e) => e.t >= (team ? 20 : 60)).map((e) => { const tt = tg.get(e.team); const ts = e.t / tt.n; const as = e.air / (tt.air || 1); return { ...e, ts, as, wopr: 1.4 * ts + 0.7 * as, racr: e.air ? e.yds / e.air : null, yacR: e.rec ? e.yac / e.rec : null, epaT: e.epa / e.t, catchR: e.rec / e.t }; });
    const pool = (team ? rows.filter((r) => teamOf(r.id, r.team) === team) : rows).sort((a, b) => b.wopr - a.wopr);
    if (!pool.length) return none('I couldn’t find receivers for that.');
    const top = pool[0];
    return { headline: `${nameOf(top.id, top.nm)} has the most receiving opportunity${team ? ` on the ${teamName(team)}` : ' in the league'}: ${pct(top.ts)} of targets and ${pct(top.as)} of air yards, a WOPR of ${top.wopr.toFixed(2)}.`,
      line: `${top.racr == null ? '' : `${top.racr.toFixed(2)} receiving yards per air yard, `}${top.yacR == null ? '' : `${top.yacR.toFixed(1)} yards after catch per reception, `}${sg(top.epaT)} EPA per target.`.replace(/, $/, '.'),
      table: { head: ['Receiver', 'Team', 'Targets', 'Target share', 'Air-yards share', 'WOPR', 'RACR', 'YAC/rec', 'EPA/target'], rows: pool.slice(0, n).map((r) => [nameOf(r.id, r.nm), teamOf(r.id, r.team), r.t, pct(r.ts), pct(r.as), r.wopr.toFixed(2), r.racr == null ? '—' : r.racr.toFixed(2), r.yacR == null ? '—' : r.yacR.toFixed(1), sg(r.epaT)]) },
      notes: ['WOPR = 1.4 × target share + 0.7 × air-yards share: how much of the offense runs through him. RACR = receiving yards ÷ air yards (above 1.0 means he gains more than the throw traveled).'], plays: [] };
  }

  if (name === 'rb_profile') {
    const m = new Map();
    for (const p of plays) {
      if (p.playType !== 'run' || !p.rusher) continue;
      const e = grab(m, p.rusher.id, () => ({ id: p.rusher.id, team: p.offense, c: 0, stuff: 0, big: 0, win: 0, epa: 0, yds: 0, nm: p.rusher.name }));
      e.c += 1; e.yds += p.yards || 0; e.epa += p.epa || 0; if ((p.yards || 0) <= 0) e.stuff += 1; if ((p.yards || 0) >= 10) e.big += 1; if (p.success) e.win += 1;
    }
    const all = [...m.values()].filter((e) => e.c >= 100 && byId.get(e.id)?.pos !== 'QB').map((e) => ({ ...e, ypc: e.yds / e.c, stuffR: e.stuff / e.c, bigR: e.big / e.c, succ: e.win / e.c, epaC: e.epa / e.c }));
    if (all.length < 8) return none('There aren’t enough backs with enough carries yet.');
    composite(all, [['epaC', 1.5], ['succ', 1], ['bigR', 1], ['stuffR', -1]]);
    const rk = new Map(all.map((r, i) => [r.id, i + 1]));
    const pool = team ? all.filter((r) => teamOf(r.id, r.team) === team) : all.slice(0, n);
    if (!pool.length) return none('I don’t have a qualifying back for that team.');
    const top = pool[0];
    return { headline: `${nameOf(top.id, top.nm)} ${team ? `leads ${teamName(team)} backs and ranks` : 'is the most efficient back, ranking'} ${rk.get(top.id)} of ${all.length} on the rushing index: ${score(top.index)} out of 100 (50 is average).`,
      line: `${top.ypc.toFixed(1)} yards per carry, ${sg(top.epaC)} EPA per carry, ${pct(top.succ)} successful, ${pct(top.bigR)} of carries go for 10+, ${pct(top.stuffR)} are stuffed (no gain or a loss).`,
      table: { head: ['#', 'Back', 'Team', 'Index', 'Carries', 'YPC', 'EPA/carry', 'Success', '10+ runs', 'Stuffed'], rows: pool.slice(0, n).map((r) => [rk.get(r.id), nameOf(r.id, r.nm), teamOf(r.id, r.team), score(r.index), r.c, r.ypc.toFixed(1), sg(r.epaC), pct(r.succ), pct(r.bigR), pct(r.stuffR)]) },
      notes: ['Index = weighted average of EPA per carry (1.5×), success rate, explosive-run rate and stuff rate, compared with every back who has 100+ carries. Blocking, scheme and game script all move these.'], plays: [] };
  }
  return null;
}
