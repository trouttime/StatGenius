// The Ask tab: a running list of questions and answers, with the input pinned above the tabs.
import { animateAnswer } from './motion.js';
import { el, fold, table, playList, card } from '../live/dom.js';
import { smartModeRow } from './smartmode.js';
import { getAsk } from './instance.js';
import { followUps } from './followups.js';
import { trackPrompt } from './trackprompt.js';
import { interpretation } from './interpret.js';
import { logMiss } from './misslog.js';

const SUGGESTIONS = ['Gibbs touchdowns per touch', 'Gibbs runs left and right this season', 'Goff indoors vs outdoors', 'Lions 3rd down conversion rate',
  'Who’s getting the ball in the red zone?', 'Did Aidan Hutchinson have a sack last week?', 'Hutchinson sacks in the 4th quarter', 'Lions record when scoring first', 'Lions longest winning streak', 'How many games has Gibbs had 100+ rushing yards at home?', 'Who is our starting running back?', 'Gibbs yards after contact', 'What is EPA?', 'What round was LaPorta drafted?', 'Highest paid head coaches'];
const PAGE = 40;

const clock = (p) => p.clock || `${Math.floor(p.clockSec / 60)}:${String(p.clockSec % 60).padStart(2, '0')}`;
const forList = (p) => ({ ...p, clock: clock(p), downText: p.downText || (p.down ? `${['', '1st', '2nd', '3rd', '4th'][p.down]} & ${p.toGo}` : '') });

function plays(key, list, label) {
  const ordered = [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.quarter - b.quarter);
  const box = el('div', null);
  let shown = 0;
  const more = el('button', 'chip', 'Show more');
  const add = () => {
    const next = ordered.slice(shown, shown + PAGE);
    shown += next.length;
    const games = new Map();
    for (const p of next) {
      const title = `${p.date} · ${p.away} at ${p.home}`;
      (games.get(title) || games.set(title, []).get(title)).push(p);
    }
    for (const [title, group] of games) box.append(el('h3', null, title), playList(group.map(forList)));
    if (shown >= ordered.length) more.remove();
  };
  more.onclick = add;
  add();
  return fold(key, `${label} (${list.length} ${list.length === 1 ? 'play' : 'plays'})`, box, shown < ordered.length ? more : null);
}

// Same question, different stretch of time: this game, this season or career.
function scopeRow(query, change) {
  if (!['stat', 'leader', 'custom'].includes(query.intent) && !(query.intent === 'smart' && query.smart?.kind === 'pair')) return null;
  const now = query.scope?.kind;
  const opts = [['This game', { kind: 'game' }], ['This season', { kind: 'season', season: query.scope?.season || undefined }], ['Career', { kind: 'career' }]];
  return el('div', 'chips scopes', opts.map(([label, scope]) => {
    const b = el('button', `chip${now === scope.kind ? ' on' : ''}`, label);
    b.type = 'button';
    b.onclick = () => { if (now !== scope.kind) change({ ...query, scope: scope.kind === 'season' ? { kind: 'season' } : scope, explicitScope: true }); };
    return b;
  }));
}

// The bot's question back: each option is a changed query, run when tapped.
function clarifyBox(clarify, change) {
  if (!clarify) return null;
  return el('div', 'clarify', el('p', 'clarify-q', clarify.question), ...clarify.options.map((o) => {
    const b = el('button', 'clarify-opt', el('b', null, o.label), o.detail ? el('span', null, o.detail) : null);
    b.type = 'button';
    b.onclick = () => change(o.query);
    return b;
  }));
}

