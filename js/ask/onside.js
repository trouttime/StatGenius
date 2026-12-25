// Onside kick success: the league, every team, one team, by season. Kicking team recovers = success.
// Reads data/meta/onside.json (tools/build_onside.py). Runs before the player parser.
import { TEAM_WORDS, TEAM_NAMES } from './lexicon.js';

const ONSIDE = /\bonsides?\b|\bon[ -]side kicks?\b/;
const clean = (s) => ` ${String(s).toLowerCase().replace(/[’']s\b/g, '').replace(/[’'.]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
const pct = (got, n) => (n ? `${((100 * got) / n).toFixed(1)}%` : '—');
const tally = (rows) => ({ got: rows.reduce((a, r) => a + r.got, 0), n: rows.length });
const line = (t) => `${t.got} of ${t.n} (${pct(t.got, t.n)})`;

export const isOnside = (question) => ONSIDE.test(String(question).toLowerCase());

function seasons(t, current, first) {
  const since = t.match(/\bsince (20\d\d)\b/);
  const range = t.match(/\b(20\d\d) (?:to|through|thru) (20\d\d)\b/) || t.match(/\bfrom (20\d\d) (20\d\d)\b/);
  const lastN = t.match(/\b(?:last|past) (\d+) (?:seasons|years)\b/);
  const year = t.match(/\b(19\d\d|20\d\d)\b/);
  if (range) return [Number(range[1]), Number(range[2])];
  if (since) return [Number(since[1]), current];
  if (lastN) return [current - Number(lastN[1]) + 1, current];
  if (/\b(this (season|year)|so far|current season|today|tonight|this game)\b/.test(t)) return [current, current];
  if (/\blast (season|year)\b/.test(t)) return [current - 1, current - 1];
  if (year) return [Number(year[1]), Number(year[1])];
  return [first, current];
}

function namedTeams(t, followed) {
  const found = Object.entries(TEAM_WORDS).filter(([, words]) => words.split('|').some((w) => t.includes(` ${w} `))).map(([code]) => code);
  if (!found.length && /\b(our|we|us)\b/.test(t) && TEAM_NAMES[followed]) found.push(followed);
  return found;
}

// data: { cols, rows } or null. side 'recv' answers "how often do opponents get one against us".
export function onsideAnswer(question, data, { followed = 'DET' } = {}) {
  const t = clean(question);
  if (!data?.rows?.length) return { headline: 'I couldn’t load the onside kick data. Try again once the app has a connection.', notes: [], plays: [], empty: true };
  const col = Object.fromEntries(data.cols.map((c, i) => [c, i]));
  const all = data.rows.map((r) => ({ season: r[col.season], kick: r[col.kick], recv: r[col.recv], qtr: r[col.qtr], got: r[col.got] }));
  const first = Math.min(...all.map((r) => r.season));
  const current = Math.max(...all.map((r) => r.season));
  const [from, to] = seasons(t, current, first);
  const when = from === to ? `in ${from}` : `from ${from} to ${to}`;
  const rows = all.filter((r) => r.season >= from && r.season <= to);
  const notes = [`A success is the kicking team recovering. Regular season and playoffs, ${first} on; kicks wiped out by a penalty don’t count. A game in progress is added overnight.`];
  if (!rows.length) return { headline: `I don’t have onside kicks ${when}. My data runs ${first} to ${current}.`, notes, plays: [], empty: true };

  const against = /\b(against|allow\w*|opponents?|receiving|hands team|give up|gave up)\b/.test(t);
  const side = against ? 'recv' : 'kick';
  const league = tally(rows);
  const teams = namedTeams(t, followed);
  if (!teams.length && /\b(college|ncaa|michigan|wolverines|indiana|hoosiers|big ten)\b/.test(t)) return { headline: 'I only have onside kicks for the NFL, not college.', notes: [], plays: [], empty: true };
  const byTeam = (codes) => codes.map((code) => ({ code, ...tally(rows.filter((r) => r[side] === code)) }))
    .sort((a, b) => (b.n ? b.got / b.n : -1) - (a.n ? a.got / a.n : -1) || b.n - a.n || TEAM_NAMES[a.code].localeCompare(TEAM_NAMES[b.code]));
  const teamTable = (codes) => ({ head: ['Team', against ? 'Allowed' : 'Recovered', 'Kicks', 'Rate'], rows: byTeam(codes).map((x) => [TEAM_NAMES[x.code], String(x.got), String(x.n), pct(x.got, x.n)]) });

  if (teams.length) {
    const parts = byTeam(teams).map((x) => (against
      ? `opponents recovered ${line(x)} against the ${TEAM_NAMES[x.code]}`
      : `the ${TEAM_NAMES[x.code]} recovered ${line(x)}`));
    const headline = `${parts.join('; ')} ${when}. The league rate was ${pct(league.got, league.n)}.`;
    const years = [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a);
    const table = teams.length > 1 ? teamTable(teams) : from === to ? undefined : {
      head: ['Season', against ? 'Allowed' : 'Recovered', 'Kicks', 'Rate'],
      rows: years.map((y) => { const x = tally(rows.filter((r) => r.season === y && r[side] === teams[0])); return [String(y), String(x.got), String(x.n), pct(x.got, x.n)]; }),
    };
    return { headline: headline[0].toUpperCase() + headline.slice(1), table, notes, plays: [] };
  }

  const late = tally(rows.filter((r) => r.qtr >= 4));
  const early = tally(rows.filter((r) => r.qtr < 4));
  const context = early.n ? `4th quarter and overtime: ${line(late)}. Earlier in the game, when it’s more of a surprise: ${line(early)}.` : undefined;
  if (/\b(by (season|year)|each (season|year)|every (season|year)|per (season|year)|year by year|over the years|trend)\b/.test(t)) {
    const years = [...new Set(rows.map((r) => r.season))].sort((a, b) => b - a);
    return { headline: `NFL teams recovered ${line(league)} onside kicks ${when}.`, context, notes, plays: [],
      table: { head: ['Season', 'Recovered', 'Kicks', 'Rate'], rows: years.map((y) => { const x = tally(rows.filter((r) => r.season === y)); return [String(y), String(x.got), String(x.n), pct(x.got, x.n)]; }) } };
  }
  const now = from !== to && to === current ? ` This season it’s ${line(tally(rows.filter((r) => r.season === current)))}.` : '';
  return { headline: `NFL teams recovered ${line(league)} onside kicks ${when}.${now}`, context, table: teamTable(Object.keys(TEAM_NAMES)), notes, plays: [] };
}
