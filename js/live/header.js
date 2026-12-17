import { el, card, live, quarterName } from './dom.js';
import { situation, timeoutsLeft } from '../engine/gamestats.js';

export function scoreboard(game, mine) {
  const theirs = mine === game.home.id ? game.away : game.home;
  const us = mine === game.home.id ? game.home : game.away;
  const now = game.state === 'in' ? situation(game) : null;
  const side = (t) => el('div', 'side',
    el('div', 'abbr', t.abbr, now?.possession === t.id ? el('span', 'ball', ' ●') : null),
    live(`score-${t.id}`, t.score, 'score'),
    game.state === 'in' ? el('div', 'timeouts', '▮'.repeat(timeoutsLeft(game, t.id)) || '—') : null);
  const status = game.state === 'in'
    ? (/half/i.test(game.detail) ? 'Halftime' : `${quarterName(game.period)} ${game.clock}`)
    : game.detail;
  return el('article', 'card scoreboard',
    el('div', 'matchup', side(us), el('div', 'status', live('status', status), el('small', null, game.venue)), side(theirs)),
    now?.text ? el('div', 'spot', live('spot', now.text)) : null);
}

// Win probability for the followed team, straight from ESPN's series.
export function winProbability(summary, game, mine) {
  const series = summary.winprobability || [];
  if (series.length < 2) return null;
  const home = mine === game.home.id;
  const pts = series.map((w) => 100 * (home ? w.homeWinPercentage : 1 - w.homeWinPercentage - (w.tiePercentage || 0)));
  const path = pts.map((v, i) => `${(i / (pts.length - 1) * 300).toFixed(1)},${(100 - v).toFixed(1)}`).join(' ');
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 300 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'wp');
  const mid = document.createElementNS(NS, 'line');
  for (const [k, v] of Object.entries({ x1: 0, x2: 300, y1: 50, y2: 50, class: 'mid' })) mid.setAttribute(k, v);
  const line = document.createElementNS(NS, 'polyline');
  line.setAttribute('points', path);
  svg.append(mid, line);
  const abbr = home ? game.home.abbr : game.away.abbr;
  return card(`${abbr} win probability`, el('p', 'big', live('wp', `${Math.round(pts.at(-1))}%`)), svg);
}
