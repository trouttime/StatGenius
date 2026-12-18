// Season-by-season league leaders back to 1932 (NFL), plus the AAFC (1946-49) and AFL (1960-69).
// Answers "who led the league in rushing in 1977", "how many times did Jim Brown lead", "when did someone last run for 2,000 yards",
// "single-season record for sacks". Data: seed/annual_leaders.json (Wikipedia) copied to data/history/annual.json.
// A season's leader is the maximum, so "has anyone reached N" is exact from the leaders alone. Counting every player who did is not.
import { LISTS } from './alltime.js';

const LEAGUE = { N: 'NFL', F: 'AFL', A: 'AAFC' };
export const SEASON_KEY = { passing_yards: 'pyds', passing_touchdowns: 'ptd', rushing_yards: 'ryds', rushing_touchdowns: 'rtd', receiving_yards: 'recyds', receptions: 'rec', receiving_touchdowns: 'rectd', sacks: 'sk', interceptions: 'dint' };
const STAT_WORDS = '(yards?|yds|touchdowns?|tds?|receptions?|catches|passes|sacks?|interceptions?|picks|points)';
const LEAD = /\b(led|lead|leads|leader|leaders|leading|won|champion|tops?|topped|best|most)\b/;
const THRESH = /\b(last time|(first|1st) (player|person|one|guy|quarterback|qb|running back|rb|receiver|wr|back)?|since when|who last|has anyone|anyone|has any(one|body)|ever|how many (times|seasons|years))\b/;
const RECORD = /\b(single[- ]season|in a (single )?season|one season|season record|most .* in a season)\b/;

const LABEL = Object.fromEntries(LISTS.map(([k, , l]) => [k, l]));
// Which season stat a question is about, from the direction word (pass, run, catch) and what is counted.
export function statOf(t) {
  const td = /\b(touchdowns?|tds?)\b/.test(t);
  const pass = /\b(pass(ing|es|ed)?|thr(ew|ow|own|ows)|passers?|quarterbacks?|qbs?)\b/.test(t);
  const rush = /\b(rush(ing|ed|es|ers?)?|ran|run(ning)?|backs?|rbs?)\b/.test(t);
  const rec = /\b(receiv\w*|catch\w*|caught|wrs?|wideouts?)\b/.test(t);
  if (/\bsacks?\b/.test(t)) return 'sacks';
  if (/\b(interceptions?|picks)\b/.test(t) && !pass) return 'interceptions';
  if (/\b(scoring|points?|scored)\b/.test(t) && !/\bpoints? per\b/.test(t)) return 'scoring';
  if (/\b(caught|catch\w*|receiv\w*)\b/.test(t) && /\b(passes|balls)\b/.test(t)) return 'receptions';
  if (td) return pass ? 'passing_touchdowns' : rush ? 'rushing_touchdowns' : rec ? 'receiving_touchdowns' : null;
  if (/\b(receptions?)\b/.test(t) || (rec && /\b(most|catches)\b/.test(t) && !/\b(yards?|yardage|yds)\b/.test(t))) return 'receptions';
  if (pass) return 'passing_yards';
  if (rush) return 'rushing_yards';
  if (rec) return 'receiving_yards';
  return null;
}

export function readSeasonRec(t0, { teams, first } = {}) {
  if (teams) return null;
  // "When leading", "leading by 7" and "with the lead" are game situations, not league leaders.
  const t = t0.replace(/\b((when|while|if) (they |he |we )?(are |were |is |was )?(leading|ahead|winning)|leading by \d+|with (a|the) lead)\b/g, ' ');
  const stat0 = statOf(t);
  const hit = stat0 ? [stat0, null, LABEL[stat0]] : null;
  const year = (t.match(/\b(19[3-9]\d|20[0-2]\d)\b(?! ?(yards?|yds|touchdowns?|tds?|receptions?|catches|sacks?|interceptions?|points))/) || [])[1];
  const num = (t.match(new RegExp(`\\b(\\d{1,5}(?:\\.\\d)?)\\+?(?: (?:or more|plus|\\w+)){0,2} ${STAT_WORDS}\\b`)) || [])[1];
  const times = /\bhow many (times|seasons|years)\b/.test(t) && LEAD.test(t);
  const stat = hit?.[0] || null;
  if (RECORD.test(t) && stat && num === undefined) return { mode: 'record', stat, label: hit[2] };
  if (year && LEAD.test(t) && !/\bcareer\b/.test(t)) return { mode: 'year', stat, label: hit?.[2], year: Number(year) };
  if (stat && times) return { mode: 'times', stat, label: hit[2] };
  if (first) return null;
  if (stat && !num && !year && /\b(last time|most recent|latest|when did|when was)\b/.test(t) && LEAD.test(t)) return { mode: 'teamlast', stat, label: hit[2] };
  if (stat && num && THRESH.test(t) && !/\bcareer\b/.test(t)) return { mode: 'thresh', stat, label: hit[2], n: Number(num) };
  return null;
}

