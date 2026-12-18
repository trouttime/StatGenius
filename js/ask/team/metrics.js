// Team numbers. Each is worked out from a team's games, written from the offense's side; the defense version
// is the same sum over what opponents did in those games.
import { mmss } from '../../engine/metrics.js';

const sum = (rows, key, who = 'own') => rows.reduce((t, r) => t + (r[who][key] || 0), 0);
const games = (rows) => rows.length;
const count = (v) => Math.round(v).toLocaleString('en-US');
const one = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1 });
const pct = (v) => `${v.toFixed(1)}%`;
const signed = (v, d = 0) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;

const over = (top, bottom, scale = 1) => (rows) => {
  const n = top(rows);
  const d = bottom(rows);
  return { v: d ? (scale * n) / d : NaN, work: `${count(n)} of ${count(d)}` };
};
const per = (top, bottom) => (rows) => {
  const n = top(rows);
  const d = bottom(rows);
  return { v: d ? n / d : NaN, work: `${count(n)} ÷ ${count(d)}` };
};
const key = (k) => (rows) => sum(rows, k);
const total = (top) => (rows) => ({ v: top(rows), work: `${games(rows)} games`, counted: true });
const plays = (rows) => sum(rows, 'runs') + sum(rows, 'dbk') - sum(rows, 'sackruns'); // college sacks sit in both
const giveaways = (rows, who) => sum(rows, 'int', who) + sum(rows, 'fuml', who);
const points = (rows) => rows.reduce((t, r) => t + r.pf, 0);
const allowed = (rows) => rows.reduce((t, r) => t + r.pa, 0);
const quarters = (...keys) => per((rows) => keys.reduce((t, k) => t + sum(rows, k), 0), games);

// Words that turn a plain yardage or points question into a team ranking question.
const RANKY = /\b(per game|a game|allow\w*|give\w* up|given up|defense|defensive|rank\w*|which team|what team|best|worst|most|fewest|least)\b/;

// id, pattern, label, value, show, and: low (less is better on offense), def (label for the defense version),
// only (means nothing for one player), needs (only when the question also matches), nfl (no college data).
const m = (id, re, label, value, show, extra = {}) => ({ id, re, label, value, show, ...extra });

