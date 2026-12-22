// Conditions a fan can stack on a stat ("on 3rd down, when trailing, in the cold, after a sack"), each a plain test on one play,
// plus the words that mean them. Used by the team, player and defender builders.
import { linkPrevious } from '../../engine/query.js';
import { DIVISIONS } from '../facts/games.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
export const dirOf = (p) => p.runLocation || p.passLocation || null;

// Conditions that can be stacked. Every condition is a plain test on one play.
export const FILTERS = {
  first: ['on 1st down', (p) => p.down === 1], second: ['on 2nd down', (p) => p.down === 2], third: ['on 3rd down', (p) => p.down === 3], fourth: ['on 4th down', (p) => p.down === 4],
  early: ['on early downs', (p) => p.down === 1 || p.down === 2], late_down: ['on 3rd or 4th down', (p) => p.down >= 3],
  q1: ['in the 1st quarter', (p) => p.quarter === 1], q2: ['in the 2nd quarter', (p) => p.quarter === 2], q3: ['in the 3rd quarter', (p) => p.quarter === 3], q4: ['in the 4th quarter', (p) => p.quarter === 4],
  firsthalf: ['in the first half', (p) => p.quarter <= 2], secondhalf: ['in the second half', (p) => p.quarter >= 3 && p.quarter <= 4],
  leading: ['when leading', (p) => p.scoreDiff > 0], trailing: ['when trailing', (p) => p.scoreDiff < 0], tied: ['when tied', (p) => p.scoreDiff === 0],
  close: ['in one-score games', (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) <= 8], blowout: ['in blowouts (17+ points)', (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) >= 17],
  redzone: ['in the red zone', (p) => p.yardline100 != null && p.yardline100 <= 20], goalline: ['inside the 5', (p) => p.yardline100 != null && p.yardline100 <= 5],
  ownhalf: ['in their own half', (p) => p.yardline100 != null && p.yardline100 > 50], opphalf: ['past midfield', (p) => p.yardline100 != null && p.yardline100 <= 50],
  short: ['needing 2 or fewer yards', (p) => p.toGo != null && p.toGo <= 2], medium: ['needing 3 to 7 yards', (p) => p.toGo != null && p.toGo >= 3 && p.toGo <= 7], long: ['needing 8 or more yards', (p) => p.toGo != null && p.toGo >= 8],
  shotgun: ['from shotgun', (p) => p.shotgun === true], undercenter: ['under center', (p) => p.shotgun === false],
  left: ['to the left', (p) => dirOf(p) === 'left'], middle: ['up the middle', (p) => dirOf(p) === 'middle'], right: ['to the right', (p) => dirOf(p) === 'right'],
  deep: ['on deep passes', (p) => p.playType === 'pass' && p.passLength === 'deep'], shortpass: ['on short passes', (p) => p.playType === 'pass' && p.passLength === 'short'],
  home: ['at home', () => true], away: ['on the road', () => true], afterwin: ['after a win', () => true], afterloss: ['after a loss', () => true],
  twomin: ['in two-minute situations', (p) => (p.quarter === 2 || p.quarter === 4) && p.clockSec != null && p.clockSec <= 120], nohuddle: ['in no-huddle', (p) => p.noHuddle === true],
  cold: ['in the cold (40°F or below)', (p) => p.tempF != null && p.tempF <= 40], wind: ['in the wind (15+ mph)', (p) => p.windMph != null && p.windMph >= 15], dome: ['in domes', (p) => p.roof === 'dome' || p.roof === 'closed'], outdoors: ['outdoors', (p) => p.roof === 'outdoors'],
  primetime: ['in prime time', (p) => p.primetime === true], division: ['in division games', (p) => p.division === true],
  vsgood: ['against strong opponents (top 10 unit)', () => true], vsbad: ['against weak opponents (bottom 10 unit)', () => true],
  run: ['on runs', (p) => p.playType === 'run'], pass: ['on passes', (p) => p.playType === 'pass' || p.playType === 'sack' || p.playType === 'scramble'],
};


