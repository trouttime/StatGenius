// Questions the plain stat engines can't answer from a single total: streaks, counting games that hit a mark,
// who starts, and things this app has no data for (said so plainly instead of guessed at).
import { teamGames, recordAnswer } from './facts/games.js';
import { teamAnswer } from './team/answer.js';
import { pick } from './facts/stats.js';
import { theTeam, plural, scopePhrase } from './describe.js';
import { COMEBACK, comebackAnswer } from './comeback.js';
import { historyFor } from './history.js';
import { readAllTime, allTimeAnswer } from './alltime.js';
import { readSeasonRec, seasonRecAnswer } from './seasonrec.js';
import { readContext, contextAnswer } from './seasonctx.js';
import { readBest, bestAnswer } from './best.js';
import { readFranchise, franchiseAnswer } from './franchise.js';
import { readPair, pairAnswer } from './pair.js';
import { SACK_RATE, sackRateAnswer } from './rates.js';
import { readRecordWhen, recordWhenAnswer } from './recordwhen.js';
import { thresholdAnswer } from './thresholdanswer.js';

const NUMBER = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
const num = (s) => Number(s) || NUMBER[s] || null;

// What this app can't see, with the nearest thing it does have.
const MISSING = [
  [/\b(play ?action)\b/, 'play action', 'Play-action isn’t marked in the data.'],
  [/\b(under pressure|when pressured|against the blitz|vs the blitz|when blitzed|against pressure)\b/, 'splits by pressure or blitz',
    'Pressure isn’t marked play by play. Season and game totals are: try “Goff times pressured”.'],
  [/\b(do|does|did) (we|they|he|[a-z]+) blitz\b|\bblitz(es|ing)? (a lot|often|much|rate|percentage|more)\b|\bhow (often|much) (do|does|did) (we|they) blitz\b/, 'blitz rate', 'Blitzes aren’t marked in the data. The nearest things are sacks and pressures: try “how is our pass rush” or “who leads the league in pressures”.'],
  [/\b(man|zone) coverage\b|\bcover [0-4]\b/, 'coverage schemes', 'Coverage schemes aren’t in the data.'],
  [/\byards per route\b|\broutes? run\b|\bsnap share\b/, 'routes run', 'Routes run and snap shares aren’t in the data. Targets, catches and yards after the catch are.'],
  [/\b(formation|personnel|pre ?snap motion|in motion|route tree|routes?)\b/, 'formations or routes', 'Formations and routes aren’t in the data.'],
  [/\b(time to throw|separation|expected completion)\b/, 'tracking data', 'Player-tracking numbers aren’t in the data.'],
  [/\b(double[- ]?team\w*|doubled|chipped|chip block\w*)\b/, 'double teams', 'Double teams and chip blocks aren’t marked play by play. Sacks, QB hits and pressures are.'],
  [/\b(screen (pass|passes|plays?)|screens|tunnel screen|rpo|rpos|read option|bootleg|naked boot)\b/, 'play types like screens and RPOs', 'Screens, RPOs and bootlegs aren’t marked in the data. Pass and run direction and length are.'],
  [/\b(pass rush win rate|prwr|pass block win rate|pbwr|run stop win rate|win rate)\b/, 'win rates', 'Pass-rush and pass-block win rates are tracked by ESPN with its own cameras, not in this data. Sacks, QB hits and pressure rate are: try “our pressure rate” or “who leads the league in pressures”.'],
  [/\b(wins? (do|does) .* need|need to (make|clinch)|clinch\w*|playoff (picture|odds|chances|scenarios?)|magic number|tiebreakers?)\b/, 'playoff scenarios', 'Scenarios and tiebreakers aren’t worked out. The standings and the record are.'],
  [/\b(vs|against|beat|beats) (teams )?(over|above|under|below) \.?500\b|\b(winning|losing) (teams|records?)\b/, 'records against winning or losing teams', 'Opponent records at the time of each game aren’t worked out here yet.'],
  [/\b(against the spread|ats|covers?|cover the spread|point spread|over under|parlay|snake draft|dfs|fantasy)\b/, 'fantasy or betting records', 'Past betting records and fantasy advice aren’t covered. For this week’s odds, ask “Lions win probability this week”.'],
];

