// Cloudflare Worker: the "smart reading" for Ask. It rewords a messy question into plain wording the app's
// rule parser reads. It never sees stats and never answers: the numbers always come from the app's own data.
//
// Model: Cloudflare Workers AI (free daily allowance, binding "AI") by default. If a secret named
// ANTHROPIC_API_KEY is set, Claude is used instead (paid, noticeably better at odd phrasing).
// No key ever reaches the browser.

const ORIGINS = ['https://trouttime.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000'];
const WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const SMALL_MODEL = '@cf/ibm-granite/granite-4.0-h-micro';
const CLAUDE_MODEL = 'claude-haiku-5-5';
const LIMIT_PER_MIN = 30;
const hits = new Map(); // best effort per instance; Cloudflare's own free-tier cap is the real backstop

const SYSTEM = `You help a football stats app understand questions. The app can only read questions phrased in a plain, specific way, so you rewrite the user's question into that plain style. You never answer the question and you never state any statistic.

Reply with ONLY a JSON object, no markdown, in one of these shapes:
{"queries":["plain question"]}                  the normal case: one plain rewrite
{"queries":["plain question 1","plain question 2"]}   the user asked two or three separate things (at most 3)
{"queries":[],"ask":{"question":"short question to the user","options":["plain question A","plain question B"]}}   only when the question truly could mean two different things
{"tools":[{"name":"tool_name","args":{}}]}      the question needs analysis, not one stat: pick from the tools listed below (at most 2)
{"none":true}                                   the question is not about football statistics

Rules:
- Each plain question is ONE line in the style of the examples: name or team first, then the stat, then conditions, then the time frame. Use words that appear in the examples ("this season", "last game", "in the red zone", "on 3rd down", "against the Packers", "in the 4th quarter", "when trailing", "in the cold", "at home", "career").
- Keep every person and team name exactly as the user wrote it, spelled as a normal name, capitalised. Never add a player or team the user did not mention or clearly point to ("our", "we", "us" mean the user's followed team, given below).
- If the question depends on an earlier question (it starts with "and", "what about", "how about", or uses "he", "they", "that"), use the earlier questions to write a complete standalone question.
- Football fan talk: "how good / how's he doing / is he legit / any good" about a player means ask for efficiency (passer rating for a quarterback, yards per carry for a runner, catch rate or yards for a receiver, sacks for a pass rusher). "last night / Sunday / yesterday / the other night" means "in the last game". "last couple games" means the last 2 games, "last few games" the last 3. "balling out / going off / cooking / eating" means leading in yards or touchdowns. "workhorse" means leading rusher. "go-to guy / top target / pass catcher" means leading receiver. "secondary / pass defense" is the team's pass defense, "pass rush" is sacks.
- Only use "ask" when two readings are both plausible and the answer would differ a lot (for example a last name shared by two players on different teams). Otherwise pick the most likely reading and answer it.
- Use {"none":true} for weather, jokes, fantasy start/sit advice, betting advice, trivia that is not football statistics, and anything not about football.`;

const clean = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);

function build(body) {
  const shots = (Array.isArray(body.examples) ? body.examples : []).slice(0, 24).map((e) => `- ${clean(e, 140)}`).join('\n');
  const earlier = (Array.isArray(body.history) ? body.history : []).slice(-3).map((h) => `- ${clean(h, 200)}`).join('\n');
  const pairs = (Array.isArray(body.idioms) ? body.idioms : []).slice(0, 10).map((e) => clean(e, 260).split(' => ')).filter((p) => p.length === 2)
    .map(([m, p]) => `- "${m}" -> ${p === 'NONE' ? '{"none":true}' : JSON.stringify({ queries: p.split(' ;; ').slice(0, 3) })}`).join('\n');
  const tools = body.tools && typeof body.tools === 'object' ? Object.entries(body.tools).slice(0, 32).map(([k, v]) => `- ${clean(k, 40)}: ${clean(v, 1000)}`).join('\n') : '';
  const system = `${SYSTEM}${tools ? `\n\nAnalysis tools. Use one whenever the question is about rating, ranking, comparing, impact, injuries, trends, tendencies, matchups, usage, efficiency or "who/what stands out" rather than one plain stat. When the user stacks conditions (for example "success rate on third down when trailing on deep passes") or invents a stat, use custom_stat and put each condition in filters. Fill args with team codes (DET, CHI) or full player names from the question; "we/our" means the followed team. The app runs them on real data:\n${tools}` : ''}\n\nFollowed team (what "our", "we", "us" mean): ${clean(body.team, 20) || 'unknown'}\n\nHow fans talk, and the answer you should give:\n${pairs || '(none)'}\n\nExample questions the app reads well:\n${shots || '(none)'}`;
  const user = `${earlier ? `Earlier questions, oldest first:\n${earlier}\n\n` : ''}Question to rewrite: ${clean(body.question, 300)}`;
  return { system, user };
}