const parse = (raw, lg) => raw.split(';').map((s) => {
  const [season, name, value, team] = s.split('|');
  return { season: Number(season), name, value: Number(value), team, lg };
});
const key = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
const fmt = (n) => n.toLocaleString('en-US');

// Every season's leaders for one stat, with the current season worked out from the season file when the list stops short.
export async function rowsFor(stat, { store, meta }) {
  const file = await store.file('history/annual').catch(() => null);
  if (!file?.lists?.[stat]) return null;
  const rows = Object.entries(file.lists[stat]).flatMap(([lg, raw]) => parse(raw, lg));
  const last = Math.max(...rows.filter((r) => r.lg === 'N').map((r) => r.season));
  const now = meta.manifest.seasons.at(-1);
  let partial = null;
  if (now > last && SEASON_KEY[stat]) {
    const season = await store.file(`season/${now}`).catch(() => null);
    const k = SEASON_KEY[stat];
    const people = (season?.players || []).filter((p) => p[4]?.[k] > 0).sort((a, b) => b[4][k] - a[4][k]);
    if (people.length) {
      const top = people.filter((p) => p[4][k] === people[0][4][k]);
      for (const p of top) rows.push({ season: now, name: p[1], value: p[4][k], team: p[3], lg: 'N', partial: true });
      partial = now;
    }
  }
  return { rows, source: file.source, asof: file.asof, partial };
}

const who = (r) => `${r.name} (${r.team}${r.lg !== 'N' ? `, ${LEAGUE[r.lg]}` : ''})`;
export const isMax = (rows, r) => rows.filter((x) => x.season === r.season && x.lg === r.lg).every((x) => x.value <= r.value);