export function missingData(t) {
  const hit = MISSING.find(([re]) => re.test(t));
  return hit ? { what: hit[1], note: hit[2] } : null;
}

const STREAK = /\b(win(ning)? streak|los(e|ing) streak|streak|in a row|straight (wins|games|losses)|consecutive)\b/;
const GAMES_WITH = [
  // "how many games has Gibbs run for over 100 yards", "how many times has Goff thrown at least 3 touchdowns"
  [/\bhow many (games|times) .*?(over|more than|at least|above|exceeding|with) (\d+)\+? ?(rushing |receiving |passing )?(yards|touchdowns|tds|catches|receptions|sacks|tackles|interceptions|carries|attempts|targets)\b/,
    (m) => ({ n: Number(m[3]) + (/over|more than|above|exceeding/.test(m[2]) && m[5] === 'yards' ? 1 : 0), what: `${(m[4] || '').trim()} ${m[5]}`.trim() })],
  // "how many 100 yard rushing games", "300 yard passing games"
  [/\b(\d+)\+? ?[- ]?yard (rushing |receiving |passing )?games?\b/, (m) => ({ n: Number(m[1]), what: `${(m[2] || '').trim()} yards`.trim() })],
  // "games with 2 touchdowns", "games of 5+ catches"
  [/\bgames? (with|of|where \w+ (had|has|got|gets)) (\d+)\+? ?(rushing |receiving |passing )?(yards|touchdowns|tds|catches|receptions|sacks|tackles|interceptions|carries|attempts|targets)\b/,
    (m) => ({ n: Number(m[3]), what: (m[4] || '').trim() ? `${m[4].trim()} ${m[5]}` : m[5] })],
  // "multi touchdown games", "two sack games", "2 td games"
  [/\b(multi|two|2|three|3)[- ]?(touchdown|td|sack|interception|catch)\w* games?\b/, (m) => ({ n: /multi|two|2/.test(m[1]) ? 2 : 3, what: m[2] })],
  [/\bhow many times has \w+( \w+)? (rushed|thrown|caught|had) (for )?(\d+)\+? (yards|touchdowns)\b/, (m) => ({ n: Number(m[4]), what: m[5] })],
  // "how many games has Goff thrown 4 touchdowns", "how many games did Gibbs score 2 touchdowns"
  [/\bhow many (games|times) (has|have|did|does|was|were)( \w+)? (thrown|throw|threw|rushed|rush|run|ran|caught|catch|scored|score|had|have|recorded|record|gotten|get|got) (for |at least |over |more than )?(\d+)\+? (rushing |receiving |passing )?(yards|touchdowns|tds|catches|receptions|sacks|tackles|interceptions|carries|attempts|targets)\b/,
    (m) => ({ n: Number(m[6]) + (/over|more than/.test(m[5] || '') && m[8] === 'yards' ? 1 : 0), what: `${(m[7] || '').trim()} ${m[8]}`.trim() })],
];

