// Cloudflare Worker: the "smart reading" for Ask. It rewords a messy question into plain wording the app's
// rule parser reads. It never sees stats and never answers: the numbers always come from the app's own data.
//
// Model: Cloudflare Workers AI (free daily allowance, binding "AI") by default. If a secret named
// ANTHROPIC_API_KEY is set, Claude is used instead (paid, noticeably better at odd phrasing).
// No key ever reaches the browser.

const ORIGINS = ['https://trouttime.github.io', 'http://localhost:8000', 'http://127.0.0.1:8000'];
const WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const CLAUDE_MODEL = 'claude-haiku-5-5';
const LIMIT_PER_MIN = 30;
const hits = new Map(); // best effort per instance; Cloudflare's own free-tier cap is the real backstop

const SYSTEM = `You help a football stats app understand questions. The app can only read questions phrased in a plain, specific way, so you rewrite the user's question into that plain style. You never answer the question and you never state any statistic.

Rules:
- Reply with ONE line: the rewritten question. No quotes, no explanation, no markdown.
- Keep every person and team name exactly as the user wrote it, spelled as a normal name, capitalised. Never add a player or team the user did not mention or clearly point to ("our", "we", "us" mean the user's followed team, given below).
- If the user's question depends on an earlier question (it starts with "and", "what about", "how about", or uses "he", "they", "that"), use the earlier questions to write a complete standalone question.
- Use the same shapes as the example questions: name or team first, then the stat, then conditions, then the time frame. Prefer words that appear in the examples ("this season", "last game", "in the red zone", "on 3rd down", "against the Packers", "in the 4th quarter", "when trailing", "in the cold", "at home", "career").
- Slang and nicknames become plain terms ("balling out" means yards or touchdowns, "the ground game" means rushing).
- If the question is not about football statistics, reply exactly: NONE`;

const clean = (s, n) => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);

function build(body) {
  const shots = (Array.isArray(body.examples) ? body.examples : []).slice(0, 24).map((e) => `- ${clean(e, 140)}`).join('\n');
  const earlier = (Array.isArray(body.history) ? body.history : []).slice(-3).map((h) => `- ${clean(h, 200)}`).join('\n');
  const system = `${SYSTEM}\n\nFollowed team (what "our", "we", "us" mean): ${clean(body.team, 20) || 'unknown'}\n\nExample questions the app reads well:\n${shots || '(none)'}`;
  const user = `${earlier ? `Earlier questions, oldest first:\n${earlier}\n\n` : ''}Question to rewrite: ${clean(body.question, 300)}`;
  return { system, user };
}

async function viaClaude(env, { system, user }) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 80, temperature: 0, system, messages: [{ role: 'user', content: user }] }),
  });
  if (!r.ok) throw new Error(`claude ${r.status}`);
  const j = await r.json();
  return j.content?.[0]?.text || '';
}

async function viaWorkersAI(env, { system, user }) {
  const out = await env.AI.run(WORKERS_AI_MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 80, temperature: 0 });
  return out?.response || '';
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
    try { body = JSON.parse((await request.text()).slice(0, 12_000)); } catch { return new Response('Bad request', { status: 400, headers: cors }); }
    if (!clean(body.question, 300)) return new Response('Bad request', { status: 400, headers: cors });

    try {
      const prompt = build(body);
      const text = env.ANTHROPIC_API_KEY ? await viaClaude(env, prompt) : await viaWorkersAI(env, prompt);
      return new Response(JSON.stringify({ text: clean(text, 300) }), { headers: { ...cors, 'Content-Type': 'application/json' } });
    } catch { return new Response('Model unavailable', { status: 502, headers: cors }); }
  },
};
