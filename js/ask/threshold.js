// Thresholds and streaks: "how many games has Gibbs had 100+ rushing yards at home", "Goff's longest streak with a touchdown pass",
// "when was the last time the Lions scored 40 on the road", "games with 3+ sacks in primetime", "first time since".
// This file reads the question; thresholdanswer.js counts the games.
import { parseFilters } from './filters.js';

// Stat words, longest first so "touchdown passes" wins over "touchdowns".
const STAT = ['scrimmage yards', 'all purpose yards', 'total yards', 'yards from scrimmage', 'passing yards', 'rushing yards', 'receiving yards', 'yards passing', 'yards rushing', 'yards receiving',
  'net yards', 'touchdown passes', 'td passes', 'touchdown pass', 'td pass', 'passing touchdowns', 'passing tds', 'rushing touchdowns', 'rushing tds', 'receiving touchdowns', 'receiving tds',
  'touchdown catches', 'touchdown catch', 'td catches', 'td catch', 'rushing touchdown', 'receiving touchdown', 'passing touchdown', 'rushing attempts', 'pass attempts', 'passing attempts',
  'tackles for loss', 'tackle for loss', 'qb hits', 'qb hit', 'quarterback hits', 'forced fumbles', 'forced fumble', 'passes defended', 'pass breakups', 'first downs', 'points allowed',
  'yards', 'yard', 'yds', 'touchdowns', 'touchdown', 'tds', 'td', 'catches', 'catch', 'receptions', 'reception', 'carries', 'carry', 'rushes', 'targets', 'target', 'sacks', 'sack',
  'tackles', 'tackle', 'interceptions', 'interception', 'picks', 'pick', 'completions', 'completion', 'attempts', 'points', 'point', 'takeaways', 'takeaway', 'turnovers', 'turnover',
  'fumbles', 'fumble'];
const S = `(?:${STAT.join('|')})`;
// A qualifier said after the stat: "150 yards rushing", "3 sacks on defense".
const AFTER = '(?: (?:rushing|receiving|passing|on the ground|through the air|from scrimmage))?';
const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, multi: 2, multiple: 2 };
const numOf = (s) => (/^\d+$/.test(s) ? Number(s) : NUMW[s] ?? null);
const NW = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)';

// One play reaching a mark is a play question, not a game threshold: "a 50+ yard run", "runs of 20+ yards", "a 40 yard field goal".
const ONE_PLAY = /\b\d+\+? ?(-| )?(yard|yd)s? (run|runs|catch|catches|reception|receptions|td|tds|touchdown|touchdowns|pass|passes|play|plays|gain|gains|score|field goal|fg|punt|return|completion|scamper|sack)\b|\b(runs?|catches|receptions|plays?|gains?|passes|carries|completions) of \d+\+?/;
// What makes it a games question: a count of games, a streak, the last or first time.
const MODE = /\b(how many (games|times|contests|weeks)|number of (games|times)|count\b|games? (with|where|of|in which|that)|in how many|which games|what games|list (the |all )?games|streak|in a row|straight|consecutive|last time|(first|1st) time|when (was|is|did)\b.*\b(last|first|1st)\b|(last|first|1st|most recent|latest) (career )?(game|time|outing|performance)|how many \d+|\d+ ?(-| )?(yard|yd)s? (rushing|receiving|passing|scrimmage) games?|games?\b.*\b(\d+\+|at least|or more|or fewer|more than|over|under|fewer than|less than|without|no )|\d+ ?(-| )?(yard|yd|touchdown|td|sack|catch|reception|interception|pick|point)s? (games?|outings?|performances?)|(multi|two|three)[- ]?(touchdown|td|sack|interception|pick|catch)s? games?)\b/;

