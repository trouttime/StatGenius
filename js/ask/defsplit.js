// A defender in a situation: "Hutchinson sacks on 3rd down when the Lions are winning", "Branch tackles in the 4th quarter after a big play".
// Counted snap by snap from the defenders listed on each play, then turned into rates against the snaps he could have made them on.
import { applyFilters, linkPrevious } from '../engine/query.js';
import { filtersPhrase } from './describe.js';

const GAME_ONLY = new Set(['home', 'away', 'opponent', 'week', 'month', 'roof', 'surface', 'primetime', 'weather', 'division', 'prevResult', 'afterLoss', 'afterWin', 'rest']);
// Score words are said from the defender's side; plays store the offense's score difference.
function flipScore(f) {
  const out = { ...f };
  if (f.scoreState) out.scoreState = { leading: 'trailing', trailing: 'leading', tied: 'tied' }[f.scoreState];
  if (f.trailBy != null) { out.leadBy = f.trailBy; delete out.trailBy; }
  if (f.leadBy != null) { out.trailBy = f.leadBy; delete out.leadBy; }
  return out;
}

export async function defenderSplit(q, { store, meta, season, player }) {
  const f = q.filters || {};
  const playLevel = Object.keys(f).filter((k) => !GAME_ONLY.has(k));
  if (!playLevel.length) return null;
  const log = await store.file(`log/${player.id}`).catch(() => null);
  if (!log) return null;
  const scope = q.scope || { kind: 'season', season };
  const inScope = (s) => (scope.kind === 'career' ? true : scope.kind === 'seasons' ? s >= scope.from && (!scope.to || s <= scope.to) : s === (scope.season || season));
  const pairs = new Set();
  for (const [gameId, team] of log) { const g = meta.games.get(gameId); if (g && g.type === 'REG' && inScope(g.season)) pairs.add(`${team}_${g.season}`); }
  if (scope.kind === 'game') pairs.add(`${player.team}_${season}`);
  const plays = (await Promise.all([...pairs].map((k) => store.shard(`teams/${k}`).catch(() => [])))).flat();
  if (!plays.length) return null;
  if (!plays.some((p) => p.defenders)) return { headline: 'Defender-by-play data is still being built. Try again after tonight’s data update.', notes: [], plays: [], empty: true };
  const teamOf = new Set([...pairs].map((k) => k.split('_')[0]));
  let mine = plays.filter((p) => teamOf.has(p.defense) && p.seasonType === 'REG');
  if (scope.kind === 'game') { const last = mine.filter((p) => p.defenders?.some((d) => d.id === player.id)).at(-1); mine = mine.filter((p) => p.gameId === last?.gameId); }
  if (f.after) linkPrevious(mine);
  const kind = /\b(runs?|rush(es|ing)?)\b/.test(q.said || '') ? 'run' : /\b(pass(es|ing)?|dropbacks?)\b/.test(q.said || '') ? 'pass' : null;
  const snaps = applyFilters(mine, flipScore(f), 'offense').filter((p) => !kind || (kind === 'run' ? p.playType === 'run' : ['pass', 'sack', 'scramble'].includes(p.playType)));
  const count = (code) => snaps.reduce((n, p) => n + (p.defenders || []).filter((d) => d.id === player.id).reduce((m, d) => m + [...d.code].filter((c) => code.includes(c)).length, 0), 0);
  const sacks = snaps.reduce((n, p) => n + (p.defenders || []).filter((d) => d.id === player.id).reduce((m, d) => m + (d.code.includes('s') ? 1 : d.code.includes('h') ? 0.5 : 0), 0), 0);
  const tackles = count('ta'); const hits = count('q'); const ints = count('i'); const tfl = count('l'); const pd = count('d'); const ff = count('f');
  const dropbacks = snaps.filter((p) => p.playType === 'pass' || p.playType === 'sack' || p.playType === 'scramble').length;
  const runs = snaps.filter((p) => p.playType === 'run').length;
  const involved = snaps.filter((p) => p.defenders?.some((d) => d.id === player.id)).length;
  const when = [filtersPhrase(f), scope.kind === 'career' ? 'since 2010' : scope.kind === 'game' ? 'in his last game' : scope.kind === 'seasons' ? `since ${scope.from}` : `in ${scope.season || season}`].filter(Boolean).join(' ');
  const rate = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '—');
  const ask = q.stat || '';
  const pl = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
  const lead = /sack|^sk/.test(ask) ? `${pl(sacks, 'sack')} on ${dropbacks} dropbacks (${rate(sacks, dropbacks)})`
    : /qbh|hit|pressure/.test(ask) ? `${pl(hits, 'QB hit')} on ${dropbacks} dropbacks (${rate(hits, dropbacks)})`
      : /int/.test(ask) ? `${pl(ints, 'interception')} and ${`${pd} pass${pd === 1 ? '' : 'es'}`} defended on ${dropbacks} dropbacks`
        : `${pl(tackles, 'tackle')}, ${tfl} for loss`;
  return {
    headline: `${player.name}${kind === 'run' ? ' against the run' : kind === 'pass' ? ' against the pass' : ''} ${when}: ${lead}.`,
    table: { head: ['', 'Count', 'Rate'], rows: [['Opponent snaps', snaps.length, ''], ['Sacks', fmt(sacks), `${rate(sacks, dropbacks)} of dropbacks`], ['QB hits', hits, `${rate(hits, dropbacks)} of dropbacks`],
      ['Tackles', tackles, `${rate(tackles, snaps.length)} of snaps`], ['Tackles for loss', tfl, `${rate(tfl, runs)} of runs`], ['Interceptions', ints, ''], ['Passes defended', pd, ''], ['Forced fumbles', ff, ''], ['Snaps he shows up on', involved, rate(involved, snaps.length)]] },
    notes: ['Counted from the defenders listed on each play. Rates are against every opponent snap in that situation while his team was on defense, not his own snap count (that isn’t recorded play by play).', 'Half sacks count as 0.5.'],
    plays: [],
  };
}
const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
