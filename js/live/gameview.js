// Assembles one game's screen from the followed team's point of view.
import { el } from './dom.js';
import { scoreboard, winProbability } from './header.js';
import { comparison, currentDrive, leaders } from './panels.js';
import { lastPlay } from './lastplay.js';
import { directionMap, targetShare, driveChart } from './deep.js';

export function gameView(summary, game, mine, redraw) {
  const theirs = mine === game.home.id ? game.away.id : game.home.id;
  return el('div', null,
    scoreboard(game, mine),
    game.plays.length ? [
      lastPlay(game, mine),
      winProbability(summary, game, mine),
      comparison(summary, game, mine, theirs),
      currentDrive(game),
      directionMap(game, mine, redraw),
      targetShare(game, mine),
      leaders(summary, game, mine, theirs),
      driveChart(game),
    ] : el('p', 'muted', 'No plays yet.'));
}