// Returns { n, cmp, stat, said, span } for the threshold in t, or null. cmp: ge, gt, lt, le, zero.
function readMark(t) {
  const tries = [
    // "a 100 yard rusher", "a 300-yard passer": one player's yards in a team's game.
    [/\b(an?|any|one) (\d+) ?(-| )?(yard|yd) (rusher|receiver|passer)\b/, (m) => ({ n: Number(m[2]), cmp: 'ge', stat: `top ${m[5]}` })],
    // "scored in 5 straight games": at least one touchdown.
    [/\b(scored|score|scoring) (an? (touchdown|td) )?(?=in (\d+|two|three|four|five|six|seven|eight|nine|ten) (straight|consecutive|games in a row))/, () => ({ n: 1, cmp: 'ge', stat: 'touchdown' })],
    [new RegExp(`\\b(without|no|zero|0) (an? |any |single )?(${S})${AFTER}\\b`), (m) => ({ n: 0, cmp: 'zero', stat: m[3] + (m[0].match(/ (rushing|receiving|passing)$/)?.[0] || '') })],
    [new RegExp(`\\b(\\d+) ?\\+ ?(${S})${AFTER}`), (m) => ({ n: Number(m[1]), cmp: 'ge', stat: m[0].replace(/^[\d +]+/, '') })],
    [new RegExp(`\\b(at least|a minimum of|minimum|min) ${NW} (${S})${AFTER}`), (m) => ({ n: numOf(m[2]), cmp: 'ge', stat: m[0].replace(/^.*? (\d+|one|two|three|four|five|six|seven|eight|nine|ten) /, '') })],
    [new RegExp(`\\b${NW} (or more|or better|plus|or higher) (${S})${AFTER}`), (m) => ({ n: numOf(m[1]), cmp: 'ge', stat: m[0].replace(/^\S+ \S+ \S+ /, '') })],
    [new RegExp(`\\b${NW} (${S})${AFTER} or more\\b`), (m) => ({ n: numOf(m[1]), cmp: 'ge', stat: m[0].replace(/^\S+ /, '').replace(/ or more$/, '') })],
    [new RegExp(`\\b(over|more than|above|north of|in excess of|better than) ${NW} (${S})${AFTER}`), (m) => ({ n: numOf(m[2]), cmp: 'gt', stat: m[0].replace(/^.*? (\d+|one|two|three|four|five|six|seven|eight|nine|ten) /, '') })],
    [new RegExp(`\\b(under|fewer than|less than|below|lower than) ${NW} (${S})${AFTER}`), (m) => ({ n: numOf(m[2]), cmp: 'lt', stat: m[0].replace(/^.*? (\d+|one|two|three|four|five|six|seven|eight|nine|ten) /, '') })],
    [new RegExp(`\\b${NW} (or fewer|or less|or under) (${S})${AFTER}`), (m) => ({ n: numOf(m[1]), cmp: 'le', stat: m[0].replace(/^\S+ \S+ \S+ /, '') })],
    [new RegExp(`\\b${NW} (${S})${AFTER} or (fewer|less)\\b`), (m) => ({ n: numOf(m[1]), cmp: 'le', stat: m[0].replace(/^\S+ /, '').replace(/ or (fewer|less)$/, '') })],
    // "100 yard rushing games", "300-yard passing game", "2 touchdown games", "multi-sack games"
    [/\b(\d+) ?(-| )?(yard|yd)s? (rushing|receiving|passing|scrimmage)? ?(games?|outings?|performances?|days?|efforts?)\b/, (m) => ({ n: Number(m[1]), cmp: 'ge', stat: `${m[4] || ''} yards`.trim() })],
    [/\b(\d+|multi|multiple|two|three|four|five) ?(-| )?(touchdown|td|sack|catch|reception|interception|pick|point|carry|target|tackle)s? (games?|outings?|performances?|days?|efforts?)\b/, (m) => ({ n: numOf(m[1]), cmp: 'ge', stat: m[3] })],
    // "held opponents under 17", "held them to 10 or fewer", "allowed under 20"
    [/\b(?:held|hold|holds|holding) (opponents|teams|them|the opposition|opposing offenses|opposing teams) (to )?(under|below|fewer than|less than) (\d+)\b/, (m) => ({ n: Number(m[4]), cmp: 'lt', stat: 'points allowed' })],
    [/\b(?:held|hold|holds|holding) (opponents|teams|them|the opposition|opposing offenses|opposing teams) to (\d+) (or fewer|or less)?\b/, (m) => ({ n: Number(m[2]), cmp: 'le', stat: 'points allowed' })],
    // "a touchdown", "a sack", "an interception", "a td pass"
    [new RegExp(`\\b(an?|one|at least one) (${S})${AFTER}\\b`), (m) => ({ n: 1, cmp: 'ge', stat: m[0].replace(/^(an?|one|at least one) /, '') })],
    // A bare number: "ran for 150 yards", "scored 40 points", "had 3 sacks" (reaching that mark).
    [new RegExp(`\\b(\\d+) (${S})${AFTER}\\b`), (m) => ({ n: Number(m[1]), cmp: 'ge', stat: m[0].replace(/^\d+ /, ''), bare: true })],
    // "scored 40", "allowed 30", "gave up 35+": points.
    [/\b(scored?|scoring|put up|puts up|allowed?|allowing|gave up|give up|given up|giving up) (at least |over |more than |under |fewer than |less than )?(\d+)(\+| or more| or fewer| or less)?(?! (yards?|touchdowns?|tds?|catches|receptions|carries|targets|sacks?|tackles|interceptions|picks|first downs|turnovers|takeaways))\b/,
      (m) => ({ n: Number(m[3]) + 0, cmp: /over|more than/.test(m[2] || '') ? 'gt' : /under|fewer|less/.test((m[2] || '') + (m[4] || '')) ? (/or (fewer|less)/.test(m[4] || '') ? 'le' : 'lt') : 'ge', stat: /allow|gave|give|given/.test(m[1]) ? 'points allowed' : 'points', keep: true })],
  ];
  for (const [re, make] of tries) {
    const m = t.match(re);
    if (!m) continue;
    const out = make(m);
    if (out.n == null || Number.isNaN(out.n)) continue;
    return { ...out, stat: out.stat.trim(), span: [m.index, m.index + m[0].length] };
  }
  return null;
}

