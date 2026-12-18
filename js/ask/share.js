// "What share of plays are passes", "how often do they run on 3rd down", "what percent of his throws go deep".
// The numerator keeps every condition; the denominator drops the ones that say WHAT is being counted.
import { runQuery } from '../engine/query.js';
import { scopePhrase, filtersPhrase, filterLabel, theTeam, pct, plural } from './describe.js';

export const WHAT = ['playType', 'passLength', 'passLocation', 'runLocation', 'runGap', 'explosive', 'touchdown', 'yardsMin', 'yardsMax'];
// Metrics that already mean a rate of their own.
const OWN_RATE = ['catchRate', 'rzTdRate', 'convRate', 'targetShare', 'rating', 'compPct', 'ypa', 'success', 'epaPerPlay', 'epa', 'cpoe', 'adot', 'yac'];
const ASKS_SHARE = /\bhow much (do|does|did) .*\b(run|pass|throw)\b|\b(percent(age)?|share|rate|ratio|proportion|fraction|how often|how much of)\b/;
export const askedShare = (t) => ASKS_SHARE.test(t);
export const wantsShare = (q) => q.shareWord && !OWN_RATE.includes(q.metric) && WHAT.some((k) => k in q.filters);

const noun = (f) => (f.explosive ? 'explosive plays' : f.touchdown ? 'touchdowns' : f.passLength ? `${f.passLength} passes`
  : f.runLocation || f.runGap ? `runs ${f.runGap ? filterLabel('runGap', f.runGap) : filterLabel('runLocation', f.runLocation)}`
  : f.passLocation ? `passes ${filterLabel('passLocation', f.passLocation)}` : f.playType === 'run' ? 'runs' : f.playType === 'pass' ? 'passes' : 'plays');
const base = { passer: 'pass attempts', rusher: 'carries', receiver: 'targets' };

export function shareAnswer(q, data, notes) {
  const { plays, ctx } = data;
  // A direction or length is a share of that kind of play (left runs out of all runs), so the play type stays in the base.
  const narrows = ['passLength', 'passLocation', 'runLocation', 'runGap'].some((k) => k in q.filters);
  const keys = Object.keys(q.filters).filter((k) => WHAT.includes(k) && !(narrows && k === 'playType'));
  const rest = Object.fromEntries(Object.entries(q.filters).filter(([k]) => !keys.includes(k)));
  const num = runQuery(plays, q, ctx);
  const den = runQuery(plays, { ...q, filters: rest }, ctx);
  // Attempts, not sacks.
  if (q.role === 'passer') den.plays = den.plays.filter((p) => p.playType !== 'sack');
  if (!den.plays.length) return null;
  const team = q.subject.kind === 'team';
  const who = team ? `${theTeam(q.subject.id)}’` : `${q.subject.name}’s`;
  const of = team ? 'their plays' : `${q.role === 'passer' ? 'his' : 'his'} ${base[q.role] || 'plays'}`;
  const kind = q.filters.playType === 'run' ? 'runs' : q.filters.playType === 'pass' ? 'passes' : null;
  const pool = narrows && kind ? kind : team ? 'plays' : base[q.role] || 'plays';
  const where = [filtersPhrase(rest), scopePhrase(q.scope, ctx)].filter(Boolean).join(' ');
  const rate = (100 * num.plays.length) / den.plays.length;
  if (den.plays.length < 10) notes.push(`Small sample (${plural(den.plays.length, 'play')}).`);
  return {
    headline: `${who}${team && !/s$/.test(teamLabel(q)) ? 's' : ''} ${noun(q.filters)} are ${pct(rate)} of ${team ? 'their' : 'his'} ${pool}${where ? ` ${where}` : ''} (${num.plays.length} of ${den.plays.length}).`.replace('’s’', '’'),
    line: `${num.plays.length} of ${den.plays.length}`, notes: notes.filter(Boolean), plays: num.plays, lowSample: den.plays.length < 10,
  };
}
const teamLabel = () => 's';
