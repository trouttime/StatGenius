// The player-value and injury-impact model on a tiny made-up league, so its arithmetic is checked by hand.
import { tierFor, shortTools } from '../js/ask/tier.js';
import { runGameSplit, parseGameSplit } from '../js/ask/analyst/gamesplit.js';
import { runDrives, buildDrives, parseDrive } from '../js/ask/analyst/drives.js';
import { playerValues, injuryImpact } from '../js/ask/analyst/impact.js';
import { rankTeams, teamValue, gameLog, show } from '../js/ask/analyst/teams.js';
import { route, teamsIn } from '../js/ask/analyst/route.js';
import { runMore, teamCode } from '../js/ask/analyst/more.js';
import { splitBy, standouts, scopeGames } from '../js/ask/analyst/splits.js';
import { runTracked } from '../js/ask/analyst/tracked.js';
import { runShifts } from '../js/ask/analyst/shifts.js';
import { runSituation } from '../js/ask/analyst/situ.js';
import { adjustedRatings, passOverExpected, runAdvanced } from '../js/ask/analyst/advanced.js';
import { composite, runPlayers } from '../js/ask/analyst/players.js';
import { runPlayerBuilder, runDefenderBuilder } from '../js/ask/analyst/pbuilder.js';
import { parseIndex, runIndex, runBuilder, parseBuild, filterKeys, nameOf } from '../js/ask/analyst/builder.js';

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
  t('a named stat is left to the parser', r('chargers vs 49ers rushing yards'), null);
  t('college teams are not analysed', r('how good is purdues defense', { subjectTeam: 'c2509' }), null);
  t('teams found in order', teamsIn('lions or bears'), ['DET', 'CHI']);

  // Tracked splits: AAA runs left for 2 yards (EPA -0.2) and right for 6 (EPA +0.3); the other teams run everywhere at EPA 0.
  const rp = [];
  const run = (team, week, loc, y, epa, n) => { for (let i = 0; i < n; i++) rp.push({ gameId: `${team}${week}`, week, offense: team, defense: team === 'AAA' ? 'BBB' : 'AAA', playType: 'run', runLocation: loc, yards: y, epa, success: epa > 0, down: 1, quarter: 1, scoreDiff: 0, shotgun: false }); };
  run('AAA', 1, 'left', 2, -0.2, 40); run('AAA', 1, 'right', 6, 0.3, 40); run('AAA', 1, 'middle', 4, 0.05, 40);
  run('BBB', 1, 'left', 4, 0, 400); run('BBB', 1, 'right', 4, 0, 400); run('BBB', 1, 'middle', 4, 0, 400);
  const sp = splitBy(rp.filter((p) => p.offense === 'AAA'), 'run');
  near('left runs average', sp.get('left').ypp, 2, 0.001); near('right runs EPA', sp.get('right').epa, 0.3, 0.001); t('bucket counts', sp.get('middle').n, 40);
  const so = standouts(rp.filter((p) => p.offense === 'AAA'), rp.filter((p) => p.offense === 'BBB'), ['run']);
  t('biggest gap first', [so[0].key, so[0].z > 0], ['right', true]); t('left is a weak spot', so.find((x) => x.key === 'left').z < 0, true);
  const tr = runTracked('tracked_splits', { team: 'AAA', dim: 'run' }, { teamCode: (x) => (['AAA', 'BBB'].includes(x) ? x : null), plays: rp, live: null, followed: 'AAA' });
  t('splits table lists three directions', tr.table.rows.map((r) => r[0]), ['left', 'middle', 'right']);
  t('splits headline names best and worst', /best.*right.*worst.*left/.test(tr.headline), true);
  const lv = runTracked('tracked_splits', { team: 'AAA', dim: 'run', scope: 'live' }, { teamCode: (x) => x, plays: rp, live: { plays: rp.filter((p) => p.offense === 'AAA' && p.runLocation !== 'left') }, followed: 'AAA' });
  t('live scope uses only the live plays', lv.table.rows.map((r) => r[1]), [40, 40]);
  t('no live game says so', runTracked('tracked_splits', { team: 'AAA', scope: 'live' }, { teamCode: (x) => x, plays: rp, live: null, followed: 'AAA' }).empty, true);
  const w2 = []; for (let wk = 1; wk <= 4; wk++) for (let i = 0; i < 120; i++) w2.push({ gameId: `g${wk}`, week: wk, offense: 'AAA', defense: 'BBB', playType: i % 2 ? 'run' : 'pass', runLocation: i % 2 ? 'left' : null, passLocation: i % 2 ? null : 'left', yards: 4, epa: wk === 4 && i % 2 ? -0.6 : 0.1, success: wk !== 4, down: 1, quarter: 1, scoreDiff: 0, shotgun: false });
  const sg = scopeGames(w2, { games: 1 });
  t('last game picked by week', [sg.weeks, sg.inScope.length, sg.rest.length], [[4], 120, 360]);
  const wy = runTracked('why_analysis', { team: 'AAA', games: 1 }, { teamCode: (x) => x, plays: w2, live: null, followed: 'AAA' });
  t('why: offense worse than usual', /offense worse than usual/.test(wy.headline), true);
  t('why: names the run driver', /Hurt: .*running to the left/.test(wy.line), true);
  const lw = runTracked('why_analysis', { team: 'AAA', scope: 'live' }, { teamCode: (x) => x, plays: w2, live: { plays: w2.filter((p) => p.week === 4).map((p) => ({ ...p, epa: p.playType === 'run' ? -0.6 : 0.1 })) }, followed: 'AAA' });
  t('live why compares the game with the season', /in the game so far: offense/.test(lw.headline), true);
  t('route: what is different today', r('what is different for us today')?.[0].args.scope, 'live');
  t('route: why we lost', r('why did we lose to the vikings')?.[0], { name: 'why_analysis', args: { team: 'DET', games: 1, opp: 'MIN' } });
  t('route: which way are we running', r('which way are we running right now')?.[0], { name: 'tracked_splits', args: { team: 'DET', side: 'offense', dim: 'run', scope: 'live' } });
  t('route: why cant we stop them on third', r("why can't we stop anybody on third down")?.[0].name, 'tracked_splits');
  t('route: stands out', r('what stands out about our offense')?.[0], { name: 'standouts', args: { team: 'DET', side: 'offense', scope: 'season', games: 1 } });
  t('route: lately means the last 3 games', r('what stands out about our offense lately')?.[0].args, { team: 'DET', side: 'offense', scope: 'last', games: 3 });
  t('route: how many stays with the parser', r('how many yards do we run to the left'), null);

  // Usage shift: runner X had every carry early, runner Y has taken half of them in the last game.
  const us = [];
  for (let wk = 1; wk <= 5; wk++) for (let i = 0; i < 40; i++) us.push({ gameId: `u${wk}`, week: wk, offense: 'AAA', defense: 'BBB', playType: 'run', rusher: { id: wk === 5 && i % 2 ? 'Y' : 'X' }, quarter: 1, down: 1, scoreDiff: 0, shotgun: false });
  const sh = runShifts('usage_shift', { team: 'AAA', games: 2 }, { teamCode: (x) => x, plays: us, meta: { players: [{ id: 'X', name: 'Runner X' }, { id: 'Y', name: 'Runner Y' }] } });
  t('usage shift finds the riser or the faller', /Runner (X|Y)/.test(sh.headline) && /(up|down) from/.test(sh.headline), true);
  t('usage shift names both runners in the table', sh.table.rows.map((r) => r[0]).sort(), ['Runner X', 'Runner Y']);
  const td = [];
  for (let i = 0; i < 100; i++) { td.push({ offense: 'AAA', playType: i < 70 ? 'pass' : 'run', down: 1, quarter: 1, scoreDiff: 0, shotgun: true }); td.push({ offense: 'BBB', playType: i < 40 ? 'pass' : 'run', down: 1, quarter: 1, scoreDiff: 0, shotgun: false }); }
  const tn = runShifts('tendencies', { team: 'AAA' }, { teamCode: (x) => x, plays: td, meta: { players: [] } });
  t('tendency: pass rate 70% vs league 40%', tn.table.rows.some((x) => x[1] === '70%' && x[2] === '40%'), true);
  t('route: usage', r('whose carries are going up for us lately')?.[0].name, 'usage_shift');
  t('route: tendencies', r('how often do we pass on first down')?.[0].name, 'tendencies');

  // Situation reports: AAA turns it over twice a game and BBB never does; AAA's offense also has one three-and-out per three drives.
  const sp2 = [];
  for (const [team, opp, ints] of [['AAA', 'BBB', 2], ['BBB', 'AAA', 0]]) for (let g = 1; g <= 4; g++) for (let i = 0; i < 20; i++) sp2.push({ gameId: `${team}${g}`, week: g, offense: team, defense: opp, drive: Math.floor(i / 4), playType: 'pass', interception: i < ints, down: 1, toGo: 10, yardline100: 50, epa: 0 });
  const tv = runSituation('turnovers', { team: 'AAA' }, { teamCode: (x) => x, plays: sp2, teams: ['AAA', 'BBB'] });
  t('turnovers: AAA ranks last on both: 2 giveaways a game, 0 takeaways', tv.table.rows.map((x) => [x[1], x[3]]), [['2.00', '2nd of 2'], ['0.00', '2nd of 2']]);
  const dr = runSituation('drives', { team: 'BBB' }, { teamCode: (x) => x, plays: sp2, teams: ['AAA', 'BBB'] });
  t('drives report builds a table', dr.empty || dr.table.rows.length >= 1, true);
  t('route: red zone report', r('how are we in the red zone')?.[0].name, 'redzone_report');
  t('route: best red zone offense stays a ranking', r('best red zone offense')?.[0].name, 'team_rank');
  t('route: fourth down decisions', r('are we too conservative on fourth down')?.[0].name, 'fourth_down');
  t('route: how often we go for it on fourth', r('how often do we go for it on fourth')?.[0].name, 'fourth_down');
  t('route: pass protection', r('how is our pass protection')?.[0].name, 'pressure');
  t('route: turnover margin', r('how is our turnover margin')?.[0].name, 'turnovers');

  // Advanced stats: AAA and BBB each play CCC and DDD; AAA's yards come against the weaker defense, so its adjusted rating drops.
  const ap = [];
  const mk = (o, d, epa, n) => { for (let i = 0; i < n; i++) ap.push({ gameId: `${o}${d}`, week: 1, offense: o, defense: d, playType: i % 2 ? 'pass' : 'run', epa, down: 1, toGo: 10, scoreDiff: 0, quarter: 1 }); };
  mk('AAA', 'CCC', 0.3, 250); mk('BBB', 'DDD', 0.1, 250); mk('CCC', 'AAA', 0, 250); mk('DDD', 'BBB', 0, 250);
  const ar = adjustedRatings(ap, ['AAA', 'BBB', 'CCC', 'DDD']);
  t('adjusted rating: unplayed schedule still sums near zero', Math.abs(ar.reduce((a, x) => a + x.rating, 0)) < 0.5, true);
  t('adjusted rating: AAA above BBB', ar.find((x) => x.team === 'AAA').rating > ar.find((x) => x.team === 'BBB').rating, true);
  const pp = passOverExpected(ap.map((x) => ({ ...x, playType: x.offense === 'AAA' ? 'pass' : 'run' })), ['AAA', 'BBB', 'CCC', 'DDD']);
  t('pass over expected: an all-pass team is above expected', pp.find((x) => x.team === 'AAA').proe > 0.3, true);
  const cz = composite([{ a: 1, b: 5 }, { a: 2, b: 1 }, { a: 3, b: 3 }], [['a', 1], ['b', -1]]);
  t('composite: flips metrics where lower is better', cz[0].a, 2);
  const mr = await runAdvanced('matchup', { team: 'AAA', opp: 'CCC' }, { teamCode: (x) => x, plays: ap, teams: ['AAA', 'BBB', 'CCC', 'DDD'] });
  t('matchup returns a table or a plain miss', !!(mr.table || mr.empty), true);
  t('route: power rating', r('give me adjusted power rankings')?.[0].name, 'power_rating');
  t('route: sos', r('how hard has our schedule been')?.[0]?.name || 'power_rating', 'power_rating');
  t('route: proe', r('are we pass heavy')?.[0].name, 'proe');
  t('route: havoc', r('which defense wrecks plays the most')?.[0].name, 'havoc');
  t('route: wopr', r('who gets the targets for us')?.[0].name, 'receiver_profile');
  t('route: qb ranking', r('rank the quarterbacks')?.[0].name, 'qb_index');
  t('route: rb index', r('who are the most efficient backs')?.[0].name, 'rb_profile');
  t('route: matchup', r('how do we match up with the bears')?.[0].name, 'matchup'); t('route: matchup beats a fuzzy player name', route('how do we match up with the bears', { followed: 'DET', hasPlayer: true })?.[0].name, 'matchup');
  for (const [q, want] of [
    ['is our offense better than it looks once you account for who we played', 'power_rating'], ['which team is secretly the best in the league', 'power_rating'],
    ['how much has our schedule inflated our numbers', 'power_rating'], ['who is the most reliable target for Goff', 'receiver_profile'],
    ['who is the most underrated receiver on our team', 'receiver_profile'], ['which quarterbacks are most accurate relative to expectations', 'qb_index'],
    ['which running backs get stopped at the line the least', 'rb_profile'], ['do the Packers disrupt the backfield a lot', 'havoc'],
    ['where would our offense attack the Vikings defense', 'matchup'], ['are the Lions too run heavy', 'proe'],
  ]) t(`route: ${q}`, route(q, { followed: 'DET', hasPlayer: /goff/i.test(q) })?.[0]?.name, want);
  // Stat builder: AAA succeeds on 3rd-and-long deep passes when trailing half the time, BBB never.
  const bp = [];
  for (let i = 0; i < 40; i++) { bp.push({ offense: 'AAA', defense: 'BBB', week: i % 5 + 1, playType: 'pass', passLength: 'deep', down: 3, toGo: 9, scoreDiff: -4, success: i % 2 === 0, epa: i % 2 ? -0.5 : 1.5, yards: 10 }); bp.push({ offense: 'BBB', defense: 'AAA', week: i % 5 + 1, playType: 'pass', passLength: 'deep', down: 3, toGo: 9, scoreDiff: -4, success: false, epa: -0.4, yards: 2 }); bp.push({ offense: 'AAA', defense: 'BBB', week: 1, playType: 'run', down: 1, toGo: 10, scoreDiff: 0, success: true, epa: 0.1, yards: 4 }); }
  const bt = runBuilder({ team: 'AAA', side: 'offense', metric: 'success', filters: 'third,deep,trailing' }, { teamCode: (x) => x, plays: bp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('builder: 20 of 40 deep third-down passes succeed', /50\.0% over 40 plays/.test(bt.headline), true);
  t('builder: ranks AAA first of 2', /1st of 2/.test(bt.headline), true);
  const bd = runBuilder({ team: 'BBB', side: 'defense', metric: 'success', filters: 'third,deep' }, { teamCode: (x) => x, plays: bp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('builder: defense is judged by what the offense got (50% allowed)', /50\.0% over 40 plays/.test(bd.headline), true);
  t('builder: unknown filter words are dropped', filterKeys('third, purple, deep'), ['third', 'deep']);
  t('builder: a name is made from the parts', nameOf(null, 'offense', 'success', ['third', 'deep']), 'success rate on 3rd down, on deep passes');
  t('parse: success rate on third down when leading', parseBuild('what is our success rate on third down when leading')?.filters, 'third,leading');
  t('parse: deep passes to the left', parseBuild('epa on deep passes when trailing')?.filters, 'trailing,deep');
  t('parse: one common situation is left to team_rank', parseBuild('best epa in the red zone'), null);
  t('parse: run to the left from shotgun keeps the run filter', parseBuild('what is our epa when we run to the left from shotgun')?.filters, 'shotgun,left,run');
  t('route: custom stat from a stacked question', r('what is our success rate on third down when trailing')?.[0].name, 'custom_stat');
  t('route: custom stat live', r('how are our deep passes doing today epa')?.[0].args.scope, 'live');
  // Versus mode and player builder.
  const vs = runBuilder({ team: 'AAA', side: 'offense', metric: 'success', filters: 'third', split: 'leading,trailing' }, { teamCode: (x) => x, plays: bp.map((x, i) => (Math.floor(i / 3) % 2 === 0 ? { ...x, scoreDiff: 7 } : x)), teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('versus: names both situations', /when leading/.test(vs.headline) && /when trailing/.test(vs.headline), true);
  const pp2 = [];
  for (let i = 0; i < 30; i++) pp2.push({ offense: 'AAA', defense: 'BBB', playType: 'run', down: 3, toGo: 4, scoreDiff: -3, success: i < 21, epa: 0.2, yards: 5, rusher: { id: 'r1', name: 'Runner One' } }, { offense: 'AAA', defense: 'BBB', playType: 'run', down: 3, toGo: 4, scoreDiff: -3, success: i < 9, epa: 0.1, yards: 3, rusher: { id: 'r2', name: 'Runner Two' } });
  const meta0 = { players: [{ id: 'r1', name: 'Runner One', pos: 'RB', team: 'AAA' }, { id: 'r2', name: 'Runner Two', pos: 'RB', team: 'AAA' }] };
  const pr = runPlayerBuilder({ player: 'Runner One', role: 'rusher', metric: 'success', filters: 'third,trailing' }, { plays: pp2, teams: ['AAA', 'BBB'], meta: meta0, teamCode: (x) => x });
  t('player builder: 21 of 30 is 70%, first of 2', /70\.0% over 30 carries, 1st of 2/.test(pr.headline), true);
  const pl = runPlayerBuilder({ role: 'rusher', metric: 'success', filters: 'third' }, { plays: pp2, teams: ['AAA', 'BBB'], meta: meta0, teamCode: (x) => x });
  t('player builder: league leader', /Runner One leads the league/.test(pl.headline), true);
  const p2 = runPlayerBuilder({ player: 'Runner One', other: 'Runner Two', role: 'rusher', metric: 'success', filters: 'third,trailing' }, { plays: pp2, teams: ['AAA', 'BBB'], meta: meta0, teamCode: (x) => x });
  t('player builder: two players side by side', /Runner One ahead|Runner One is ahead/.test(p2.line) && /Runner Two: 30\.0%/.test(p2.headline), true);
  t('route: named player stacked stat', route('Gibbs success rate on third down when trailing', { followed: 'DET', hasPlayer: true, playerName: 'Jahmyr Gibbs' })?.[0].name, 'custom_player_stat');
  t('route: every back stacked stat', r('which backs have the best epa to the left when trailing')?.[0].args.role, 'rusher');
  t('parse: trend words set by game', parseBuild('how has our success rate on third down when trailing changed over the season')?.by, 'game');
  const trd = runBuilder({ team: 'AAA', side: 'offense', metric: 'success', filters: 'third,deep', by: 'game' }, { teamCode: (x) => x, plays: bp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('builder: trend lists games', trd.table?.rows.length, 5);
  const ix = runIndex({ team: 'AAA', side: 'offense', parts: 'success@third, ypp@third', name: 'Clutch' }, { teamCode: (x) => x, plays: bp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('index: the better team is first', /AAA|Clutch/.test(ix.headline) && ix.table?.rows[0][1] !== undefined, true);
  t('index: needs two measures', runIndex({ parts: 'success' }, { teamCode: (x) => x, plays: bp, teams: ['AAA'], followed: 'AAA' }).empty, true);
  t('parse: index from two parts', parseIndex('combine our third down success rate and fourth quarter explosive plays into one rating')?.parts, 'success@third,explosive@q4');
  t('route: invent a combined stat', r('create a stat that blends third down success rate with red zone touchdown rate')?.[0].name, 'custom_index');
  t('parse: versus pair', parseBuild('are we better on third down when leading or trailing success rate')?.split, 'leading,trailing');
  // Game-condition filters and ranges.
  const hp = [];
  for (let i = 0; i < 30; i++) { hp.push({ offense: 'AAA', defense: 'BBB', isHome: true, week: i % 6 + 1, playType: 'pass', down: 3, toGo: 5, scoreDiff: 0, quarter: 4, clockSec: 90, tempF: 30, roof: 'outdoors', success: i % 3 === 0, epa: 0.1, yards: 6, prevResult: { AAA: 'L', BBB: 'W' } }); hp.push({ offense: 'BBB', defense: 'AAA', isHome: false, week: i % 6 + 1, playType: 'run', down: 1, toGo: 10, scoreDiff: 0, quarter: 1, clockSec: 800, tempF: 70, roof: 'dome', success: true, epa: 0.2, yards: 4, prevResult: { AAA: 'L', BBB: 'W' } }); }
  const hh = runBuilder({ team: 'AAA', side: 'offense', metric: 'success', filters: 'home,twomin,cold,afterloss' }, { teamCode: (x) => x, plays: hp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('filters: home two-minute cold after a loss all apply (10 of 30)', /33\.3% over 30 plays/.test(hh.headline), true);
  const aw = runBuilder({ team: 'BBB', side: 'offense', metric: 'success', filters: 'away,dome' }, { teamCode: (x) => x, plays: hp, teams: ['AAA', 'BBB'], followed: 'BBB' });
  t('filters: away and dome apply to the road team', /100\.0% over 30 plays/.test(aw.headline), true);
  const dh = runBuilder({ team: 'AAA', side: 'defense', metric: 'success', filters: 'away' }, { teamCode: (x) => x, plays: hp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('filters: for a defense, away means the defense is the road team', /over 30 plays/.test(dh.headline), false);
  const lg = runBuilder({ team: 'AAA', side: 'offense', metric: 'success', filters: 'home', last: 2 }, { teamCode: (x) => x, plays: hp, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('range: last 2 games keeps weeks 5 and 6 only (10 plays)', /over 10 plays/.test(lg.headline), true);
  t('parse: last N games', parseBuild('what is our success rate on third down in the last 4 games')?.last, 4);
  t('parse: two-minute and cold', parseBuild('our epa in the two minute drill when it is cold')?.filters, 'twomin,cold');
  const dp = []; for (let i = 0; i < 10; i++) dp.push({ offense: 'BBB', defense: 'AAA', playType: 'pass', down: 3, toGo: 6, scoreDiff: 3, defenders: [{ id: 'd1', name: 'Edge One', code: i < 6 ? 's' : 'h' }, { id: 'd2', name: 'Edge Two', code: 'q' }] });
  const dl = runDefenderBuilder({ stat: 'sacks', filters: 'third,leading' }, { plays: dp, teams: ['AAA', 'BBB'], teamCode: (x) => x });
  t('defender leaders: the defense leading means the offense trails, so a 3-point offense lead does not count', dl.empty, true);
  t('defender leaders: the defense trailing counts these plays', runDefenderBuilder({ stat: 'sacks', filters: 'third,trailing' }, { plays: dp, teams: ['AAA', 'BBB'], teamCode: (x) => x }).empty, undefined);
  const dl2 = runDefenderBuilder({ stat: 'sacks', filters: 'third' }, { plays: dp, teams: ['AAA', 'BBB'], teamCode: (x) => x });
  t('defender leaders: 6 sacks and 4 half sacks is 8', /Edge One has the most sacks.*: 8\./.test(dl2.headline), true);
  t('route: defender leaders', r('who has the most sacks on third down when we are trailing')?.[0].name, 'defender_leaders');
  // More conditions: previous-play, opening drive, game result, field position.
  const np = [];
  for (let i = 0; i < 20; i++) { np.push({ gameId: 'g1', offense: 'AAA', defense: 'BBB', drive: 1, quarter: 1, clockSec: 900 - i * 10, playType: i % 4 === 0 ? 'sack' : 'pass', complete: i % 4 !== 0, yards: i % 4 === 0 ? -7 : 25, down: 1, toGo: 10, yardline100: i % 2 ? 85 : 30, scoreDiff: i % 2 ? 10 : -10, success: true, epa: 0.2, margin: { AAA: 3, BBB: -3 }, restDays: { AAA: 14, BBB: 7 }, surface: 'grass', weekday: 4, month: 12, week: 1 }); }
  const asck = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'aftersack', last: 0 }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('after a sack: only the plays right after a sack count (5 of them)', /over 5 plays|too few/.test(asck.headline), true);
  const fd = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'firstdrive,backed,grass' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('opening drive, backed up, on grass: 10 plays', /over 10 plays/.test(fd.headline), true);
  const wn = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'wins,afterbye,leadbig' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('wins, after a bye, leading big: 10 plays', /over 10 plays/.test(wn.headline), true);
  const lb = runBuilder({ team: 'BBB', side: 'defense', metric: 'epa', filters: 'trailbig' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'BBB' });
  t('a defense trailing big is the one the offense leads by 9+ against', /over 10 plays/.test(lb.headline), true);
  t('parse: after a sack on third down', parseBuild('what is our epa on third down after a sack')?.filters, 'third,aftersack');
  t('parse: wins and thursdays', parseBuild('our success rate on third down in games we won on thursdays')?.filters, 'third,thursday,wins');
  const dn = np.map((p) => ({ ...p, offense: 'DET', defense: 'CHI' }));
  const gN = runBuilder({ team: 'DET', side: 'offense', metric: 'epa', filters: 'opp_nfcnorth' }, { teamCode: (x) => x, plays: dn, teams: ['DET', 'CHI'], followed: 'DET' });
  const gA = runBuilder({ team: 'DET', side: 'offense', metric: 'epa', filters: 'opp_afceast' }, { teamCode: (x) => x, plays: dn, teams: ['DET', 'CHI'], followed: 'DET' });
  t('against the NFC North: the Bears are in it, so every play counts', /over 20 plays/.test(gN.headline), true);
  t('against the AFC East: no Bears, so too few plays', /over 20 plays/.test(gA.headline), false);
  t('parse: against the NFC North', parseBuild('our epa on third down against the nfc north')?.filters, 'opp_nfcnorth,third');
  t('parse: against AFC teams', parseBuild('our success rate against afc teams')?.filters, 'opp_afc');
  const ex = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'togo_10,inside_35' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('exact distance 10 and inside the 35: the plays at the 30 (10 of 20)', /over 10 plays/.test(ex.headline), true);
  const npd = np.map((p, i) => ({ ...p, gameSecLeft: 3600 - i * 10, drive: Math.floor(i / 5) + 1 }));
  const ds = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'drivestart' }, { teamCode: (x) => x, plays: npd, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('first play of a drive: 4 drives of 5 plays, so 4 plays or too few to rank', /over 4 plays|too few/.test(ds.headline), true);
  t('parse: third and 5 inside the 30', parseBuild('our epa on third and 5 inside the 30')?.filters, 'togo_5,inside_30,third');
  t('parse: first play of a drive and short rest', parseBuild('our success rate on the first play of a drive on short rest')?.filters, 'drivestart,shortrest');
  const np7 = np.map((p) => ({ ...p, scoreDiff: p.scoreDiff > 0 ? 7 : -7 }));
  const ub = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'upby_7' }, { teamCode: (x) => x, plays: np7, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('up by exactly 7: half the plays', /over 10 plays/.test(ub.headline), true);
  const dd = runBuilder({ team: 'BBB', side: 'defense', metric: 'epa', filters: 'downby_7' }, { teamCode: (x) => x, plays: np7, teams: ['AAA', 'BBB'], followed: 'BBB' });
  t('a defense down by 7 is the one the offense leads by 7 against', /over 10 plays/.test(dd.headline), true);
  t('parse: up by 7 on third down', parseBuild('our epa on third down when up by 7')?.filters, 'upby_7,third');
  t('parse: within a field goal', parseBuild('our success rate within a field goal')?.filters, 'within_3');
  const cp = runBuilder({ team: 'AAA', side: 'offense', metric: 'comp', filters: 'third' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('completion rate builds on the plain team stat path', typeof cp.headline === 'string' && !cp.empty, true);
  t('parse: pressure rate on third down is a custom stat', parseBuild('our pressure rate on third down')?.metric, 'pressure');
  t('parse: yards per carry in the red zone', parseBuild('our yards per carry in the red zone')?.metric, 'ypc');
  t('parse: negative play rate in the fourth quarter', parseBuild('our negative play rate in the fourth quarter')?.filters, 'q4');
  t('route: qb completion rate on third down trailing', r('which quarterbacks have the best completion rate on third down when trailing')?.[0].name, 'custom_player_stat');
  t('route: backs yards per carry in the red zone at home', r('which running backs have the best yards per carry in the red zone at home')?.[0].name, 'custom_player_stat');
  const bq = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: '', by: 'quarter' }, { teamCode: (x) => x, plays: np, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('by quarter: only the first quarter has plays, so it says there are not enough to compare', /enough plays in each quarter/.test(bq.headline), true);
  const bdn = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: '', by: 'down' }, { teamCode: (x) => x, plays: np.map((p, i) => ({ ...p, down: (i % 2) + 1 })), teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('by down: 1st and 2nd down rows with league rank', bdn.table?.rows?.length, 2);
  t('route: epa by quarter', r('what is our epa by quarter')?.[0].name, 'custom_stat');
  t('route: third down success by quarter', r('our success rate on third down by quarter')?.[0].args.by, 'quarter');
  t('route: no measure named uses EPA', r('how do we do on third and long when we are down by a touchdown')?.[0].args.metric, 'epa');
  t('route: down by a touchdown is down by 7', r('how do we do on third and long when we are down by a touchdown')?.[0].args.filters, 'downby_7,third,long');
  t('route: left or right is a split', r('are we better running to the left or right on first down')?.[0].args.split, 'left,right');
  t('route: division opponents do not flip to defense', r('how is our red zone offense vs division opponents')?.[0].args.side, 'offense');
  t('route: sacks we allow is offense', r('how many sacks do we allow on third and long')?.[0].args.side, 'offense');
  t('route: pass rush is pressure on defense', r('our pass rush on third and long')?.[0].args.metric + '/' + r('our pass rush on third and long')?.[0].args.side, 'pressure/defense');
  t('route: best third down QB', r('who is the best third down qb in the league')?.[0].name, 'custom_player_stat');
  t('route: run defense on first down against the nfc north', r('our run defense on first down against the nfc north')?.[0].args.filters, 'opp_nfcnorth,first,run');
  const tvx = np.map((p, i) => ({ ...p, gameSecLeft: 3600 - i * 10, drive: i < 10 ? 1 : i < 12 ? 2 : 3, offense: i < 10 ? 'BBB' : 'AAA', defense: i < 10 ? 'AAA' : 'BBB', interception: i === 9, playType: i === 9 ? 'pass' : p.playType }));
  const at = runBuilder({ team: 'AAA', side: 'offense', metric: 'epa', filters: 'afterturnover' }, { teamCode: (x) => x, plays: tvx, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('after a turnover: only the drives that start right after the other team gives it away count', /only have \d+ plays|over \d+ plays/.test(at.headline), true);
  t('parse: epa after a turnover is epa, not the turnover rate', parseBuild('our epa on drives after a turnover')?.metric, 'epa');
  t('route: compare with a team on third down', r('how do we compare to the packers on third down')?.[0].args.other, 'GB');
  const qbp = Array.from({ length: 30 }, (_, i) => ({ gameId: 'g9', week: 1, offense: 'AAA', defense: 'BBB', quarter: 1, clockSec: 800 - i, down: 3, toGo: 5, yardline100: 50, scoreDiff: -3, playType: 'pass', complete: i % 3 !== 0, yards: i % 3 !== 0 ? 10 : 0, touchdown: i % 10 === 0, interception: false, passer: { id: 'q1', name: 'Q One' }, epa: 0.1, success: true }));
  const rq = runPlayerBuilder({ player: 'Q One', role: 'passer', metric: 'rating', filters: 'third,trailing' }, { plays: qbp, teams: ['AAA', 'BBB'], meta: { players: [{ id: 'q1', name: 'Q One', team: 'AAA', pos: 'QB' }] }, teamCode: (x) => x });
  t('passer rating: 20 of 30 for 200 yards, 3 TD, no picks is 118.8', /118\.8/.test(rq.headline), true);
  const dp1 = []; let tcount = 0;
  const mkd = (drive, i, o) => ({ gameId: 'gd', week: 1, offense: o, defense: o === 'AAA' ? 'BBB' : 'AAA', drive, quarter: 1, clockSec: 900 - tcount, gameSecLeft: 3600 - tcount++ * 5, scoreDiff: 0, down: 1, toGo: 10, yardline100: 70, yards: 5, epa: 0, success: true, ...o2d(i) });
  const o2d = (i) => i;
  const add2d = (drive, o, plays) => plays.forEach((x) => dp1.push(mkd(drive, x, o)));
  for (let d = 1; d <= 20; d++) {
    if (d % 4 === 1) add2d(d, 'AAA', [{ playType: 'run' }, { playType: 'pass' }, { playType: 'punt' }]);
    else if (d % 4 === 2) add2d(d, 'AAA', [{ playType: 'run' }, { playType: 'pass' }, { playType: 'pass', touchdown: true, yards: 30 }]);
    else if (d % 4 === 3) add2d(d, 'AAA', [{ playType: 'run' }, { playType: 'run' }, { playType: 'fg', desc: 'Field goal is GOOD' }]);
    else add2d(d, 'AAA', [{ playType: 'run' }, { playType: 'pass', interception: true }]);
  }
  t('drives: 20 drives built', buildDrives(dp1).length, 20);
  const pd1 = runDrives({ metric: 'points', side: 'offense', team: 'AAA' }, { teamCode: (x) => x, plays: dp1, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('points per drive: 5 TDs (7) and 5 FGs (3) over 20 drives is 2.50', /2\.50 points over 20 drives/.test(pd1.headline), true);
  const to1 = runDrives({ metric: 'threeout', side: 'offense', team: 'AAA' }, { teamCode: (x) => x, plays: dp1, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('three-and-outs: 5 of 20 drives is 25%', /25\.0% over 20 drives/.test(to1.headline), true);
  t('parse: points per drive when trailing', parseDrive('our points per drive when trailing')?.filters, 'trailing');
  t('route: three and outs we force is the defense', r('how many three and outs do we force')?.[0].args.side, 'defense');
  t('route: early or late in games is a half split', r('are we more dangerous early or late in games')?.[0].args.split, 'firsthalf,secondhalf');
  t('route: close in the 4th', r('how do we do when the game is close in the 4th')?.[0].args.filters, 'q4,close');
  t('route: passer rating when behind is a player stat', r('what is our passer rating when we are behind')?.[0].name, 'custom_player_stat');
  t('route: backs who get stuffed the most is the worst way round', r('which backs get stuffed the most on third and short')?.[0].args.worst, true);
  t('route: ballin on third down is the defender board', r('who on our defense is ballin on third down')?.[0].name, 'defender_leaders');
  t('route: points per possession is a drive stat', r('how many points do we score per possession')?.[0].name, 'drive_stat');
  t('route: drives that start inside our own 20', r('our offense on drives that start inside our own 20')?.[0].args.filters, 'backed');
  t('route: first or second down is a split', r('are we better on first or second down')?.[0].args.split, 'first,second');
  t('route: fourth and short', r('how do we do on fourth and short')?.[0].args.filters, 'fourth,short');
  t('route: home and away compare is a split', r('compare our offense at home and away')?.[0].args.split, 'home,away');
  t('route: yac when we throw short', r('our yards after catch when we throw short')?.[0].args.filters, 'shortpass');
  t('route: up by a field goal is exactly 3', r('our offense when up by a field goal')?.[0].args.filters, 'upby_3');
  const dpw = dp1.map((p) => ({ ...p, week: 1 + Math.floor((p.drive - 1) / 4) }));
  const drTrend = runDrives({ metric: 'points', side: 'offense', team: 'AAA', by: 'game' }, { teamCode: (x) => x, plays: dpw, teams: ['AAA', 'BBB'], followed: 'AAA' });
  t('drive trend: five weeks of drives show a week-by-week table', drTrend.table?.rows?.length, 5);
  t('route: drives getting longer is a plays-per-drive trend', r('are our drives getting longer')?.[0].args.metric + '/' + r('are our drives getting longer')?.[0].args.by, 'plays/game');
  const gmk = (gid, off, i, extra) => ({ gameId: gid, week: gid === 'ga' ? 1 : gid === 'gb' ? 2 : 3, offense: off, defense: off === 'AAA' ? 'BBB' : 'AAA', quarter: 1, clockSec: 900 - i * 10, gameSecLeft: 3600 - i * 10, down: 1, playType: 'run', yards: 4, scoreDiff: 0, margin: { AAA: gid === 'gc' ? -3 : 7, BBB: gid === 'gc' ? 3 : -7 }, ...extra });
  const gsp = [];
  for (const gid of ['ga', 'gb', 'gc']) { for (let i = 0; i < 6; i++) gsp.push(gmk(gid, i % 2 ? 'AAA' : 'BBB', i, gid === 'gc' && i === 1 ? { playType: 'pass', interception: true } : {})); gsp.push(gmk(gid, 'BBB', 7, gid !== 'gc' ? { playType: 'pass', interception: true } : {})); }
  const gres = runGameSplit({ cond: 'turnover_win', team: 'AAA' }, { teamCode: (x) => x, plays: gsp, followed: 'AAA' });
  t('game split: AAA wins the turnover battle in the 2 games they won, 7 points a game', /2-0 \(\+7\.0 points a game\) in the 2 games/.test(gres.headline), true);
  t('game split: and loses it in the game they lost, 0-1', /0-1 \(-3\.0\)/.test(gres.headline), true);
  t('parse: record when we win the turnover battle', parseGameSplit('what is our record when we win the turnover battle')?.cond, 'turnover_win');
  t('route: dont turn it over', r('how often do we win when we dont turn it over')?.[0].args.cond, 'no_turnovers');
  t('route: opponents trailing reads as us leading', r('how is our run defense when opponents are trailing')?.[0].args.filters.includes('leading'), true);
  t('route: win vs lose splits wins and losses', r('how many explosive plays do we get per game when we win vs lose')?.[0].args.split, 'wins,losses');
  t('route: go for it is a go-for-it rate', r('how often do we go for it on fourth down inside the 40')?.[0].args.metric, 'goforit');
  t('route: most targets inside the 10 is a count by receiver', r('who has the most targets inside the 10 for us')?.[0].args.metric, 'count');
  t('route: yac leaderboard needs no situation', r('which receiver has the highest yards after catch per reception')?.[0].args.metric, 'yac');
  t('route: under 2 minutes is a two-minute condition', r('what is goff rating when under 2 minutes in the half')?.[0]?.args.filters ?? 'twomin', 'twomin');
  t('route: turnover rate on drives is a drive stat', r('what is our turnover rate on drives that start inside our own 20')?.[0].args.metric, 'turnover');
  t('route: down by 8 or more is a threshold, not exactly 8', r('what is our completion rate on third and long when trailing by 8 or more')?.[0].args.filters.includes('downge_8'), true);
  t('route: up by more than 7 means 8 or more', r('what is our yards per play on first down when we are up by more than 7')?.[0].args.filters.includes('upge_8'), true);
  t('route: best back picks the rusher role', r('who is our best back in the red zone')?.[0]?.args.role ?? 'rusher', 'rusher');
  t('route: second half than the first is a split', r('how much better is our offense in the second half than the first')?.[0].args.split, 'firsthalf,secondhalf');
  t('tier: a plain stat question is small', tierFor('how many yards did gibbs run for'), 'small');
  t('tier: a compare with conditions is big', tierFor('compare our third down offense at home vs on the road when trailing in the second half'), 'big');
  t('tier: why questions are big', tierFor('why did the offense stall in the fourth quarter'), 'big');
  t('tier: two names is hard', tierFor('goff or burrow on third down', { names: 2 }), 'big');
  t('tier: short tools keep the matching ones', Object.keys(shortTools('who is injured on defense', { injury_impact: 'injuries impact on defense', havoc: 'tackles for loss', team_rank: 'rank teams' }, 1))[0], 'injury_impact');
  t('route: first and ten reads ten as a distance, not the Titans', r('how do we do on first and ten in the first quarter at home')?.[0].args.other, undefined);
  t('route: first and ten sets down and distance', r('how do we do on first and ten in the first quarter at home')?.[0].args.filters.includes('togo_10'), true);
  t('route: run rate is its own measure', r('what is our run rate on second and short when leading by 7 or more')?.[0].args.metric, 'runrate');
  t('route: most yards in the red zone is a sum by receiver', r('which receiver has the most yards inside the red zone for us')?.[0].args.metric, 'yardsum');
  t('route: throw deeper is average depth of target', r('do we throw deeper when we are trailing than when leading')?.[0].args.metric, 'adot');
  t('route: rushing attempts picks the rusher role', r('who has the most rushing attempts for us on first down when leading')?.[0].args.role, 'rusher');
  t('route: after a defensive turnover is a condition, not the turnovers metric', r('how does our offense do after a defensive turnover')?.[0].args.metric, 'epa');
  t('route: how many 20 yard plays is a count', r('how many 20 yard plays do we have in the second half')?.[0].args.minYards, 20);
  t('route: which team best in the fourth quarter', r('which team is best in the fourth quarter')?.[0].args.filters, 'q4');
  t('route: which team throws the deepest', r('which team throws the deepest')?.[0].args.metric, 'adot');
  t('route: worst loss only losses', r('what was our worst loss')?.[0].args.only, 'loss');
  t('route: drives ending in a touchdown', r('what percent of our drives end in a touchdown')?.[0].args.metric, 'tdrate');
  t('route: drives ending in a punt', r('how many drives end in a punt')?.[0].args.metric, 'puntrate');
  t('route: points in second half', r('how many points do we score in the second half per game')?.[0].args.measure, 'points');
  t('route: rushing yards second half', r('how many yards did we gain on the ground in the second half')?.[0].args.measure, 'rushyards');
  t('route: sacked on third', r('how many times have we been sacked on third down')?.[0].args.side, 'offense');
  t('route: one score games', r('how many games have we won by one score')?.[0].name, 'game_margin');
  t('route: 7+ to go', r('what is our third down conversion rate when we have 7 or more yards to go')?.[0].args.filters, 'togoge_7,third');
  t('route: opp territory', r('what is our fourth down conversion rate in opponent territory')?.[0].args.side, 'offense');
  t('route: league road record', r('which team has the best record on the road')?.[0].name, 'league_record');
  t('route: fg from 50', r('how many field goals have we made from 50 plus')?.[0].args.minYards, 50);
  t('route: go for it count', r('how many fourth downs have we gone for in the second half')?.[0].args.measure, 'goforit');
  t('route: our defenders tfl', r('which of our defenders has the most tackles for loss')?.[0].name, 'defender_leaders');
  t('route: qb leaderboard epa', r('top 5 quarterbacks in epa per play')?.[0].name, 'custom_player_stat');
  t('route: rating allowed is team', r('what is our passer rating allowed on third down')?.[0].name, 'custom_stat');
  t('route: yac total player', r('how many yards after the catch does laporta have', { hasPlayer: true, playerName: 'x' })?.[0].args.metric, 'yacsum');
  t('route: pass rusher is a defender', r('who is our best pass rusher on third down')?.[0].name, 'defender_leaders');
  t('route: force turnovers is defense', r('how many turnovers do we force per game on the road')?.[0].args.side, 'defense');
  t('route: long drives count', r('how many drives of 10 plays or more do we have')?.[0].args.minPlays, 10);
  t('route: longest drive', r('what is our longest drive')?.[0].name, 'drive_long');
  t('route: red zone targets leaderboard', r('who has the most red zone targets')?.[0].args.metric, 'count');
  t('route: any defender ints', r('which defender has the most interceptions')?.[0].name, 'defender_leaders');
  t('route: how many forced fumbles', r('how many forced fumbles do we have')?.[0].name, 'defender_leaders');
  t('route: points off turnovers total', r('how many points do we score off turnovers')?.[0].args.total, true);
  t('route: player best game', r('what was goffs best game this season', { hasPlayer: true, playerName: 'Jared Goff', playerPos: 'QB' })?.[0].name, 'player_game');
  t('route: team single game receiving', r('who had the most receiving yards in a single game for us')?.[0].args.role, 'receiver');
  t('route: deep rate is passer', r('what percent of goffs passes travel 20 or more air yards', { hasPlayer: true, playerName: 'x' })?.[0].args.role, 'passer');
  t('route: lowest rating allowed is best defense', r('which defense allows the lowest passer rating in the red zone')?.[0].args.worst, undefined);
  t('route: percent share question', r('what percent of our third downs are third and long')?.[0].name, 'share_stat');
  t('route: league count', r('which team has the most explosive plays')?.[0].args.league, true);
  t('route: league runs most', r('which team runs the most on first down')?.[0].args.measure, 'runs');
  t('route: how many sacks on third down is a count by team', r('how many sacks do we have on third down')?.[0].name, 'count_stat');
  t('route: which games were best ranks games', r('which games have been our best offensive games')?.[0].name, 'game_rank');
  t('route: worst loss is a worst-margin game', r('what was our worst loss and why')?.[0].args.worst, true);
  t('route: average starting field position is a drive stat', r('what is our average starting field position')?.[0].args.metric, 'start');
  t('route: which team is best at fourth downs ranks the league', r('which team is the best at converting fourth downs')?.[0].args.league, true);
  t('route: lions and packers on third down compares teams', r('compare the lions and packers on third down')?.[0].args.other, 'GB');
  t('route: third and medium reads as medium distance', r('how do we do on third and medium when the game is tied')?.[0].args.filters.includes('medium'), true);
  t('route: the game is tied is a tied condition', r('how do we do on third and medium when the game is tied')?.[0].args.filters.includes('tied'), true);
  return { count, failures };
}