export async function seasonRecAnswer(q, env) {
  const { mode: kind, stat, label, year, n } = q.smart;
  const fail = (headline) => ({ headline, notes: [], plays: [], empty: true });
  const noteOf = (d) => `Season leaders: ${d.source}. ${d.partial ? `${d.partial} is still being played. ` : ''}Only league leaders are listed, so I can tell whether anyone reached a number, not how many players did. Sacks are official since 1982.`;

  if (kind === 'year') {
    const stats = stat ? [stat] : Object.keys(SEASON_KEY);
    const out = [];
    let src = null;
    for (const s of stats) {
      const d = await rowsFor(s, env);
      if (!d) continue;
      src = d;
      for (const r of d.rows.filter((x) => x.season === year)) out.push({ s, ...r });
    }
    if (!src) return fail('The season leader lists aren’t loaded yet.');
    if (!out.length) return fail(`I have no ${label || 'league leaders'} for ${year}${year < 1932 ? '; the lists start in 1932 (1940 for interceptions, 1960 for sacks)' : ''}.`);
    const names = new Map(LISTS.map(([k, , l]) => [k, l]));
    if (stat) {
      const best = [...out].sort((a, b) => b.value - a.value);
      const top = best.filter((r) => r.value === best[0].value && r.lg === 'N');
      const lead = (top.length ? top : best.slice(0, 1));
      return {
        headline: `${lead.map((r) => r.name).join(' and ')} led the ${lead[0].lg === 'N' ? 'NFL' : LEAGUE[lead[0].lg]} in ${label} in ${year} with ${fmt(lead[0].value)}${lead[0].partial ? ' so far' : ''}.`,
        table: { head: ['League', 'Player', 'Team', label[0].toUpperCase() + label.slice(1)], rows: out.map((r) => [LEAGUE[r.lg], r.name, r.team, fmt(r.value)]) },
        notes: [noteOf(src)], plays: [],
      };
    }
    return {
      headline: `League leaders in ${year}.`,
      table: { head: ['Stat', 'Player', 'Team', 'Total'], rows: out.filter((r) => r.lg === 'N').map((r) => [names.get(r.s) || r.s, r.name, r.team, fmt(r.value)]) },
      notes: [noteOf(src)], plays: [],
    };
  }

  const d = await rowsFor(stat, env);
  if (!d) return fail('The season leader lists aren’t loaded yet.');
  const best = (a, b) => b.value - a.value || b.season - a.season;

  if (kind === 'record') {
    const top = [...d.rows].filter((r) => isMax(d.rows, r)).sort(best);
    const lead = top.filter((r) => r.value === top[0].value);
    return {
      headline: `${lead.map((r) => `${r.name} (${r.season})`).join(' and ')} ${lead.length > 1 ? 'share' : 'holds'} the single-season record for ${label}: ${fmt(top[0].value)}.`,
      table: { head: ['Season', 'Player', 'Team', label[0].toUpperCase() + label.slice(1)], rows: top.slice(0, 10).map((r) => [String(r.season), r.name, r.team + (r.lg !== 'N' ? ` (${LEAGUE[r.lg]})` : ''), fmt(r.value)]) },
      notes: [noteOf(d)], plays: [],
    };
  }

  if (kind === 'times') {
    const text = key(q.said || '');
    const names = [...new Set(d.rows.map((r) => r.name))].filter((nm) => text.includes(key(nm))).sort((a, b) => b.length - a.length);
    const surname = !names.length ? [...new Set(d.rows.map((r) => r.name))].filter((nm) => (q.said || '').toLowerCase().split(/\s+/).includes(key(nm.split(' ').at(-1)))) : [];
    const pick = names[0] || (surname.length === 1 ? surname[0] : null);
    if (!pick) return fail(`Tell me whose — like “how many times did Jim Brown lead the league in ${label}”.`);
    const mine = d.rows.filter((r) => r.name === pick).sort((a, b) => a.season - b.season);
    if (!mine.length) return fail(`${pick} never led the league in ${label}.`);
    return {
      headline: `${pick} led the league in ${label} ${mine.length} time${mine.length === 1 ? '' : 's'}${mine.some((r) => r.lg !== 'N') ? ' (counting the AAFC and AFL)' : ''}.`,
      line: mine.map((r) => r.season).join(', '),
      table: { head: ['Season', 'Team', label[0].toUpperCase() + label.slice(1)], rows: mine.map((r) => [String(r.season), r.team, fmt(r.value)]) },
      notes: [noteOf(d)], plays: [],
    };
  }

  if (kind === 'teamlast') {
    const words = (q.said || '').toLowerCase().split(/\s+/);
    const teams = [...new Set(d.rows.map((r) => r.team))];
    const team = teams.find((tm) => words.includes(tm.toLowerCase()) || words.includes(tm.toLowerCase().replace(/s$/, '')));
    const list = d.rows.filter((r) => isMax(d.rows, r) && (!team || r.team === team)).sort((a, b) => b.season - a.season);
    if (!list.length) return fail(`I don’t see a ${team || 'team'} leader in ${label}.`);
    const r = list[0];
    return {
      headline: `${team ? `The last ${team.replace(/s$/, '')} to lead the league in ${label}` : `The latest league leader in ${label}`} was ${r.name} in ${r.season} with ${fmt(r.value)}.`,
      table: { head: ['Season', 'Player', 'Team', label[0].toUpperCase() + label.slice(1)], rows: list.slice(0, 6).map((x) => [String(x.season), x.name, x.team + (x.lg !== 'N' ? ` (${LEAGUE[x.lg]})` : ''), fmt(x.value)]) },
      notes: [noteOf(d)], plays: [],
    };
  }

  // thresh: the seasons whose league leader reached n.
  const hits = d.rows.filter((r) => r.value >= n && isMax(d.rows, r)).sort((a, b) => b.season - a.season || b.value - a.value);
  const seasons = [...new Set(hits.map((r) => `${r.season}${r.lg}`))];
  if (!hits.length) return fail(`Nobody in my lists has reached ${fmt(n)} ${label} in a season. The record is ${fmt(Math.max(...d.rows.map((r) => r.value)))}.`);
  const latest = hits[0];
  const lastTwo = hits.filter((r) => r.season === latest.season).map(who).join(' and ');
  const earlier = hits.find((r) => r.season < latest.season);
  return {
    headline: `The most recent season with ${fmt(n)}+ ${label} was ${latest.season}${latest.partial ? ' (so far)' : ''}: ${lastTwo} with ${fmt(latest.value)}.`,
    line: `${seasons.length} season${seasons.length === 1 ? '' : 's'} in all had a league leader at ${fmt(n)}+ ${label}${earlier ? `; the time before was ${earlier.season} (${earlier.name}, ${fmt(earlier.value)})` : ''}.`,
    table: { head: ['Season', 'Player', 'Team', label[0].toUpperCase() + label.slice(1)], rows: hits.slice(0, 8).map((r) => [String(r.season), r.name, r.team + (r.lg !== 'N' ? ` (${LEAGUE[r.lg]})` : ''), fmt(r.value)]) },
    notes: [noteOf(d)], plays: [],
  };
}
