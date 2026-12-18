// "Is Gibbs the first to run for 1,800 yards since 1965", "how rare is that", "how does Gibbs compare to the league leader / the Lions record".
// Puts a player's season total next to every league leader back to 1932, and next to the franchise's best seasons
// (league-leading seasons before 1999, every player's season from 1999 on).
import { statOf, rowsFor, isMax, SEASON_KEY } from './seasonrec.js';
import { LISTS } from './alltime.js';
import { TEAMS } from '../data/teams.js';

const LABEL = Object.fromEntries(LISTS.map(([k, , l]) => [k, l]));
const CTX = /\b(first|1st) (to|player|one|lion|\w+ to)\b|\bhow rare\b|\brare\b|\bcompare[sd]?\b|\bstack(s)? up\b|\bhas (any|anyone|anybody)\b.*\b(more|higher|better)\b|\b(more|higher) (than|then)\b.*\bin a season\b|\bbest (season|year) (ever|for|by)\b|\b(team|franchise) record\b|\bleague leader\b|\bhistorically\b|\bwhere does (this|that|it) rank\b|\bseason\b.*\bcareer\b.*\brank\b|\brank\b.*\bseason\b.*\bcareer\b/;
const NICK = { DET: ['Lions', 'Spartans'], LA: ['Rams'], WAS: ['Redskins', 'Commanders'], LV: ['Raiders'], LAC: ['Chargers'], IND: ['Colts'], TEN: ['Titans', 'Oilers'], ARI: ['Cardinals'] };
const fmt = (n) => n.toLocaleString('en-US');
const nicksOf = (abbr) => NICK[abbr] || [TEAMS.find((t) => t.abbr === abbr)?.name].filter(Boolean);

export function readContext(t, { first, second, teams, text } = {}) {
  if (second || /\b(per|rate|ratio|percent\w*|average|avg)\b/.test(t) || !first || !CTX.test(text || t)) return null;
  const stat = statOf(t) || (/\b(league leaders?|leaders?)\b|\bcompare/.test(t) ? 'byPos' : null);
  if (!stat || (stat !== 'byPos' && !SEASON_KEY[stat])) return null;
  // “1,800 yards” (commas are already stripped) names the bar; otherwise it is the player’s own season.
  const num = (t.match(/\b(\d{1,5})\+? ?(?:\w+ )?(yards?|yds|touchdowns?|tds?|receptions?|catches|sacks?|interceptions?|points)\b/) || [])[1];
  return { kind: 'context', stat, n: num ? Number(num) : null, since: Number((t.match(/\bsince (1[89]\d\d|20[0-2]\d)\b/) || [])[1]) || null, said: t };
}

// Every player-season for one team: league leaders before 1999 (all that I have), everyone after.
async function teamSeasons(stat, abbr, { store, meta }, key) {
  const nicks = nicksOf(abbr);
  const out = [];
  const annual = await rowsFor(stat, { store, meta });
  for (const r of annual?.rows || []) if (r.lg === 'N' && r.season < 1999 && nicks.includes(r.team) && isMax(annual.rows, r)) out.push({ ...r, lead: true });
  const hist = await store.file('history/seasons').catch(() => null);
  for (const [, name, , team, season, st] of hist?.rows || []) if (team === abbr && st?.[key] > 0) out.push({ season, name, value: st[key], team });
  for (const y of meta.manifest.seasons) {
    const f = await store.file(`season/${y}`).catch(() => null);
    for (const p of f?.players || []) if (p[3] === abbr && p[4]?.[key] > 0) out.push({ season: y, name: p[1], value: p[4][key], team: abbr });
  }
  return out;
}

const ord = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