// Opponent groups: "against the NFC North", "against AFC teams". The opponent is the other side of the ball.
const GROUPS = {}; for (const [d, ts] of Object.entries(DIVISIONS)) { GROUPS['opp_' + d.toLowerCase().replace(' ', '')] = [`against the ${d}`, ts]; }
for (const c of ['AFC', 'NFC']) GROUPS['opp_' + c.toLowerCase()] = [`against ${c} teams`, Object.entries(DIVISIONS).filter(([d]) => d.startsWith(c)).flatMap(([, t]) => t)];
for (const [k, [label]] of Object.entries(GROUPS)) FILTERS[k] = [label, () => true];
const GROUP_WORDS = Object.keys(GROUPS).map((k) => { const d = k.slice(4); const m = d.match(/^(afc|nfc)(east|west|north|south)?$/); return [k, new RegExp(`\\b(against|vs\\.?|versus)( the)? ${m[1]}${m[2] ? ' ?' + m[2] : '(?! ?(east|west|north|south))( teams| opponents| foes)?'}\\b`)]; });

// Exact distances ("third and 5") and field lines ("inside the 10"), plus drive starts, short rest and heat.
for (let n = 1; n <= 15; n++) FILTERS['togo_' + n] = [`needing ${n} yard${n > 1 ? 's' : ''}`, (p) => p.toGo === n];
for (const n of [10, 15, 25, 30, 35, 40, 45]) FILTERS['inside_' + n] = [`inside the ${n}`, (p) => p.yardline100 != null && p.yardline100 <= n];
Object.assign(FILTERS, {
  drivestart: ['on the first play of a drive', (p) => p.__ds === true], shortrest: ['on short rest', () => true], hot: ['in the heat (80°F or above)', (p) => p.tempF != null && p.tempF >= 80],
});
const DIST_WORDS = [];
for (let n = 2; n <= 20; n++) { FILTERS['togoge_' + n] = [`needing ${n}+ yards`, (p) => p.toGo != null && p.toGo >= n]; }
FILTERS.oppterr = ['in opponent territory', (p) => p.yardline100 != null && p.yardline100 <= 50];
const NUMW = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
for (let n = 2; n <= 20; n++) DIST_WORDS.push(['togoge_' + n, new RegExp(`\\b(${n} or more|${n} ?\\+|at least ${n}|more than ${n - 1}) yards? (to go|to gain|needed)\\b|\\b(needing|needs|need|with) (${n} or more|${n} ?\\+|at least ${n}) yards?\\b`)]);
DIST_WORDS.push(['oppterr', /\bopponent.?s? (territory|half|side)\b|\bopposing (territory|half)\b|\benemy territory\b|\bplus territory\b/]);
for (let n = 1; n <= 15; n++) DIST_WORDS.push(['togo_' + n, new RegExp(`\\b(1st|first|2nd|second|3rd|third|4th|fourth) and (${n}${NUMW[n] ? `|${NUMW[n]}` : ''})\\b(?!\\d| ?(yards?)? or)`)]);
for (const n of [10, 15, 25, 30, 35, 40, 45]) DIST_WORDS.push(['inside_' + n, new RegExp(`\\binside (the |their |our |the opponent.?s? )?${n}\\b(?! ?(yards? )?line (of|in) our)(?!.*\\bown\\b)`)]);

