// Hidden settings (tap the title five times).
import { el, card, chips } from './dom.js';
import { readMisses } from '../ask/misslog.js';

export function settingsPanel(state, actions) {
  const button = (label, fn) => { const b = el('button', 'btn', label); b.onclick = fn; return b; };
  const sample = card('Sample mode',
    el('p', 'muted', 'Replays the saved Lions vs Titans game as if it were live.'),
    button(state.sample ? 'Stop sample mode' : 'Start sample mode', () => actions.sample(!state.sample)),
    state.sample ? [
      chips([[8000, 'Slow'], [3000, 'Normal'], [1000, 'Fast'], [150, 'Turbo']], state.speed, (v) => { state.speed = v; actions.change(); }),
      button(state.paused ? 'Resume' : 'Pause', () => { state.paused = !state.paused; actions.change(); }),
      button('Jump to final', () => { state.at = 10_000; actions.close(); }),
    ] : null);
  const delays = card('Feed delay',
    el('p', 'muted', state.delays.length ? `Seconds from snap to screen, latest plays: ${state.delays.join(', ')}` : 'Collects during a live game.'));
  const misses = readMisses();
  const log = card('Questions to improve',
    el('p', 'muted', `${misses.length} logged. These are ones the app was unsure about or you corrected.`),
    button('Export', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(readMisses(), null, 2)], { type: 'application/json' }));
      a.download = 'film-room-questions.json';
      a.click();
    }));
  return el('div', null, sample, delays, log, button('Done', actions.close));
}