function answerCard(id, question, result, handlers) {
  const { query, answer } = result;
  const body = [el('p', 'asked', question)];
  if (query.confidence < 0.75) {
    const others = query.alternatives.slice(0, 3).map((s) => {
      const b = el('button', 'chip', s.name);
      b.onclick = () => handlers.change({ ...query, subject: s, confidence: 1 });
      return b;
    });
    body.push(el('p', 'maybe', query.confidence <= 0.2 ? 'I didn’t catch that one. Here is the team overall. Try a player’s name.' : 'Did you mean this?'),
      others.length ? el('div', 'chips', others) : null);
  }
  body.push(interpretation(query, handlers.change), scopeRow(query, handlers.change), el('p', 'headline', answer.headline), clarifyBox(answer.clarify, handlers.change));
  if (answer.line) body.push(el('p', 'statline', answer.line));
  // Other parts of a compound question, each answered by the same engine.
  for (const x of answer.also || []) body.push(el('p', 'headline', x.headline), x.line ? el('p', 'statline', x.line) : null);
  // A plain-sentence version, written by the remote model from the computed facts only; it appears if every number checks out.
  if (answer.narrate) {
    const plain = el('p', 'muted plain');
    plain.hidden = true;
    body.push(plain);
    Promise.resolve(answer.narrate()).then((t) => { if (t) { plain.textContent = t; plain.hidden = false; } }).catch(() => {});
  }
  if (answer.context) body.push(el('p', 'muted', answer.context));
  if (answer.table) {
    body.push(answer.table.head ? table(answer.table.head, answer.table.rows)
      : table(['', ''], answer.table.rows));
  }
  for (const n of answer.notes || []) body.push(el('p', 'note', n));
  body.push(trackPrompt(question, result, handlers.rerun));
  const next = followUps(query, answer);
  if (next.length) {
    body.push(el('div', 'chips next', next.map((text) => {
      const b = el('button', 'chip', text);
      b.type = 'button';
      b.onclick = () => handlers.ask(text);
      return b;
    })));
  }
  if (answer.groups) answer.groups.forEach((g, i) => { if (g.plays.length) body.push(plays(`${id}-${i}`, g.plays, g.label)); });
  else if (answer.plays?.length) body.push(plays(`${id}-p`, answer.plays, 'Show plays'));
  return card(null, ...body);
}

export { answerCard };

// The brain at the top of Ask: a spinning football of data points that speeds up while the answer is worked out.
function brainBar() {
  const canvas = document.createElement('canvas');
  const sub = el('span', 'bb-sub', 'Ask anything. It works it out from every play.');
  const node = el('div', 'brainbar', canvas, el('div', 'bb-text', 'ASK STATGENIUS', el('br'), sub));
  let orb = null;
  import('../fx3d.js').then(({ SG3D }) => { orb = SG3D.orb(canvas); }).catch(() => {});
  const lines = ['Reading the play-by-play', 'Slicing every situation', 'Running the numbers', 'Checking the splits'];
  let tick = 0; let timer = 0;
  return {
    node,
    think() { node.classList.add('thinking'); orb?.think(); let i = 0; sub.textContent = lines[0]; clearInterval(timer); timer = setInterval(() => { i = (i + 1) % lines.length; sub.textContent = lines[i]; }, 650); tick += 1; },
    done() { clearInterval(timer); node.classList.remove('thinking'); orb?.done(); sub.textContent = 'Ask anything. It works it out from every play.'; },
  };
}

export function renderAsk(root, { onScreen, teamKey }) {
  const { store, ask } = getAsk({ teamKey, onScreen });
  const list = el('div', 'answers');
  const status = el('p', 'fresh');
  const input = el('input', 'askbox');
  Object.assign(input, { type: 'text', placeholder: 'Ask about a player or team', autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Question');
  const send = el('button', 'btn', 'Ask');
  const form = el('form', 'askrow', input, send);
  const ideas = el('div', 'chips', SUGGESTIONS.map((s) => {
    const b = el('button', 'chip', s);
    b.type = 'button';
    b.onclick = () => submit(s);
    return b;
  }));
  const brain = brainBar();
  root.replaceChildren(brain.node, el('p', 'note', 'Tip: tap the microphone on your keyboard to dictate.'), list, status, el('div', 'dock', ideas, smartModeRow(), form));

  let count = 0;
  let team = teamKey();
  function show(question, result, replacing) {
    const id = replacing?.dataset.id || String(++count);
    const node = answerCard(id, question, result, {
      rerun: (query) => ask.rerun(query, { quiet: true }),
      ask: (text) => submit(text),
      change: async (query) => {
        logMiss({ question, was: result.query, now: query, why: 'changed' });
        await work(async () => show(question, await ask.rerun(query), node));
      },
    });
    node.dataset.id = id;
    animateAnswer(node);
    if (replacing) replacing.replaceWith(node);
    else { list.append(node); node.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  async function work(fn) {
    status.textContent = '';
    brain.think();
    try { await fn(); } catch (err) { status.textContent = `That didn’t work: ${err.message}`; }
    brain.done();
  }

  async function submit(question) {
    if (teamKey() !== team) { ask.reset(); team = teamKey(); }
    input.value = '';
    input.blur();
    await work(async () => {
      const result = await ask.ask(question);
      if (result.query.confidence < 0.75 || result.answer.empty) {
        logMiss({ question, now: result.query, why: result.answer.empty ? 'no answer' : 'unsure' });
      }
      show(question, result);
    });
  }

  form.onsubmit = (e) => { e.preventDefault(); const q = input.value.trim(); if (q) submit(q); };
  store.meta().then((m) => { status.textContent = `Stats through ${m.manifest.latest.season} week ${m.manifest.latest.week}.`; })
    .catch(() => { status.textContent = 'Past stats aren’t built yet. Questions about a live game still work.'; });
}
