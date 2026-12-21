// Remote rewriter: a large language model behind a free Cloudflare Worker (worker/ask.js).
// Same contract as the on-device model in llm.js: it only rewords a question into plain wording the rule
// parser reads, and it never produces numbers. Everything it returns goes through the same checks, plus
// `explained`, which refuses a reading that names someone the question never pointed to.
import { CONFIG } from '../config.js';
import { checkRewrite } from './llm.js';
import { examples } from './retrieve.js';

const TIMEOUT_MS = 7000;
let downUntil = 0;

export const status = { state: 'off', note: '' };
export const ready = () => !!CONFIG.ASK_URL && Date.now() > downUntil && (typeof navigator === 'undefined' || navigator.onLine !== false);

// ctx: { followed, history: ['earlier question', ...], fetch? } — fetch is injectable for tests.
export async function rewrite(question, knows, ctx = {}) {
  if (!ready()) return null;
  const doFetch = ctx.fetch || fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const shots = ctx.shots || (await examples()).similar(question, 18);
    const res = await doFetch(CONFIG.ASK_URL, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, examples: shots, history: (ctx.history || []).slice(-3), team: ctx.followed || null }),
    });
    if (!res.ok) throw new Error(`ask ${res.status}`);
    const { text } = await res.json();
    status.state = 'ready';
    return checkRewrite(question, text, knows);
  } catch {
    downUntil = Date.now() + 60_000; // fall back to the rules for a minute rather than wait on every question
    status.state = 'down';
    return null;
  } finally { clearTimeout(timer); }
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
