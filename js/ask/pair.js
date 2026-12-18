// A quarterback and a receiver together: "how many passes did Goff throw to St. Brown", "Goff to Gibbs targets".
import { applyScope, applyFilters } from '../engine/query.js';
import { filtersPhrase, scopePhrase, plural } from './describe.js';

const PAIR = /\b(thr(ow|ew|own|ows)|target(s|ed)?|pass(es|ed)? to|connect\w*|complet\w+|caught from|catch\w* from|combo|chemistry|to)\b/;

const TOP = /\b((favorite|favourite|go-?to|top|main|preferred)( (target|receiver|guy|option|weapon))?\b(?=.{0,10}\b(on|in|when|today|this|$))|throw(ing|s|n)? to (the )?most|(favorite|favourite|top|main|go to|number one|no 1) (target|receiver|guy)|who (is|does|has) (he|\w+) (throw|thrown|target)\w* (to )?(the )?most|who (is )?(\w+ )?(throwing|targeting) (to )?(the )?most)\b/;
export function readPair(text, first, second) {
  // "Hurts or Darnold", "compare Egbuka and London": a comparison, not a passer and his receiver.
  if (second && (/\b(vs|versus|or|compare[ds]?|comparison|better|than|who was|who is)\b/.test(text) || (first.player.pos === second.player.pos && first.player.pos === 'QB'))) return null;
  if (first && !second && TOP.test(text) && (first.player.pos || first.player.position) === 'QB') return { kind: 'pair', passer: { id: first.player.id, name: first.player.name }, receiver: null };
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
  let pool = plays;
  let scope = q.scope || { kind: 'season', season };
  if (scope.kind === 'game') {
    // Today's game from the live feed when it's on; otherwise his last game.
    const live = env.live && env.live.plays.some((p) => p.passer?.id === passer.id) ? env.live : null;
    if (live) { pool = live.plays; scope = { kind: 'game', gameId: live.gameId }; ctx.gameLabel = live.state === 'in' ? 'today' : `in ${live.label}`; }
    else { const last = plays.filter((p) => p.passer?.id === passer.id).at(-1); scope = { kind: 'game', gameId: last?.gameId }; ctx.gameLabel = last ? `in Week ${last.week} of ${last.season}` : 'in his last game'; }
  }
  // "Which Lions receiver is Goff's favorite": the team named is his own, not an opponent.
  if (q.filters?.opponent && pool.some((p) => p.passer?.id === passer.id && p.offense === q.filters.opponent)) { q = { ...q, filters: { ...q.filters } }; delete q.filters.opponent; }
  if (!receiver) return topTargets(q, passer, pool, scope, ctx);
  const base = pool.filter((p) => p.passer?.id === passer.id && p.receiver?.id === receiver.id && p.playType === 'pass');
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

// "Who is Goff throwing to the most": his targets, receiver by receiver.
function topTargets(q, passer, pool, scope, ctx) {
  const list = applyFilters(applyScope(pool.filter((p) => p.passer?.id === passer.id && p.playType === 'pass' && p.receiver), scope, ctx), q.filters, 'passer');
  const when = [filtersPhrase(q.filters), scopePhrase(scope, ctx)].filter(Boolean).join(' ');
  if (!list.length) return { headline: `No targeted passes from ${passer.name} ${when}.`, notes: [], plays: [], empty: true };
  const by = new Map();
  for (const p of list) { const r = by.get(p.receiver.id) || by.set(p.receiver.id, { name: p.receiver.name, t: 0, c: 0, y: 0, td: 0 }).get(p.receiver.id); r.t += 1; if (p.complete) { r.c += 1; r.y += p.yards || 0; if (p.touchdown) r.td += 1; } }
  const rows = [...by.values()].sort((a, b) => b.t - a.t || b.y - a.y);
  const share = Math.round((100 * rows[0].t) / list.length);
  return {
    headline: `${passer.name} is throwing to ${rows[0].name} the most ${when}: ${plural(rows[0].t, 'target')} (${share}% of his throws), ${rows[0].c} caught for ${rows[0].y} yards.`,
    table: { head: ['', 'Targets', 'Share', 'Catches', 'Yards', 'TD'], rows: rows.slice(0, 8).map((r) => [r.name, r.t, `${Math.round((100 * r.t) / list.length)}%`, r.c, r.y, r.td]) },
    notes: ['Throwaways and passes with no listed target are left out of the share.'], plays: [],
  };
}
