// Words for filters, scopes and numbers.
import { SCHOOLS } from '../data/schools.js';
import { TEAM_NAMES } from './lexicon.js';
import { fmt } from '../engine/metrics.js';

// College abbreviations can collide with NFL ones, so their names are swapped in while answering a college question.
let collegeNames = null;
export const useTeamNames = (names) => {
  // The school list's short names read better than the source's ("Ole Miss", "NC State").
  collegeNames = names && { ...names, ...Object.fromEntries(SCHOOLS.map((s) => [s.abbr, s.city])) };
};
// "Indiana has", not "The Indiana have".
export function schoolGrammar(text) {
  let out = text;
  for (const name of Object.values(collegeNames || {})) {
    if (!out.includes(name)) continue;
    for (const [a, b] of [[`The ${name}`, name], [`the ${name}`, name], [`${name} have`, `${name} has`], [`${name} are`, `${name} is`],
      [`${name} average`, `${name} averages`], [`${name} allow `, `${name} allows `], [`${name} play `, `${name} plays `],
      [`${name} beat`, `${name} beat`], [`${name} lead `, `${name} leads `]]) out = out.split(a).join(b);
  }
  return out;
}
export const teamName = (code) => collegeNames?.[code] || TEAM_NAMES[code] || code;
export const theTeam = (code, start = true) => (teamName(code) === code ? code : `${start ? 'The' : 'the'} ${teamName(code)}`);
const ORD = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th', 5: 'overtime' };
const MONTHS = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function filterLabel(k, v) {
  if (k === 'not') return `excluding plays ${filtersPhrase(v)}`.replace('excluding plays in primetime', 'outside primetime').replace('excluding plays in the red zone', 'outside the red zone');
  return {
    after: v?.label || 'after that play', playType: v === 'run' ? 'on runs' : 'on passes', runLocation: v === 'middle' ? 'up the middle' : `to the ${v}`,
    runGap: `at ${v}`, passLength: `on ${v} passes`, passLocation: v === 'middle' ? 'over the middle' : `to the ${v}`,
    down: `on ${ORD[v]} down`, toGoMin: `with ${v}+ to go`, toGoMax: `with ${v} or fewer to go`,
    quarter: v === 5 ? 'in overtime' : `in the ${ORD[v]} quarter`, half: `in the ${ORD[v]} half`, redZone: 'in the red zone', insideYd: `inside the ${v}`, weekMin: `from week ${v} on`, weekMax: `through week ${v}`, kickoff: v === 'early' ? 'in 1pm games' : v === 'late' ? 'in late-afternoon games' : 'in night games', trailBy: `when trailing by ${v}+`, leadBy: `when leading by ${v}+`, closeGame: 'in a one-score game',
    goalLine: 'at the goal line', goalToGo: 'in goal-to-go', twoMinute: 'in the two-minute drill',
    scoreState: v === 'tied' ? 'when tied' : `when ${v}`, shotgun: v ? 'from shotgun' : 'from under center', noHuddle: 'in no-huddle',
    home: v ? 'at home' : 'on the road', roof: v === 'indoor' ? 'indoors' : 'outdoors', surface: `on ${v}`,
    tempMax: `at ${v}° or colder`, tempMin: `at ${v}° or warmer`, windMin: `in ${v}+ mph wind`, opponent: `vs the ${teamName(v)}`,
    division: 'in division games', primetime: 'in primetime', weekday: `on ${['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'][v]}`, month: `in ${MONTHS[v]}`, afterBye: 'after a bye', afterLoss: 'after a loss', result: v === 'W' ? 'in wins' : v === 'L' ? 'in losses' : 'in ties', afterWin: 'after a win', marginWin: `when winning by ${v}+`, marginLoss: `when losing by ${v}+`, playoffs: 'in the playoffs', round: { WC: 'in the wild card round', DIV: 'in the divisional round', CON: 'in conference championship games', SB: 'in the Super Bowl' }[v],
    week: `in Week ${v}`, holiday: `on ${{ thanksgiving: 'Thanksgiving', christmas: 'Christmas', newyear: 'New Year’s' }[v]}`, stadium: `at ${String(v).replace(/\b\w/g, (c) => c.toUpperCase())}`,
    yardsMin: `gaining ${v}+ yards`, yardsMax: v === 0 ? 'for no gain or a loss' : v === -1 ? 'for a loss' : `gaining ${v} or fewer`,
    explosive: 'for explosive gains', touchdown: 'on touchdowns', team: `with the ${teamName(v)}`,
  }[k] || k;
}

