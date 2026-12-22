// The "smart reading" step of Ask. When the rules read a question weakly, the remote model proposes a plan:
// one plain rewrite, several (a compound question), tappable options (an ambiguous one), or "not football".
// Every proposal is parsed and run by the app's own engine, so every number still comes from the data.
import { normalize } from './entities.js';

const EVALUATIVE = /\b(how (good|bad|great|well|poorly)|any good|legit|balling|going off|cooking|clutch|how('| i)?s .{2,30} (doing|been|looking|playing)|(is|are|was|were) .{2,30} (good|bad|elite|trash|solid))\b/;
// Words that mean the question needs analysis rather than one stat.
const ANALYSIS = /\b(injur\w*|strengths?|weakness\w*|trending|slump\w*|getting (?:better|worse)|stands? out|tendenc\w+|what changed|why|stack up|most valuable|mvp|key players?|impact|matter|matters|worth|most hurt|banged up|ranking|rank all|replace\w*|without him|if he'?s out|depleted)\b/;
const COMPOUND = /\b(and|also|plus|as well as)\b|&/;

// Conditions that only make sense if the question hinted at them (the word "leading" in a rewrite is not a game situation).
const SUPPORT = { scoreState: /\b(win\w*|lead\w*|ahead|trail\w*|behind|down by|up by|up big|losing|comeback|score)\b/, redZone: /\b(red ?zone|goal ?line|inside the (20|10)|scoring position)\b/, primetime: /\b(prime ?time|monday|thursday|sunday night|snf|mnf|tnf)\b/ };

export const isEvaluative = (q) => EVALUATIVE.test(String(q).toLowerCase());

// Should the remote model look at this question at all?
export function isWeak(question, query, { stumped, specificity, names = 0 }) {
  const words = String(question).trim().split(/\s+/).length;
  return stumped(query) || (words > 2 && specificity(query) === 0) || words >= 7
    || (words > 2 && query.confidence < 0.8) || (words > 2 && !!query.guessedSubject)
    || ANALYSIS.test(String(question).toLowerCase()) || (names >= 2 && !query.compare) || isEvaluative(question) || (words >= 6 && COMPOUND.test(question))
    || (words > 3 && query.subject?.kind === 'team' && !query.metric && specificity(query) <= 1);
}

export const DECLINE = { headline: 'I only know football stats, so I can’t help with that one.', notes: ['If it was a football question, try a player or team plus a stat, like “Gibbs rushing yards last game”.'], plays: [], empty: true };

// Returns { query, readAs, also, clarify, decline } — query is unchanged when the model had nothing better.
export async function smartRead(question, query, d) {
  const { parse, run, entities, env, remote, knows, recent, stumped } = d;
  const plan = await remote.plan(question, knows, { followed: env.followed(), history: recent, names: (entities?.find(normalize(question), { entities, followed: env.followed() })?.players || []).length });
  const out = { query, readAs: null, also: [], clarify: null, decline: false, tools: [] };
  if (!plan) return out;
  const seen = (season) => entities?.find(normalize(question), { entities, followed: env.followed(), season });
  const sound = (r) => !stumped(r) && remote.explained(r, seen(r.scope?.season), env.followed(), r.said || '');
  // A rewrite is only trusted if it keeps every player the question named and invents no condition the question never hinted at.
  const keeps = (said, r) => {
    const q = normalize(question);
    const words = new Set(q.split(/[^a-z0-9']+/));
    const lost = (seen(r.scope?.season)?.players || []).some((p) => !p.typo && p.player.lname && words.has(p.player.lname.toLowerCase()) && !said.toLowerCase().includes(p.player.lname.toLowerCase()));
    const f = r.filters || {};
    const unsupported = Object.entries(SUPPORT).some(([k, re]) => f[k] != null && !re.test(q));
    // With nothing earlier to point back to, a rewrite must not bring in a player the question never named or hinted at ("he" is not Gibbs).
    const who = r.subject?.kind === 'player' ? String(r.subject.name || '').split(' ').slice(-1)[0].toLowerCase() : null;
    const named = (seen(r.scope?.season)?.players || []).some((p) => p.player.lname && p.player.lname.toLowerCase() === who);
    const invented = !!who && !words.has(who) && !named && !recent.length;
    return !lost && !unsupported && !invented;
  };
  const read = async (said) => { const r = await parse(said); r.said = said; return sound(r) && keeps(said, r) ? r : null; };

  if (plan.tools?.length) { out.tools = plan.tools; return out; }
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
