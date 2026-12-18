// Reads a made-up stat out of plain words: "touchdowns plus first downs per touch", "share of team carries".
import { QUANTITIES, byId } from './catalog.js';
import { STOPWORDS } from '../lexicon.js';

const UNIT = '(carry|rush|touch|target|catch|reception|attempt|pass|snap|game|season|play|point|penalty|sack|tackle|completion|opportunity|dropback|million|dollar|touchdown|td|yard)';
const RATE_WORDS = '(fumble|touchdown|td|interception|int|sack|1st down|explosive|penalty)';
const RATE_ID = { fumble: 'fum', touchdown: 'tds', td: 'tds', interception: 'int', int: 'int', sack: 'sacks', '1st down': 'fd', explosive: 'expl', penalty: 'pen' };

// Rewrites the many ways of saying an operation into " per ", " + " and " - ".
function operators(t) {
  return ` ${t} `
    .replace(/\bmultiplied by\b/g, ' times ')
    .replace(/\btwice\b|\bdouble\b(?! digit)/g, ' 2 times ')
    .replace(/\btriple\b(?! (digit|option|double))/g, ' 3 times ')
    .replace(/ x (?=\S)/g, ' times ')
    .replace(/\b(divided by|for every|for each|over every)\b/g, ' per ')
    .replace(new RegExp(`\\b(a|each|every) (?=${UNIT}\\b)`, 'g'), 'per ')
    .replace(/\bratio of (.+?) to /, ' $1 per ')
    .replace(/\b(.+?) to (.+?) ratio\b/, ' $1 per $2 ')
    .replace(/\bdifference between (.+?) and /, ' $1 - ')
    .replace(/\b(plus|combined with|added to|\+)\b|\+/g, ' + ')
    .replace(/\b(minus|less|subtract)\b(?! than)/g, ' - ')
    .replace(/\s+/g, ' ');
}

// Non-overlapping quantity mentions, longest first, in reading order.
function mentions(t) {
  const hits = [];
  for (const quantity of QUANTITIES) {
    const re = new RegExp(quantity.re.source, 'g');
    let m;
    while ((m = re.exec(t))) hits.push({ id: quantity.id, start: m.index, end: m.index + m[0].length });
  }
  hits.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const taken = [];
  for (const h of hits) if (!taken.some((x) => h.start < x.end && x.start < h.end)) taken.push(h);
  return taken.sort((a, b) => a.start - b.start);
}

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
// What may sit between two quantities on the same side: "plus 6 times", "times", "times 2 and".
const JOIN = new RegExp(`^(?: *times ${NUM}\\b)? *(\\+|-|and|and his|and their|times)(?: ${NUM} times)?(?: the| his| their)? *$`);
const LEAD = new RegExp(`(?:^| )${NUM} times(?: the| his| their)? *$`);
const TRAIL = new RegExp(`^ *times ${NUM}\\b`);

// Terms of one side: each has a sign, a number it is multiplied by (k) and other quantities it is multiplied by (mul).
function terms(t, found) {
  const out = [];
  let end = 0;
  for (const hit of found) {
    if (!out.length) out.push({ ...hit, sign: 1, k: Number(t.slice(0, hit.start).match(LEAD)?.[1] || 1), mul: [] });
    else {
      const m = t.slice(end, hit.start).match(JOIN);
      if (!m) continue;
      const last = out.at(-1);
      if (m[1]) last.k *= Number(m[1]);
      if (m[2] === 'times') { last.mul.push(hit.id); last.k *= Number(m[3] || 1); }
      else out.push({ ...hit, sign: m[2] === '-' ? -1 : 1, k: Number(m[3] || 1), mul: [] });
    }
    end = hit.end;
  }
  const after = out.length && t.slice(end).match(TRAIL);
  if (after) out.at(-1).k *= Number(after[1]);
  return out;
}

export const isWeighted = (spec) => !!spec.then || spec.num.some((x) => x.k !== 1 || x.mul.length);

const strip = (t, used) => used.reduceRight((s, h) => `${s.slice(0, h.start)} ${s.slice(h.end)}`, t);
const clean = (s) => s.replace(/( per | \+ | - )/g, ' ').replace(new RegExp(`(?:${NUM} )?\\btimes\\b(?: ${NUM})?`, 'g'), ' ').replace(/\s+/g, ' ').trim();

