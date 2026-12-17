// The row that turns the optional on-device language model on, and reports what it's doing.
import { el } from '../live/dom.js';
import * as llm from './llm.js';

const KEY = 'film-room-smart-mode';
const MB = 880;

export function smartModeRow(onChange = () => {}) {
  const row = el('div', 'smartrow');
  const label = el('button', 'linkish', '');
  label.type = 'button';
  const note = el('p', 'muted', '');
  let open = false;

  const paint = () => {
    const s = llm.status;
    label.textContent = s.state === 'ready' ? 'Smarter wording: on'
      : s.state === 'loading' ? 'Smarter wording: loading…' : 'Smarter wording: off';
    label.disabled = s.state === 'loading';
    note.textContent = !open && s.state === 'off' ? ''
      : s.note || `Reads unusual wording and puts it in plain terms the app understands. One download of about ${MB} MB, kept on this phone. Numbers always come from the saved stats, never from the model.`;
    row.classList.toggle('on', s.state === 'ready');
  };

  const start = async () => {
    try {
      await llm.load((frac, text) => {
        llm.status.note = frac > 0 && frac < 1 ? `Downloading… ${Math.round(frac * 100)}%` : text || llm.status.note;
        paint();
      });
      localStorage.setItem(KEY, '1');
    } catch { localStorage.removeItem(KEY); }
    paint();
    onChange();
  };

  label.onclick = () => {
    if (llm.ready()) {
      llm.unload().then(() => { localStorage.removeItem(KEY); paint(); onChange(); });
      return;
    }
    if (!open) { open = true; paint(); row.append(go); return; }
    go.remove();
    start();
  };
  const go = el('button', 'btn', llm.gpuReady() ? `Download it (${MB} MB)` : 'Not available on this browser');
  go.type = 'button';
  go.disabled = !llm.gpuReady();
  go.onclick = () => { go.remove(); start(); };

  row.append(label, note);
  paint();
  // Already chosen on this phone: bring it back without asking again.
  if (localStorage.getItem(KEY) === '1' && llm.gpuReady()) start();
  return row;
}

export const smartLlm = llm;