const MARGIN = /\b(biggest|largest|worst|closest|narrowest) (win|loss|defeat|blowout|margin|victory)\b|\baverage (win(ning)? |loss |losing )?(margin|point differential)\b|\bmargin of (victory|defeat)\b|\baverage (win|victory|loss) margin\b|\b(blowouts?|one (score|possession) games?|close games?|shut ?outs?|shut out)\b|\b(biggest|worst|largest) \w+ (loss|defeat)\b/;
// How this app works things out, in its own words. Asked as "what is EPA" or "how is passer rating calculated".
const GLOSSARY = [
  [/\b(epa|expected points added)\b/, 'EPA (expected points added)', 'How many points a play added compared with the average result from that spot, given down, distance and field position. Above zero helps the offense. The NFL numbers use nflverse’s model; college uses the play-by-play source’s own EPA.'],
  [/\bsuccess rate\b/, 'Success rate', 'For one player or play type here, a play succeeds if it gains 40% of the yards needed on 1st down, 60% on 2nd, and all of it on 3rd or 4th down. Team success rate in the NFL is the share of plays with positive EPA.'],
  [/\b(passer rating|qb rating)\b/, 'Passer rating', 'The NFL formula: it combines completion percentage, yards per attempt, touchdown rate and interception rate on a scale from 0 to 158.3. It is not ESPN’s QBR.'],
  [/\b(explosive|big|chunk) plays?\b/, 'Explosive play', 'A run of 10 or more yards, or a completed pass of 20 or more.'],
  [/\bred ?zone\b/, 'Red zone', 'Inside the opponent’s 20-yard line. Red zone touchdown rate is touchdowns divided by the drives that got that far.'],
  [/\bturnover (margin|differential)\b/, 'Turnover margin', 'Takeaways (interceptions and fumbles recovered) minus giveaways (interceptions thrown and fumbles lost).'],
  [/\bpoints per drive\b/, 'Points per drive', 'Points scored divided by offensive drives (kneel-down drives included, as the league counts them).'],
  [/\b(yards per carry|ypc)\b/, 'Yards per carry', 'Rushing yards divided by carries. Sacks count as passing plays in the NFL and as rushes in college, which is how each league’s box score does it.'],
  [/\b(3rd|third) down (conversion )?(rate|percentage)\b/, '3rd down rate', 'The share of 3rd-down plays that gained a first down or scored. Penalty first downs count; plays wiped out by a penalty don’t.'],
  [/\b(air yards|adot)\b/, 'Air yards', 'How far the ball travelled in the air past the line of scrimmage before the catch (or incompletion).'],
  [/\b(yac|yards after catch)\b/, 'Yards after the catch', 'Receiving yards gained after the catch: total yards minus air yards.'],
  [/\b(yards after contact|before contact)\b/, 'Yards after contact', 'Rushing yards gained after the first defender touches the runner. From Pro Football Reference, 2018 on.'],
];
const STATWORD = /\b(yards?|touchdowns?|tds?|sacks?|tackles?|catch\w*|carr\w+|pass\w*|rush\w*|receiv\w*|interceptions?|picks?|rating|record|games?|plays?|quarter|half|down|downs|scor\w+|points?|fumbles?|targets?|completions?|attempts?|longest|average|per|offense|defense|epa|success|penalt\w+|turnovers?|takeaways?|possession|red ?zone|rank\w*|best|worst|most|next|schedule|injur\w*|streak|margin|roster|standings?|salary|contract|stats|numbers|sheet|report|scouting|compare|compared|matchup|side|rankings?|team|teams|time|first|turnover|tendenc\w+)\b/;
const DEFINE = /^(what is|what s|whats|what are|what does|explain|define|tell me about|how (is|are|do|does)|meaning of)\b|\b(mean|means|calculated|calculate|computed|work|works)\b/;

const POSITION = { quarterback: 'QB', qb: 'QB', 'running back': 'RB', rb: 'RB', 'tight end': 'TE', te: 'TE', 'wide receiver': 'WR', wr: 'WR', kicker: 'K', punter: 'P' };
const STARTER = /\b(starting|starter|starts?)\b.*\b(quarterback|qb|running back|rb|tight end|te|wide receiver|wr)\b|\bwho (is|s) (the )?(\w+ )?(qb|quarterback)\b|\b(main|number one|no 1|primary|top|leading|best) (qb|quarterback|passer)\b/;

