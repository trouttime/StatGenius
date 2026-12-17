// Follow-ups: "what about to the right?", "and in the second half?", "how about Montgomery?"
import { inferRole } from './parser.js';

const CLEARS = {
  runLocation: ['runGap'], down: ['toGoMin', 'toGoMax'], quarter: ['half'], half: ['quarter'],
  tempMax: ['tempMin'], tempMin: ['tempMax'], passLocation: [], redZone: ['goalLine'], goalLine: ['redZone'],
};

export const isFollowUpText = (text) => /^\W*(ok |okay )?(and|what about|how about|what if|now|same|compare that|compare it|also)\b/i.test(text);

export function isFollowUp(q, last) {
  if (!last || q.intent === 'leader' && q.subject) return false;
  if (q.followUp) return true;
  const narrows = Object.keys(q.filters).length || q.scope || q.dir || q.gap || q.compare;
  return !q.subject && !!narrows && q.intent === 'stat';
}

export function merge(q, last) {
  const next = structuredClone(last);
  next.followUp = true;
  next.confidence = q.confidence;
  next.alternatives = q.subject ? q.alternatives : last.alternatives;
  if (q.intent === 'team') return { ...q, subject: q.subject || last.subject };
  if (last.intent === 'team') {
    // "What about the Packers?", "and on defense?", "and last season?" change one thing about a team question.
    const side = q.words.defense ? 'defense' : /\boffense\b/.test(q.said) ? 'offense' : last.team.side;
    return { ...last, followUp: true, said: last.said, subject: q.subject || last.subject, team: { ...last.team, side },
      filters: { ...last.filters, ...q.filters }, scope: q.scope || last.scope };
  }
  if (q.intent === 'custom') return { ...q, subject: q.subject || (q.followUp || q.mode === 'value' ? last.subject : null), role: q.role || last.role };
  if (q.intent === 'bio' || q.intent === 'fact') return { ...q };
  if (last.intent === 'custom') {
    // "What about Montgomery?" or "and in the red zone?" asks for the same made-up stat.
    const passing = last.role === 'passer' || last.role === 'receiver';
    const filters = { ...last.filters, ...q.filters, ...(q.dir ? { [passing ? 'passLocation' : 'runLocation']: q.dir } : {}) };
    const subject = q.subject || last.subject;
    return { ...last, followUp: true, subject, role: q.subject ? inferRole({ ...q, subject: q.subject }) : last.role,
      alternatives: q.subject ? q.alternatives : last.alternatives, compare: q.compare?.by === 'subject' ? q.compare : q.subject ? null : last.compare,
      filters, scope: q.scope || last.scope, saidScope: !!q.scope || last.saidScope };
  }
  if (last.intent === 'fact') {
    // "What about the Packers?" or "and last season?" asks the same thing again with one change.
    return { ...last, followUp: true, subject: q.subject || last.subject, alternatives: q.subject ? q.alternatives : last.alternatives,
      filters: { ...last.filters, ...q.filters }, scope: q.scope || last.scope };
  }
  if (last.intent === 'bio' && q.subject && !q.hasStatWords) return { ...last, subject: q.subject, alternatives: q.alternatives };
  if (last.intent === 'bio') next.intent = 'stat';

  // Naming one new player ends a head-to-head, and a metric from another position goes with it.
  if (q.subject && !q.compare && next.compare?.by === 'subject') next.compare = null;
  const before = next.role;
  if (q.subject) {
    const samePos = next.subject?.pos === q.subject.pos;
    next.subject = q.subject;
    if (!samePos || q.words.role) next.role = inferRole({ ...q, words: { ...next.words, ...q.words, role: q.words.role } });
  } else if (q.words.role) next.role = inferRole({ ...next, words: q.words });
  if (next.role !== before && !q.metric) next.metric = null;
  next.words = { role: q.words.role || last.words?.role || null, defense: q.words.defense || last.words?.defense };

  // A new direction replaces the old one on either run or pass plays.
  if (q.dir || q.gap) { delete next.filters.runLocation; delete next.filters.runGap; delete next.filters.passLocation; }
  next.dir = q.dir; next.gap = q.gap;
  for (const [k, v] of Object.entries(q.filters)) {
    for (const other of CLEARS[k] || []) delete next.filters[other];
    next.filters[k] = v;
  }
  if (q.scope) next.scope = q.scope;
  if (q.metric) next.metric = q.metric;
  if (q.compare) next.compare = q.compare;
  else if (next.compare?.by === 'split') next.compare = null;
  return next;
}
