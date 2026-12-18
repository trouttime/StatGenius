// Records, results, points, schedule and standings from the game list.
import { SCHOOLS, activeSchools } from '../../data/schools.js';
import { conferenceNamed } from '../league.js';
import { isHoliday, atStadium } from '../../engine/query.js';
import { filtersPhrase, scopePhrase, teamName, theTeam, plural } from '../describe.js';
import { fmt, ratio } from '../../engine/metrics.js';

export const DIVISIONS = {
  'AFC East': ['BUF', 'MIA', 'NE', 'NYJ'], 'AFC North': ['BAL', 'CIN', 'CLE', 'PIT'], 'AFC South': ['HOU', 'IND', 'JAX', 'TEN'],
  'AFC West': ['DEN', 'KC', 'LV', 'LAC'], 'NFC East': ['DAL', 'NYG', 'PHI', 'WAS'], 'NFC North': ['CHI', 'DET', 'GB', 'MIN'],
  'NFC South': ['ATL', 'CAR', 'NO', 'TB'], 'NFC West': ['ARI', 'LA', 'SF', 'SEA'],
};

export const played = (g) => g.hs != null && g.as != null;
const isPost = (g) => g.type !== 'REG';
const byDate = (a, b) => String(a.date).localeCompare(String(b.date));

// One team's view of a game.
export function side(g, team) {
  const home = g.home === team;
  const us = home ? g.hs : g.as;
  const them = home ? g.as : g.hs;
  return { g, home, us, them, opp: home ? g.away : g.home, result: us > them ? 'W' : us < them ? 'L' : 'T' };
}

const TESTS = {
  opponent: (s, v) => s.opp === v, home: (s, v) => s.home === v, week: (s, v) => s.g.week === v,
  month: (s, v) => Number(s.g.date?.slice(5, 7)) === v, holiday: (s, v) => isHoliday(s.g.date, v),
  stadium: (s, v) => atStadium(s.g.stadium, v), weekday: (s, v) => new Date(`${s.g.date}T12:00:00Z`).getUTCDay() === v, primetime: (s) => Number(s.g.time?.split(':')[0]) >= 19,
  roof: (s, v) => (v === 'indoor' ? ['dome', 'closed'] : ['outdoors', 'open']).includes(s.g.roof),
  surface: (s, v) => (v === 'grass') === /grass/.test(s.g.surface || ''), division: (s) => !!s.g.div,
  tempMax: (s, v) => s.g.temp != null && s.g.temp <= v, tempMin: (s, v) => s.g.temp != null && s.g.temp >= v,
  playoffs: (s) => isPost(s.g), round: (s, v) => s.g.type === v, afterBye: (s) => (s.home ? s.g.hrest : s.g.arest) >= 13,
  afterLoss: (s) => s.prev === 'L', afterWin: (s) => s.prev === 'W', result: (s, v) => s.result === v,
  windMin: (s, v) => s.g.wind != null && s.g.wind >= v,
  kickoff: (s, v) => { const h = Number(s.g.time?.split(':')[0]); return Number.isFinite(h) && (v === 'early' ? h < 15 : v === 'late' ? h >= 15 && h < 19 : h >= 19); },
  marginWin: (s, v) => s.result === 'W' && s.us - s.them >= v, marginLoss: (s, v) => s.result === 'L' && s.them - s.us >= v,
};

// A team's finished games that match the question, oldest first.
export const GAME_KEYS = Object.keys(TESTS);

export function teamGames(games, team, q, ctx) {
  let list = [...games.values()].filter((g) => (g.home === team || g.away === team) && played(g)).sort(byDate);
  // How the team did the game before, across seasons, so "after a loss" works for week 1 as well.
  const before = new Map();
  list.forEach((g, i) => before.set(g.id, i ? side(list[i - 1], team).result : null));
  const s = q.scope || { kind: 'season', season: ctx.season };
  if (s.kind === 'season') list = list.filter((g) => g.season === s.season);
  if (s.kind === 'seasons') list = list.filter((g) => g.season >= s.from);
  // A filter value may be a set ("in December and January"): any member counts.
  const passes = (k, x, v) => (Array.isArray(v) ? v.some((one) => TESTS[k](x, one)) : TESTS[k](x, v));
  let sides = list.map((g) => ({ ...side(g, team), prev: before.get(g.id) })).filter((x) => Object.entries(q.filters).every(([k, v]) => !TESTS[k] || passes(k, x, v)));
  if (s.kind === 'lastN') sides = sides.slice(-s.n);
  if (s.kind === 'game') sides = sides.slice(-1);
  return sides;
}

