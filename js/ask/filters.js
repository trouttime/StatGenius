// Phrases that narrow which plays count, and which time span to look at.
import { TEAM_WORDS } from './lexicon.js';

const TEAM_ANY = Object.values(TEAM_WORDS).flatMap((w) => w.split('|')).sort((a, b) => b.length - a.length).join('|');
// What people call a stadium → names it has had in the schedule data.
export const STADIUMS = [['lambeau', ['lambeau']], ['soldier field', ['soldier']], ['ford field', ['ford field']], ['arrowhead', ['arrowhead']],
  ['metlife', ['metlife']], ['us bank', ['u.s. bank', 'us bank']], ['sofi', ['sofi']], ['allegiant', ['allegiant']], ['superdome', ['superdome']],
  ['lucas oil', ['lucas oil']], ['lincoln financial', ['lincoln financial']], ['gillette', ['gillette']], ['lumen', ['lumen', 'centurylink']],
  ['levis', ['levi']], ['att stadium', ['at&t', 'cowboys stadium']], ['mile high', ['mile high']], ['highmark', ['highmark', 'new era', 'ralph wilson']],
  ['acrisure', ['acrisure', 'heinz']], ['heinz', ['acrisure', 'heinz']], ['hard rock', ['hard rock', 'sun life']], ['raymond james', ['raymond james']]];

// "Rushes to left middle right", "runs by direction", "passes by quarter": one table with a column per value, not a single total.
const SIDES = [['Left', 'left'], ['Middle', 'middle'], ['Right', 'right']];
export function parseBreakdown(t, { passing, runContext }) {
  const named = SIDES.filter(([, w]) => new RegExp(`\\b${w}\\b`).test(t));
  const by = /\b(by|per|each|every|across|broken down by|split by|splits by|breakdown by|break down by) (the )?(direction|side|quarters?|downs?|halves|half|length|depth|distance|gaps?)\b|\b(breakdown|break down|splits?)\b(?! by)/.test(t);
  const make = (name, key, values) => ({ by: 'split', name: 'breakdown', title: name, values: values.map(([label, v]) => ({ label, filters: { [key]: v } })) });
  if (/\b(run pass (split|ratio|mix|balance)|pass run (split|ratio|mix)|play ?calling|run (vs|or|versus) pass|pass (vs|or|versus) run|how often (do|did|are) (they|\w+) (run|pass))\b/.test(t)) return make('play type', 'playType', [['Run', 'run'], ['Pass', 'pass']]);
  const sideAsk = /\b(which|what) (side|way|direction)\b|\bwhere (are|is|do|does) (they|\w+) (run|running)\b/.test(t);
  if (named.length >= 2 || sideAsk || (by && /\b(direction|side|which way|where)\b/.test(t))) {
    return make('direction', passing ? 'passLocation' : 'runLocation', named.length >= 2 ? named : SIDES);
  }
  // Over the season: month by month, or the first half of the season against the second.
  if (/\b(month by month|by month|each month|every month|per month|monthly)\b/.test(t)) return make('month', 'month', [['Sep', 9], ['Oct', 10], ['Nov', 11], ['Dec', 12], ['Jan', 1]]);
  if (/\b(first|1st) half of the (season|year)\b.{0,25}\b(second|2nd) half\b|\b(early|first half) (vs|versus|or|compared to) (late|second half)( season)?\b/.test(t)) return { by: 'split', name: 'breakdown', title: 'half of the season', values: [{ label: 'Weeks 1-9', filters: { weekMax: 9 } }, { label: 'Week 10 on', filters: { weekMin: 10 } }] };
  if (by && /\b(quarters?)\b/.test(t)) return make('quarter', 'quarter', [['1st', 1], ['2nd', 2], ['3rd', 3], ['4th', 4]]);
  if (by && /\b(downs?)\b/.test(t)) return make('down', 'down', [['1st down', 1], ['2nd down', 2], ['3rd down', 3], ['4th down', 4]]);
  if (by && /\b(halves|half)\b/.test(t)) return make('half', 'half', [['1st half', 1], ['2nd half', 2]]);
  if (by && /\b(length|depth|short or deep|distance)\b/.test(t)) return make('pass length', 'passLength', [['Short', 'short'], ['Deep', 'deep']]);
  if (by && /\bgaps?\b/.test(t) && runContext) return make('gap', 'runGap', [['End', 'end'], ['Tackle', 'tackle'], ['Guard', 'guard']]);
  return null;
}

