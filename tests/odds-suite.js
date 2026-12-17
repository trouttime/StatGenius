import { impliedChances, outlook, teamsNamed, isOutlookQuestion } from '../js/ask/odds.js';

// The numbers below are what ESPN returned for DET at MIN (event 401873138) on 2026-12-17.
const summary = {
  header: { competitions: [{ date: '2026-12-21T01:20Z', status: { type: { state: 'pre' } }, competitors: [
    { homeAway: 'home', team: { id: '16', abbreviation: 'MIN', displayName: 'Minnesota Vikings' } },
    { homeAway: 'away', team: { id: '8', abbreviation: 'DET', displayName: 'Detroit Lions' } }] }] },
  pickcenter: [{ provider: { name: 'DraftKings' }, details: 'MIN -4.5', overUnder: 44.5, homeTeamOdds: { moneyLine: -215 }, awayTeamOdds: { moneyLine: 179 } }],
  predictor: { homeTeam: { id: '16', gameProjection: '49.9' }, awayTeam: { id: '8', gameProjection: '49.7' } },
};
export async function run() {
  const fails = []; let count = 0;
  const check = (n, ok, x = '') => { count += 1; if (!ok) fails.push(`odds: ${n} ${x}`); };
  const c = impliedChances(-215, 179);
  // -215 → 215/315 = 68.25%; +179 → 100/279 = 35.84%; scaled to 100 → 65.57 / 34.43
  check('no-vig chances', Math.abs(c.home - 65.57) < 0.05 && Math.abs(c.away - 34.43) < 0.05 && Math.abs(c.home + c.away - 100) < 1e-9, JSON.stringify(c));
  check('even money', Math.abs(impliedChances(-110, -110).home - 50) < 1e-9);
  const o = outlook(summary, '8');
  check('headline names the Lions at 34%', /Lions about a 34% chance/.test(o.headline) && /underdogs/.test(o.headline), o.headline);
  check('line has spread and total', /DraftKings: MIN -4.5 · over\/under 44.5/.test(o.line), o.line);
  check('table rows', o.rows.length === 4 && o.rows[1][1] === '+179' && o.rows[1][2] === '-215' && o.rows[3][1] === '50%', JSON.stringify(o.rows));
  check('disagreement noted', o.notes.some((n) => /disagree/.test(n)));
  const v = outlook(summary, '16');
  check('home view 66%', /Vikings about a 66% chance to beat Detroit/.test(v.headline), v.headline);
  const noLine = outlook({ ...summary, pickcenter: [], predictor: null }, '8');
  check('no data says so', /couldn’t find/.test(noLine.headline));
  const live = outlook({ ...summary, header: { competitions: [{ ...summary.header.competitions[0], status: { type: { state: 'in' } } }] }, winprobability: [{ homeWinPercentage: 0.7, tiePercentage: 0 }] }, '8');
  check('live uses win probability', /live win probability has Detroit Lions at 30%/.test(live.headline), live.headline);
  check('teams named in order', teamsNamed('lions win probability against vikings this week').map((t) => t.abbr).join() === 'DET,MIN');
  check('asks', isOutlookQuestion('lions win probability against vikings this week') && isOutlookQuestion('who wins lions vs vikings'));
  check('declines parlays', !isOutlookQuestion('build me a parlay with the lions') && !isOutlookQuestion('Gibbs rushing yards this season'));
  return { count, failures: fails };
}