export async function contextAnswer(q, env) {
  const { store, meta, player } = env;
  const { since } = q.smart;
  const POSSTAT = { QB: 'passing_yards', RB: 'rushing_yards', FB: 'rushing_yards', WR: 'receiving_yards', TE: 'receiving_yards' };
  const stat = q.smart.stat === 'byPos' ? (POSSTAT[player.pos] || 'sacks') : q.smart.stat;
  const label = LABEL[stat], key = SEASON_KEY[stat];
  const fail = (headline) => ({ headline, notes: [], plays: [], empty: true });
  const year = q.scope?.kind === 'season' ? q.scope.season : env.season;
  const file = await store.file(`season/${year}`).catch(() => null);
  const mine = (file?.players || []).find((p) => p[0] === player.id);
  const own = mine?.[4]?.[key] || 0;
  const bar = q.smart.n;
  const v = bar ?? own;
  if (!v) return fail(`${player.name} has no ${label} in ${year}.`);
  const abbr = mine?.[3];
  const annual = await rowsFor(stat, env);
  if (!annual) return fail('The season leader lists aren’t loaded yet.');
  const name = player.name;
  const leaders = annual.rows.filter((r) => r.lg === 'N' && isMax(annual.rows, r) && r.season !== year);
  const reached = leaders.filter((r) => r.value >= v).sort((a, b) => b.season - a.season);
  const higher = leaders.filter((r) => r.value > v).sort((a, b) => b.season - a.season);
  const first = Math.min(...leaders.map((r) => r.season));
  const people = (file?.players || []).filter((p) => p[4]?.[key] > 0).sort((a, b) => b[4][key] - a[4][key]);
  const rank = 1 + people.filter((p) => p[4][key] > own).length;
  const nick = abbr ? nicksOf(abbr)[0] : null;
  let mates = [], selfBest = null;
  if (abbr) {
    const all = (await teamSeasons(stat, abbr, env, key)).filter((r) => !(r.season === year && r.name === name));
    const seen = [...new Map(all.map((r) => [`${r.name}${r.season}`, r])).values()].sort((a, b) => b.value - a.value || b.season - a.season);
    mates = bar ? seen : seen.filter((r) => r.name !== name);
    selfBest = seen.find((r) => r.name === name) || null;
  }
  const teamReached = mates.filter((r) => r.value >= v).sort((a, b) => b.season - a.season);
  const teamHigher = mates.filter((r) => r.value > v).sort((a, b) => b.season - a.season);
  const lines = [];
  let headline;
  if (bar) {
    const lg = reached[0];
    headline = nick
      ? (teamReached[0] ? `The last ${nick} player to reach ${fmt(bar)} ${label} in a season was ${teamReached[0].name} in ${teamReached[0].season} (${fmt(teamReached[0].value)}).` : `No ${nick} player in my data has reached ${fmt(bar)} ${label} in a season.`)
      : (lg ? `The last league leader to reach ${fmt(bar)} ${label} was ${lg.name} in ${lg.season} (${fmt(lg.value)}).` : `No league leader in my lists has reached ${fmt(bar)} ${label}.`);
    if (nick && lg) lines.push(`League-wide, the last to reach it was ${lg.name} (${lg.team}) in ${lg.season} with ${fmt(lg.value)}; ${reached.length} of ${leaders.length} league-leading seasons got there.`);
    if (own) lines.push(`${name} has ${fmt(own)} so far in ${year}${own >= bar ? ', so he is there' : `, ${fmt(bar - own)} short`}.`);
    if (since) lines.push(reached.some((r) => r.season >= since) ? `So no, it isn’t the first since ${since}: ${reached.filter((r) => r.season >= since).at(-1).name} had ${fmt(reached.filter((r) => r.season >= since).at(-1).value)} in ${reached.filter((r) => r.season >= since).at(-1).season}.` : `Nobody in my lists has reached ${fmt(bar)} ${label} in a season since ${since}.`);
  } else {
    headline = `${name} has ${fmt(own)} ${label} in ${year}, ${rank === 1 ? `first in the league by ${fmt(own - (people[1]?.[4][key] || 0))} over ${people[1]?.[1]}` : `${ord(rank)} in the league, ${fmt(people[0][4][key] - own)} behind ${people[0][1]}`}.`;
    const wins = leaders.filter((r) => r.value <= v).length;
    lines.push(`That total would have led the league in ${wins} of ${leaders.length} seasons since ${first}${higher[0] ? `; the last league leader above it was ${higher[0].name} (${higher[0].team}) in ${higher[0].season} with ${fmt(higher[0].value)}` : ''}.`);
    if (nick && mates.length) lines.push(teamHigher.length ? `For other ${nick} players, ${teamHigher.length} season${teamHigher.length === 1 ? ' is' : 's are'} higher, most recently ${teamHigher[0].name} in ${teamHigher[0].season} (${fmt(teamHigher[0].value)})${teamHigher[0] === mates[0] ? '.' : `; the best is ${mates[0].name}, ${fmt(mates[0].value)} in ${mates[0].season}.`}${selfBest && selfBest.value > v ? ` His own best was ${fmt(selfBest.value)} in ${selfBest.season}.` : ''}` : `That is the best ${nick} season in my data; the next is ${mates[0].name}, ${fmt(mates[0].value)} in ${mates[0].season}.`);
    if (since) lines.push(!higher.some((r) => r.season >= since) ? `No league leader has been higher since ${since}.` : `A league leader has been higher since ${since}: ${higher[0].name} in ${higher[0].season}.`);
  }
  const notes = [`League leaders: ${annual.source}. Only league leaders are listed, so I can say whether anyone reached a number, not how many players did.`];
  if (nick && mates.length) notes.push(`${nick} history: league-leading seasons before 1999, every player from 1999 on.`);
  const rows = (bar ? reached : higher.length ? higher : leaders.sort((a, b) => b.value - a.value)).slice(0, 5);
  return {
    headline, line: lines.join(' '), notes, plays: [],
    table: { head: ['Season', 'Player', 'Team', label[0].toUpperCase() + label.slice(1)], rows: rows.map((r) => [String(r.season), r.name, r.team, fmt(r.value)]) },
  };
}
