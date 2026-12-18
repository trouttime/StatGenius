// The reasoning layer: answers "why", "what makes him good", "what changed", "why did they lose" and "find me something wild"
// by searching the play-by-play, not by looking a number up. Three methods, all computed here from real plays:
//  - key drivers (contribution analysis): which slices of play explain the gap between two sets of plays, split into
//    "doing it more/less often" (mix) and "doing it better/worse" (rate);
//  - key influencers: which situations make an outcome more or less likely, as a multiplier, including two-factor combinations;
//  - insight search: the most unusual splits a player or team has, scored by size of the gap and how many plays back it up.
import { linkPrevious } from '../engine/query.js';
import { teamName } from './describe.js';

// ---- what a play is worth ----
export const snap = (p) => ['run', 'pass', 'sack', 'scramble'].includes(p.playType);
export const isRun = (p) => p.playType === 'run';
export const gained = (p) => (p.playType === 'pass' && !p.complete ? 0 : p.yards || 0);
export const success = (p) => (p.success != null ? p.success : p.touchdown || p.firstDown || (p.down && p.toGo ? gained(p) >= p.toGo * (p.down === 1 ? 0.4 : p.down === 2 ? 0.6 : 1) : gained(p) >= 4));
export const explosive = (p) => (isRun(p) || p.playType === 'scramble' ? gained(p) >= 10 : gained(p) >= 20);
export const METRICS = {
  ypp: { label: 'yards per play', of: gained, fmt: (x) => x.toFixed(1), unit: ' yards' },
  ypc: { label: 'yards per carry', of: gained, fmt: (x) => x.toFixed(1), unit: ' yards', only: isRun },
  success: { label: 'success rate', of: (p) => (success(p) ? 1 : 0), fmt: (x) => `${Math.round(x * 100)}%`, unit: '' },
  explosive: { label: 'big-play rate', of: (p) => (explosive(p) ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, unit: '' },
  firstDown: { label: 'first-down rate', of: (p) => (p.firstDown || p.touchdown ? 1 : 0), fmt: (x) => `${Math.round(x * 100)}%`, unit: '' },
  td: { label: 'touchdown rate', of: (p) => (p.touchdown ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, unit: '' },
  int: { label: 'interception rate', of: (p) => (p.interception ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, unit: '', only: (p) => p.playType === 'pass' },
  sack: { label: 'sack rate', of: (p) => (p.playType === 'sack' ? 1 : 0), fmt: (x) => `${(x * 100).toFixed(1)}%`, unit: '', only: (p) => ['pass', 'sack'].includes(p.playType) },
  epa: { label: 'EPA per play', of: (p) => p.epa ?? 0, fmt: (x) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`, unit: '', need: (p) => p.epa != null },
};

// ---- the ways a play can be sliced ----
export const zone = (y) => (y == null ? null : y <= 20 ? 'red' : y <= 50 ? 'opp' : y <= 80 ? 'own' : 'backed');
export const dist = (p) => (p.toGo == null ? null : p.toGo <= 3 ? 'short' : p.toGo <= 6 ? 'medium' : 'long');
export const prev = (p) => {
  const q = p.prev;
  if (!q) return null;
  if (q.playType === 'sack') return 'sack';
  if (q.playType === 'pass') return q.complete ? 'completion' : 'incompletion';
  if (isRun(q)) return explosive(q) ? 'bigRun' : gained(q) <= 0 ? 'stuffedRun' : 'run';
  return null;
};
export const ORD = ['', '1st', '2nd', '3rd', '4th', 'OT'];
export const DIMS = [
  { key: 'down', of: (p) => p.down || null, say: (v) => `on ${ORD[v]} down` },
  { key: 'dist', of: dist, say: (v) => ({ short: 'with 3 or fewer to go', medium: 'with 4-6 to go', long: 'with 7+ to go' }[v]) },
  { key: 'zone', of: (p) => zone(p.yardline100), say: (v) => ({ red: 'in the red zone', opp: 'in opponent territory outside the red zone', own: 'on their own side of the 50', backed: 'backed up inside their own 20' }[v]) },
  { key: 'quarter', of: (p) => (p.quarter > 4 ? 5 : p.quarter), say: (v) => (v === 5 ? 'in overtime' : `in the ${ORD[v]} quarter`) },
  { key: 'score', of: (p) => (p.scoreDiff == null ? null : p.scoreDiff > 8 ? 'up2' : p.scoreDiff > 0 ? 'up1' : p.scoreDiff === 0 ? 'tied' : p.scoreDiff >= -8 ? 'down1' : 'down2'), say: (v) => ({ up2: 'leading by more than a score', up1: 'leading by one score', tied: 'tied', down1: 'trailing by one score', down2: 'trailing by more than a score' }[v]) },
  { key: 'formation', of: (p) => (p.shotgun == null ? null : p.shotgun ? 'shotgun' : 'under'), say: (v) => (v === 'shotgun' ? 'from shotgun' : 'from under center') },
  { key: 'tempo', of: (p) => (p.noHuddle ? 'nohuddle' : null), say: () => 'in no-huddle' },
  { key: 'runDir', of: (p) => (isRun(p) ? p.runLocation : null), say: (v) => `running ${v}` },
  { key: 'gap', of: (p) => (isRun(p) && p.runGap ? `${p.runLocation}-${p.runGap}` : null), say: (v) => { const [s, g] = v.split('-'); return `off ${s} ${g}`; } },
  { key: 'passLen', of: (p) => (p.playType === 'pass' ? p.passLength : null), say: (v) => (v === 'deep' ? 'on deep throws' : 'on short throws') },
  { key: 'passDir', of: (p) => (p.playType === 'pass' ? p.passLocation : null), say: (v) => `throwing ${v}` },
  { key: 'type', of: (p) => (isRun(p) ? 'run' : ['pass', 'sack', 'scramble'].includes(p.playType) ? 'dropback' : null), say: (v) => (v === 'run' ? 'on runs' : 'on dropbacks') },
  { key: 'prev', of: prev, say: (v) => ({ completion: 'right after a completion', incompletion: 'right after an incompletion', sack: 'right after a sack', bigRun: 'right after a 10+ yard run', stuffedRun: 'right after a run that went nowhere', run: 'right after a short run' }[v]) },
  { key: 'site', of: (p) => (p.isHome == null ? null : p.isHome ? 'home' : 'road'), say: (v) => (v === 'home' ? 'at home' : 'on the road') },
  { key: 'roof', of: (p) => (p.roof ? (p.roof === 'outdoors' || p.roof === 'open' ? 'outdoor' : 'indoor') : null), say: (v) => (v === 'indoor' ? 'indoors' : 'outdoors') },
  { key: 'cold', of: (p) => (p.tempF == null ? null : p.tempF <= 40 ? 'cold' : null), say: () => 'in 40° or colder' },
  { key: 'opp', of: (p) => p.defense, say: (v) => `against ${teamName(v)}`, wide: true },
];

export const mean = (list, f) => (list.length ? list.reduce((a, p) => a + f(p), 0) / list.length : null);
export const group = (list, of) => { const m = new Map(); for (const p of list) { const v = of(p); if (v == null) continue; (m.get(v) || m.set(v, []).get(v)).push(p); } return m; };

// ---- 1. key drivers: what explains the gap between `test` and `control` ----
export function drivers(test, control, metric, { minN = 6 } = {}) {
  const M = METRICS[metric];
  const pick = (l) => l.filter((p) => snap(p) && (!M.only || M.only(p)) && (!M.need || M.need(p)));
  const T = pick(test); const C = pick(control);
  const total = mean(T, M.of) - mean(C, M.of);
  const out = [];
  for (const d of DIMS) {
    if (d.wide) continue;
    const gt = group(T, d.of); const gc = group(C, d.of);
    const covT = [...gt.values()].reduce((a, l) => a + l.length, 0) / (T.length || 1);
    if (covT < 0.6) continue; // a slice that doesn't cover most plays can't explain the whole
    for (const v of new Set([...gt.keys(), ...gc.keys()])) {
      const a = gt.get(v) || []; const b = gc.get(v) || [];
      if (a.length < minN || b.length < minN) continue;
      const wT = a.length / T.length; const wC = b.length / C.length;
      const mT = mean(a, M.of); const mC = mean(b, M.of);
      const mix = (wT - wC) * (mC - mean(C, M.of));
      const rate = wT * (mT - mC);
      out.push({ dim: d, v, nT: a.length, nC: b.length, wT, wC, mT, mC, mix, rate, contrib: mix + rate });
    }
  }
  out.sort((x, y) => Math.abs(y.contrib) - Math.abs(x.contrib));
  return { total, nT: T.length, nC: C.length, mT: mean(T, M.of), mC: mean(C, M.of), list: out.filter((x) => Math.sign(x.contrib) === Math.sign(total) || Math.abs(x.contrib) > Math.abs(total) * 0.3) };
}

// ---- 2. key influencers: what makes the outcome more or less likely ----
// Splits that are true by construction, not findings: no 20-yard gains inside the 20, more first downs with 1 to go...
const STRUCTURAL = { explosive: ['zone', 'passLen', 'dist'], td: ['zone', 'dist', 'down'], firstDown: ['dist', 'down', 'zone'], success: [], ypp: ['zone'], ypc: ['zone'], epa: [], int: ['type'], sack: ['type', 'passLen', 'passDir'] };
export function influencers(plays, metric, { minN = 12, pairs = true } = {}) {
  const M = METRICS[metric];
  const base = plays.filter((p) => snap(p) && (!M.only || M.only(p)) && (!M.need || M.need(p)));
  const avg = mean(base, M.of);
  const found = [];
  const consider = (label, list, parts) => {
    if (list.length < minN || list.length > base.length * 0.85) return;
    const inside = mean(list, M.of);
    const rest = base.length - list.length ? (avg * base.length - inside * list.length) / (base.length - list.length) : avg;
    // Shrink toward the average so 12 lucky plays can't beat 200 solid ones.
    const k = 25;
    const shrunk = (inside * list.length + avg * k) / (list.length + k);
    const additive = metric === 'ypp' || metric === 'ypc' || metric === 'epa';
    const lift = additive ? inside - rest : (rest ? inside / rest : null);
    if (lift == null || !Number.isFinite(lift)) return;
    const size = additive ? Math.abs(shrunk - rest) / (Math.abs(avg) + 1) : Math.abs(shrunk - rest) / Math.sqrt(Math.max(avg * (1 - avg), 0.01));
    found.push({ label, parts, n: list.length, value: inside, rest, lift, score: size * Math.sqrt(list.length) });
  };
  const singles = [];
  for (const d of DIMS) {
    if ((STRUCTURAL[metric] || []).includes(d.key)) continue;
    for (const [v, list] of group(base, d.of)) { const label = d.say(v); if (!label) continue; singles.push({ d, v, list, label }); consider(label, list, [label]); }
  }
  if (pairs) {
    const strong = singles.filter((s) => s.list.length >= minN * 2 && !s.d.wide);
    for (let i = 0; i < strong.length; i++) {
      for (let j = i + 1; j < strong.length; j++) {
        if (strong[i].d === strong[j].d) continue;
        const ids = new Set(strong[j].list);
        const both = strong[i].list.filter((p) => ids.has(p));
        consider(`${strong[i].label}, ${strong[j].label}`, both, [strong[i].label, strong[j].label]);
      }
    }
  }
  // A combination is only interesting if it says more than either half alone.
  const byLabel = new Map(found.map((f) => [f.label, f]));
  const keep = found.filter((f) => f.parts.length === 1 || f.parts.every((part) => !byLabel.get(part) || Math.abs(f.score) > Math.abs(byLabel.get(part).score) * 1.25));
  keep.sort((a, b) => b.score - a.score);
  return { avg, n: base.length, list: keep };
}

// ---- loading the plays a question is about, with the snap before each one ----
export async function loadPlays({ store, meta }, subject, seasons, side = 'offense') {
  const pairs = new Set();
  if (subject.kind === 'team') for (const s of seasons) pairs.add(`${subject.id}_${s}`);
  else {
    const own = await store.shard(`players/${subject.id}`).catch(() => []);
    for (const p of own) if (seasons.includes(p.season)) pairs.add(`${p.offense}_${p.season}`);
  }
  const all = (await Promise.all([...pairs].map((k) => store.shard(`teams/${k}`).catch(() => [])))).flat().filter((p) => p.seasonType !== 'POST');
  linkPrevious(all);
  if (subject.kind === 'team') return all.filter((p) => (side === 'defense' ? p.defense === subject.id : p.offense === subject.id));
  const pos = String(subject.pos || '');
  const id = subject.id;
  if (pos === 'QB') return all.filter((p) => p.passer?.id === id || (p.rusher?.id === id && p.playType === 'scramble'));
  if (/WR|TE/.test(pos)) return all.filter((p) => p.receiver?.id === id);
  if (/RB|FB/.test(pos)) return all.filter((p) => p.rusher?.id === id);
  return all.filter((p) => [p.passer?.id, p.rusher?.id, p.receiver?.id].includes(id));
}

// ---- reading the question ----
export function detectBrain(t, { two = false } = {}) {
  // Broad "why … better / worse / struggle" — the parser turns it into a condition-vs-the-rest comparison when a condition is named.
  const whyComp = /^(why|how come)\b.{0,70}\b(better|worse|struggle\w*|so good|so bad|good|bad|great|poorly|well|dominat\w*|effective|efficient|explosive)\b|^what makes\b.{0,50}\b(better|worse|so good|so bad|great|dangerous|effective)\b/.test(t);
  if (two && /\bwhy (is|are|does|do|has|have)\b.{0,40}\b(better|worse|more|less|faster|slower)\b.{0,30}\bthan\b/.test(t)) return { kind: 'versus' };
  if (/\b(clutch|ice in (his|their) veins|in crunch time|when it matters( most)?|in big moments)\b/.test(t)) return { kind: 'clutch' };
  if (/\bwith( and| or)? without\b|\bhow much (better|worse)\b.{0,30}\bwith(out)?\b|\bwhen \w+ (doesn t|does not|didn t) play\b|\bwithout (him|\w+)\b.{0,20}\b(better|worse|how)\b|\b(better|worse) (with|without)\b/.test(t)) return { kind: 'withWithout' };
  if (/\b(predictable|predictability|tendenc\w*|tip(ping)? (off|their hand)|give away the play|run heavy|pass heavy|more (likely to )?(run|pass)|run rate|pass rate)\b/.test(t)) return { kind: 'tendencies' };
  if (/\b(something|anything|stuff) (interesting|cool|crazy|weird|wild|surprising|niche|unusual|nerdy|random)\b|\b(interesting|crazy|cool|weird|niche|hidden|wild|fun|surprising|nerdy|obscure|random|deep) (stats?|facts?|splits?|trends?|insights?|numbers?|tidbits?)\b|\bsurprise me\b|\bblow my mind\b|\bfind (me )?(a |some )?(cool |crazy |weird )?(stats?|trends?|splits?|patterns?)\b/.test(t)) return { kind: 'insights' };
  if (/\bwhy did (the )?[a-z .'-]{2,30} (lose|lost|win|won|beat|fall|get (blown out|beat|crushed))\b|\bhow did (the )?[a-z .'-]{2,30} (lose|win)\b|\bwhat went (wrong|right)\b|\bwhy (they|we) (lost|won)\b/.test(t)) return { kind: 'result' };
  if (/\b(is|are|has|have)\b.{1,40}\b(getting|gotten|been getting) (better|worse)\b|\b(improving|regressing|trending (up|down)|heating up|cooling off|on the rise|in a slump|slumping)\b/.test(t)) return { kind: 'change', lately: true };
  if (/\bwhy (is|are|has|have|s)\b.{0,50}\b((?<!(1st|2nd|3rd|4th|first|second|third|fourth) )down|up|worse|better|dropped|declined|improved|fallen|fell|lower|higher|regressed|slumping|slipping|off)\b|\bwhat changed\b|\bwhy the (drop|dip|decline|jump|improvement)\b/.test(t)) {
    return { kind: 'change', lately: /\b(lately|recently|last (few|\d+) (games|weeks))\b/.test(t) };
  }
  if (/\b(home|road|away|indoors|outdoors|1st half|first half|2nd half|second half|shotgun|under center|leading|trailing|winning|losing) or (on )?(the )?(home|road|away|indoors|outdoors|1st half|first half|2nd half|second half|shotgun|under center|leading|trailing|winning|losing)\b/.test(t) || /\b(do|does|is|are)\b.{0,30}\b(better|worse|well|good|bad)\b.{0,15}\b(when (they are |he is |the [a-z]+ are )?(leading|winning|ahead|trailing|losing|behind)|at home|on the road|indoors|outdoors|in (the )?shotgun|under center|in the (1st|first|2nd|second) half)\b/.test(t)) return { kind: 'splitwhy' };
  if (/^why (is|are|does|do|has|have|s)\b/.test(t) && /\b(so many|so much|so few|so often|so good|so effective|so efficient|so explosive|so dangerous|good on|bad on|great on|struggle on|score so|throw so|fumble|interceptions?|picks|sacks?|big plays|red zone|3rd down|third down|4th down)\b/.test(t)) return { kind: 'influencers', trait: true };
  if (/\bwhat makes\b|\bwhen (is|are|does|do)\b.{0,30}\b(best|worst|most (successful|effective|dangerous|efficient)|struggle|at (his|their|its) (best|worst)|thrive|shine)\b|\bwhat (drives|leads to|causes|predicts)\b|\bkey(s)? to\b|\bsecret to\b|\bwhat situations?\b|\bwhere (is|are|does|do) .{0,20} (best|worst|thrive|struggle)\b|\bbest situations?\b|\bwhen should\b/.test(t)) return { kind: 'influencers' };
  if (whyComp) return { kind: 'why', broad: true };
  return null;
}