export function parseSplits(t, runContext) {
  const vs = /\b(vs|versus|or|than|compared? (to|with)|better|worse|difference)\b/.test(t);
  if (!vs) return null;
  const has = (re) => re.test(t);
  const make = (name, a, fa, b, fb) => ({ by: 'split', name, values: [{ label: a, filters: fa }, { label: b, filters: fb }] });
  if (runContext && has(/\boutside\b/) && has(/\binside\b|up the middle/)) {
    return make('gap', 'Outside', { runGap: 'end' }, 'Inside', { runLocation: 'middle' });
  }
  // "Inside the 10" and "outside the red zone" are field position, not the roof.
  if (has(/\b(indoors?|inside(?! (the |their |the opponents? )?(\d|red ?zone))|stadium|dome|under a roof)\b/) && has(/\b(outdoors?|outside(?! (the |of )?(\d|red ?zone))|open air)\b/)) {
    return make('roof', 'Indoors', { roof: 'indoor' }, 'Outdoors', { roof: 'outdoor' });
  }
  if (has(/\bhome\b/) && has(/\b(road|away)\b/)) return make('home', 'Home', { home: true }, 'Road', { home: false });
  if (has(/\bgrass\b/) && has(/\bturf\b/)) return make('surface', 'Grass', { surface: 'grass' }, 'Turf', { surface: 'turf' });
  if (has(/\b1st half\b(?! of the (season|year))/) && has(/\b2nd half\b(?! of the (season|year))/) && !/half of the (season|year)/.test(t)) return make('half', '1st half', { half: 1 }, '2nd half', { half: 2 });
  if (has(/\bleft\b/) && has(/\bright\b/)) return make('side', 'Left', { dir: 'left' }, 'Right', { dir: 'right' });
  if (has(/\b(leading|ahead|winning)\b/) && has(/\b(trailing|behind|losing)\b/)) {
    return make('score', 'Leading', { scoreState: 'leading' }, 'Trailing', { scoreState: 'trailing' });
  }
  if (has(/\bshotgun\b/) && has(/\bunder center\b/)) return make('shotgun', 'Shotgun', { shotgun: true }, 'Under center', { shotgun: false });
  return null;
}

