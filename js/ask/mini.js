// A small Ask box that lives on the Live game page. With no time words, a question there means this game.
import { el } from '../live/dom.js';

const TIME = /\b(today|tonight|right now|so far|this game|game|season|career|all time|ever|since|last|week \d+|in 20\d\d|this year|history)\b/i;
let shared = null;

export function miniAsk({ teamKey, onScreen }) {
  const input = el('input', 'askbox');
  Object.assign(input, { type: 'text', placeholder: 'Ask about this game…', autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Ask about this game');
  const send = el('button', 'btn', 'Ask');
  const form = el('form', 'askrow', input, send);
  const status = el('p', 'fresh');
  const out = el('div', 'minianswers');
  const box = el('div', 'card miniask', el('h2', null, 'Ask about this game'), form, status, out);
  if (shared) out.replaceChildren(...shared);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const said = input.value.trim();
    if (!said) return;
    input.value = ''; input.blur();
    status.textContent = 'Working it out…';
    box.classList.add('thinking');
    try {
      const [{ getAsk }, { answerCard }] = await Promise.all([import('./instance.js'), import('./view.js')]);
      const { ask } = getAsk({ teamKey, onScreen });
      const question = TIME.test(said) ? said : `${said} today`;
      const result = await ask.ask(question);
      const node = answerCard(`mini-${Date.now()}`, said, result, {
        rerun: (query) => ask.rerun(query, { quiet: true }),
        ask: (text) => { input.value = text; form.requestSubmit(); },
        change: async (query) => node.replaceWith(answerCard(`mini-${Date.now()}`, said, await ask.rerun(query), { rerun: (q2) => ask.rerun(q2, { quiet: true }), ask: () => {}, change: () => {} })),
      });
      node.classList.add('pop');
      (await import('./motion.js')).animateAnswer(node);
      out.prepend(node);
      while (out.children.length > 3) out.lastChild.remove();
      shared = [...out.children];
      status.textContent = '';
    } catch (err) { status.textContent = `That didn’t work: ${err.message}`; }
    box.classList.remove('thinking');
  };
  return box;
}