export function detectSmart(t, { first, second, teams, text }) {
  const pair = readPair(text || t, first, second);
  if (pair) return pair;
  const fr = readFranchise(t, { first, teams });
  if (fr) return fr;
  const best = readBest(t, { first, teams });
  if (best) return best;
  const ctx = readContext(t, { first, second, teams, text: text || t });
  if (ctx) return ctx;
  const seasonRec = readSeasonRec(t, { teams, first });
  if (seasonRec) return { kind: 'seasonRec', ...seasonRec, said: t };
  const alltime = readAllTime(t, { first, teams });
  if (alltime) return { kind: 'allTime', ...alltime, said: t };
  if (!first && !teams && DEFINE.test(t) && !/\bas\b/.test(t) && !/\b(our|we|us|lions)\b|\b(first|second|third|fourth|1st|2nd|3rd|4th) down\b|\b(when|after|inside|trailing|leading|per game)\b/.test(t)) {
    const hit = GLOSSARY.find(([re]) => re.test(t));
    if (hit) return { kind: 'define', title: hit[1], text: hit[2] };
  }
  if (!first && teams === 1 && (/\bhow (are|is|have|has) (the )?\w*( \w+)? ?(doing|looking|playing|going|been)\b/.test(t) || /\b(scouting report|overview|snapshot|team profile|season so far|state of the)\b/.test(t) || /^(the )?(detroit )?(lions|team|us|we)( stats| numbers| season)?( this (season|year))?$/.test(t.trim()))) return { kind: 'overview' };
  if (!first && SACK_RATE.test(t)) return { kind: 'sackRate', said: t };
  if (!first && COMEBACK.test(t)) return { kind: 'comeback', said: t };
  // "Yards per play in one-score games" is a play question with a condition, not a record by margin.
  // Defense words and in-game situations make it a play question too ("run defense in close games on 3rd down").
  if (!first && MARGIN.test(t) && !/\b(yards|per (play|carry|attempt|dropback)|success|epa|completion|rushing|passing|run(s|ning)? the ball|rate|big plays|touchdowns per|defen[sc]e|defensive|defend\w*|d|stop the (run|pass)|allow\w*|give up|giv\w+ up|sacks?|tackles?|pressures?|quarter|half|half ?time|downs?|red ?zone|inside the \d+|shotgun|after an? \w+)\b|\b(in the [1-4](st|nd|rd|th))\b/.test(t)) return { kind: 'margin', said: t };
  if (STREAK.test(t) && !first && (teams || true)) return { kind: 'streak', losing: /\b(los(e|ing|s)|lost|losses)\b/.test(t), longest: /\b(longest|best|most|record|ever|since)\b/.test(t), current: /\b(current|right now|now|in a row|straight|consecutive|active)\b/.test(t) };
  if (first) {
    const rw = readRecordWhen(t);
    if (rw) return { kind: 'recordWhen', ...rw, said: t };
    for (const [re, read] of GAMES_WITH) {
      const m = t.match(re);
      if (m) return { kind: 'gamesWith', ...read(m) };
    }
  }
  if (!first && STARTER.test(t) && !/\b(in the game|right now|today|tonight|so far|this game)\b/.test(t)) {
    const word = Object.keys(POSITION).find((w) => new RegExp(`\\b${w}\\b`).test(t));
    return { kind: 'starter', pos: POSITION[word] };
  }
  return null;
}

// Which stat a "games with N" question counts, from the words and the player's position.
function counter(kind, pos) {
  const k = kind.toLowerCase();
  const by = pos === 'QB' ? 'pass' : ['WR', 'TE'].includes(pos) ? 'rec' : 'rush';
  if (/^(passing|rushing|receiving) (touchdown|td)/.test(k)) { const x = k.split(' ')[0]; return [{ passing: 'ptd', rushing: 'rtd', receiving: 'rectd' }[x], `${x} touchdowns`]; }
  if (/passing/.test(k)) return ['pyds', 'passing yards'];
  if (/receiving/.test(k)) return ['recyds', 'receiving yards'];
  if (/rushing/.test(k) && /yards/.test(k)) return ['ryds', 'rushing yards'];
  if (/^yards$/.test(k)) return by === 'pass' ? ['pyds', 'passing yards'] : by === 'rec' ? ['recyds', 'receiving yards'] : ['ryds', 'rushing yards'];
  if (/(touchdown|td)/.test(k)) return [(s) => (s.rtd || 0) + (s.rectd || 0) + (s.ptd || 0), 'touchdowns'];
  if (/(catch|reception)/.test(k)) return ['rec', 'catches'];
  if (/sack/.test(k)) return ['sk', 'sacks'];
  if (/tackle/.test(k)) return [(s) => (s.solo || 0) + (s.twa || 0) + (s.ast || 0), 'tackles'];
  if (/interception/.test(k)) return [(s) => (pos === 'QB' ? s.int || 0 : s.dint || 0), 'interceptions'];
  if (/carr/.test(k)) return ['car', 'carries'];
  if (/attempt/.test(k)) return ['att', 'pass attempts'];
  if (/target/.test(k)) return ['tgt', 'targets'];
  return null;
}

