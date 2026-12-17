// Stat formulas. Every number shown in the app comes from these, applied to plays.
export const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
export const ratio = (n, d) => (d ? n / d : null);
export const fmt = (v, digits = 1) => (v == null || Number.isNaN(v) ? '—' : v.toFixed(digits));
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// Success: EPA > 0 when EPA exists (arrives in Phase 2). Otherwise the classic rule:
// gain 40% of yards to go on 1st down, 60% on 2nd, 100% on 3rd and 4th.
export function isSuccess(p) {
  if (p.epa != null) return p.epa > 0;
  if (p.down == null || p.toGo == null) return null;
  if (p.interception || p.fumbleLost) return false;
  const need = p.down === 1 ? 0.4 : p.down === 2 ? 0.6 : 1;
  return p.touchdown || p.yards >= need * p.toGo;
}
export function successRate(plays) {
  const rated = plays.map(isSuccess).filter((s) => s != null);
  return ratio(rated.filter(Boolean).length * 100, rated.length);
}

// Standard NFL passer rating: four components, each clamped to 0..2.375.
export function passerRating({ att, cmp, yds, td, int }) {
  if (!att) return null;
  const clamp = (x) => Math.max(0, Math.min(2.375, x));
  const a = clamp((cmp / att - 0.3) * 5);
  const b = clamp((yds / att - 3) * 0.25);
  const c = clamp((td / att) * 20);
  const d = clamp(2.375 - (int / att) * 25);
  return ((a + b + c + d) / 6) * 100;
}

// Explosive: run of 10+ yards or pass of 20+ yards.
export const isExplosive = (p) => (p.playType === 'pass' ? p.complete && p.yards >= 20 : p.rusher != null && p.yards >= 10);

const RUSH = new Set(['run', 'scramble', 'kneel']);
export const isRushPlay = (p) => RUSH.has(p.playType);
export const isAttemptPlay = (p) => p.playType === 'pass' || p.playType === 'spike';
const avg = (list, f) => { const v = list.map(f).filter((x) => x != null); return v.length ? sum(v, (x) => x) / v.length : null; };

// Every stat for a set of plays, seen from one role: 'rusher', 'passer', 'receiver', 'offense' or 'defense'.
export function statLine(plays, role) {
  const rush = plays.filter(isRushPlay);
  const att = plays.filter(isAttemptPlay);
  const cmp = att.filter((p) => p.complete);
  const sacks = plays.filter((p) => p.playType === 'sack');
  const passing = role === 'passer';
  const receiving = role === 'receiver';
  const counted = passing ? att : receiving ? att : plays.filter((p) => p.playType !== 'fg' && p.playType !== 'punt');
  const yards = passing || receiving ? sum(cmp, (p) => p.yards) : sum(counted, (p) => p.yards);
  const tds = counted.filter((p) => p.touchdown).length;
  const ints = att.filter((p) => p.interception).length;
  const gains = (passing || receiving ? cmp : counted).map((p) => p.yards);
  // Success and EPA leave out kneels and spikes; for passers they include sacks.
  const graded = (passing ? [...att, ...sacks] : counted).filter((p) => p.playType !== 'kneel' && p.playType !== 'spike');
  const withEpa = graded.filter((p) => p.epa != null);
  return {
    n: passing ? att.length : counted.length,
    carries: rush.length, att: att.length, cmp: cmp.length, targets: att.length, rec: cmp.length,
    yards, tds, ints, sacks: sacks.length, long: gains.length ? Math.max(...gains) : null,
    avg: ratio(yards, counted.length), ypa: ratio(yards, att.length), compPct: ratio(100 * cmp.length, att.length), catchRate: ratio(100 * cmp.length, att.length),
    rating: passerRating({ att: att.length, cmp: cmp.length, yds: yards, td: tds, int: ints }),
    success: successRate(graded), successBasis: withEpa.length === graded.length && graded.length ? 'epa' : withEpa.length ? 'mixed' : 'yards',
    epa: withEpa.length ? sum(withEpa, (p) => p.epa) : null, epaPerPlay: avg(withEpa, (p) => p.epa),
    cpoe: avg(att, (p) => p.cpoe), adot: avg(att, (p) => p.airYards), yac: avg(cmp, (p) => p.yac),
    firstDowns: plays.filter((p) => p.firstDown).length,
    explosive: plays.filter(isExplosive).length,
    convRate: ratio(100 * counted.filter((p) => p.firstDown || p.touchdown).length, counted.length),
    conversions: counted.filter((p) => p.firstDown || p.touchdown).length,
    touches: rush.length + att.length,
  };
}

// Red zone trips are drives with at least one snap inside the 20; a TD drive is one that scored.
export function redZoneDrives(plays) {
  const drives = new Map();
  for (const p of plays) {
    if (p.playType === 'fg' || p.playType === 'punt') continue;
    const k = `${p.gameId}:${p.offense}:${p.drive}`;
    const d = drives.get(k) || drives.set(k, { inside: false, td: false }).get(k);
    if (p.yardline100 <= 20) d.inside = true;
    if (p.touchdown && !p.interception && !p.fumbleLost) d.td = true;
  }
  const trips = [...drives.values()].filter((d) => d.inside);
  return { trips: trips.length, tds: trips.filter((d) => d.td).length, rate: ratio(100 * trips.filter((d) => d.td).length, trips.length) };
}
