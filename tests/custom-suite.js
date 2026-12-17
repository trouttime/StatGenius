// Made-up stats: the words must turn into the right formula, and the formula into the right number.
import { parseExpression, specLabel } from '../js/ask/custom/parse.js';
import { normalize } from '../js/ask/entities.js';
import { valueOf, show, specialize } from '../js/ask/custom/math.js';

const BAG = { car: 200, ryds: 1000, rtd: 8, tgt: 60, rec: 50, recyds: 400, rectd: 2, fum: 3, fd: 70, rfd: 55, games: 10 };
const CASES = [
  ['yards per touch', 1400 / 250],
  ['touchdowns per touch', 10 / 250],
  ['touchdowns plus 1st downs per touch', 80 / 250],
  ['1st downs per carry', 55 / 200],
  ['yards from scrimmage per game', 140],
  ['fumble rate', (100 * 3) / 250],
  ['rushing yards minus receiving yards', 600],
  ['what percentage of carries are 1st downs', 27.5],
  ['touches divided by fumbles', 250 / 3],
  ['6 times touchdowns', 60],
  ['touchdowns times 6 plus fumbles', 63],
  ['6 times touchdowns plus 0.1 times yards', 160],
  ['yards times touchdowns', 10000],
  ['yards times touchdowns per touch', 56],
  ['yards per touch times touchdowns', 56],
  ['touchdowns per touch times 100', 4],
  ['twice the touchdowns plus 1st downs', 90],
  ['yards minus 20 times fumbles', 940],
  ['catches multiplied by 0.5', 25],
];
const PLAIN = ['yards', 'carries this season', 'where did he go to school', 'runs to the left', 'how many times has he fumbled', '3 times this season'];

export function runCustomSuite() {
  const failures = [];
  for (const [text, want] of CASES) {
    const spec = parseExpression(normalize(text));
    if (!spec || spec.error) { failures.push(`"${text}" was not read as a formula`); continue; }
    const got = valueOf(specialize(spec), BAG, { team: false, role: 'rusher' }).v;
    if (Math.abs(got - want) > 1e-9) failures.push(`"${text}" (${specLabel(spec)}): expected ${want}, got ${show(got, spec)}`);
  }
  for (const text of PLAIN) if (parseExpression(normalize(text))) failures.push(`"${text}" should not be a formula`);
  return { count: CASES.length + PLAIN.length, failures };
}
