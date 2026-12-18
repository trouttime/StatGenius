// All-time (1920 to now) career leaders and "where does he rank". The play-by-play only goes back to 2010, so these
// come from a separate list of career leaders (seed/alltime_leaders.json, copied to data/history/leaders.json).
import { plural } from './describe.js';

export const LISTS = [
  ['passing_touchdowns', /\b(pass(ing)? (touchdowns?|tds?)|touchdown passes|td passes|tds? thrown|touchdowns? thrown)\b/, 'passing touchdowns'],
  ['passing_completions', /\b(completions?|completed passes)\b/, 'passing completions'],
  ['passing_yards', /\b(pass(ing)? (yards?|yardage|leaders?)|yards? (passing|thrown)|quarterbacks?|qbs?|passers?)\b/, 'passing yards'],
  ['rushing_touchdowns', /\b(rush(ing)? (touchdowns?|tds?)|touchdowns? (rushing|on the ground))\b/, 'rushing touchdowns'],
  ['rushing_yards', /\b(rush(ing)? (yards?|yardage|leaders?)|yards? rushing|running backs?|rbs?|rushers?)\b/, 'rushing yards'],
  ['receiving_touchdowns', /\b(receiving (touchdowns?|tds?)|touchdown catches|touchdowns? (receiving|caught))\b/, 'receiving touchdowns'],
  ['receptions', /\b(receptions?|catches|most (passes )?caught)\b/, 'receptions'],
  ['receiving_yards', /\b(receiving (yards?|yardage|leaders?)|yards? receiving|wide receivers?|wrs?|receivers?)\b/, 'receiving yards'],
  ['sacks', /\bsacks?\b|\bsackers?\b|\bpass rushers?\b/, 'sacks'],
  ['interceptions', /\b(interceptions?|picks|ball hawks?)\b/, 'interceptions'],
  ['scoring', /\b(career points|points scored|scoring leaders?|most points|kickers?)\b/, 'points'],
];
const ALL = /\b(all[- ]time|ever|in (nfl|football|league) history|of all time|career (leaders?|record|total)|record holders?|history|greatest|best (ever|of all)|in the history)\b/;
const RANKQ = /\b(rank\w*|where (does|do|is|would)|top \d+|leaders?|leading|most|highest|best|who has|who is|whos|who s|greatest|record|ahead of|behind)\b/;
const POSPL = /\b(quarterbacks|qbs|passers|running backs|rbs|rushers|receivers|wrs|wide receivers|tight ends|kickers|sackers|pass rushers)\b/;

export function readAllTime(t, { first, teams }) {
  const hit = LISTS.find(([, re]) => re.test(t));
  if (!hit || teams) return null;
  const wants = ALL.test(t) || (/\bcareer\b/.test(t) && (RANKQ.test(t) || POSPL.test(t)));
  if (!wants || (first && !RANKQ.test(t))) return null;
  // “most interceptions thrown” is a quarterback stat the list doesn’t hold.
  if (hit[0] === 'interceptions' && /\b(thrown|throws?|threw|quarterback|qb)\b/.test(t)) return { stat: 'declineInt' };
  return { stat: hit[0], label: hit[2], n: Number((t.match(/\btop (\d+)\b/) || [])[1]) || null };
}

const parse = (raw) => raw.split(';').map((s) => {
  const [rank, name, value, extra, pos] = s.split('|');
  return { rank: Number(rank), name, value: Number(value), extra: extra ? Number(extra) : null, pos: pos || null };
});

// Career totals since 2010 from the game logs, for players who are not on the list yet.
const LOG_KEY = { passing_yards: 'pyds', passing_touchdowns: 'ptd', passing_completions: 'cmp', rushing_yards: 'ryds', rushing_touchdowns: 'rtd', receiving_yards: 'recyds', receiving_touchdowns: 'rectd', receptions: 'rec', sacks: 'sk', interceptions: 'dint' };

const fmt = (n) => n.toLocaleString('en-US');
const ord = (n) => `${n}${[, 'st', 'nd', 'rd'][(n % 100 >> 3) ^ 1 && n % 10] || 'th'}`;

export async function allTimeAnswer(q, { store, player, meta }) {
  const { stat, label } = q.smart;
  if (stat === 'declineInt') return { headline: 'I only have the all-time list of interceptions made by defenders, not interceptions thrown by quarterbacks.', notes: [], plays: [], empty: true };
  const file = await store.file('history/leaders').catch(() => null);
  if (!file?.lists?.[stat]) return { headline: `The all-time ${label} list isn’t loaded. Play-by-play stats only go back to 2010.`, notes: [], plays: [], empty: true };
  const rows = parse(file.lists[stat]).sort((a, b) => b.value - a.value || a.rank - b.rank);
  const word = stat === 'sacks' ? 'sacks' : label;
  const note = `All-time lists: ${file.source}, as of ${file.asof}. Sacks are official since 1982. Players who are still active keep adding to these.`;
  const best = rows[0];
  const want = player && !/\b(who|leaders?|top \d+)\b/.test(q.smart.said) ? player : null;
  if (want) {
    const key = (s) => s.toLowerCase().replace(/[^a-z]/g, '');
    const i = rows.findIndex((r) => key(r.name) === key(want.name));
    const rank = i < 0 ? null : 1 + rows.filter((r) => r.value > rows[i].value).length;
    if (i < 0) {
      const log = LOG_KEY[stat] ? await store.file(`log/${want.id}`).catch(() => null) : null;
      const total = log ? log.reduce((a, r) => a + (r[2]?.[LOG_KEY[stat]] || 0), 0) : null;
      const old = LOG_KEY[stat] ? await store.file('history/seasons').catch(() => null) : null;
      const before = old ? old.rows.filter((r) => r[0] === want.id).reduce((a, r) => a + (r[5]?.[LOG_KEY[stat]] || 0), 0) : 0;
      const own = total != null ? ` He has ${fmt(total + before)} since ${before ? 1999 : meta.manifest.seasons[0]}.` : '';
      return { headline: `${want.name} isn’t in the top ${rows.length} career leaders in ${word}; the list stops at ${fmt(rows.at(-1).value)}.${own}`, notes: [note], plays: [], empty: true };
    }
    const near = rows.slice(Math.max(0, i - 2), i + 3);
    return {
      headline: `${want.name} is ${ord(rank)} all time in career ${word} with ${fmt(rows[i].value)}.`,
      line: `${best.name} leads with ${fmt(best.value)}`,
      table: { head: ['#', 'Player', word[0].toUpperCase() + word.slice(1)], rows: near.map((r) => [String(1 + rows.filter((x) => x.value > r.value).length), r.name, fmt(r.value)]) },
      notes: [note], plays: [],
    };
  }
  const n = Math.min(q.smart.n || 10, rows.length);
  const tied = rows.filter((r) => r.value === best.value).map((r) => r.name);
  return {
    headline: `${tied.join(' and ')} ${tied.length > 1 ? 'share' : 'holds'} the career record for ${word} with ${fmt(best.value)}.`,
    line: `Top ${plural(n, 'player')}`,
    table: { head: ['#', 'Player', word[0].toUpperCase() + word.slice(1)], rows: rows.slice(0, n).map((r) => [String(1 + rows.filter((x) => x.value > r.value).length), r.name, fmt(r.value)]) },
    notes: [note, rows.length < n ? '' : ''].filter(Boolean), plays: [],
  };
}