// Score margins in points: "up by 7", "down by 3", "within a field goal". Margins are from the asked team's view.
for (let n = 2; n <= 21; n++) { FILTERS['upge_' + n] = [`when up by ${n}+`, () => true]; FILTERS['downge_' + n] = [`when down by ${n}+`, () => true]; }
for (let n = 1; n <= 8; n++) { FILTERS['upby_' + n] = [`when up by ${n}`, () => true]; FILTERS['downby_' + n] = [`when down by ${n}`, () => true]; }
for (const n of [3, 4, 7, 10]) FILTERS['within_' + n] = [`within ${n} points`, (p) => p.scoreDiff != null && Math.abs(p.scoreDiff) <= n];
const MARGIN_WORDS = [];
MARGIN_WORDS.push(['downge_8', /\b(down|behind|trailing|losing) by more than (a|one) (touchdown|td|score)\b/], ['upge_8', /\b(up|ahead|leading|winning) by more than (a|one) (touchdown|td|score)\b/]);
for (let n = 2; n <= 21; n++) { const ge = `(${n} or more|${n} ?\\+|${n} or higher|at least ${n}|(more than|over|greater than) ${n - 1})\\b`; MARGIN_WORDS.push(['upge_' + n, new RegExp(`\\b(up|ahead|leading|winning) by ${ge}`)]); MARGIN_WORDS.push(['downge_' + n, new RegExp(`\\b(down|behind|trailing|losing) by ${ge}`)]); }
for (let n = 1; n <= 8; n++) { MARGIN_WORDS.push(['upby_' + n, new RegExp(`\\b(up|ahead|leading|winning) by (exactly )?${n}\\b(?!\\d)(?! or (more|higher)| ?\\+)`)]); MARGIN_WORDS.push(['downby_' + n, new RegExp(`\\b(down|behind|trailing|losing) by (exactly )?${n}\\b(?!\\d)(?! or (more|higher)| ?\\+)`)]); }
for (const n of [3, 4, 7, 10]) MARGIN_WORDS.push(['within_' + n, new RegExp(`\\bwithin ${n}( points?)?\\b(?!\\d)${n === 3 ? '|\\bwithin a (field goal|fg)\\b' : n === 7 ? '|\\bwithin a (touchdown|score)\\b' : ''}`)]);

const big = (q) => !!q && ((q.playType === 'pass' && q.complete && q.yards >= 20) || (q.playType === 'run' && q.yards >= 10));
Object.assign(FILTERS, {
  afterbig: ['after an explosive play', (p) => big(p.prev)], aftersack: ['after a sack', (p) => p.prev?.playType === 'sack'],
  afterincomplete: ['after an incompletion', (p) => p.prev?.playType === 'pass' && !p.prev.complete && !p.prev.interception],
  afterrun: ['after a run', (p) => p.prev?.playType === 'run'], afterpass: ['after a pass', (p) => !!p.prev && ['pass', 'sack', 'scramble'].includes(p.prev.playType)],
  aftergain: ['after a first down', (p) => !!p.prev?.firstDown], afterstop: ['after a stopped play', (p) => !!p.prev && (p.prev.playType === 'sack' || (p.prev.playType === 'run' && p.prev.yards <= 0) || (p.prev.playType === 'pass' && !p.prev.complete))],
  afterturnover: ['on drives after a turnover', (p) => p.__tov === true], firstdrive: ['on the opening drive', (p) => p.__fd === true],
  grass: ['on grass', (p) => !!p.surface && /grass/.test(p.surface)], turf: ['on turf', (p) => !!p.surface && !/grass/.test(p.surface)],
  thursday: ['on Thursdays', (p) => p.weekday === 4], sunday: ['on Sundays', (p) => p.weekday === 0], monday: ['on Mondays', (p) => p.weekday === 1],
  september: ['in September', (p) => p.month === 9], october: ['in October', (p) => p.month === 10], november: ['in November', (p) => p.month === 11], december: ['in December', (p) => p.month === 12],
  earlykick: ['in early games', (p) => p.kickoff === 'early'], latekick: ['in late-afternoon games', (p) => p.kickoff === 'late'],
  afterbye: ['after a bye', () => true], wins: ['in games they won', () => true], losses: ['in games they lost', () => true], leadbig: ['with a lead of 9+', () => true], trailbig: ['trailing by 9+', () => true],
  fieldgoal: ['within field-goal range', (p) => p.yardline100 != null && p.yardline100 <= 35], backed: ['backed up inside their own 20', (p) => p.yardline100 != null && p.yardline100 >= 80],
  midfield: ['around midfield', (p) => p.yardline100 != null && p.yardline100 >= 40 && p.yardline100 <= 60], goaltogo: ['in goal-to-go', (p) => p.yardline100 != null && p.toGo != null && p.toGo >= p.yardline100],
  edge: ['around the end', (p) => p.playType === 'run' && p.runGap === 'end'], rtackle: ['off tackle', (p) => p.playType === 'run' && p.runGap === 'tackle'], inside: ['on inside runs', (p) => p.playType === 'run' && (p.runGap === 'guard' || p.runLocation === 'middle')],
  behindlos: ['on throws behind the line', (p) => p.playType === 'pass' && p.airYards != null && p.airYards < 0], intermediate: ['on intermediate throws (10-19 air yards)', (p) => p.playType === 'pass' && p.airYards != null && p.airYards >= 10 && p.airYards < 20],
});
const SYN = { '1st': 'first', '2nd': 'second', '3rd': 'third', '4th': 'fourth', 'first down': 'first', 'second down': 'second', 'third down': 'third', 'fourth down': 'fourth', 'early downs': 'early', 'red zone': 'redzone', redzone: 'redzone',
  'goal line': 'goalline', 'goal-line': 'goalline', 'fourth quarter': 'q4', '4th quarter': 'q4', '1st quarter': 'q1', 'first quarter': 'q1', '2nd quarter': 'q2', 'second quarter': 'q2', '3rd quarter': 'q3', 'third quarter': 'q3',
  'first half': 'firsthalf', 'second half': 'secondhalf', '1st half': 'firsthalf', '2nd half': 'secondhalf', 'one score': 'close', 'close game': 'close', 'close games': 'close', 'under center': 'undercenter', 'short yardage': 'short', 'third and long': 'long', 'long yardage': 'long',
  'deep pass': 'deep', 'good defenses': 'vsgood', 'on the road': 'away', 'at home': 'home', 'two minute': 'twomin', 'two-minute': 'twomin', 'no huddle': 'nohuddle', 'no-huddle': 'nohuddle', 'in the cold': 'cold', 'in the wind': 'wind', 'prime time': 'primetime', 'division games': 'division', 'bad defenses': 'vsbad', 'deep passes': 'deep', 'short pass': 'shortpass', 'short passes': 'shortpass', 'to the left': 'left', 'to the right': 'right', 'up the middle': 'middle', behind: 'trailing', ahead: 'leading', up: 'leading', down: 'trailing' };
