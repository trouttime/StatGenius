// A quarterback and a receiver together: "how many passes did Goff throw to St. Brown", "Goff to Gibbs targets".
import { applyScope, applyFilters } from '../engine/query.js';
import { filtersPhrase, scopePhrase, plural } from './describe.js';

const PAIR = /\b(thr(ow|ew|own|ows)|target(s|ed)?|pass(es|ed)? to|connect\w*|complet\w+|caught from|catch\w* from|combo|chemistry|to)\b/;

export function readPair(text, first, second) {
  if (!first || !second) return null;
  const a = first.player, b = second.player;
  if (!PAIR.test(text) || /\b(since|first|1st|rare|compare\w*)\b/.test(text)) return null;
  // Which one throws: the quarterback, or whoever is listed first when neither is.
  const qb = [a, b].find((p) => (p.pos || p.position) === 'QB');
  const rec = qb ? (qb === a ? b : a) : null;
  if (!qb || !rec) return null;
  return { kind: 'pair', passer: { id: qb.id, name: qb.name }, receiver: { id: rec.id, name: rec.name } };
}

export async function pairAnswer(q, env) {
  const { passer, receiver } = q.smart;
  const { store, season } = env;
  const ctx = { season, firstSeason: env.meta.manifest.seasons[0], hasLive: false };
  const plays = await store.shard(`players/${passer.id}`);
  const base = plays.filter((p) => p.passer?.id === passer.id && p.receiver?.id === receiver.id && p.playType === 'pass');
  const scope = q.scope?.kind === 'game' ? { kind: 'season', season } : q.scope || { kind: 'season', season };
  const list = applyFilters(applyScope(base, scope, ctx), q.filters, 'passer');
  const when = [filtersPhrase(q.filters), scopePhrase(scope, ctx)].filter(Boolean).join(' ');
  if (!list.length) return { headline: `${passer.name} hasn’t targeted ${receiver.name} ${when}.`, notes: [], plays: [], empty: true };
  const caught = list.filter((p) => p.complete);
  const yards = caught.reduce((a, p) => a + (p.yards || 0), 0);
  const tds = list.filter((p) => p.touchdown && !p.interception && p.complete).length;
  const picks = list.filter((p) => p.interception).length;
  const pct = Math.round((1000 * caught.length) / list.length) / 10;
  return {
    headline: `${passer.name} has thrown ${plural(list.length, 'pass', 'passes')} to ${receiver.name} ${when}: ${caught.length} caught for ${yards} yards and ${plural(tds, 'touchdown')}.`,
    line: `${pct}% caught${picks ? `, ${plural(picks, 'interception')}` : ''}, ${(yards / list.length).toFixed(1)} yards per target.`,
    notes: ['Counts passes where the quarterback is listed as the passer and the receiver as the target.'],
    plays: list.slice(-8).reverse(),
  };
}
