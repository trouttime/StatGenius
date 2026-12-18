// The arithmetic for a made-up stat, and how its numbers are written out.
import { byId, opportunityFor } from './catalog.js';
import { fmt } from '../../engine/metrics.js';

const whole = (v) => (Number.isInteger(v) ? v.toLocaleString('en-US') : fmt(v));
const amount = (id, bag, ctx) => (id === 'seasons' ? bag.seasons || 0 : byId[id].f(bag, ctx));
// Every stat a spec touches, including the ones used as multipliers.
export const idsOf = (spec) => [...spec.num, ...(spec.den || [])].flatMap((t) => [t.id, ...(t.mul || [])]).concat(spec.then?.ids || []);

const money = (spec) => spec.num.some((t) => t.id === 'salary');

export const termsOf = (spec, ctx) => (spec.rate ? [{ id: opportunityFor(ctx), sign: 1 }] : spec.den);

const total = (terms, bag, ctx) => terms.reduce((t, x) => t + x.sign * (x.k ?? 1) * [x.id, ...(x.mul || [])].reduce((p, id) => p * amount(id, bag, ctx), 1), 0);
const word = (id, bag, ctx) => {
  const v = amount(id, bag, ctx);
  if (id === 'salary') return `$${whole(v)}M salary`;
  if (id === 'seasons') return `${whole(v)} ${v === 1 ? 'season' : 'seasons'}`;
  return `${whole(v)} ${v === 1 ? byId[id].one : byId[id].label}`;
};
const words = (terms, bag, ctx) => terms.map((x, i) => {
  const parts = [x.id, ...(x.mul || [])].map((id) => word(id, bag, ctx)).join(' × ');
  return `${i ? (x.sign < 0 ? '− ' : '+ ') : ''}${x.k && x.k !== 1 ? `${x.k} × ` : ''}${parts}`;
}).join(' ');

// Words like "yards" mean whatever matches what they're divided by.
const PER = {
  car: { yards: 'ryds', tds: 'rtd', fd: 'rfd', expl: 'rexpl', succ: 'rsucc', epa: 'repa' },
  tgt: { yards: 'recyds', tds: 'rectd', fd: 'cfd', expl: 'cexpl', succ: 'csucc', epa: 'cepa' },
  att: { yards: 'pyds', tds: 'ptd', fd: 'pfd', expl: 'pexpl', succ: 'psucc', epa: 'pepa' },
  touches: { yards: 'scrimmage' }, opps: { yards: 'scrimmage' },
};
PER.rec = PER.tgt;
PER.cmp = PER.att;
export function specialize(spec) {
  const swap = PER[spec.den?.[0]?.id];
  return swap ? { ...spec, num: spec.num.map((t) => ({ ...t, id: swap[t.id] || t.id, mul: (t.mul || []).map((m) => swap[m] || m) })) } : spec;
}

// bag → { v, n, d, working }. teamBag is needed for "share of the team".
export function valueOf(spec, bag, ctx, teamBag = null) {
  const top = total(spec.num, bag, ctx);
  if (spec.share) {
    const all = total(spec.num, teamBag || {}, { team: true, side: ctx.side });
    return { v: all ? (100 * top) / all : NaN, n: top, d: all, working: `${whole(top)} of the team’s ${whole(all)}` };
  }
  const den = termsOf(spec, ctx);
  if (!den) {
    if (spec.pace) {
      const g = bag.games || 0;
      return { v: g ? (top / g) * spec.pace : NaN, n: top, d: g, working: `${words(spec.num, bag, ctx)} ÷ ${g} games × ${spec.pace}` };
    }
    return { v: top, n: top, d: 1, working: words(spec.num, bag, ctx) };
  }
  const bottom = total(den, bag, ctx);
  let v = bottom ? top / bottom : NaN;
  if (spec.pct) v *= 100;
  if (spec.perN) v *= spec.perN;
  if (spec.pace) v *= spec.pace;
  let working = `${words(spec.num, bag, ctx)} ÷ ${words(den, bag, ctx)}${spec.perN ? ` × ${spec.perN}` : ''}`;
  if (spec.then) {
    v *= spec.then.ids.reduce((p, id) => p * amount(id, bag, ctx), spec.then.k);
    working = `(${working}) × ${[spec.then.k !== 1 ? spec.then.k : null, ...spec.then.ids.map((id) => word(id, bag, ctx))].filter(Boolean).join(' × ')}`;
  }
  return { v, n: top, d: bottom, working };
}

export function show(v, spec) {
  if (!Number.isFinite(v)) return '—';
  if (spec.pct) return `${fmt(v)}%`;
  const n = spec.pace ? Math.round(v).toLocaleString('en-US') : !spec.den || Number.isInteger(v) ? whole(v)
    : Math.abs(v) < 1 && v !== 0 ? v.toFixed(3) : Math.abs(v) < 10 ? v.toFixed(2) : fmt(v);
  return money(spec) ? `$${n}M` : n;
}

export const denLabel = (spec) => (spec.rate ? 'chances' : spec.den?.map((t) => (t.id === 'seasons' ? 'seasons' : byId[t.id].label)).join(' plus ') || 'games');
