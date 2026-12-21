// Under a stat answer: offer to put it on the live game page.
import { el } from '../live/dom.js';
import { addTracked, removeTracked, isTracked, trackedId, canTrack, liveVersion, LIVE_NOTE, addAnalyst, isAnalystTracked } from '../live/tracked.js';

export function trackPrompt(question, result, rerun) {
  const spec = result.answer?.trackSpec;
  if (spec) {
    const box = el('div', 'trackbox');
    const paint = () => {
      const on = isAnalystTracked(spec.name, spec.args);
      const btn = el('button', on ? 'chip on' : 'chip', on ? '✓ On the live game page' : '☆ Add to live game page'); btn.type = 'button';
      btn.onclick = () => { if (!on) addAnalyst(spec.title, spec.name, spec.args); paint(); };
      box.replaceChildren(btn, el('p', 'note', 'On game day it recomputes from the plays so far.'));
    };
    paint();
    return box;
  }
  if (!canTrack(result)) return null;
  const box = el('div', 'trackbox');
  const paint = (msg) => {
    const on = isTracked(result.query);
    const btn = el('button', on ? 'chip on' : 'chip', on ? '✓ On the live game page · Remove' : '☆ Add to live game page');
    btn.type = 'button';
    btn.onclick = async () => {
      if (on) { removeTracked(trackedId(result.query)); paint(); return; }
      btn.disabled = true; btn.textContent = 'Checking…';
      try {
        const live = await rerun(liveVersion(result.query));
        const text = [live.answer.headline, ...(live.answer.notes || [])].join(' ');
        if (LIVE_NOTE.test(text)) { paint('That one needs full-season or box-score numbers, so it can’t run on a live game yet.'); return; }
      } catch { /* offline: it can still be saved and checked at game time */ }
      addTracked(question.replace(/\b(this|last) (season|year)\b|\bcareer\b|\bsince 20\d\d\b/gi, '').replace(/\s+/g, ' ').trim(), result.query);
      paint();
    };
    box.replaceChildren(...[btn, msg ? el('p', 'note', msg) : null].filter(Boolean));
  };
  paint();
  return box;
}