const val = (s, key) => (typeof key === 'function' ? key(s) : s[key] || 0);

async function streakAnswer(q, { meta, team, season, store }) {
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const hist = await historyFor(q, store, meta, team);
  if (hist) ctx.firstSeason = hist.first;
  const scope = q.explicitScope && q.scope && ['season', 'seasons'].includes(q.scope.kind) ? q.scope : { kind: 'career' };
  const games = teamGames(hist?.games || meta.games, team, { filters: q.filters, scope }, ctx);
  if (!games.length) return { headline: `I have no finished games for ${theTeam(team, false)}.`, notes: [], plays: [], empty: true };
  const want = q.smart.losing ? 'L' : 'W';
  // Runs of the same result.
  const runs = [];
  for (const x of games) {
    const last = runs[runs.length - 1];
    if (last && last.r === x.result) { last.n += 1; last.end = x.g.date; } else runs.push({ r: x.result, n: 1, start: x.g.date, end: x.g.date });
  }
  const now = runs[runs.length - 1];
  const best = runs.filter((r) => r.r === want).reduce((a, r) => (r.n > (a?.n || 0) ? r : a), null);
  const nowText = now.r === 'W' ? `${plural(now.n, 'win')} in a row` : now.r === 'L' ? `${plural(now.n, 'loss', 'losses')} in a row` : 'a tie in their last game';
  const label = theTeam(team);
  const lower = theTeam(team, false);
  const where = scope.kind === 'career' ? `since ${ctx.firstSeason}` : scopePhrase(scope, ctx);
  const kind = want === 'W' ? 'winning' : 'losing';
  const span = (r) => `${r.start} to ${r.end}`;
  let headline;
  if (q.smart.longest || !q.smart.current) {
    headline = best ? `${label}’ longest ${kind} streak ${where} is ${plural(best.n, 'game')} (${span(best)}).` : `${label} have no ${kind} streak ${where}.`;
  } else {
    headline = now.r === want ? `${label} are on a streak of ${nowText}.` : `${label} aren’t on a ${kind} streak right now. They are at ${nowText}.`;
  }
  const other = q.smart.longest || !q.smart.current ? `Right now ${lower} are at ${nowText}.` : best ? `Longest ${kind} streak ${where}: ${best.n} games.` : null;
  return { headline, line: plural(games.length, 'game'), notes: [other, 'Regular season and playoffs.'].filter(Boolean), plays: [] };
}

