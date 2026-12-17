import { readFile } from 'node:fs/promises';
import { normalizeGame } from '../js/data/schema.js';
import { playMove, nextSnap, resultTags, fieldX } from '../js/live/playmodel.js';

// Checks the field positions against plays whose yard lines are printed in ESPN's own text.
export async function run() {
  const summary = JSON.parse(await readFile(new URL('./fixtures/summary_401873117.json', import.meta.url)));
  const game = normalizeGame(summary, { league: 'nfl', rosters: {} });
  const fails = []; let count = 0;
  const check = (name, ok, extra = '') => { count += 1; if (!ok) fails.push(`playmodel: ${name} ${extra}`); };
  const find = (re) => game.plays.find((p) => re.test(p.desc));
  // DET is home (id 8), so DET attacks the LEFT end zone. DET 22 is 22 yards from DET's own goal = right side.
  check('home own 22 is on the right', fieldX(game, '8', 78) === 88);
  check('away offense moves right', fieldX(game, '10', 20) === 90 && fieldX(game, '10', 10) === 100);
  const vaki = find(/S\.Vaki right tackle to DET 22 for 2 yards/);
  const m = playMove(game, vaki);
  check('carry kind', m.kind === 'carry' && m.mover.name === 'S. Vaki');
  check('carry moves 2 yards toward the left', m.x0 - m.x1 === 2, JSON.stringify(m));
  const ward = find(/C\.Ward scrambles up the middle to TEN 21 for 8 yards/);
  const w = playMove(game, ward);
  check('away scramble moves right 8', w.kind === 'carry' && w.x1 - w.x0 === 8, JSON.stringify(w));
  const sack = find(/C\.Ward sacked at TEN 32 for -14 yards/);
  const sk = playMove(game, sack);
  check('sack moves backwards 14', sk.kind === 'sack' && sk.x0 - sk.x1 === 14, JSON.stringify(sk));
  const punt = find(/J\.Fox punts 39 yards to TEN 9/);
  const pk = playMove(game, punt);
  check('punt lands at TEN 9, 9 yards off the left goal line', pk.kind === 'kick' && pk.x1 === 19, JSON.stringify(pk));
  check('tags', resultTags(vaki)[0] === '+2 yds' && resultTags(sack)[0] === 'Sack −14 yds');
  const td = game.plays.find((p) => p.touchdown && p.playType === 'run' && !p.noPlay);
  if (td) check('td ends in the end zone', playMove(game, td).x1 <= 7 || playMove(game, td).x1 >= 113, JSON.stringify(playMove(game, td)));
  const ns = nextSnap(game, { possession: '8', yardsToEndzone: 60, distance: 10, text: '1st & 10 at DET 40' });
  check('next snap lines', ns.los === 70 && ns.first === 60);
  return { count, failures: fails };
}
