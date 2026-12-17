// Fills bags of counts for a player or team, from box scores or by counting plays.
import { pick } from '../facts/stats.js';
import { teamGames } from '../facts/games.js';
import { applyFilters, applyScope } from '../../engine/query.js';
import { isRushPlay, isExplosive, isSuccess } from '../../engine/metrics.js';

const bump = (bag, key, v = 1) => { bag[key] = (bag[key] || 0) + v; };
export const merge = (bags) => bags.reduce((out, b) => { for (const [k, v] of Object.entries(b)) bump(out, k, v); return out; }, {});

// Box rows carry their game so they can be grouped: { g, stats }.
export function playerBoxRows(log, games, q, ctx) {
  return pick(log || [], games, q, ctx).map((r) => ({ g: r.g, stats: { ...r.stats, games: 1, apy: 0 } }));
}

export function teamBoxRows(seasons, games, team, q, ctx) {
  const byKey = new Map();
  for (const s of seasons) for (const [g, t, opp, , stats] of s.teams) byKey.set(`${g}|${t}`, { opp, stats });
  return teamGames(games, team, q, ctx).map((side) => {
    const mine = byKey.get(`${side.g.id}|${team}`);
    if (!mine) return null;
    const other = byKey.get(`${side.g.id}|${mine.opp}`)?.stats || {};
    const base = q.side === 'defense' ? other : mine.stats;
    // A defense's sacks and interceptions are its own; everything "allowed" is the opponent's.
    const own = q.side === 'defense' ? { sk: mine.stats.sk, dint: mine.stats.dint, tfl: mine.stats.tfl, solo: mine.stats.solo, twa: mine.stats.twa, ast: mine.stats.ast, qbh: mine.stats.qbh, pd: mine.stats.pd, ff: mine.stats.ff } : {};
    return { g: side.g, stats: { ...base, ...own, pf: side.us, pa: side.them, oppfuml: other.fuml || 0, games: 1,
      wins: side.result === 'W' ? 1 : 0, losses: side.result === 'L' ? 1 : 0 } };
  }).filter(Boolean);
}

// Count one play into a bag, from one player's or one offense's point of view.
function count(bag, p, id) {
  const mine = (who) => (id ? who?.id === id : true);
  if (isRushPlay(p) && mine(p.rusher) && (id || p.playType !== 'kneel')) {
    bump(bag, 'car'); bump(bag, 'ryds', p.yards); if (p.touchdown && !p.fumbleLost) bump(bag, 'rtd');
  }
  if (p.playType === 'pass') {
    if (mine(p.passer)) {
      bump(bag, 'att'); if (p.complete) { bump(bag, 'cmp'); bump(bag, 'pyds', p.yards); if (p.touchdown) bump(bag, 'ptd'); }
      if (p.interception) bump(bag, 'int');
    }
    if (p.receiver && mine(p.receiver)) {
      bump(bag, 'tgt'); if (p.complete) { bump(bag, 'rec'); bump(bag, 'recyds', p.yards); if (p.touchdown) bump(bag, 'rectd'); }
    }
  }
  if (p.playType === 'sack' && mine(p.passer)) bump(bag, 'sacked');
  bump(bag, 'plays');
  // Kept by kind of play too, so "per carry" only counts what happened on carries.
  const kinds = [''];
  if (isRushPlay(p) && mine(p.rusher)) kinds.push('r');
  if (p.playType === 'pass' && p.receiver && mine(p.receiver)) kinds.push('c');
  if (['pass', 'sack'].includes(p.playType) && mine(p.passer)) kinds.push('p');
  for (const k of kinds) {
    if (p.firstDown) bump(bag, `${k}fd`);
    if (isExplosive(p)) bump(bag, `${k}expl`);
    if (isSuccess(p)) bump(bag, `${k}succ`);
    bump(bag, `${k}epa`, p.epa || 0);
  }
  bump(bag, 'air', p.playType === 'pass' ? p.airYards || 0 : 0);
  bump(bag, 'yac', p.complete ? p.yac || 0 : 0);
}

// plays → one bag per game, after the question's filters and time span.
export function playRows(plays, q, ctx, { id = null, team = null }) {
  const side = q.side === 'defense' ? 'defense' : 'offense';
  const relevant = plays.filter((p) => ['run', 'pass', 'sack', 'scramble', 'kneel'].includes(p.playType)
    && (id ? [p.rusher?.id, p.passer?.id, p.receiver?.id].includes(id) : p[side] === team));
  const chosen = applyFilters(applyScope(relevant, q.scope, ctx), q.filters, side === 'defense' && !id ? 'defense' : 'offense');
  const rows = new Map();
  for (const p of chosen) {
    const row = rows.get(p.gameId) || rows.set(p.gameId, { g: { id: p.gameId, season: p.season, week: p.week, date: p.date }, stats: { games: 1 } }).get(p.gameId);
    count(row.stats, p, id);
  }
  return [...rows.values()].sort((a, b) => String(a.g.date).localeCompare(String(b.g.date)));
}
