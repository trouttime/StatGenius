// The top of the Tracked tab: stats you saved (they also show on the Live page) and the archive of ones you removed.
import { el, card } from '../live/dom.js';
import { trackedList, archivedList, removeTracked, restoreTracked, deleteArchived, onTrackedChange } from '../live/tracked.js';

const btn = (cls, text, label, fn) => { const b = el('button', cls, text); b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = fn; return b; };

export function renderMine(host, runQuery) {
  const paint = () => {
    const mine = trackedList(); const arch = archivedList().slice().reverse();
    const nodes = [];
    const body = el('div', 'tracked');
    if (!mine.length) body.append(el('p', 'muted', 'Nothing saved yet. Ask a stat question and tap “Add to live game page”, and it lands here and on the Live page.'));
    for (const t of mine) {
      const value = el('p', 'tvalue', 'Fills in during a game.');
      body.append(el('div', 'trow', el('div', 'thead', el('span', 'ttitle', t.title), btn('tdel', '×', `Remove ${t.title}`, () => removeTracked(t.id))), value));
      Promise.resolve(runQuery(t.query)).then(({ answer }) => { if (answer?.headline && !answer.empty) value.textContent = answer.headline; }).catch(() => {});
    }
    nodes.push(card('Your tracked stats', body));
    if (arch.length) {
      const ab = el('div', 'tracked');
      for (const t of arch) ab.append(el('div', 'trow', el('div', 'thead', el('span', 'ttitle', t.title), el('span', 'archbtns', btn('chip', 'Restore', `Restore ${t.title}`, () => restoreTracked(t.id)), btn('tdel', '×', `Delete ${t.title} for good`, () => deleteArchived(t.id))))));
      nodes.push(card(`Archived stats (${arch.length})`, ab));
    }
    host.replaceChildren(...nodes);
  };
  paint();
  return onTrackedChange(paint);
}
