// Optional on-device language model. It never produces numbers: it only rewrites an
// unusual question into plain wording the rule parser already understands, and the
// rewrite is shown to the user. Everything still works with this switched off.
import { STOPWORDS } from './lexicon.js';

const CDN = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
// Tried in order; the first that fits the device wins. Sizes are the download, roughly.
const MODELS = [
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', mb: 880 },
  { id: 'SmolLM2-360M-Instruct-q4f16_1-MLC', mb: 380 },
];

const STATS = ['yards', 'touchdowns', 'carries', 'catches', 'targets', 'sacks', 'tackles', 'interceptions',
  'record', 'points', 'completions', 'attempts', 'passer rating', 'first downs', 'fumbles', 'snaps', 'drops'];
const WHEN = ['this season', 'last season', 'career', 'last game', 'last 3 games', 'in the playoffs'];
const WHERE = ['at home', 'on the road', 'in the red zone', 'on 3rd down', 'in the 4th quarter', 'in the 1st half',
  'in the cold', 'indoors', 'outdoors', 'in December', 'in the winter', 'against the Packers', 'in primetime', 'after a bye'];

const SYSTEM = `You rewrite football questions into short plain ones a stat lookup can answer.
Reply with the rewritten question only: one line, no quotes, no explanation.
Keep every name exactly as written. Never invent a player, team, number or stat.
Use these stat words when they fit: ${STATS.join(', ')}.
Use these time words when they fit: ${WHEN.join(', ')}.
Use these condition words when they fit: ${WHERE.join(', ')}.
If the question is not about football statistics, reply exactly: NONE`;

const SHOTS = [
  ['hows our big guy up front been doing when its freezing', 'Aidan Hutchinson sacks in the cold'],
  ['who has been balling out for us lately', 'Lions leading receiver over the last 3 games'],
  ['do we show up when it matters in the cold months', 'Lions record in the winter'],
  ['what did the rb do on the ground sunday', 'Jahmyr Gibbs rushing yards in the last game'],
  ['whats the weather like in detroit', 'NONE'],
];

let engine = null;
let loading = null;
export let status = { state: 'off', model: null, note: '' };

export const gpuReady = () => typeof navigator !== 'undefined' && !!navigator.gpu;

// Loads the model once. onProgress gets a 0-1 fraction and a label.
export function load(onProgress = () => {}) {
  if (engine) return Promise.resolve(engine);
  if (loading) return loading;
  loading = (async () => {
    if (!gpuReady()) { status = { state: 'unsupported', model: null, note: 'This browser has no WebGPU, so the extra understanding can’t run here.' }; throw new Error('no webgpu'); }
    const webllm = await import(/* @vite-ignore */ CDN);
    let last = null;
    for (const m of MODELS) {
      try {
        status = { state: 'loading', model: m.id, note: isSaved() ? 'Turning on from the copy saved on this phone.' : `Downloading the language model (about ${m.mb} MB, once).` };
        engine = await webllm.CreateMLCEngine(m.id, {
          initProgressCallback: (r) => onProgress(r.progress ?? 0, r.text || status.note),
        });
        status = { state: 'ready', model: m.id, note: 'Extra understanding is on. Stat answers still come from the data.' };
        markSaved(true);
        return engine;
      } catch (err) { last = err; engine = null; }
    }
    status = { state: 'failed', model: null, note: 'The language model wouldn’t start on this device. The app works as before without it.' };
    throw last || new Error('no model');
  })().catch((err) => { loading = null; throw err; });
  return loading;
}

export const ready = () => !!engine;

// Brings the model back from this phone's own saved copy. It never downloads: if the copy is gone
// (iOS clears saved files now and then) the app just stays on the rules until the user chooses to download again.
let warming = null;
export const OPT_KEY = 'film-room-smart-mode';
export const SAVED_KEY = 'film-room-smart-saved'; // set once the model has been downloaded to this phone
export const isSaved = () => { try { return localStorage.getItem(SAVED_KEY) === '1'; } catch { return false; } };
const markSaved = (on) => { try { on ? localStorage.setItem(SAVED_KEY, '1') : localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ } };
const optedIn = () => { try { return localStorage.getItem(OPT_KEY) === '1'; } catch { return false; } };
export function wake() {
  if (engine || !gpuReady() || !optedIn()) return Promise.resolve(false);
  warming ||= (async () => {
    try {
      const webllm = await import(/* @vite-ignore */ CDN);
      for (const m of MODELS) {
        if (!(await webllm.hasModelInCache(m.id))) continue;
        status = { state: 'loading', model: m.id, note: 'Waking up from the copy saved on this phone.' };
        engine = await webllm.CreateMLCEngine(m.id, { initProgressCallback: () => {} });
        status = { state: 'ready', model: m.id, note: 'Extra understanding is on. Stat answers still come from the data.' };
        return true;
      }
      // The check worked and found nothing: the phone cleared it. Say "off" honestly instead of pretending.
      try { localStorage.removeItem(OPT_KEY); } catch { /* ignore */ }
      markSaved(false);
    } catch { engine = null; }
    status = { state: 'off', model: null, note: '' };
    return false;
  })().finally(() => { warming = null; });
  return warming;
}
export const unload = async () => { try { await engine?.unload?.(); } finally { engine = null; loading = null; status = { state: 'off', model: null, note: '' }; } };

// A rewrite is only trusted if it is short, single-line, and invents no names.
export function checkRewrite(question, text, knows) {
  if (!text) return null;
  const lines = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return null;
  const out = lines[0].replace(/^["'`\s]+|["'`\s.]+$/g, '');
  if (!out || /^none$/i.test(out)) return null;
  if (out.length > 140 || out.split(/\s+/).length > 24) return null;
  if (/[<>{}[\]|]/.test(out)) return null;
  // Any capitalised word that isn't in the question must be a name the app actually knows.
  const asked = new Set(question.toLowerCase().match(/[a-z0-9']+/g) || []);
  const words = out.match(/[A-Za-z][A-Za-z'’.-]+/g) || [];
  // A question may open with an ordinary capitalised word; anything else capitalised is a name.
  const OPENERS = /^(how|what|who|whose|did|do|does|is|are|was|were|has|have|the|when|where|why|which|in|on|at|against|over|total|most|best|worst|top|leading)$/i;
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (asked.has(w.toLowerCase()) || STOPWORDS.has(w.toLowerCase()) || !/^[A-Z]/.test(w) || (i === 0 && OPENERS.test(w))) continue;
    const pair = words[i + 1] && /^[A-Z]/.test(words[i + 1]) ? `${w} ${words[i + 1]}` : null;
    if (!knows(w) && !(pair && knows(pair))) return null;
  }
  return out.toLowerCase() === question.trim().toLowerCase() ? null : out;
}

// Rewrites one question. Returns null whenever anything is off, so callers fall back to the rules.
export async function rewrite(question, knows, { signal } = {}) {
  if (!engine) return null;
  try {
    const messages = [{ role: 'system', content: SYSTEM }];
    for (const [a, b] of SHOTS) messages.push({ role: 'user', content: a }, { role: 'assistant', content: b });
    messages.push({ role: 'user', content: question });
    const res = await engine.chat.completions.create({ messages, temperature: 0, max_tokens: 48, stream: false });
    if (signal?.aborted) return null;
    return checkRewrite(question, res?.choices?.[0]?.message?.content, knows);
  } catch { return null; }
}