export const andList = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// A filter holding several values ("against the Packers, Bears and Vikings").
function setLabel(k, vs) {
  if (k === 'opponent') return `vs the ${andList(vs.map((v) => teamName(v)))}`;
  if (k === 'month') return `in ${andList(vs.map((v) => MONTHS[v]))}`;
  if (k === 'down') return vs.join() === '1,2' ? 'on early downs' : vs.join() === '3,4' ? 'on 3rd and 4th down' : `on ${andList(vs.map((v) => ORD[v]))} down`;
  if (k === 'week') return `in Weeks ${andList(vs.map(String))}`;
  if (k === 'quarter') return `in the ${andList(vs.map((v) => ORD[v]))} ${vs.includes(5) ? 'periods' : 'quarters'}`;
  return andList(vs.map((v) => filterLabel(k, v)));
}

export const filtersPhrase = (filters) => Object.entries(filters)
  .filter(([k]) => !(k === 'runLocation' && filters.runGap) && k !== 'playType' && !(k === 'toGoMax' && filters.toGoMin === filters.toGoMax) && !(k === 'primetime' && filters.weekday != null))
  // "On Monday nights" says the weekday and primetime at once.
  .map(([k, v]) => (k === 'weekday' && filters.primetime && !Array.isArray(v) ? `on ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][v]} nights` : k === 'toGoMin' && filters.toGoMax === v ? `with ${v} to go` : k === 'runGap' ? `${filters.runLocation ? `${filters.runLocation} ` : 'outside, at '}${v}` : (Array.isArray(v) ? setLabel(k, v) : filterLabel(k, v))))
  .join(' ');

export function scopePhrase(scope, ctx = {}) {
  if (scope.kind === 'game') return ctx.gameLabel || 'this game';
  if (scope.kind === 'season') return scope.season === ctx.season ? 'this season' : `in ${scope.season}`;
  if (scope.kind === 'seasons') return `since ${scope.from}`;
  if (scope.kind === 'lastN') return ctx.lastLabel || (scope.n === 1 ? 'in the last game' : `over the last ${scope.n} games`);
  return ctx.careerLabel || `since ${ctx.firstSeason}`;
}

export const pct = (v) => (v == null ? '—' : `${fmt(v)}%`);
export const plural = (n, word, words) => `${n} ${n === 1 ? word : words || `${word}s`}`;
export const signed = (v, d = 2) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}`);

export const METRIC_NAMES = {
  catchRate: 'catch rate',
  rating: 'passer rating', compPct: 'completion percentage', ypa: 'yards per attempt', avg: 'average', success: 'success rate',
  epaPerPlay: 'EPA per play', epa: 'total EPA', cpoe: 'completion percentage over expected', adot: 'average depth of target',
  yac: 'yards after catch per completion', convRate: 'conversion rate', rzTdRate: 'red zone TD rate', long: 'longest gain',
  targetShare: 'target share',
};

export function metricValue(line, metric) {
  if (['yards', 'tds', 'targets', 'rec', 'ints', 'sacks', 'firstDowns'].includes(metric)) return String(line[metric]);
  if (['catchRate', 'compPct', 'success', 'convRate', 'targetShare', 'rzTdRate'].includes(metric)) return pct(line[metric]);
  if (metric === 'epaPerPlay' || metric === 'epa') return signed(line[metric]);
  if (metric === 'long') return line.long == null ? '—' : String(line.long);
  if (metric === 'cpoe') return line.cpoe == null ? '—' : signed(line.cpoe, 1);
  return fmt(line[metric]);
}
