// Shown when there is no game on: next game, last game and the season so far.
import { el, card } from './dom.js';
import { fmt } from '../engine/metrics.js';

const state = (e) => e.competitions[0].status?.type;
export const isDone = (e) => !!state(e)?.completed;
const scoreOf = (c) => Number(c.score?.value ?? c.score?.displayValue ?? c.score ?? 0);
const when = (d) => new Date(d).toLocaleString([], { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function seasonCard(done, teamId) {
  const games = done.filter((e) => (e.seasonType?.type ?? 2) === 2);
  if (!games.length) return null;
  let w = 0; let l = 0; let t = 0; let pf = 0; let pa = 0;
  for (const e of games) {
    const c = e.competitions[0].competitors;
    const us = scoreOf(c.find((x) => String(x.id) === teamId));
    const them = scoreOf(c.find((x) => String(x.id) !== teamId));
    pf += us; pa += them;
    if (us > them) w++; else if (us < them) l++; else t++;
  }
  return card('Season', el('p', 'big', `${w}-${l}${t ? `-${t}` : ''}`),
    el('p', 'muted', `${fmt(pf / games.length)} points scored and ${fmt(pa / games.length)} allowed per game`));
}

export function noGameView(events, teamId, openGame) {
  const done = events.filter(isDone);
  const next = events.find((e) => !isDone(e) && state(e)?.state === 'pre');
  const last = done.at(-1);
  const root = el('div', null);
  if (next) {
    const tv = next.competitions[0].broadcasts?.map((b) => b.media?.shortName).filter(Boolean).join(', ');
    root.append(card('Next game', el('p', 'big', next.shortName), el('p', 'muted', [when(next.date), tv].filter(Boolean).join(' · '))));
  }
  if (last) {
    const btn = el('button', 'btn', 'Open full game');
    btn.onclick = () => openGame(last.id);
    const line = last.competitions[0].competitors.map((c) => `${c.team.abbreviation} ${scoreOf(c)}`).join('  ·  ');
    root.append(card('Last game', el('p', 'big', last.shortName), el('p', 'muted', line), btn));
  }
  root.append(seasonCard(done, teamId) || '');
  if (!next && !last) root.append(el('p', 'muted', 'No games found for this team.'));
  return root;
}
