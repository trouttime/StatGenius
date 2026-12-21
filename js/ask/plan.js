// The "smart reading" step of Ask. When the rules read a question weakly, the remote model proposes a plan:
// one plain rewrite, several (a compound question), tappable options (an ambiguous one), or "not football".
// Every proposal is parsed and run by the app's own engine, so every number still comes from the data.
import { normalize } from './entities.js';

const EVALUATIVE = /\b(how (good|bad|great|well|poorly)|any good|legit|balling|going off|cooking|clutch|how('| i)?s .{2,30} (doing|been|looking|playing)|(is|are|was|were) .{2,30} (good|bad|elite|trash|solid))\b/;
const COMPOUND = /\b(and|also|plus|as well as)\b|&/;

export const isEvaluative = (q) => EVALUATIVE.test(String(q).toLowerCase());

// Should the remote model look at this question at all?
export function isWeak(question, query, { stumped, specificity }) {
  const words = String(question).trim().split(/\s+/).length;
  return stumped(query) || (words > 2 && specificity(query) === 0) || words >= 7
    || (words > 2 && query.confidence < 0.8) || (words > 2 && !!query.guessedSubject)
    || isEvaluative(question) || (words >= 6 && COMPOUND.test(question))
    || (words > 3 && query.subject?.kind === 'team' && !query.metric && specificity(query) <= 1);
}

export const DECLINE = { headline: 'I only know football stats, so I can’t help with that one.', notes: ['If it was a football question, try a player or team plus a stat, like “Gibbs rushing yards last game”.'], plays: [], empty: true };

// Returns { query, readAs, also, clarify, decline } — query is unchanged when the model had nothing better.
export async function smartRead(question, query, d) {
  const { parse, run, entities, env, remote, knows, recent, stumped } = d;
  const plan = await remote.plan(question, knows, { followed: env.followed(), history: recent });
  const out = { query, readAs: null, also: [], clarify: null, decline: false };
  if (!plan) return out;
  const seen = (season) => entities?.find(normalize(question), { entities, followed: env.followed(), season });
  const sound = (r) => !stumped(r) && remote.explained(r, seen(r.scope?.season), env.followed(), r.said || '');
  const read = async (said) => { const r = await parse(said); r.said = said; return sound(r) ? r : null; };

  if (plan.none) {
    if (stumped(query) || query.guessedSubject || remote.specificity(query) <= 2) out.decline = true;
    return out;
  }
  if (!plan.queries.length && plan.ask) {
    const opts = [];
    for (const said of plan.ask.options) {
      const r = await read(said);
      const a = r && await run(r).catch(() => null);
      if (a && !a.empty) opts.push({ label: said.charAt(0).toUpperCase() + said.slice(1), detail: a.headline, query: r, said });
    }
    if (opts.length >= 2) { out.query = opts[0].query; out.readAs = opts[0].said; out.clarify = { question: plan.ask.question, options: opts.map(({ label, detail, query: q }) => ({ label, detail, query: q })) }; }
    else if (opts.length === 1) { out.query = opts[0].query; out.readAs = opts[0].said; }
    return out;
  }
  const first = plan.queries[0] && await read(plan.queries[0]);
  if (!first) return out;
  const compound = plan.queries.length > 1;
  // A single rewrite must say more than the rules did; a compound one only has to be sound, since the rules answered half of it.
  if (compound || stumped(query) || remote.specificity(first) > remote.specificity(query)) { out.query = first; out.readAs = plan.queries[0]; } else return out;
  for (const said of plan.queries.slice(1)) {
    const r = await read(said);
    const a = r && await run(r).catch(() => null);
    if (a && !a.empty) out.also.push({ said, headline: a.headline, line: a.line || '' });
  }
  return out;
}

// What the narrator may use: only text the app already computed.
export function factsOf(answer) {
  const rows = (answer.table?.rows || []).slice(0, 8).map((r) => (Array.isArray(r) ? r.join(' ') : String(r)));
  const also = (answer.also || []).flatMap((x) => [x.headline, x.line]);
  return [answer.headline, answer.line, answer.context, ...also, ...(answer.notes || []).filter((n) => !/^Read as/.test(n)), ...rows].filter(Boolean).map(String);
}