export const METRICS = [
  m('q1', /\b(1st quarter (points|scoring)|points (scored )?(per game )?(in )?(the )?1st quarter)\b/, '1st quarter points per game', quarters('q1'), one, { nfl: true, only: true }),
  m('q4', /\b(4th quarter (points|scoring)|points (scored )?(per game )?(in )?(the )?4th quarter)\b/, '4th quarter points per game', quarters('q4'), one, { nfl: true, only: true }),
  m('q2', /\b(2nd quarter (points|scoring)|points (scored )?(per game )?(in )?(the )?2nd quarter)\b/, '2nd quarter points per game', quarters('q2'), one, { nfl: true, only: true }),
  m('q3', /\b(3rd quarter (points|scoring)|points (scored )?(per game )?(in )?(the )?3rd quarter)\b/, '3rd quarter points per game', quarters('q3'), one, { nfl: true, only: true }),
  m('h1', /\b(1st half (points|scoring)|points (scored )?(per game )?(in )?(the )?1st half)\b/, '1st half points per game', quarters('q1', 'q2'), one, { nfl: true, only: true }),
  m('h2', /\b(2nd half (points|scoring)|points (scored )?(per game )?(in )?(the )?2nd half)\b/, '2nd half points per game', quarters('q3', 'q4'), one, { nfl: true, only: true }),
  m('third', /\b3rd downs? (conversions?( rate| percentage| percent)?|rate|percentage|efficiency|defense|offense)\b/, '3rd down conversion rate',
    over(key('d3c'), key('d3a'), 100), pct, { only: true }),
  m('fourth', /\b4th downs? (conversions?( rate| percentage| percent)?|rate|percentage|efficiency|defense|offense)\b/, '4th down conversion rate',
    over(key('d4c'), key('d4a'), 100), pct, { only: true }),
  // Go-for-it rate: tries over every 4th-down decision. Punts and field goals are counted from the play-by-play (d4p, d4k) once the
  // data is rebuilt; until then the team's total punts and field goals stand in, which includes a few kicks on other downs.
  m('goforit', /\b(go(es|ing)? for it|go for it rate|4th down (aggressiveness|decisions?|tendency)|(how often|percent|percentage) .*\b(go for it|goes? for it|attempt)\b.*4th)\b/, 'go-for-it rate on 4th down',
    (rows) => {
      const known = rows.some((r) => r.own.d4p != null);
      const tries = sum(rows, 'd4a');
      const kicks = known ? sum(rows, 'd4p') + sum(rows, 'd4k') : sum(rows, 'punts') + sum(rows, 'fga');
      const all = tries + kicks;
      return { v: all ? (100 * tries) / all : NaN, work: `${count(tries)} tries of ${count(all)} 4th-down decisions${known ? '' : ' (about)'}` };
    }, pct, { only: true }),
  m('redzone', /\b(red ?zone (td |touchdown |scoring )?(rate|percentage|efficiency|defense|offense|conversions?( rate)?))\b/, 'red zone touchdown rate',
    over(key('rztd'), key('rzt'), 100), pct, { only: true }),
  m('trips', /\bred ?zone (trips|drives|visits|appearances)\b(?! .*per)/, 'red zone trips', total(key('rzt')), count, { only: true }),
  m('ppd', /\bpoints (per|a) (drive|possession)\b|\bscoring efficiency\b/, 'points per drive', per(key('dpts'), key('drv')), (v) => v.toFixed(2), { only: true, nfl: true }),
  m('top', /\b(time of possession|possession time|ball control)\b/, 'time of possession per game', per(key('top'), games), mmss, { only: true, nfl: true }),
  m('margin', /\bturnover (margin|differential|ratio|battle)\b/, 'turnover margin', (rows) => {
    const take = giveaways(rows, 'opp');
    const give = giveaways(rows, 'own');
    return { v: take - give, work: `${take} takeaways, ${give} giveaways` };
  }, (v) => signed(v), { only: true, noSide: true }),
  m('diff', /\b(point|points|scoring) (differential|margin)\b/, 'point differential', (rows) => ({ v: points(rows) - allowed(rows), work: `${points(rows)} for, ${allowed(rows)} against` }),
    (v) => signed(v), { only: true, noSide: true }),
  m('takeaways', /\btakeaways?\b/, 'takeaways', total((rows) => giveaways(rows, 'opp')), count),
  m('turnovers', /\b(turnovers?|giveaways?)\b/, 'turnovers', total((rows) => giveaways(rows, 'own')), count, { low: true, def: 'takeaways' }),
  m('sacked', /\bsacks?( allowed| taken| given up)?\b/, 'sacks allowed', total(key('sacked')), count, { low: true, def: 'sacks' }),
  m('penyds', /\bpenalty yards?\b/, 'penalty yards', total(key('penyds')), count, { low: true, def: 'opponent penalty yards' }),
  m('pen', /\bpenalt(y|ies)\b/, 'penalties', total(key('pen')), count, { low: true, def: 'opponent penalties' }),
  m('passrate', /\b(pass(ing)? (rate|percentage|frequency)|run pass (ratio|split|balance)|pass run (ratio|split))\b/, 'pass rate (dropbacks)',
    over(key('dbk'), plays, 100), pct, { only: true, neutral: true }),
  m('two', /\b(2 point|two point) (conversions?|tries|attempts)\b( rate| percentage)?/, 'two-point conversion rate', over(key('tpm'), key('tpa'), 100), pct, { only: true, nfl: true }),
  m('fgpct', /\b(field goal|fg) (percentage|rate|accuracy)\b/, 'field goal percentage', over(key('fgm'), key('fga'), 100), pct, {}),
  m('puntavg', /\b(punt(ing)? average|average punt|yards per punt)\b/, 'punting average', per(key('puntyds'), key('punts')), one, { nfl: true }),
  m('expl', /\b(explosive|big|chunk) plays?\b/, 'explosive plays', total(key('expl')), count, { needs: RANKY }),
  m('epa', /\bepa( per play| a play)?\b/, 'EPA per play', (rows) => {
    const n = sum(rows, 'snp');
    return { v: n ? sum(rows, 'epa') / n : NaN, work: `${count(n)} plays` };
  }, (v) => signed(v, 3), { needs: RANKY }),
  m('succ', /\bsuccess rate\b/, 'success rate', over(key('succ'), key('snp'), 100), pct, { needs: RANKY }),
  m('ypp', /\b(yards (per|a) play|ypp)\b/, 'yards per play', per(key('tyds'), plays), (v) => v.toFixed(2), { needs: RANKY }),
  m('ypc', /\b(yards (per|a) (carry|rush)|ypc)\b/, 'yards per carry', per(key('gry'), key('runs')), (v) => v.toFixed(2), { needs: /\b(run defense|rush(ing)? defense|allow\w*|which team|what team|team rank\w*)\b/ }),
  m('rush', /\b(rush(ing)? yards?|run defense|rush(ing)? defense|run game|rushing offense|rush(ing)? offense|ground game|yards rushing)\b/, 'rushing yards per game',
    per(key('gry'), games), one, { needs: /\b(per game|a game|allow\w*|give\w* up|defense|rank\w*|which team|what team|team|offense|run game|ground game)\b/ }),
  m('pass', /\b(pass(ing)? yards?|pass(ing)? defense|pass(ing)? game|pass(ing)? offense|yards passing)\b/, 'net passing yards per game',
    per(key('npyds'), games), one, { needs: /\b(per game|a game|allow\w*|give\w* up|defense|rank\w*|which team|what team|team|offense|pass game|passing game)\b/ }),
  m('fd', /\b1st downs?\b(?! and)/, 'first downs per game', per(key('fd'), games), one, { needs: /^(?!.*\b(carr|catch|target|touch|receiv|rush|per play|on (1st|first) down))/ }),
  m('yards', /\b(total yards|total offense|yards allowed|total defense|best (offense|defense)|worst (offense|defense)|yards (given up|per game|a game)|(allows? |gives? up )?(the )?(fewest|most|least) (total )?yards(?! (per|after|from|on)))\b/, 'total yards per game',
    per(key('tyds'), games), one),
  m('ppg', /\b(scoring (offense|defense)|points?( per game| a game| allowed| scored)?)\b/, 'points per game', per(points, games), one,
    { needs: /\b(rank\w*|which team|what team|scoring (offense|defense)|best|worst|most|fewest|least)\b/, def: 'points allowed per game' }),
];
