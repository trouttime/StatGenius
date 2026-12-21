// The player-value and injury-impact model on a tiny made-up league, so its arithmetic is checked by hand.
import { playerValues, injuryImpact } from '../js/ask/analyst/impact.js';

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
  return { count, failures };
}
