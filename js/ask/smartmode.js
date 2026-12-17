// The row that turns the optional on-device language model on, and reports what it's doing.
import { el } from '../live/dom.js';
import * as llm from './llm.js';

const KEY = llm.OPT_KEY;
const MB = 880;

export function smartModeRow(onChange = () => {}) {
  const row = el('div', 'smartrow');
  const label = el('button', 'linkish', '');
  label.type = 'button';
  const note = el('p', 'muted', '');
  let open = false;

  const paint = () => {
    const s = llm.status;
    const chosen = localStorage.getItem(KEY) === '1';
    label.textContent = s.state === 'ready' ? 'Smarter wording: on'
      : s.state === 'loading' ? 'Smarter wording: loading…' : chosen && llm.gpuReady() ? 'Smarter wording: on (wakes when needed)' : 'Smarter wording: off';
    label.disabled = s.state === 'loading';
    note.textContent = !open && s.state === 'off' ? ''
      : s.note || (llm.isSaved() ? 'Already saved on this phone, so turning it on is quick and uses no data.' : `Reads unusual wording and puts it in plain terms the app understands. One download of about ${MB} MB, kept on this phone. Numbers always come from the saved stats, never from the model.`);
    row.classList.toggle('on', s.state === 'ready');
    if (llm.gpuReady()) go.textContent = llm.isSaved() ? 'Turn it on (already saved)' : `Download it (${MB} MB)`;
  };

  const start = async () => {
    try {
      await llm.load((frac, text) => {
        llm.status.note = frac > 0 && frac < 1 ? `${llm.isSaved() ? 'Loading' : 'Downloading'}… ${Math.round(frac * 100)}%` : llm.isSaved() ? 'Loading from this phone…' : text || llm.status.note;
        paint();
      });
      localStorage.setItem(KEY, '1');
      navigator.storage?.persist?.().catch(() => {}); // ask iOS not to throw the saved model away
    } catch { /* stays off; the choice is kept only after a download that worked */ }
    paint();
    onChange();
  };

  label.onclick = () => {
    if (llm.ready() || (localStorage.getItem(KEY) === '1' && llm.status.state === 'off' && llm.gpuReady() && !open)) {
      llm.unload().then(() => { localStorage.removeItem(KEY); paint(); onChange(); });
      return;
    }
    if (!open) { open = true; paint(); row.append(go); return; }
    go.remove();
    start();
  };
  const go = el('button', 'btn', llm.gpuReady() ? (llm.isSaved() ? 'Turn it on (already saved)' : `Download it (${MB} MB)`) : 'Not available on this browser');
  go.type = 'button';
  go.disabled = !llm.gpuReady();
  go.onclick = () => { go.remove(); start(); };

  row.append(label, note);
  paint();
  // Nothing loads or downloads on launch. If the phone chose this before, the saved copy is
  // woken only when a question stumps the rules (see llm.wake), and it is never downloaded again unasked.
  return row;
}

export const smartLlm = llm;