export const filterKeys = (x) => [...new Set((Array.isArray(x) ? x : String(x || '').toLowerCase().split(/[,;|]+|\s+and\s+/)).map((s) => String(s).trim().toLowerCase()).map((s) => (FILTERS[s] ? s : SYN[s] || s)).filter((k) => FILTERS[k]))].slice(0, 5);

// Opponent-quality filters need to know how good each opponent's unit is: rank 1 = best, from EPA over the whole season.
function opponentRank(plays, teams, side) {
  const opp = side === 'offense' ? 'defense' : 'offense';
  const acc = new Map();
  for (const p of plays) { const t = opp === 'defense' ? p.defense : p.offense; if (!t || !SCRIM.has(p.playType) || p.epa == null) continue; const e = acc.get(t) || { s: 0, n: 0 }; e.s += p.epa; e.n += 1; acc.set(t, e); }
  const rows = teams.filter((t) => acc.get(t)).map((t) => ({ t, v: acc.get(t).s / acc.get(t).n })).sort((a, b) => (opp === 'defense' ? a.v - b.v : b.v - a.v));
  return new Map(rows.map((r, i) => [r.t, i + 1]));
}
// The play tests for a list of condition keys, with opponent filters filled in.
export function testsFor(keys, plays, teams, side) {
  if (keys.some((k) => k.startsWith('after') && !['afterwin', 'afterloss', 'afterbye'].includes(k)) && plays.length && !plays[0].__lk) { linkPrevious(plays); plays[0].__lk = true; }
  if (keys.includes('firstdrive') && plays.length && !plays[0].__fdm) {
    const first = new Map(); for (const p of plays) { if (p.drive == null) continue; const k = `${p.gameId}|${p.offense}`; if (!first.has(k) || p.drive < first.get(k)) first.set(k, p.drive); }
    for (const p of plays) p.__fd = p.drive != null && first.get(`${p.gameId}|${p.offense}`) === p.drive; plays[0].__fdm = true;
  }
  if (keys.includes('drivestart') && plays.length && !plays[0].__dsm) {
    const top = new Map(); for (const p of plays) { if (p.drive == null || p.gameSecLeft == null) continue; const k = `${p.gameId}|${p.offense}|${p.drive}`; const c = top.get(k); if (!c || p.gameSecLeft > c) top.set(k, p.gameSecLeft); }
    for (const p of plays) p.__ds = p.drive != null && top.get(`${p.gameId}|${p.offense}|${p.drive}`) === p.gameSecLeft; plays[0].__dsm = true;
  }
  if (keys.includes('afterturnover') && plays.length && !plays[0].__tvm) {
    const byGame = new Map(); plays.forEach((p, i) => { if (!byGame.has(p.gameId)) byGame.set(p.gameId, []); byGame.get(p.gameId).push([p, i]); });
    const hot = new Set();
    for (const list of byGame.values()) {
      list.sort((a, b) => ((b[0].gameSecLeft ?? 0) - (a[0].gameSecLeft ?? 0)) || a[1] - b[1]);
      let last = null; const seen = new Set();
      for (const [p] of list) {
        if (!SCRIM.has(p.playType) && !p.interception && !p.fumbleLost) continue;
        const k = `${p.gameId}|${p.offense}|${p.drive}`;
        if (!seen.has(k)) { seen.add(k); if (last && last.offense !== p.offense && (last.interception || last.fumbleLost)) hot.add(k); }
        last = p;
      }
    }
    for (const p of plays) p.__tov = hot.has(`${p.gameId}|${p.offense}|${p.drive}`); plays[0].__tvm = true;
  }
  const mg = (p) => p.margin?.[side === 'offense' ? p.offense : p.defense]; const mine = (p) => (side === 'offense' ? p.scoreDiff : -p.scoreDiff);
  const needs = keys.some((k) => k === 'vsgood' || k === 'vsbad');
  const rk = needs ? opponentRank(plays, teams, side) : null;
  return keys.map((k) => {
    if (k === 'home' || k === 'away') return (p) => (side === 'offense' ? p.isHome : !p.isHome) === (k === 'home');
    if (k === 'afterwin' || k === 'afterloss') return (p) => p.prevResult?.[side === 'offense' ? p.offense : p.defense] === (k === 'afterwin' ? 'W' : 'L');
    if (side === 'defense' && (k === 'leading' || k === 'trailing')) return (p) => (k === 'leading' ? p.scoreDiff < 0 : p.scoreDiff > 0); // scoreDiff is the offense's view; "when trailing" is about the team asked about
    if (k === 'shortrest') return (p) => { const d = p.restDays?.[side === 'offense' ? p.offense : p.defense]; return d != null && d <= 6; };
    if (k === 'afterbye') return (p) => (p.restDays?.[side === 'offense' ? p.offense : p.defense] ?? 0) >= 13;
    if (k === 'wins') return (p) => mg(p) != null && mg(p) > 0; if (k === 'losses') return (p) => mg(p) != null && mg(p) < 0;
    if (/^(upge|downge)_/.test(k)) { const [d, n] = k.split('_'); return (p) => p.scoreDiff != null && (d === 'upge' ? mine(p) >= +n : mine(p) <= -n); }
    if (/^(upby|downby)_/.test(k)) { const [d, n] = k.split('_'); return (p) => p.scoreDiff != null && (d === 'upby' ? mine(p) === +n : mine(p) === -n); }
    if (k === 'leadbig') return (p) => p.scoreDiff != null && mine(p) >= 9; if (k === 'trailbig') return (p) => p.scoreDiff != null && mine(p) <= -9;
    if (k === 'vsgood') return (p) => (rk.get(side === 'offense' ? p.defense : p.offense) || 99) <= 10;
    if (k === 'vsbad') return (p) => (rk.get(side === 'offense' ? p.defense : p.offense) || 0) >= teams.length - 9;
    if (GROUPS[k]) { const set = new Set(GROUPS[k][1]); return (p) => set.has(side === 'offense' ? p.defense : p.offense); }
    return FILTERS[k][1];
  });
}
// Only the games in range: the last N weeks of the data, or since a week number.
export function restrict(plays, args) {
  const last = Number(args.last) || 0; const since = Number(args.since) || 0;
  if (!last && !since) return plays;
  let max = 0; for (const p of plays) if (p.week > max) max = p.week;
  const from = since || max - last + 1;
  return plays.filter((p) => p.week >= from);
}

