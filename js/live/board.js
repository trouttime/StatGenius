// The Board: one screen to leave up during a game. Score, the field with the last play, and your tracked stats, nothing else.
import { el } from './dom.js';
import { scoreboard } from './header.js';
import { lastPlay } from './lastplay.js';
import { trackedCard } from './tracked.js';
import { toCode } from '../data/liveadapter.js';
import { onLive } from './tracker.js';

export function renderBoard(root, { goLive }) {
  const body = el('div', 'board');
  root.replaceChildren(body);
  onLive((g) => {
    if (root.hidden && body.childElementCount) return; // redrawn when shown
    if (!g) {
      const pick = el('button', 'btn', 'Pick a game');
      pick.onclick = goLive;
      body.replaceChildren(el('div', 'card empty', el('p', 'big', 'No game on'), el('p', 'muted', 'The Board follows whatever game the Live tab is showing. Tap a favorite at the top, or pick one.'), pick));
      return;
    }
    const { game, followed, runTracked } = g;
    body.replaceChildren(
      scoreboard(game, followed),
      lastPlay(game, followed),
      trackedCard([game.home.abbr, game.away.abbr].map(toCode), runTracked),
    );
  });
}