const line = (x) => clean(x, 160).replace(/^["'`\s]+|["'`\s.]+$/g, '');
// Reads the model's JSON (it may wrap it in prose or code fences). A plain line is accepted too, as one query.
export function parsePlan(text) {
  const raw = String(text || '').trim();
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      if (j.none) return { queries: [], ask: null, none: true, tools: [] };
      const tools = (Array.isArray(j.tools) ? j.tools : []).slice(0, 2).map((t) => ({ name: clean(t?.name, 40), args: t && typeof t.args === 'object' && t.args ? Object.fromEntries(Object.entries(t.args).slice(0, 4).filter(([, v]) => typeof v === 'number' || typeof v === 'string').map(([k, v]) => [clean(k, 20), typeof v === 'number' ? v : clean(v, 60)])) : {} })).filter((t) => t.name);
      const queries = (Array.isArray(j.queries) ? j.queries : []).map(line).filter(Boolean).slice(0, 3);
      const opts = Array.isArray(j.ask?.options) ? j.ask.options.map(line).filter(Boolean).slice(0, 4) : [];
      const ask = opts.length >= 2 ? { question: clean(j.ask.question, 120) || 'Which did you mean?', options: opts } : null;
      return { queries, ask, tools, none: !queries.length && !ask && !tools.length };
    } catch { /* fall through to plain text */ }
  }
  const one = line(raw.split('\n')[0]);
  return /^none$/i.test(one) || !one ? { queries: [], ask: null, none: true, tools: [] } : { queries: [one], ask: null, none: false, tools: [] };
}

const NARRATE = `You turn computed football stats into one or two short, plain sentences that answer the user's question the way a friend would. Use ONLY the facts given. Copy every number exactly as written in the facts. Never add, round, convert or work out any number, and never mention a player, team or stat that is not in the facts. Do not judge or predict beyond what the facts say. Reply with the sentences only.`;
function narrateBuild(body) {
  const facts = (Array.isArray(body.facts) ? body.facts : []).slice(0, 12).map((f) => `- ${clean(f, 300)}`).join('\n');
  return { system: NARRATE, user: `Question: ${clean(body.question, 300)}\nFacts:\n${facts}` };
}

async function viaClaude(env, { system, user }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 300, temperature: 0, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error(`claude ${r.status}`);
  const j = await r.json();
  return j.content?.[0]?.text || '';
}

async function viaWorkersAI(env, { system, user }, model = WORKERS_AI_MODEL) {
  const out = await env.AI.run(model, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 300, temperature: 0 });
  // Workers AI hands back an already-parsed object when the model answers with pure JSON.
  const r = out?.response;
  return r && typeof r === 'object' ? JSON.stringify(r) : r || '';
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowed = ORIGINS.includes(origin);
    const cors = { 'Access-Control-Allow-Origin': allowed ? origin : ORIGINS[0], 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'POST' || !allowed) return new Response('Not allowed', { status: 403, headers: cors });

    const ip = request.headers.get('CF-Connecting-IP') || 'x';
    const minute = Math.floor(Date.now() / 60_000);
    const slot = hits.get(ip);
    if (slot?.minute === minute && slot.n >= LIMIT_PER_MIN) return new Response('Slow down', { status: 429, headers: cors });
    hits.set(ip, { minute, n: slot?.minute === minute ? slot.n + 1 : 1 });
    if (hits.size > 500) hits.clear();

    let body;
    try { body = JSON.parse((await request.text()).slice(0, 40_000)); } catch { return new Response('Bad request', { status: 400, headers: cors }); }
    if (!clean(body.question, 300)) return new Response('Bad request', { status: 400, headers: cors });

    try {
      const narrate = body.mode === 'narrate';
      const prompt = narrate ? narrateBuild(body) : build(body);
      let text; let used = 'big';
      if (env.ANTHROPIC_API_KEY) text = await viaClaude(env, prompt);
      else if (narrate || body.tier !== 'small') {
        // The large model first; when its daily allowance is gone the small one still answers.
        try { text = await viaWorkersAI(env, prompt); } catch (e) { if (narrate) throw e; text = await viaWorkersAI(env, prompt, SMALL_MODEL); used = 'small'; }
      } else {
        // Plain questions go to the small model. If it finds nothing, the large model gets one try.
        text = await viaWorkersAI(env, prompt, SMALL_MODEL); used = 'small';
        if (parsePlan(text).none) { try { text = await viaWorkersAI(env, prompt); used = 'big'; } catch { /* keep the small answer */ } }
      }
      const out = narrate ? { text: clean(text, 400) } : { ...parsePlan(text), text: parsePlan(text).queries[0] || 'NONE', model: used };
      return new Response(JSON.stringify(out), { headers: { ...cors, 'Content-Type': 'application/json' } });
    } catch (e) { return new Response('Model unavailable: ' + clean(e && e.message ? e.message : e, 200), { status: 502, headers: cors }); }
  },
};