async function marginAnswer(q, { meta, team, season, store }) {
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const hist = await historyFor(q, store, meta, team);
  if (hist) ctx.firstSeason = hist.first;
  const scope = q.explicitScope && q.scope && ['season', 'seasons', 'lastN', 'career'].includes(q.scope.kind) ? q.scope : { kind: 'season', season };
  const games = teamGames(hist?.games || meta.games, team, { filters: q.filters, scope }, ctx);
  if (!games.length) return { headline: `I have no finished games for ${theTeam(team, false)} ${scopePhrase(scope, ctx)}.`, notes: [], plays: [], empty: true };
  const t = q.smart.said;
  const diff = (x) => x.us - x.them;
  const when = scopePhrase(scope, ctx);
  const show = (x) => `${x.home ? 'vs' : 'at'} ${x.opp} on ${x.g.date}, ${x.us}-${x.them}`;
  const wins = games.filter((x) => x.result === 'W');
  const losses = games.filter((x) => x.result === 'L');
  const label = theTeam(team);
  const table = { head: ['Date', 'Game', 'Result'], rows: [...games].reverse().slice(0, 8).map((x) => [x.g.date, `${x.home ? 'vs' : 'at'} ${x.opp}`, `${x.result} ${x.us}-${x.them}`]) };
  let headline;
  if (/\b(closest|narrowest)\b/.test(t)) {
    const x = [...games].sort((a, b) => Math.abs(diff(a)) - Math.abs(diff(b)))[0];
    headline = `${label}’ closest game ${when} was ${show(x)}.`;
  } else if (/\b(worst|biggest|largest) (\w+ )?(loss|defeat)\b/.test(t)) {
    const x = [...losses].sort((a, b) => diff(a) - diff(b))[0];
    headline = x ? `${label}’ worst loss ${when} was ${show(x)} (by ${-diff(x)}).` : `${label} haven’t lost ${when}.`;
  } else if (/\baverage (win(ning)? |loss |losing )?(margin|point differential)|margin of (victory|defeat)|average (win|victory|loss) margin/.test(t)) {
    const pool = /defeat|loss|losing/.test(t) ? losses : /victory|win/.test(t) ? wins : games;
    const avg = pool.length ? pool.reduce((a, x) => a + diff(x), 0) / pool.length : 0;
    const word = /defeat|loss|losing/.test(t) ? 'loss' : /victory|win/.test(t) ? 'win' : 'game';
    headline = pool.length ? `${label}’ average margin ${/defeat|victory|loss|win/.test(t) ? `in ${word}s` : 'per game'} ${when} is ${avg > 0 ? '+' : ''}${avg.toFixed(1)} points.` : `${label} have no ${word === 'loss' ? 'losses' : 'wins'} ${when}.`;
  } else if (/\bshut ?outs?|shut out\b/.test(t)) {
    const mine = games.filter((x) => x.us === 0);
    const theirs = games.filter((x) => x.them === 0);
    headline = `${label} have been shut out ${plural(mine.length, 'time')} and have shut out opponents ${plural(theirs.length, 'time')} ${when}.`;
  } else if (/\b(blowouts?)\b/.test(t) && !/\b(loss|defeat)\b/.test(t)) {
    const big = games.filter((x) => Math.abs(diff(x)) >= 21);
    headline = `${label} have been in ${plural(big.length, 'game')} decided by 21 or more ${when}: ${big.filter((x) => x.result === 'W').length} wins, ${big.filter((x) => x.result === 'L').length} losses.`;
  } else if (/\b(one (score|possession)|close)\b/.test(t)) {
    const close = games.filter((x) => Math.abs(diff(x)) <= 8);
    headline = `${label} are ${tallyText(close)} in one-score games (8 points or fewer) ${when}.`;
  } else {
    const x = [...wins].sort((a, b) => diff(b) - diff(a))[0];
    headline = x ? `${label}’ biggest win ${when} was ${show(x)} (by ${diff(x)}).` : `${label} haven’t won ${when}.`;
  }
  return { headline, line: plural(games.length, 'game'), table, notes: ['Regular season and playoffs.'], plays: [] };
}

const tallyText = (list) => {
  const w = list.filter((x) => x.result === 'W').length;
  const l = list.filter((x) => x.result === 'L').length;
  return `${w}-${l}${list.length - w - l ? `-${list.length - w - l}` : ''}`;
};