// Which kind of answer: a count of games, the longest streak, the current streak, the last or first time, or "first time since".
function readMode(t0) {
  // "last year", "last 5 games" are the time span, not "the last time".
  const t = t0.replace(/\blast (year|season|week|weekend|\d+ (games|weeks|seasons)|(two|three|four|five|ten) (games|weeks|seasons))\b/g, ' ');
  if (/\b(first|1st) time since\b/.test(t)) return 'since';
  if (/\b(streak|in a row|straight|consecutive)\b/.test(t)) {
    if (/\b(current|currently|active|right now|still|now)\b/.test(t)) return 'current';
    if (/\b(longest|most|best|record|biggest|career high)\b/.test(t)) return 'streak';
    // "How many games in a row has he ... ever" asks for the streak now; "ever" is the time span there.
    if (/\bever\b/.test(t) && !/\bhow many (straight |consecutive )?games( in a row)?\b/.test(t)) return 'streak';
    return 'current';
  }
  if (/\b(last time|when (was|is|did)\b.*\blast\b|\blast (game|outing|performance)\b|most recent (game|time)|latest (game|time))\b/.test(t)) return 'last';
  if (/\b((first|1st) time|when (was|did)\b.*\b(first|1st)\b|(first|1st) (career )?(game|outing|performance))\b/.test(t)) return 'first';
  return 'count';
}

