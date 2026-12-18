// Every game back to 1920 (data/history/games.json) joined onto the 2010-on games, for "all time" and "in franchise history" questions.
import { toObjects } from '../data/nflverse.js';

export const WANTS_HISTORY = /\b(all[- ]time|career|ever|(in|of) (franchise|team|nfl|league|football) history|franchise history|history|since (19|20[01])\d\d|of all time|since the (beginning|start)|head to head all)\b/;
const cache = new WeakMap();

// Returns { games, first } when the question reaches before 2010, otherwise null (the normal games are used).
export async function historyFor(q, store, meta, team) {
  const scope = q.scope || {};
  const first = meta.manifest.seasons[0];
  const wants = WANTS_HISTORY.test(q.said || '') || (scope.kind === 'seasons' && scope.from < first) || (scope.kind === 'season' && scope.season < first);
  if (!wants || meta.noData) return null;
  let all = cache.get(meta);
  if (!all) {
    const file = await store.file('history/games').catch(() => null);
    if (!file) return null;
    all = new Map([...toObjects(file).map((g) => [g.id, g]), ...meta.games]);
    cache.set(meta, all);
  }
  let earliest = first;
  for (const g of all.values()) if ((g.home === team || g.away === team) && g.season < earliest) earliest = g.season;
  return { games: all, first: earliest };
}