// Returns { filters, scope, baseline, dir, gap, rest }. Matched phrases are removed as they are read.
export function parseFilters(text, { season, runContext }) {
  let t = ` ${text} `;
  const filters = {};
  let dir = null; let gap = null; let scope = null; let baseline = null;
  const on = (re, fn) => {
    const m = t.match(re);
    if (m) { fn(m); t = t.replace(m[0], ' '); }
    return !!m;
  };

  // Negated conditions: "not in primetime", "outside the red zone", "excluding garbage time", "except on 3rd down".
  // Each negated chunk is read on its own, and the plays must fail it.
  for (let guard = 0; guard < 3; guard++) {
    const m = t.match(/\b(not|except|excluding|excepting|other than|outside( of)?(?= (the )?(red ?zone|10|20|5)\b)|apart from)( (in|on|at|from|during|when|for))?\s+((?:(?!\b(and|but|vs|versus|since|this|last|in 20\d\d|over the)\b)[\w'+-]+ ?){1,5})/);
    if (!m) break;
    // Take the fewest words that make a condition, then grow only while it stays the same condition ("the 4th" → "the 4th quarter").
    const words = m[7].trim().split(/\s+/); const lead = m[6] ? `${m[6]} ` : '';
    const read = (k) => parseFilters(`${lead}${words.slice(0, k).join(' ')}`, { season, runContext }).filters;
    let k = 1; while (k <= words.length && !Object.keys(read(k)).length) k++;
    if (k > words.length) break;
    const keys = Object.keys(read(k)).sort().join();
    while (k < words.length && Object.keys(read(k + 1)).sort().join() === keys && Object.keys(read(k + 1)).length) k++;
    // Give back trailing words that add nothing ("the 4th quarter under" → "under center" stays for the next filter).
    while (k > 1 && Object.keys(read(k - 1)).sort().join() === keys) k--;
    while (k < words.length && /^(quarter|half|down|zone|games?|time|degrees)$/.test(words[k])) k++;
    const inner = read(k);
    const used = `${m[0].slice(0, m[0].length - m[7].length)}${words.slice(0, k).join(' ')}`;
    if (m[2] || /^outside/.test(m[1])) { delete inner.runGap; delete inner.runLocation; if (!Object.keys(inner).length) inner.redZone = true; }
    filters.not = { ...(filters.not || {}), ...inner };
    t = t.replace(used, ' ');
  }

  // Week ranges: "since week 10", "weeks 5 through 9", "before week 8", "after the bye week" handled elsewhere.
  on(/\b(since|from|after) week (\d+)\b/, (m) => { filters.weekMin = Number(m[2]) + (m[1] === 'after' ? 1 : 0); });
  on(/\b(before|until|through|thru|up to) week (\d+)\b/, (m) => { filters.weekMax = Number(m[2]) - (m[1] === 'before' ? 1 : 0); });
  on(/\bweeks? (\d+) ?(-|to|through|thru) ?(\d+)\b/, (m) => { filters.weekMin = Number(m[1]); filters.weekMax = Number(m[3]); });
  on(/\bweek (\d+)\b/, (m) => { if (filters.weekMin == null && filters.weekMax == null) filters.week = Number(m[1]); });
  on(/\b(in |during )?(the |their |his )?(season opener|opener|opening game|(first|1st) game of the (season|year))\b/, () => { filters.week = 1; });
  // One named game: "the Packers game", "the game against Dallas" is the most recent meeting (the team word stays for the parser).
  const named = t.match(new RegExp(`\\b(in|during|from) the (${TEAM_ANY}) game\\b`));
  if (named) { t = t.replace(named[0], ` vs ${named[2]} `); scope = { kind: 'lastN', n: 1 }; }
  on(/\b(in|during|from) the game (?=(against|vs|versus|with|at) )/, () => { scope = { kind: 'lastN', n: 1 }; });
  // Playoff rounds come before "division" ("divisional round") and the plain playoffs.
  on(/\b(in |during )?(the )?(wild ?card)( round| game| weekend| games)?\b/, () => { filters.round = 'WC'; scope ??= { kind: 'career' }; });
  on(/\b(in |during )?(the )?divisional (round|playoffs?|playoff games?)\b|\b(in |during )?the divisional game\b/, () => { filters.round = 'DIV'; scope ??= { kind: 'career' }; });
  on(/\b(in |during )?(the )?((afc|nfc|conference) (championship|title)( games?)?|championship games?|conference finals?)\b/, () => { filters.round = 'CON'; scope ??= { kind: 'career' }; });
  on(/\b(in |during )?(the |a )?super ?bowls?\b/, () => { filters.round = 'SB'; scope ??= { kind: 'career' }; });
  // Broadcast nights: "on Monday Night Football", "SNF".
  on(/\b(on |in )?(monday|sunday|thursday) nights?( football| games?)?\b|\b(on |in )?(mnf|snf|tnf)\b/, (m) => {
    const day = m[2] || { mnf: 'monday', snf: 'sunday', tnf: 'thursday' }[m[5]];
    filters.weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'].indexOf(day); filters.primetime = true;
  });
  on(/\b(on |in )?(the )?(thanksgiving|christmas|new years)( day| eve)?( games?)?\b/, (m) => { filters.holiday = m[3] === 'new years' ? 'newyear' : m[3]; scope ??= { kind: 'career' }; });
  const stadium = STADIUMS.find(([said]) => new RegExp(`\\b${said}\\b`).test(t));
  if (stadium) { on(new RegExp(`\\b(at |in )?${stadium[0]}( field| stadium| center)?\\b`), () => { filters.stadium = stadium[0]; scope ??= { kind: 'career' }; }); }

  // Comparisons against an average or another season come first so their words are not read as the scope.
  on(/\b(vs|versus|compared? (that )?(to|with)|than) (his |their |the |our )?(season average|average this season|season avg)\b/, () => { baseline = { kind: 'season', season }; });
  on(/\b(vs|versus|compared? (that )?(to|with)|than) (last (season|year))\b/, () => { baseline = { kind: 'season', season: season - 1 }; });

  const cmpNow = /\b(better|best|worse|worst|than|versus|vs|compare\w*|who(s| is)|whos|lately|these days)\b/.test(t) && !/\b(today|tonight|this game|the game|in game|live)\b/.test(t);
  on(cmpNow ? /\b(this game|today|tonight|(in|of|during|for) the game)\b/ : /\b(this game|today|tonight|right now|so far|(in|of|during|for) the game|the game (so far|right now))\b/, () => { scope = { kind: 'game' }; });
  on(/\blast (\d+|two|three|four|five) games?\b/, (m) => { scope = { kind: 'lastN', n: Number(m[1]) || { two: 2, three: 3, four: 4, five: 5 }[m[1]] }; });
  on(/\blast (\d+|two|three|four|five) (weeks|matchups)\b/, (m) => { scope = { kind: 'lastN', n: Number(m[1]) || { two: 2, three: 3, four: 4, five: 5 }[m[1]] }; });
  on(/\b(last (week|weekend|night|sunday|monday|thursday|saturday)|yesterday|(his |their )?(most )?recent game|(this )?past (week|weekend)|last time out)\b/, () => { scope = { kind: 'lastN', n: 1 }; });
  on(/\b(last (time|meeting|matchup)|last played|when did .* last (play|face|meet)|how did .* do against .* last time)\b/, () => { if (!/\blast time\b.*?\d+\+? (yards?|touchdowns?|tds?|catches|receptions|carries|targets|sacks|points)\b/.test(text)) scope = { kind: 'lastN', n: 1 }; });
  on(/\blast game\b/, () => { scope = { kind: 'lastN', n: 1 }; });
  on(/\b(lately|recently|of late)\b/, () => { scope = { kind: 'lastN', n: 3 }; });
  on(/\bsince (19[2-9]\d|20\d\d)\b/, (m) => { scope = { kind: 'seasons', from: Number(m[1]) }; });
  on(/\b(this (year|season)|on the (year|season))\b/, () => { scope = { kind: 'season', season }; });
  on(/\b(last (year|season))\b/, () => { scope = { kind: 'season', season: season - 1 }; });
  on(/\b(in |during )?(20[12]\d)\b/, (m) => { scope = { kind: 'season', season: Number(m[2]) }; });
  // Seasons before 2010 (the lists and season lines go back to 1999 for players, 1920 for games). Needs "in", "during" or similar so a number like 2000 yards stays a stat.
  on(/\b(?:in|during|of|for|from|back in|the) (19[2-9]\d|200\d)\b(?! (?:rushing |receiving |passing |total )?(?:yards?|yds|touchdowns?|tds?|receptions?|catches|sacks?|carries|points|attempts|targets|tackles|interceptions))/, (m) => { scope = { kind: 'season', season: Number(m[1]) }; });
  on(/\b(?:19[2-9]\d|200\d) (?:season|campaign)\b/, (m) => { scope = { kind: 'season', season: Number(m[0].slice(0, 4)) }; });
  on(/\b(career|all time|ever|lifetime)\b/, () => { scope = { kind: 'career' }; });
  on(/\bas a (lion|detroit lion)\b/, () => { scope = { kind: 'career' }; filters.team = 'DET'; });

  on(/\b(under|below|less than|colder than) (\d+) degrees?\b/, (m) => { filters.tempMax = Number(m[2]); });
  on(/\b(over|above|more than|warmer than) (\d+) degrees?\b/, (m) => { filters.tempMin = Number(m[2]); });
  on(/\b(in the cold|cold weather|cold games?|when its cold|when it s cold|freezing)\b/, () => { filters.tempMax ??= 40; });
  on(/\b(warm weather|in the heat|hot weather|hot games?|in the warmth|when its hot|when it s hot)\b/, () => { filters.tempMin ??= 75; });
  on(/\bwind (over|above) (\d+)\b/, (m) => { filters.windMin = Number(m[2]); });
  on(/\b(windy|in the wind)\b/, () => { filters.windMin = 15; });

  on(/(?<=longest )(touchdown|td)( run| catch| pass| reception)?\b/, () => { filters.touchdown = true; });
  on(/\bred ?zone\b/, () => { filters.redZone = true; });
  on(/\bgoal ?line\b/, () => { filters.goalLine = true; });
  on(/\bgoal to go\b/, () => { filters.goalToGo = true; });
  on(/\b3rd (and|&)? ?long\b/, () => { filters.down = 3; filters.toGoMin = 7; });
  on(/\b(1st|2nd|3rd|4th|first|second|third|fourth) (and|&)? ?(short|long|medium)\b/, (m) => {
    filters.down = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3 }[m[1]] || 4;
    if (m[3] === 'short') filters.toGoMax = 3; else if (m[3] === 'long') filters.toGoMin = 7; else { filters.toGoMin = 4; filters.toGoMax = 6; }
  });
  // In-game margins: "when trailing by 7 or more", "up by 10+", "in a one-score game".
  on(/\b(trailing|trails?|down|behind|losing) by (at least )?(\d+)\b/, (m) => { filters.trailBy = Number(m[3]); delete filters.marginLoss; });
  on(/\b(leading|leads?|ahead|up|winning) by (at least )?(\d+)\b/, (m) => { filters.leadBy = Number(m[3]); delete filters.marginWin; });
  on(/\b(one|1)[ -](score|possession) games?\b|\bclose games?\b|\bwithin (one score|8|7)\b/, () => { filters.closeGame = 8; });
  on(/\binside (the |their |the opponents? |the opponent s )?(\d+)\b/, (m) => { const n = Number(m[2]); if (n === 20) filters.redZone = true; else filters.insideYd = n; });
  on(/\b(1st|2nd|3rd|4th|first|second|third|fourth) and (\d+)\b/, (m) => { filters.down = { '1st': 1, first: 1, '2nd': 2, second: 2, '3rd': 3, third: 3 }[m[1]] || 4; filters.toGoMin = Number(m[2]); filters.toGoMax = Number(m[2]); });
  on(/\b([1-4])(st|nd|rd|th) (quarter|qtr)\b/, (m) => { filters.quarter = Number(m[1]); });
  on(/\b(1st|2nd) half\b(?! of the (season|year))/, (m) => { if (!/half of the (season|year)/.test(t)) filters.half = m[1] === '1st' ? 1 : 2; });
  on(/\b(after (the )?half ?time|after the (half|break)|coming out of (the )?half ?time)\b/, () => { filters.half = 2; });
  on(/\b(before (the )?half ?time|before the half)\b/, () => { filters.half = 1; });
  // "in the 4th" alone is the quarter ("4th and 2", "4th down" are not).
  on(/\b(in|during) the ([1-4])(st|nd|rd|th)\b(?! (and|&|down|downs|half|quarter|qtr|round|pick|week|game|string|year|season|place|best|most))/, (m) => { filters.quarter ??= Number(m[2]); });
  on(/\bovertime\b/, () => { filters.quarter = 5; });
  on(/\b(two|2) minute (drill|warning|offense)?\b/, () => { filters.twoMinute = true; });
  on(/\b(on )?(3rd|4th|2nd) downs?\b/, (m) => { filters.down = { '2nd': 2, '3rd': 3, '4th': 4 }[m[2]]; });
  on(/\bon 1st downs?\b|\b1st down (carries|runs|rushes|passes|throws)\b/, () => { filters.down = 1; });
  on(/\b(on )?early downs?\b/, () => { filters.down = [1, 2]; });
  on(/\b(on )?late downs?\b/, () => { filters.down = [3, 4]; });

  on(/\b(won|win|wins|winning|beat|beating) by (at least )?(\d+)( points?)?( or more| or higher|\+)?\b/, (m) => { filters.marginWin = Number(m[3]); });
  on(/\b(lost|lose|loses|losing) by (at least )?(\d+)( points?)?( or more| or higher|\+)?\b/, (m) => { filters.marginLoss = Number(m[3]); });
  on(/\b(trailing|when (they |we |he )?(are |is )?(down|behind|losing)|while (down|behind|losing)|from behind)\b/, () => { filters.scoreState = 'trailing'; });
  on(/\b(with (the|a) lead|when (they |we |he )?(are |is )?(leading|ahead|winning|up)|while (leading|ahead|winning)|leading)\b(?! (rusher|receiver|passer|tackler|tacklers|scorer|wideout|target|the))/, () => { filters.scoreState = 'leading'; });
  on(/\b(tie game|when tied|while tied|score is tied|tied games?|when it s tied|when its tied)\b/, () => { filters.scoreState = 'tied'; });
  on(/\bshotgun\b/, () => { filters.shotgun = true; });
  on(/\bunder center\b/, () => { filters.shotgun = false; });
  on(/\b(no huddle|hurry up)\b/, () => { filters.noHuddle = true; });
  on(/\b(at home|home games?)\b/, () => { filters.home = true; });
  on(/\b(on the road|road games?|away games?|away from home)\b/, () => { filters.home = false; });
  on(/\b(on )?grass\b/, () => { filters.surface = 'grass'; });
  on(/\b(on )?turf\b/, () => { filters.surface = 'turf'; });
  on(/\b(on|in|during) (a |the )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)s?( games?| night)?\b(?! (night|afternoon|morning) football)/, (m) => { filters.weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(m[3]); });
  on(/\b(prime ?time|night games?|under the lights)\b/, () => { filters.primetime = true; });
  // Kickoff windows, Eastern time: early (1pm), late afternoon (4:05/4:25).
  on(/\b(1 ?pm|1 ?o ?clock|noon|early (games?|window|slate|kickoffs?)|in the early window)\b/, () => { filters.kickoff = 'early'; });
  on(/\b(4 ?pm|4:?05|4:?25|4 ?o ?clock|late afternoon|late (games?|window|slate)|afternoon games?)\b/, () => { filters.kickoff = 'late'; });
  on(/\b(in the )?division(al)?( games?)?\b/, () => { filters.division = true; });
  on(/\b(after (a |the )?bye)\b/, () => { filters.afterBye = true; });
  // The game's result: "in wins", "in games they lost".
  on(/\b(in|during) (their |his |our )?(wins|victories|a win|games (they|he|we|the team) (have |has )?won|winning efforts?)\b/, () => { filters.result = 'W'; });
  on(/\b(in|during) (their |his |our )?(losses|defeats|a loss|games (they|he|we|the team) (have |has )?lost|losing efforts?)\b/, () => { filters.result = 'L'; });
  on(/\b(after|following|coming off|off of|off) (a |the |each |every )?(loss|losses|defeat|defeats)\b|\bbounce ?back\b/, () => { filters.afterLoss = true; });
  on(/\b(after|following|coming off|off of|off) (a |the |each |every )?(win|wins|victory|victories)\b/, () => { filters.afterWin = true; });
  on(/\b(playoffs?|postseason)\b/, () => { filters.playoffs = true; scope ??= { kind: 'career' }; });
  // Months, named singly or as a list, and the parts of the season people name instead of months.
  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const any = months.join('|');
  const num = (name) => months.indexOf(name) + 1;
  on(new RegExp(`\\bin (${any})((,| and| or|,? and|,? or) (${any}))+\\b`), (m) => {
    filters.month = [...new Set(m[0].match(new RegExp(any, 'g')).map(num))];
  });
  on(new RegExp(`\\bin (${any})\\b`), (m) => { filters.month = num(m[1]); });
  on(/\b(in (the )?winter|winter games?|in the (cold )?winter months?)\b/, () => { filters.month ??= [12, 1, 2]; });
  on(/\b(late in the (season|year)|late[- ]season|down the stretch|in the final (weeks|stretch))\b/, () => { filters.month ??= [12, 1]; });
  on(/\b(early in the (season|year)|early[- ]season)\b/, () => { filters.month ??= [9, 10]; });

  on(/\b(stuffed|no gain or (a )?loss|for no gain or (a )?loss|for (zero|0) or less)\b/, () => { filters.yardsMax = 0; });
  on(/\b(for a loss|negative (runs|carries|plays))\b/, () => { filters.yardsMax = -1; });
  on(/\b(over|more than) (\d+) yards?\b(?! (per|a|in|rushing|receiving|passing))/, (m) => { filters.yardsMin = Number(m[2]) + 1; });
  on(/\b(at least (\d+)|(\d+)\+|(\d+) or more) yards?\b(?! (rushing|receiving|passing))/, (m) => { filters.yardsMin = Number(m[2] || m[3] || m[4]); });
  on(/\b(under|less than|fewer than) (\d+) yards?\b/, (m) => { filters.yardsMax = Number(m[2]) - 1; });
  on(/\b(explosive|chunk|big) (plays?|runs?|gains?|catches|receptions|passes|carries)\b/, () => { filters.explosive = true; });

  on(/\b(deep (shots?|balls?|passes|throws)|bombs|deep)\b/, () => { filters.passLength = 'deep'; });
  on(/\bshort (passes|throws)\b/, () => { filters.passLength = 'short'; });

  on(/\b(left|right) (end|tackle|guard)\b/, (m) => { dir = m[1]; gap = m[2]; });
  on(/\b(up the middle|to the middle|over the middle|the middle|middle)\b/, () => { dir = 'middle'; });
  on(/\b(to (the |his )?)?(left|right)(?! now)( side)?\b/, (m) => { dir = m[3]; });

  // "inside" and "outside" mean the gap next to run words and the roof otherwise.
  on(/\b(outdoors?|outside stadiums?|open air|in the elements)\b/, () => { filters.roof = 'outdoor'; });
  on(/\b(indoors?|in (a )?(stadium|dome)|inside (a )?(stadium|dome)|domes?|under a roof|with a roof)\b/, () => { filters.roof = 'indoor'; });
  on(/\b(outdoors?|open air|in the elements)\b/, () => { filters.roof = 'outdoor'; });
  on(/\boutside\b(?! stadiums?)/, () => { if (runContext || /\b(runs?|rush\w*|carr\w+|run the ball|running|ypc|yards per carry|big runs|success rate)\b/.test(t)) gap = 'end'; else filters.roof = 'outdoor'; });
  on(/\binside\b(?! (the|their|the opponents?) \d)/, () => { if (runContext) dir = 'middle'; else if (!/\binside (the |their )?\d/.test(t)) filters.roof = 'indoor'; });

  return { filters, scope, baseline, dir, gap, rest: t };
}