export function readThreshold(t) {
  if (ONE_PLAY.test(t)) return null;
  if (!MODE.test(t)) return null;
  const mark = readMark(t);
  if (!mark) return null;
  // A bare number needs a clear games question: "Goff 300 yards" alone is not one.
  if (mark.bare && !/\b(how many (games|times)|number of (games|times)|streak|in a row|straight|consecutive|last time|(first|1st) time|when (was|did)|games? (with|where))\b/.test(t)) return null;
  const mode = readMode(t);
  // A second mark said with the first: "3 touchdowns and no interceptions".
  let also = null;
  const tail = t.slice(mark.span[1]);
  const joinT = tail.match(/^,? (and|with|but|plus|while)( also| still)? /);
  const m2 = joinT && readMark(tail.slice(joinT[0].length));
  if (m2 && m2.span[0] === 0) also = { ...m2, span: [mark.span[1] + joinT[0].length, mark.span[1] + joinT[0].length + m2.span[1]] };
  const head = t.slice(0, mark.span[0]);
  const joinH = !also && head.match(/,? (and|with|but|plus|while) $/);
  const h = joinH ? head.slice(0, head.length - joinH[0].length) : '';
  const m3 = joinH && readMark(h);
  if (m3 && m3.span[1] === h.length) also = { ...m3, first: true };
  // "Has he scored in 5 straight games?" checks the current streak against 5.
  const check = mode === 'current' ? t.match(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten) (straight|consecutive) games\b|\b(\d+|two|three|four|five|six|seven|eight|nine|ten) games in a row\b/) : null;
  // What's left for the conditions: the threshold and the words that say the mode are taken out.
  const cut = [mark.span, ...(also ? [also.span] : [])].sort((a, b) => b[0] - a[0]);
  let rest = t;
  for (const [a, b] of cut) rest = `${rest.slice(0, a)} ${rest.slice(b)}`;
  if (check) rest = rest.replace(check[0], ' ');
  rest = rest.replace(/\b(when (was|is) )?(the )?(last|first|1st|most recent|latest) (career )?(time|game|outing|performance)( with| where| that)?\b/g, ' ')
    .replace(/\b(for the )?(first|1st) time since\b/g, ' ')
    .replace(/\b(longest|current|active|most|best) (streak|run)( of games)?\b|\b(in a row|straight|consecutive|streak)\b/g, ' ')
    .replace(/\bwhen did\b/g, ' ').replace(/\b(last|first|1st)\b(?= (have|had|has|throw|threw|run|ran|rush|rushed|catch|caught|score|scored|get|got|go|went|record|recorded|put|allow|allowed|give|gave|hold|held))/g, ' ')
    .replace(/\b(ran|run|rushed|rush) for\b/g, ' ').replace(/\b(threw|thrown|throw) for\b/g, ' ')
    .replace(/\s+/g, ' ');
  return { kind: 'threshold', mode, n: mark.n, cmp: mark.cmp, stat: mark.stat, said: t, rest, check: check ? numOf(check[1] || check[3]) : null,
    also: also ? { n: also.n, cmp: also.cmp, stat: also.stat, first: !!also.first } : null,
    allowed: mark.stat === 'points allowed' || /\b(allow|allows|allowed|allowing|gave up|give up|given up|giving up|surrender\w*|yield\w*|(held|hold|holds|holding) (opponents|teams|them|the opposition|opposing \w+))\b/.test(t),
    heldTo: /\b(were|was|got|been|get) held\b/.test(t), threw: /\b(threw|thrown|throw|throws|passes|passing|pass)\b/.test(t),
    sacked: /\b(sacked|sacks allowed|allowed \S+ sacks|gave up \S+ sacks)\b/.test(t) };
}

// The query: the threshold plus every condition said, game-level and in-game.
const NOT_CONDITIONS = ['yardsMin', 'yardsMax', 'explosive', 'touchdown', 'passLength'];
export function thresholdQuery(q, th, ctx, teamSubject) {
  const f = parseFilters(th.rest, { season: ctx.season, runContext: false });
  const filters = { ...q.filters, ...f.filters };
  for (const k of NOT_CONDITIONS) delete filters[k];
  const subject = q.subject || teamSubject(ctx.followed);
  // "The first time since 2021": the year is what is being checked, not the time span.
  if (th.mode === 'since' && f.scope?.kind === 'seasons') return { ...thresholdQuery(q, { ...th, rest: th.rest.replace(/\bsince (19|20)\d\d\b/, ' ') }, ctx, teamSubject), smart: { ...th, sinceYear: f.scope.from } };
  return { ...q, intent: 'smart', smart: th, subject, filters, scope: f.scope || { kind: 'career' }, explicitScope: !!f.scope,
    words: { role: null, defense: false }, hasStatWords: true, compare: null };
}
