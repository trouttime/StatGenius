// Routes a fact question to the right source.
import { recordAnswer, pointsAnswer, resultAnswer, nextAnswer, standingsAnswer, GAME_KEYS } from './games.js';
import { filtersPhrase } from '../describe.js';
import { historyFor } from '../history.js';
import { playerLogAnswer, teamStatAnswer, leadersAnswer, playerStatKey, teamRecentAnswer } from './stats.js';
import { salaryAnswer, injuryAnswer, fetchInjuries } from './people.js';

import { activeSchools } from '../../data/schools.js';
import { conferenceNamed } from '../league.js';

const no = (headline) => ({ headline, notes: [], plays: [], empty: true });

// env: { store, injuries?, today }, info: { meta, season, player, team, college }
export async function factAnswer(q, env, { meta, season, player, team, college }) {
  if (q.topic === 'none') return no(q.message || `I don’t do ${q.what}.`);
  const ctx = { season, firstSeason: meta.manifest.seasons[0], today: env.today(), teamNames: college ? meta.manifest.teamNames : null };
  if (q.topic === 'injury') {
    if (college) return no('I don’t have injury reports for college teams.');
    try { return injuryAnswer(player, player?.team || team, await (env.injuries || fetchInjuries)()); } catch { return no('I couldn’t reach the injury report just now.'); }
  }
  if (meta.noData) return no('That needs the stats files, which aren’t built yet.');
  let games = meta.games;
  if (['record', 'result', 'points'].includes(q.topic) && !player) {
    const hist = await historyFor(q, env.store, meta, team);
    if (hist) { games = hist.games; ctx.firstSeason = hist.first; }
  }
  const own = player?.team || team;
  // A record or score can only be split by what a game has once: a filter about single plays would be ignored, so say so.
  if (['record', 'result', 'points'].includes(q.topic) && !player) {
    const bad = Object.keys(q.filters || {}).filter((k) => !GAME_KEYS.includes(k) && k !== 'playType' && k !== 'team');
    if (bad.length) return no(`I can’t split ${q.topic === 'points' ? 'points' : 'a record'} ${filtersPhrase(Object.fromEntries(bad.map((k) => [k, q.filters[k]])))} yet. Records can be split by home or road, opponent, month, weekday, division, playoffs, rest and weather.`);
  }
  if (q.topic === 'record') return recordAnswer(q, games, team, ctx);
  if (q.topic === 'result') return resultAnswer(q, games, team, ctx);
  if (q.topic === 'next') return nextAnswer(q, games, own, ctx);
  if (q.topic === 'standings') return standingsAnswer(q, games, own, ctx, q.said);
  if (q.topic === 'points' && !player) return pointsAnswer(q, games, team, ctx, q.allowed);
  if (college && q.topic === 'salary') return no('College players don’t have published contracts.');
  if (college && ['snaps', 'puntReturns', 'kickReturns', 'xp'].includes(q.stat)) return no('The college play-by-play doesn’t record that.');
  if (q.topic === 'salary') return salaryAnswer(player, own, await env.store.file('meta/contracts'), meta.players);

  const stat = q.topic === 'points' ? 'points' : q.stat;
  const year = q.scope.kind === 'season' ? q.scope.season : season;
  if (q.topic === 'log' && player && !q.leader) {
    return playerLogAnswer({ ...q, stat }, player, await env.store.file(`log/${player.id}`), games, ctx);
  }
  const totals = await env.store.file(`season/${year}`);
  if (!totals) return no(`I don’t have totals for ${year}.`);
  const weeks = Math.max(1, ...totals.teams.filter((r) => r[3] === 'REG').map((r) => games.get(r[0])?.week || 1));
  const conf = college ? conferenceNamed(q.said) : null;
  const pool = college ? new Set(activeSchools().filter((s) => !conf || s.conf === conf).map((s) => s.abbr)) : null;
  if (pool) pool.label = conf ? `the ${conf}` : 'the Power 4 and Notre Dame';
  const ask = { ...q, stat };
  if (player && !q.leader) return leadersAnswer({ ...ask, stat: playerStatKey(stat) || { passer: 'passYards', rusher: 'rushYards', receiver: 'recYards' }[q.role] }, totals, year, weeks, { player, pool });
  // "Who leads ..." is about players unless it asks about teams.
  if (q.leader && !/\bwhich team\b|\bwhat team\b/.test(q.said)) return leadersAnswer(ask, totals, year, weeks, { team: q.league ? null : team, pool });
  if (['game', 'lastN'].includes(q.scope.kind)) return teamRecentAnswer(ask, team, totals, games);
  return teamStatAnswer(ask, team, totals, games, year, pool);
}