export function tally(sides) {
  const n = (r) => sides.filter((x) => x.result === r).length;
  const [w, l, t] = [n('W'), n('L'), n('T')];
  return { w, l, t, text: t ? `${w}-${l}-${t}` : `${w}-${l}`, pct: ratio(w + t / 2, sides.length) };
}

const line = (x) => [`${x.g.date}`, `${x.home ? 'vs' : 'at'} ${x.opp}`, `${x.result} ${x.us}-${x.them}`];
const gameTable = (sides) => ({ head: ['Date', 'Game', 'Result'], rows: [...sides].reverse().slice(0, 12).map(line) });
const nameOf = (code, ctx) => ctx.teamNames?.[code] || teamName(code);
const the = (code, ctx) => ctx.teamNames?.[code] || theTeam(code);
const words = (q, ctx) => [filtersPhrase(q.filters).replace(/vs the (\w+)/, (m, n) => `vs the ${n}`), scopePhrase(q.scope, ctx)].filter(Boolean).join(' ');
const none = (q, ctx, team) => ({ headline: `${the(team, ctx)} have no finished games ${words(q, ctx)}.`, notes: [], plays: [], empty: true });

export function recordAnswer(q, games, team, ctx) {
  const sides = teamGames(games, team, q, ctx);
  if (!sides.length) return none(q, ctx, team);
  const all = tally(sides);
  const bits = [['Home', sides.filter((x) => x.home)], ['Road', sides.filter((x) => !x.home)], ...(sides.some((x) => x.g.div === undefined) ? [] : [['Division', sides.filter((x) => x.g.div)]])]
    .filter(([, l]) => l.length).map(([k, l]) => `${k} ${tally(l).text}`);
  const pf = sides.reduce((a, x) => a + x.us, 0);
  const pa = sides.reduce((a, x) => a + x.them, 0);
  // Several opponents at once: the split by opponent says more than the last dozen games.
  const opps = Array.isArray(q.filters.opponent) ? q.filters.opponent : null;
  const byOpp = opps && {
    head: ['Opponent', 'W-L', 'Points for', 'Points against'],
    rows: opps.map((code) => {
      const mine = sides.filter((x) => x.opp === code);
      return [nameOf(code, ctx), mine.length ? tally(mine).text : '—',
        String(mine.reduce((a, x) => a + x.us, 0)), String(mine.reduce((a, x) => a + x.them, 0))];
    }),
  };
  return {
    headline: `${the(team, ctx)} are ${all.text} ${words(q, ctx)}.`, line: [...bits, `${pf} points for, ${pa} against`].join(' · '),
    table: byOpp || gameTable(sides), notes: !byOpp && sides.length > 12 ? [`Showing the latest 12 of ${sides.length} games.`] : [], plays: [],
  };
}

export function pointsAnswer(q, games, team, ctx, allowed) {
  const sides = teamGames(games, team, q, ctx);
  if (!sides.length) return none(q, ctx, team);
  const total = sides.reduce((a, x) => a + (allowed ? x.them : x.us), 0);
  const avg = fmt(total / sides.length);
  return {
    headline: sides.length === 1
      ? `${the(team, ctx)} ${allowed ? 'allowed' : 'scored'} ${total} points ${allowed ? 'to' : 'against'} the ${nameOf(sides[0].opp, ctx)} on ${sides[0].g.date}.`
      : `${the(team, ctx)} ${allowed ? 'allow' : 'average'} ${avg} points per game ${words(q, ctx)} (${total} in ${plural(sides.length, 'game')}).`,
    table: gameTable(sides), notes: [], plays: [],
  };
}

export function resultAnswer(q, games, team, ctx) {
  const scoped = { ...q, scope: q.scope?.kind === 'season' && !q.filters.week && !q.filters.opponent ? { kind: 'game' } : q.scope };
  let sides = teamGames(games, team, scoped, ctx);
  if (!sides.length) return none(q, ctx, team);
  const x = sides.at(-1);
  const verb = x.result === 'W' ? 'beat' : x.result === 'L' ? 'lost to' : 'tied';
  return {
    headline: `${the(team, ctx)} ${verb} the ${nameOf(x.opp, ctx)} ${x.us}-${x.them} on ${x.g.date}.`,
    line: `${x.home ? 'Home' : 'Road'} · Week ${x.g.week}${x.g.stadium ? ` · ${x.g.stadium}` : ''}`,
    table: sides.length > 1 ? gameTable(sides) : null, notes: [], plays: [],
  };
}