async function gamesWithAnswer(q, { store, meta, player, season }) {
  const [key, label] = counter(q.smart.what, player.pos) || [];
  if (!key) return { headline: 'I can count games with yards, touchdowns, catches, sacks, tackles, carries and interceptions.', notes: [], plays: [], empty: true };
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const scope = q.explicitScope && q.scope && q.scope.kind !== 'game' ? q.scope : { kind: 'career' };
  const log = await store.file(`log/${player.id}`);
  const rows = pick(log || [], meta.games, { ...q, scope, filters: {} }, ctx);
  const n = q.smart.n;
  const hit = rows.filter((r) => val(r.stats, key) >= n);
  const where = scope.kind === 'career' ? `since ${ctx.firstSeason}` : scopePhrase(scope, ctx);
  const table = hit.length ? { head: ['Date', 'Game', label], rows: [...hit].reverse().slice(0, 10).map((r) => [r.g.date, `${r.g.home === r.team ? 'vs' : 'at'} ${r.g.home === r.team ? r.g.away : r.g.home}`, String(val(r.stats, key))]) } : undefined;
  return {
    headline: `${player.name} has ${plural(hit.length, 'game')} with ${n}+ ${label} ${where}.`,
    line: `${hit.length} of ${rows.length} games`, table, notes: ['Counted from game logs (regular season and playoffs).'], plays: [],
  };
}

async function starterAnswer(q, { store, meta, season, team, college }) {
  if (college) return { headline: 'Depth charts aren’t in the college data.', notes: [], plays: [], empty: true };
  const totals = await store.file(`season/${season}`);
  const pos = q.smart.pos || 'QB';
  const by = { QB: ['att', 'pass attempts'], RB: ['car', 'carries'], WR: ['tgt', 'targets'], TE: ['tgt', 'targets'], K: ['fga', 'field goal attempts'], P: ['punts', 'punts'] }[pos];
  const list = totals.players.filter((p) => p[3] === team && p[2] === pos && (p[4][by[0]] || 0) > 0).sort((a, b) => b[4][by[0]] - a[4][by[0]]);
  if (!list.length) return { headline: `I have no ${pos} numbers for ${theTeam(team, false)} this season.`, notes: [], plays: [], empty: true };
  const [, name, , , s] = list[0];
  const rest = list.slice(1, 3).map((p) => `${p[1]} (${p[4][by[0]]})`);
  return {
    headline: `${name} is ${theTeam(team, false)}’ ${pos}: the most ${by[1]} this season (${s[by[0]]}).`,
    notes: [rest.length ? `Next: ${rest.join(', ')}.` : null, 'There’s no depth chart here, so “starter” means the most work this season.'].filter(Boolean), plays: [],
  };
}

async function overviewAnswer(q, env) {
  const ctx = { season: env.season, firstSeason: env.meta.manifest.seasons[0], today: new Date() };
  const rec = recordAnswer({ ...q, scope: { kind: 'season', season: env.season }, filters: {} }, env.meta.games, env.team, ctx);
  const sheet = await teamAnswer({ ...q, intent: 'team', filters: {}, scope: { kind: 'season', season: env.season }, team: { kind: 'sheet', side: null, versus: false } }, env);
  return { ...sheet, headline: rec.headline, line: rec.line, notes: [...(rec.notes || []), ...(sheet.notes || [])] };
}

export async function smartAnswer(q, env) {
  if (q.smart.kind === 'threshold') return thresholdAnswer(q, env);
  if (q.smart.kind === 'define') return { headline: `${q.smart.title}: ${q.smart.text}`, notes: [], plays: [] };
  if (q.smart.kind === 'overview') return overviewAnswer(q, env);
  if (q.smart.kind === 'streak') return streakAnswer(q, env);
  if (q.smart.kind === 'margin') return marginAnswer(q, env);
  if (q.smart.kind === 'franchise') return franchiseAnswer(q, env);
  if (q.smart.kind === 'best') return bestAnswer(q, env);
  if (q.smart.kind === 'pair') return pairAnswer(q, env);
  if (q.smart.kind === 'context') return contextAnswer(q, env);
  if (q.smart.kind === 'seasonRec') return seasonRecAnswer(q, env);
  if (q.smart.kind === 'allTime') return allTimeAnswer(q, env);
  if (q.smart.kind === 'sackRate') return sackRateAnswer(q, env);
  if (q.smart.kind === 'comeback') return comebackAnswer(q, env);
  if (q.smart.kind === 'recordWhen') return recordWhenAnswer(q, env, counter, val);
  if (q.smart.kind === 'gamesWith') return gamesWithAnswer(q, env);
  return starterAnswer(q, env);
}