const known = (w) => STOPWORDS.has(w) || /^(average|averages|averaging|avg|gain|gains|gaining|get|gets|getting|much|many|doing|produce|produces)$/.test(w);
// text: normalized question with names removed. Returns a spec, { error }, or null if this isn't a made-up stat.
export function parseExpression(text) {
  let t = operators(text);
  const spec = { num: [], den: null, pct: false, share: false, pace: false, by: null };
  // “Gibbs yards per carry minus Montgomery yards per carry”: the same stat on both sides of the minus, for two subjects.
  const twin = t.match(/^ (.+?) - (.+?)((?: (?:in |for |during )?\d{4})?) $/);
  if (twin && twin[1].trim() === twin[2].trim()) { t = ` ${twin[1]}${twin[3]} `; spec.diff = true; }

  // "rushing yards per attempt" counts carries, "passing yards per attempt" counts pass attempts.
  t = t.replace(/\b(rush(?:ing)?|run(?:ning)?) (yards?|touchdowns?|tds?) (per|a|each) (rush )?(attempt|rush)\b/g, '$1 $2 per carry');
  const by = t.match(/\b(by season|each season|season by season|year by year|by year|every season|by game|game by game|week by week|by week)\b/);
  if (by) { spec.by = /game|week/.test(by[1]) ? 'game' : 'season'; t = t.replace(by[0], ' '); }
  if (/\b(on pace|pace|projected|projection)\b/.test(t)) { spec.pace = true; t = t.replace(/\b(on pace (for)?|pace (for|of)?|projected|projection)\b/g, ' '); }

  // Share of the team's total.
  const share = t.match(/\b((percentage|percent|share) of (the |his |our |their )?(team|teams|offense|lions|squad|(?!rushing|receiving|passing|total|his|their|the|our)[a-z]+(?= (rushing |receiving |passing |total )?(yards|carries|targets|touches|touchdowns|receptions|catches|attempts)))( total)?|(team|teams) share of)\b/)
    || t.match(/(?<!as a )\bshare of (?=(the )?(carries|targets|touches|touchdowns|yards|receptions)\b)/)
    || t.match(/\b(carry|rushing|rush|touchdown|yardage|yards|touch|reception|catch|opportunity) share\b/);
  if (share) {
    spec.share = true; spec.pct = true;
    const word = share[0].endsWith(' share') && !/percent|team/.test(share[0]) ? share[0].replace(' share', '').replace(/^(rushing|rush)$/, 'carries').replace(/^yardage$/, 'yards').replace(/^carry$/, 'carries').replace(/^catch$/, 'catches') : '';
    t = t.replace(share[0], ` ${word} `);
  }

  // "percentage of his touches that are first downs" = first downs out of touches.
  const of = t.match(/\b(percentage|percent|how many|what part) of (.+?) (that )?(are|were|is|go for|went for|goes for|result in|results in|end in|ends in|turn into) /);
  if (of && !spec.share) {
    spec.pct = true;
    const rest = t.slice(of.index + of[0].length);
    t = `${rest} per ${of[2]} `;
  }

  const rate = t.match(new RegExp(`\\b${RATE_WORDS} (rate|percentage|frequency)\\b`));
  if (rate && !spec.share) {
    spec.pct = true;
    spec.rate = RATE_ID[rate[1]];
    spec.name = `${rate[1]} rate`;
    t = t.replace(rate[0], ' ');
  }
  if (!spec.share && /\b(percentage|percent)\b/.test(t) && / per /.test(t)) spec.pct = true;

  // "interceptions per 100 attempts": the ratio scaled to a round number of chances.
  const perN = t.match(/ per (10|20|25|50|100|500|1000) (?=[a-z])/);
  if (perN) { spec.perN = Number(perN[1]); t = t.replace(perN[0], ' per '); }
  t = ` ${t.replace(/\s+/g, ' ').trim()} `;
  const found = mentions(t);
  const cut = t.indexOf(' per ');
  if (spec.rate) {
    spec.num = [{ id: spec.rate, sign: 1 }];
    spec.den = [{ id: 'opportunity', sign: 1 }];
    return { ...spec, rest: clean(strip(t, found)) };
  }
  if (cut >= 0) {
    const left = found.filter((h) => h.end <= cut + 1);
    const right = found.filter((h) => h.start >= cut);
    // The top of the ratio is the run of joined terms nearest to "per".
    let from = left.length - 1;
    while (from > 0 && JOIN.test(t.slice(left[from - 1].end, left[from].start))) from -= 1;
    const num = left.length ? terms(t, left.slice(Math.max(from, 0))) : [];
    // "times" after the bottom multiplies the whole ratio, not the bottom.
    let stop = 1;
    while (stop < right.length && /^ *(\+|-|and) *$/.test(t.slice(right[stop - 1].end, right[stop].start))) stop += 1;
    const lead = right.length && /^ per (his |their |the )?$/.test(t.slice(cut, right[0].start));
    const den = lead ? terms(t.slice(0, right[stop - 1].end), right.slice(0, stop)) : [];
    const tail = den.length ? t.slice(right[stop - 1].end) : '';
    const scale = tail.match(TRAIL);
    const byStat = !scale && /^ *times /.test(tail) && right[stop] ? right[stop] : null;
    const then = scale ? { k: Number(scale[1]), ids: [] } : byStat ? { k: 1, ids: [byStat.id] } : null;
    if (byStat) den.push(byStat);
    const after = t.slice(cut + 5).trim().split(' ')[0];
    if (/^season/.test(after)) return num.length ? { ...spec, num, den: [{ id: 'seasons', sign: 1 }], rest: clean(strip(t, num).replace(/ per seasons?/, ' ')) } : null;
    if (!num.length) {
      // "purple monkeys per touch": say so, rather than answering some other question.
      const word = t.slice(0, cut).trim().split(' ').at(-1);
      const unknown = !found.some((h) => h.end <= cut + 1) && den.length && !['games', 'plays'].includes(den[0].id)
        && word && !known(word);
      return unknown ? { error: `I don’t know “${word}” as a stat.` } : null;
    }
    if (!den.length) return { error: `I don’t know “${after}” as something to divide by.` };
    const rest = clean(strip(t, [...left.slice(Math.max(from, 0)), ...right.slice(0, stop + (byStat ? 1 : 0))]));
    if (byStat) den.pop();
    return { ...spec, num, den, then, rest };
  }

  const joined = terms(t, found);
  if (!joined.length) return null;
  if (spec.share) return { ...spec, num: joined, rest: clean(strip(t, joined)) };
  // Without a division it only counts as a new stat if it combines things, projects, breaks down, or is a built composite.
  const composite = ['scrimmage', 'allpurpose', 'alltd', 'opps', 'dropbacks', 'inc'].includes(joined[0].id);
  const combined = joined.length > 1 && /( \+ | - |\bcombined\b|\btotal\b)/.test(t);
  if (!combined && !composite && !spec.pace && !spec.by && !isWeighted({ num: joined })) return null;
  return { ...spec, num: joined, rest: clean(strip(t, found.filter((h) => joined.some((x) => x.start === h.start || x.mul.includes(h.id))))) };
}

const nameOf = (id) => (id === 'seasons' ? 'season' : byId[id]?.label || id);
const term = (x) => `${x.k && x.k !== 1 ? `${x.k} × ` : ''}${[x.id, ...(x.mul || [])].map(nameOf).join(' × ')}`;
const label = (list) => list.map((x, i) => `${i ? (x.sign < 0 ? '− ' : '+ ') : ''}${term(x)}`).join(' ');

export function specLabel(spec) {
  if (spec.then) return `${specLabel({ ...spec, then: null })}, times ${[spec.then.k !== 1 ? spec.then.k : null, ...spec.then.ids.map(nameOf)].filter(Boolean).join(' × ')}`;
  if (spec.name) return spec.name;
  if (spec.share) return `share of the team’s ${label(spec.num)}`;
  if (!spec.den) return label(spec.num);
  const per = spec.den.length === 1 && byId[spec.den[0].id] && !spec.perN ? byId[spec.den[0].id].one : label(spec.den);
  if (spec.num[0].id === 'salary') return `salary per ${per}`;
  if (spec.pct) return `${label(spec.num)} as a share of ${label(spec.den)}`;
  return `${label(spec.num)} per ${spec.perN || ''}${spec.perN ? ' ' : ''}${per}`;
}
