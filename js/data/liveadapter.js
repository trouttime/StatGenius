// Converts a live game into the same conventions as historical plays (team codes, nflverse player ids).
import { conditions } from './nflverse.js';
import { isScrimmage } from './schema.js';
import { liveEpa } from '../engine/ep.js';

export const toCode = (abbr) => ({ LAR: 'LA', WSH: 'WAS' }[abbr] || abbr);

// College history uses ESPN's athlete id; a name from play text that matched no roster falls back to the name.
export const collegeId = (id, name) => (/^\d+$/.test(String(id ?? '')) ? `c${id}`
  : name ? `c-${name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '')}` : null);

export function adaptLive(game, meta) {
  const nfl = game.league === 'nfl';
  const code = { [game.home.id]: toCode(game.home.abbr), [game.away.id]: toCode(game.away.abbr) };
  const byEspn = new Map(nfl && meta ? meta.players.filter((p) => p.espn).map((p) => [p.espn, p]) : []);
  const who = (w) => (w ? { id: nfl ? byEspn.get(w.id)?.id || w.id : collegeId(w.id, w.name) || w.id, name: w.name } : null);
  const hist = meta ? [...meta.games.values()].find((g) => g.espn === game.id) : null;
  const g = hist || { home: code[game.home.id], away: code[game.away.id], date: game.date?.slice(0, 10), roof: null, surface: null };
  const plays = game.plays.filter((p) => !p.noPlay && !p.twoPoint && (isScrimmage(p) || p.playType === 'fg' || p.playType === 'punt'))
    .map((p) => {
      const epa = nfl ? liveEpa(meta?.ep, p, String(p.end?.team?.id) === p.offense) : null;
      const passLike = ['pass', 'spike', 'sack'].includes(p.playType);
      const off = p.offense === game.home.id ? p.homeScore : p.awayScore;
      const def = p.offense === game.home.id ? p.awayScore : p.homeScore;
      return {
        ...p, ...conditions(g), gameId: hist?.id || game.id, season: game.season, week: game.week, date: g.date,
        offense: code[p.offense], defense: code[p.defense], home: g.home, away: g.away, isHome: p.offense === game.home.id,
        // The feed reports the score after the play; take a scoring play's own points back out.
        scoreDiff: off - def - (p.touchdown ? (p.interception || p.fumbleLost ? -6 : 6) : 0),
        rusher: passLike ? null : who(p.rusher), passer: who(p.passer), receiver: who(p.receiver),
        airYards: null, yac: null, cpoe: null, epa, epaEstimated: epa != null, success: epa == null ? null : epa > 0, drive: null,
      };
    });
  let drive = 0;
  const driveOf = new Map();
  for (const d of game.drives) { drive += 1; for (const p of d.plays) driveOf.set(p.id, drive); }
  for (const p of plays) p.drive = driveOf.get(p.id);
  return { plays, teams: Object.values(code), gameId: hist?.id || game.id, inHistory: false, state: game.state,
    label: `${g.away} at ${g.home}`, date: g.date,
    scores: [game.away, game.home].map((x) => ({ code: toCode(x.abbr), score: x.score })), ids: [game.away.id, game.home.id], period: game.period, clock: game.clock };
}