export function nextAnswer(q, games, team, ctx) {
  const today = ctx.today.toISOString().slice(0, 10);
  const ahead = [...games.values()].filter((g) => (g.home === team || g.away === team) && !played(g) && g.date >= today).sort(byDate);
  if (!ahead.length) return { headline: `I don’t have an upcoming game for ${the(team, ctx)}.`, notes: ctx.college ? ['The saved college data only has games already played. The Live tab shows the next one.'] : [], plays: [], empty: true };
  const g = ahead[0];
  const home = g.home === team;
  return {
    headline: `${the(team, ctx)} play ${home ? 'the' : 'at the'} ${nameOf(home ? g.away : g.home, ctx)} on ${g.date}${g.time ? ` at ${g.time} Eastern` : ''}.`,
    line: `Week ${g.week}${g.stadium ? ` · ${g.stadium}` : ''}`,
    table: ahead.length > 1 ? { head: ['Date', 'Game'], rows: ahead.slice(0, 5).map((a) => [a.date, a.home === team ? `vs ${a.away}` : `at ${a.home}`]) } : null,
    notes: ['Kickoff times can change late in the season.'], plays: [],
  };
}

// Conference standings, using today's conference membership.
function conferenceAnswer(q, games, team, ctx, said) {
  const conf = conferenceNamed(said) || SCHOOLS.find((s) => s.abbr === team)?.conf;
  if (!conf || conf === 'Independent') return { headline: 'Notre Dame is independent, so there are no conference standings.', notes: [], plays: [], empty: true };
  const members = activeSchools().filter((s) => s.conf === conf).map((s) => s.abbr);
  const season = q.scope?.kind === 'season' ? q.scope.season : ctx.season;
  const rows = members.map((code) => {
    const sides = teamGames(games, code, { filters: {}, scope: { kind: 'season', season } }, ctx);
    const inConf = sides.filter((x) => members.includes(x.g.home) && members.includes(x.g.away) && !isPost(x.g));
    return { code, all: tally(sides), conf: tally(inConf) };
  }).sort((a, b) => b.conf.pct - a.conf.pct || b.all.pct - a.all.pct);
  const mine = rows.find((r) => r.code === team);
  const lead = `${nameOf(rows[0].code, ctx)} has the best ${conf} record at ${rows[0].conf.text} in ${season}.`;
  return {
    headline: mine && mine !== rows[0] ? `${nameOf(team, ctx)} is ${mine.conf.text} in ${conf} games and ${mine.all.text} overall. ${lead}` : lead,
    table: { head: ['Team', conf, 'Overall'], rows: rows.map((r) => [nameOf(r.code, ctx), r.conf.text, r.all.text]) },
    notes: ['Uses today’s conference lineups; a championship game counts as a conference game.'], plays: [],
  };
}

export function standingsAnswer(q, games, team, ctx, said) {
  if (ctx.teamNames) return conferenceAnswer(q, games, team, ctx, said);
  const named = Object.keys(DIVISIONS).find((d) => said.includes(d.toLowerCase()));
  const division = named || Object.keys(DIVISIONS).find((d) => DIVISIONS[d].includes(team));
  if (!division) return { headline: 'I only have NFL division standings.', notes: [], plays: [], empty: true };
  const season = q.scope?.kind === 'season' ? q.scope.season : ctx.season;
  const rows = DIVISIONS[division].map((code) => {
    const sides = teamGames(games, code, { filters: {}, scope: { kind: 'season', season } }, ctx).filter((x) => !isPost(x.g));
    const all = tally(sides);
    return { code, all, div: tally(sides.filter((x) => x.g.div)), pf: sides.reduce((a, x) => a + x.us - x.them, 0) };
  }).sort((a, b) => b.all.pct - a.all.pct || b.div.pct - a.div.pct || b.pf - a.pf);
  const place = rows.findIndex((r) => r.code === team);
  const lead = `${the(rows[0].code, ctx)} lead the ${division} at ${rows[0].all.text}${season === ctx.season ? '' : ` in ${season}`}.`;
  return {
    headline: place > 0 ? `${the(team, ctx)} are ${['1st', '2nd', '3rd', '4th'][place]} in the ${division} at ${rows[place].all.text}. ${lead}` : lead,
    notes: ['Teams tied on record are ordered by division record and point difference, not the full NFL tiebreakers.'], plays: [],
    table: { head: ['Team', 'W-L', 'Division', 'Point diff'], rows: rows.map((r) => [nameOf(r.code, ctx), r.all.text, r.div.text, r.pf > 0 ? `+${r.pf}` : r.pf]) },
  };
}
