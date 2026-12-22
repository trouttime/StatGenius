// Remote rewriter: a large language model behind a free Cloudflare Worker (worker/ask.js).
// Same contract as the on-device model in llm.js: it only rewords a question into plain wording the rule
// parser reads, and it never produces numbers. Everything it returns goes through the same checks, plus
// `explained`, which refuses a reading that names someone the question never pointed to.
import { CONFIG } from '../config.js';
import { checkRewrite } from './llm.js';
import { examples, idioms } from './retrieve.js';
import { TOOLS } from './analyst/tools.js';
import { tierFor, shortTools } from './tier.js';

const TIMEOUT_MS = 7000;
let downUntil = 0;

export const resetBreaker = () => { downUntil = 0; }; // for tests and for a manual retry
export const status = { state: 'off', note: '' };
export const ready = () => !!CONFIG.ASK_URL && Date.now() > downUntil && (typeof navigator === 'undefined' || navigator.onLine !== false);

// ctx: { followed, history: ['earlier question', ...], fetch? } — fetch is injectable for tests.
// Returns { queries: [plain question, ...], ask: { question, options: [plain question] } | null, none } or null when unreachable.
// Every line the model wrote goes through checkRewrite, so a made-up name or odd output is dropped.
export async function plan(question, knows, ctx = {}) {
  if (!ready()) return null;
  const doFetch = ctx.fetch || fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const tier = ctx.tier || tierFor(question, { names: ctx.names || 0 });
    const big = tier === 'big';
    const shots = ctx.shots || (await examples()).similar(question, big ? 18 : 8);
    const pairs = ctx.pairs || (await idioms()).similar(question, big ? 8 : 4);
    const res = await doFetch(CONFIG.ASK_URL, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, tier, examples: shots, idioms: pairs, tools: big ? TOOLS : shortTools(question, TOOLS), history: (ctx.history || []).slice(-3), team: ctx.followed || null }),
    });
    if (!res.ok) throw new Error(`ask ${res.status}`);
    const j = await res.json();
    status.state = 'ready';
    // Older Workers only send { text }.
    const raw = Array.isArray(j.queries) || j.ask || j.none ? j : { queries: j.text ? [j.text] : [], none: !j.text || /^none$/i.test(j.text) };
    const good = (t) => checkRewrite(question, t, knows);
    const queries = (raw.queries || []).slice(0, 3).map(good).filter(Boolean);
    const options = (raw.ask?.options || []).map(good).filter(Boolean);
    // Only tools the app has, with plain settings: a team code, a number, or a name the app knows.
    const tools = (raw.tools || []).slice(0, 2).filter((x) => x && TOOLS[x.name]).map((x) => ({ name: x.name, args: Object.fromEntries(Object.entries(x.args || {}).filter(([, v]) => typeof v === 'number' || (typeof v === 'string' && v.length <= 220 && (v.match(/\b[A-Z][a-z]+/g) || []).every((w) => knows(w))))) }));
    return {
      tools,
      queries,
      ask: options.length >= 2 ? { question: String(raw.ask.question || 'Which did you mean?').slice(0, 120), options: options.slice(0, 4) } : null,
      none: !!raw.none && !queries.length && !tools.length,
    };
  } catch {
    downUntil = Date.now() + 60_000; // fall back to the rules for a minute rather than wait on every question
    status.state = 'down';
    return null;
  } finally { clearTimeout(timer); }
}

// One plain rewrite, or null (kept for callers and tests that only want the single line).
export async function rewrite(question, knows, ctx = {}) {
  const p = await plan(question, knows, ctx);
  return p?.queries[0] || null;
}

// Plain-sentence version of an answer. The model only gets the computed facts; the sentence is thrown away
// unless every number in it appears in those facts, so it cannot invent a statistic.
const nums = (t) => (String(t).replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map((n) => String(Number(n)));
export function numbersOk(sentence, facts) {
  const allowed = new Set(nums(facts.join(' ')));
  return nums(sentence).every((n) => allowed.has(n));
}
export async function narrate(question, facts, ctx = {}) {
  if (!ready() || !facts?.length) return null;
  const doFetch = ctx.fetch || fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await doFetch(CONFIG.ASK_URL, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'narrate', question, facts }) });
    if (!res.ok) throw new Error(`ask ${res.status}`);
    const text = String((await res.json()).text || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 400 || /[<>{}[\]]/.test(text) || !numbersOk(text, facts)) return null;
    // Every capitalised word that isn't the start of a sentence must already be in the facts or the question.
    const known = new Set((facts.join(' ') + ' ' + question).toLowerCase().match(/[a-z0-9'’.-]+/g) || []);
    const names = (text.replace(/(^|[.!?]\s+)[A-Z]/g, '$1x').match(/\b[A-Z][a-z'’.-]+/g) || []);
    if (names.some((w) => !known.has(w.toLowerCase()))) return null;
    return text;
  } catch { return null; } finally { clearTimeout(timer); }
}

// A rewrite is only believed if everyone it names was in the question, or is on the followed team.
// found: what entities.find saw in the ORIGINAL question ({ players: [{player}], teams: [{code}] }).
export function explained(query, found, followed, said = '') {
  // The parser fell back to the followed team although the rewrite names someone: that someone isn't in the data.
  if (query.guessedSubject && (said.match(/\b[A-Z][a-z]+/g) || []).some((w) => !/^(How|What|Who|Whos|Did|Does|Do|Is|Are|Was|Were|Why|When|Which|Has|Have)$/.test(w))) return false;
  const players = new Set((found?.players || []).map((p) => p.player.id));
  const teams = new Set([...(found?.teams || []).map((t) => t.code), followed]);
  const s = query.subject;
  if (s?.kind === 'player' && !players.has(s.id) && s.team !== followed) return false;
  if (s?.kind === 'team' && !teams.has(s.id)) return false;
  const opp = [query.filters?.opponent].flat().filter(Boolean);
  if (opp.some((c) => !teams.has(c))) return false;
  const other = query.compare?.subject || query.other;
  if (other?.kind === 'player' && !players.has(other.id) && other.team !== followed) return false;
  return true;
}

// How much of the question the rules actually pinned down. Their own "confidence" can't be trusted:
// slang like "balling out for us lately" reads as a confident, empty team lookup.
export function specificity(q) {
  return (q.metric ? 1 : 0) + (q.stat ? 1 : 0) + (q.topic && q.topic !== 'none' ? 1 : 0) + Object.keys(q.filters || {}).length
    + (q.compare ? 1 : 0) + (q.subject?.kind === 'player' ? 1 : 0) + (q.words?.role ? 1 : 0) + (q.leaderStat ? 1 : 0) + (q.smart || q.brain || q.team ? 1 : 0);
}
