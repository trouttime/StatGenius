// The player-value and injury-impact model on a tiny made-up league, so its arithmetic is checked by hand.
import { playerValues, injuryImpact } from '../js/ask/analyst/impact.js';
import { rankTeams, teamValue, gameLog, show } from '../js/ask/analyst/teams.js';
import { route, teamsIn } from '../js/ask/analyst/route.js';
import { runMore, teamCode } from '../js/ask/analyst/more.js';

export async function runAnalyst() {
  const failures = []; let count = 0;
  const t = (name, got, want) => { count += 1; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(want === got ? got : got)}`); };
  const near = (name, got, want, tol = 0.01) => { count += 1; if (Math.abs(got - want) > tol) failures.push(`${name}: expected ${want}, got ${got}`); };
  // Team AAA runs one game: QB Q passes to R (epa 1.0 x10), runner B rushes (epa 0.5 x10). Team BBB just has plays so baselines exist.
  const plays = [];
  for (let i = 0; i < 10; i++) plays.push({ gameId: 'g1', offense: 'AAA', playType: 'pass', epa: 1.0, passer: { id: 'Q' }, receiver: { id: 'R' }, defenders: [] });
  for (let i = 0; i < 10; i++) plays.push({ gameId: 'g1', offense: 'AAA', playType: 'run', epa: 0.5, rusher: { id: 'B' }, defenders: [] });
  for (let i = 0; i < 20; i++) plays.push({ gameId: 'g2', offense: 'BBB', playType: 'run', epa: 0, rusher: { id: 'Z' }, defenders: [] });
  const totals = [['Q', 'Quarterback One', 'QB', 'AAA', { games: 1, osn: 20 }], ['R', 'Receiver One', 'WR', 'AAA', { games: 1, osn: 20 }],
    ['B', 'Back One', 'RB', 'AAA', { games: 1, osn: 10 }], ['T1', 'Tackle One', 'T', 'AAA', { games: 1, osn: 20 }], ['Z', 'Zed', 'RB', 'BBB', { games: 1, osn: 20 }]];
  const v = playerValues(plays, totals);
  near('QB owns the dropback EPA', v.get('Q').value, 10.0, 0.01);
  near('receiver gets 40% of pass EPA', v.get('R').value, 4.0, 0.01);
  near('runner gets his rush EPA per game', v.get('B').value, 5.0, 0.01);
  near('full-time lineman valued by snaps', v.get('T1').value, 0.35 * v.get('T1').usage, 0.001);
  t('usage is capped at 1', v.get('Q').usage <= 1, true);

  const players = [{ id: 'Q', name: 'Quarterback One', team: 'AAA', pos: 'QB', last: 2026 }, { id: 'R', name: 'Receiver One', team: 'AAA', pos: 'WR', last: 2026, espn: '77' },
    { id: 'B', name: 'Back One', team: 'AAA', pos: 'RB', last: 2026 }, { id: 'Z', name: 'Zed', team: 'BBB', pos: 'RB', last: 2026 }];
  const inj = [{ team: 'AAA', name: 'Quarterback One', status: 'Out' }, { team: 'AAA', espn: '77', name: 'Different Spelling', status: 'Questionable' },
    { team: 'AAA', name: 'Back One', status: 'Active' }, { team: 'BBB', name: 'Zed', status: 'Out' }, { team: 'BBB', name: 'Nobody Known', status: 'Out' }];
  const rows = injuryImpact(inj, players, v, ['AAA', 'BBB']);
  t('worst team first', rows[0].team, 'AAA');
  near('QB out: value x (1 - 45% replacement)', rows[0].items.find((i) => i.name === 'Quarterback One').impact, 10 * 0.55, 0.01);
  near('questionable counts 35%, matched by ESPN id', rows[0].items.find((i) => i.name === 'Receiver One').impact, 4 * 0.65 * 0.35, 0.01);
  t('active players ignored', rows[0].items.some((i) => i.name === 'Back One'), false);
  t('zero-value and unknown players ignored', rows[1].items.length, 0);
  t('ranks assigned', rows.map((r) => r.rank), [1, 2]);

  // Team rankings: AAA's offense averages +0.5 EPA, BBB's 0, so AAA ranks 1 on offense, and AAA's defence (it allowed BBB 0) ranks 1.
  const tp = [];
  for (let i = 0; i < 50; i++) { tp.push({ gameId: 'g1', week: 1, offense: 'AAA', defense: 'BBB', playType: 'pass', epa: 0.5, down: 3, yardline100: 10, quarter: 4, scoreDiff: -3, success: true, firstDown: true, yards: 25 }); tp.push({ gameId: 'g1', week: 1, offense: 'BBB', defense: 'AAA', playType: 'run', epa: 0, down: 1, yardline100: 60, quarter: 2, scoreDiff: 0, success: false, yards: 2 }); }
  const ro = rankTeams(tp, ['AAA', 'BBB'], 'offense', 'epa');
  t('offense ranked best first', ro.map((r) => r.team), ['AAA', 'BBB']);
  near('offense value is the mean EPA', ro[0].value, 0.5, 0.001);
  t('defence ranked by what it allowed', rankTeams(tp, ['AAA', 'BBB'], 'defense', 'epa').map((r) => r.team), ['AAA', 'BBB']);
  t('situation filter: third down only AAA has plays', rankTeams(tp, ['AAA', 'BBB'], 'offense', 'conversion', 'third').map((r) => r.team), ['AAA']);
  near('conversion rate on third down', teamValue(tp, 'AAA', 'offense', 'conversion', 'third').value, 100, 0.001);
  near('explosive rate: 25-yard passes', teamValue(tp, 'AAA', 'offense', 'explosive').value, 100, 0.001);
  t('too few plays gives nothing', teamValue(tp.slice(0, 3), 'AAA', 'offense', 'epa'), null);
  t('turnover rate sorts lowest as best', rankTeams(tp, ['AAA', 'BBB'], 'offense', 'turnovers').length, 2);
  t('format EPA and rate', [show('epa', 0.5), show('success', 40)], ['+0.50', '40.0%']);
  t('game log by week', gameLog(tp, 'AAA').map((g) => [g.week, g.opp, g.off, g.def]), [[1, 'BBB', 0.5, 0]]);
  t('team names resolve', teamCode('Lions', ['DET']), 'DET');
  const tm = await runMore('team_rank', { metric: 'epa', side: 'offense', team: 'AAA' }, { teams: ['AAA', 'BBB'], plays: tp, values: new Map(), meta: { players: [] }, season: 2026 });
  t('tool with an unknown team code still ranks the league', tm.headline.includes('lead the league'), true);

  // Question routing (rules, no model).
  const r = (q, o = {}) => route(q, { followed: 'DET', ...o });
  t('strengths -> profile for our team', r('what are our strengths and weaknesses')?.[0], { name: 'team_profile', args: { team: 'DET' } });
  t('two teams -> compare', r('lions vs bears who is better')?.[0].name, 'team_compare');
  t('best defense -> rank', r('who has the best defense')?.[0], { name: 'team_rank', args: { metric: 'epa', side: 'defense', situation: undefined, team: undefined, n: 10 } });
  t('our secondary on third down', r('how bad is our secondary on third down')?.[0].args.situation, 'third');
  t('trend', r('are we getting better on defense')?.[0].name, 'team_trend');
  t('most valuable -> player rank', r('who is our most valuable player')?.[0].name, 'player_rank');
  t('quarterback position read', r('who is the most valuable quarterback')?.[0].args.pos, 'QB');
  t('a player question is left to the parser', r('how good is goff', { hasPlayer: true }), null);
  t('a plain stat question is left alone', r('how many sacks do the lions have'), null);
  t('all-time history is left to the parser', r('lions vs packers all time'), null);
  t('compare keeps the side asked', r('lions or bears better defense')?.[0].args.side, 'defense');
  t('teams found in order', teamsIn('lions or bears'), ['DET', 'CHI']);
  return { count, failures };
}