export const FILTER_WORDS = [
  ...GROUP_WORDS, ...DIST_WORDS, ...MARGIN_WORDS,
  ['upby_7', /\b(up|ahead|leading|winning) by (a|one) (touchdown|td)\b/], ['downby_7', /\b(down|behind|trailing|losing) by (a|one) (touchdown|td)\b/], ['upby_3', /\b(up|ahead|leading|winning) by (a|one) (field goal|fg)\b/], ['downby_3', /\b(down|behind|trailing|losing) by (a|one) (field goal|fg)\b/],
  ['drivestart', /\b(first|opening) play of (a |the |each |every )?drives?\b|\bdrive.?starters?\b|\bstart(ing)? (a |of a )?drives?\b/], ['shortrest', /\bshort rest\b|\bon a short week\b|\bthursday after\b/], ['hot', /\b(in the )?(heat|hot weather)\b|\b(80|90) degrees\b/], ['first', /\b(1st|first) and (\d|one|two|three|four|five|six|seven|eight|nine|ten|long|short|goal)/], ['second', /\b(2nd|second) and (\d|one|two|three|four|five|six|seven|eight|nine|ten|long|short|goal)/], ['fourth', /\b(4th|fourth) and (\d|long|short|goal|inches)/],
  ['first', /\b(1st|first) downs?\b|\bfirst (or|and|vs\.?|versus) (second|2nd|third|3rd) downs?\b/], ['second', /\b(2nd|second) downs?\b|\b(first|1st) (or|and|vs\.?|versus) (second|2nd)( downs?)?\b/], ['third', /\b(3rd|third)[- ]downs?\b|\bthird and\b|\b3rd and\b/], ['fourth', /\b(4th|fourth) downs?\b/], ['early', /\bearly downs?\b/],
  ['q1', /\b(1st|first) quarter\b|\bin the (1st|first)\b(?! half)/], ['q2', /\b(2nd|second) quarter\b/], ['q3', /\b(3rd|third) quarter\b|\bin the (3rd|third)\b(?! down)/], ['q4', /\b(4th|fourth) quarter\b|\bin the (4th|fourth)\b|\bin the fourth\b|\bcrunch time\b/],
  ['q1', /\b(quarter|qtr) (vs\.?|versus|than|or|and) (in )?the first\b(?! half)/], ['firsthalf', /\bthan (in )?the first\b(?! (quarter|down|drive|play|possession|time|half))|(?<!(quarter|down|qtr) )\b(vs\.?|versus) (in )?the first\b(?! (quarter|down|drive|play|possession|time))|\b(1st|first) half\b|\bearly (or|and|vs\.?|versus) late\b|\bearly in (the )?games?\b|\bstart(s|ing)? (of )?games?\b|\bfast starts?\b/], ['secondhalf', /\bthan (in )?the second\b|\b(vs\.?|versus) (in )?the second\b|\b(2nd|second) half\b|\bearly (or|and|vs\.?|versus) late\b|\blate in (the )?games?\b|\bfinish(es|ing)? games?\b/],
  ['leading', /\b(when|while|if|or|vs\.?|versus|than|and) (we.re |they.re |we are |they are )?(leading|ahead|winning|up)\b(?! by (\d|two|2|a |one |more|over|at least))|\bwith (a|the) lead\b|\bopponents? (are|is|were) (trailing|behind|losing)\b/], ['trailing', /\b(when|while|if|or|vs\.?|versus|than|and) (we.re |they.re |we are |they are )?(trailing|behind|losing)\b(?! by (\d|two|2|a |one |more|over|at least))|\bor down\b|\bplaying from behind\b|\bopponents? (are|is|were) (leading|ahead|winning)\b/], ['tied', /\bwhen tied\b|\btied game\b|\b(is|are|was|were) tied\b|\bin a tie\b|\bwhen the game is tied\b/],
  ['close', /\bgame (is|was|stays?) close\b|\bwhen (it.s|its) close\b|\bclose (in|late)\b|\b(one|1)[- ]score\b|\bclose games?\b|\bwithin (one|a) score\b/], ['blowout', /\bblowouts?\b|\bgarbage time\b/],
  ['goalline', /\bgoal.?line\b|\binside the (5|five)\b/], ['redzone', /\bred.?zone\b/], ['ownhalf', /\b(own|their) (half|side of the field)\b/],
  ['medium', /\b(third|3rd|2nd|second|fourth|4th|first|1st) and medium\b|\bmedium (yardage|distance)\b|\bthird and (three|four|five|six|seven)\b(?!\d)/], ['short', /\bshort.yardage\b|\b(third|3rd|2nd|second|fourth|4th) and (short|inches)\b|\b(2|two) (yards )?or (less|fewer)\b/], ['long', /\blong.yardage\b|\b(third|3rd|2nd|second|fourth|4th|first|1st) and long\b|\b(8|eight) (yards )?or more\b/],
  ['shotgun', /\bshotgun\b/], ['undercenter', /\bunder center\b/],
  ['left', /\b(to|off|toward) the left\b|\bleft (side|gap|end|tackle|guard)\b/], ['middle', /\bup the middle\b|\bbetween the tackles\b/], ['right', /\b(to|off|toward) the right\b|\bor (to the )?right\b|\bright (side|gap|end|tackle|guard)\b/],
  ['run', /\b(we|they) (run|rush)\b|\brun defen[sc]e\b|\bagainst the run\b|\bruns? (to|up|off|from|on|when|in)\b|\brushes\b|\bcarries\b|\brushing\b/], ['pass', /\b(we|they) (pass|throw)\b|\bpass defen[sc]e\b|\bagainst the pass\b|\bpass(es|ing)? (to|on|when|in|from)\b|\bthrows? (to|on|when|in)\b/],
  ['home', /\bat home\b|\bhome games?\b|\b(vs\.?|versus|or|and|than) (at )?home\b|\bhome (vs\.?|versus|or|and) /], ['away', /\b(and|or|vs\.?|versus) away\b|\bon the road\b|\baway games?\b|\bon the road\b|\bwhen (we|they) travel\b/], ['twomin', /\btwo.?minutes?\b|\b2.?minutes?\b|\b(under|inside|last|final) (two|2) minutes?\b|\bend of (the )?(half|game)\b|\bhurry.?up\b/], ['nohuddle', /\bno.?huddle\b/],
  ['cold', /\b(in )?(the )?cold\b|\bfreezing\b/], ['wind', /\bin the wind\b|\bwindy\b/], ['dome', /\bin (a )?domes?\b|\bdomes\b|\bindoors?\b/], ['outdoors', /\boutdoors?\b|\bin the open\b/], ['primetime', /\bprime.?time\b|\bsunday night\b|\bmonday night\b|\bthursday night\b|\bnight games?\b/], ['division', /\bdivision(al)? (games?|opponents?|rivals?)\b|\bin the division\b/],
  ['afterwin', /\bafter (a )?(win|winning)\b|\bcoming off (a )?win\b/], ['afterloss', /\bafter (a )?(loss|losing)\b|\bcoming off (a )?loss\b/],
  ['vsgood', /\bagainst (good|top|elite|strong|tough|great|better)( (10|ten))? (defenses?|offenses?|teams?|units?|opponents?)\b|\bvs\.? (good|top|elite|strong) (defenses?|offenses?|teams?)\b/], ['vsbad', /\bagainst (bad|weak|poor|worst|soft|terrible|bottom|worse)( (10|ten))? (defenses?|offenses?|teams?|units?|opponents?)\b|\bvs\.? (bad|weak|poor) (defenses?|offenses?|teams?)\b/],
  ['afterbig', /\bafter (a |an )?(big|explosive) (play|gain|run|pass|completion)\b/], ['aftersack', /\bafter (a |getting )?sack(ed)?\b/], ['afterincomplete', /\bafter (an )?incomplet\w+\b/], ['afterrun', /\bafter (a )?run\b/], ['afterpass', /\bafter (a )?pass\b/],
  ['aftergain', /\bafter (a )?first down\b/], ['afterstop', /\bafter (a )?(stuff|stop|stopped play|negative play|no.?gain|loss of yards)\b/], ['afterturnover', /\bafter (a |an |the |our |their )?(defensive |offensive )?(turnover|takeaway|giveaway|interception|fumble)\b|\boff (a |an |of |our |their |opponent |opponents )?(turnovers?|takeaways?)\b|\bshort fields?\b/], ['firstdrive', /\b(opening|first|initial) drive\b|\bscripted (plays|drive)\b/],
  ['grass', /\b(on )?grass\b|\bnatural (grass|turf)\b/], ['turf', /\bon (artificial )?(turf|fieldturf)\b|\b(or|vs\.?|versus) (artificial )?turf\b|\bartificial\b/], ['thursday', /\bthursdays?\b/], ['sunday', /\bsundays?\b(?! night)/], ['monday', /\bmondays?\b(?! night)/],
  ['september', /\bseptember\b/], ['october', /\boctober\b/], ['november', /\bnovember\b/], ['december', /\bdecember\b|\blate season\b|\bin the winter\b/], ['earlykick', /\bearly (kickoffs?|games?|starts?)\b|\b1 ?pm\b|\bnoon games?\b/], ['latekick', /\blate (kickoffs?|afternoon games?)\b|\b4 ?pm\b/],
  ['afterbye', /\bafter (a |the |our |their )?bye\b|\bcoming off (a |the )?bye\b|\brested\b/], ['wins', /\b(win|won|wins) (or|vs\.?|versus|and) (lose|lost|loss(es)?)\b|\b(in|during) (games?|ones?) (we|they) (won|win)\b|\bin (our |their )?wins\b|\bwhen (we|they) win\b/], ['losses', /\b(win|won|wins) (or|vs\.?|versus|and) (lose|lost|loss(es)?)\b|\b(in|during) (games?|ones?) (we|they) (lost|lose)\b|\bin (our |their )?losses\b|\bwhen (we|they) lose\b/],
  ['leadbig', /\b(up|ahead|leading) by (9|10|11|12|13|14)\b(?! or more| ?\+| or higher)|\b(up|ahead|leading) by (two scores|2 scores|more than (a|one) score)\b|\bbig lead\b|\bcomfortable lead\b/], ['trailbig', /\b(down|behind|trailing) by (9|10|11|12|13|14|two scores|2 scores|more than (a|one) score)\b|\bbig deficit\b|\bdown big\b/],
  ['fieldgoal', /\bfield.?goal range\b|\bscoring territory\b|\bscoring range\b/], ['backed', /\bbacked up\b|\binside (their|our) own (20|twenty)\b|\bown (20|twenty)\b/], ['midfield', /\b(around|near|at) midfield\b/], ['goaltogo', /\bgoal.?to.?go\b/],
  ['edge', /\baround the (end|edge)\b|\boutside runs?\b|\bedge runs?\b|\bsweeps?\b|\bto the outside\b/], ['rtackle', /\boff.?tackle\b/], ['inside', /\binside runs?\b|\bdives?\b|\bbetween the guards\b/], ['behindlos', /\bbehind the line\b|\bscreens?\b/], ['intermediate', /\bintermediate (passes|throws|routes)\b|\bmid.?range (passes|throws)\b/],
  ['deep', /\bdeep (passes|pass|balls?|shots?|throws?)\b|\bdeep\b|\b(over|more than|beyond|at least) 20 (air )?yards\b|\b20\+ (air )?yards\b|\bdownfield\b/], ['shortpass', /\b(under|less than|within|inside) (10|ten|9|nine|8|eight|7|seven|5|five) (air )?yards\b|\bshort (passes|pass|throws?)\b|\bthrow(s|ing)? short\b/],
];
const NUMS = { two: 2, three: 3, four: 4, five: 5, six: 6, few: 3, couple: 2 };
export const lastN = (lc) => { const m = lc.match(/\b(?:last|past|previous|recent) (\d{1,2}|two|three|four|five|six|few|couple(?: of)?) (?:games?|weeks?)\b/); if (!m) return undefined; const k = m[1].replace(/ of$/, ''); return Number(k) || NUMS[k]; };
