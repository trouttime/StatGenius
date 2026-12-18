// Career and past-season totals for any player back to 1999: from the 1999-2009 season lines (data/history/seasons.json) plus the
// game logs from 2010 on, regular season only so the two line up. Used when the play-by-play can't answer: a retired player,
// a season before 2010, or a career question for someone who started before 2010.
const STATS = [
  [/\b(pass(ing)? (yards|yardage)|yards passing|yards thrown|thrown for)\b/, 'pyds', 'passing yards'],
  [/\b(pass(ing)? (touchdowns?|tds?)|touchdown passes|td passes|tds? thrown)\b/, 'ptd', 'passing touchdowns'],
  [/\b(interceptions? thrown|thrown interceptions|picks thrown)\b/, 'int', 'interceptions thrown'],
  [/\b(completions?|completed)\b/, 'cmp', 'completions'],
  [/\b(pass attempts?|attempts?|throws)\b/, 'att', 'pass attempts'],
  [/\b(rush(ing)? (yards|yardage)|yards rushing)\b/, 'ryds', 'rushing yards'],
  [/\b(rush(ing)? (touchdowns?|tds?))\b/, 'rtd', 'rushing touchdowns'],
  [/\b(carr(y|ies)|rushes|rushing attempts?)\b/, 'car', 'carries'],
  [/\b(receiving (yards|yardage)|yards receiving)\b/, 'recyds', 'receiving yards'],
  [/\b(receiving (touchdowns?|tds?)|touchdown (catches|receptions))\b/, 'rectd', 'receiving touchdowns'],
  [/\b(receptions?|catches|caught)\b/, 'rec', 'receptions'],
  [/\b(targets?|targeted)\b/, 'tgt', 'targets'],
  [/\b(sacks?)\b/, 'sk', 'sacks'],
  [/\b(forced fumbles?)\b/, 'ff', 'forced fumbles'],
  [/\b(interceptions?|picks)\b/, 'dint', 'interceptions'],
  [/\b(tackles?)\b/, 'tkl', 'tackles'],
  [/\b(field goals? made|fgs? made|field goals)\b/, 'fgm', 'field goals made'],
  [/\b(fumbles?)\b/, 'fum', 'fumbles'],
];
// What "yards" or "touchdowns" with nothing else said means for each position, and the summary shown for "stats".
const BY_POS = { QB: ['pyds', 'ptd'], RB: ['ryds', 'rtd'], FB: ['ryds', 'rtd'], WR: ['recyds', 'rectd'], TE: ['recyds', 'rectd'] };
const SUMMARY = {
  QB: ['att', 'cmp', 'pyds', 'ptd', 'int', 'ryds'], RB: ['car', 'ryds', 'rtd', 'rec', 'recyds', 'rectd'], WR: ['tgt', 'rec', 'recyds', 'rectd', 'car', 'ryds'],
  DEF: ['tkl', 'sk', 'dint', 'ff', 'pd'], K: ['fgm', 'fga', 'xpm'],
};
const NAME = { att: 'attempts', cmp: 'completions', pyds: 'pass yards', ptd: 'pass TD', int: 'INT', ryds: 'rush yards', rtd: 'rush TD', car: 'carries', rec: 'catches', recyds: 'rec yards', rectd: 'rec TD', tgt: 'targets', tkl: 'tackles', sk: 'sacks', dint: 'INT', ff: 'FF', pd: 'PD', fgm: 'FG', fga: 'FGA', xpm: 'XP' };
const ONE = (s, k) => (k === 'tkl' ? (s.solo || 0) + (s.ast || 0) + (s.twa || 0) : s[k] || 0);
const fmt = (n) => (Number.isInteger(n) ? n.toLocaleString('en-US') : (Math.round(n * 2) / 2).toLocaleString('en-US'));
const group = (pos) => (['QB'].includes(pos) ? 'QB' : ['RB', 'FB', 'HB'].includes(pos) ? 'RB' : ['WR', 'TE'].includes(pos) ? 'WR' : pos === 'K' || pos === 'P' ? 'K' : 'DEF');

function statOf(said, pos) {
  const hit = STATS.find(([re]) => re.test(said));
  if (hit) return { key: hit[1], label: hit[2] };
  const base = BY_POS[pos];
  if (base && /\b(touchdowns?|tds?)\b/.test(said)) return { key: base[1], label: { ptd: 'passing touchdowns', rtd: 'rushing touchdowns', rectd: 'receiving touchdowns' }[base[1]] };
  if (base && /\b(yards|yardage)\b/.test(said)) return { key: base[0], label: { pyds: 'passing yards', ryds: 'rushing yards', recyds: 'receiving yards' }[base[0]] };
  return null;
}

// Every regular-season line for a player, oldest first: [{ season, team, s }].
async function lines(store, meta, player) {
  const out = [];
  const hist = await store.file('history/seasons').catch(() => null);
  for (const [id, , , team, season, s] of hist?.rows || []) if (id === player.id) out.push({ season, team, s });
  const log = await store.file(`log/${player.id}`).catch(() => null);
  const by = new Map();
  for (const [gid, team, s] of log || []) {
    if (meta.games.get(gid)?.type && meta.games.get(gid).type !== 'REG') continue;
    const season = Number(gid.slice(0, 4));
    const k = `${season}|${team}`;
    const row = by.get(k) || by.set(k, { season, team, s: { games: 0 } }).get(k);
    row.s.games += 1;
    for (const [key, v] of Object.entries(s)) if (typeof v === 'number') row.s[key] = (row.s[key] || 0) + v;
  }
  out.push(...by.values());
  return out.sort((a, b) => a.season - b.season);
}

const LIST_OF = { pyds: 'passing_yards', ptd: 'passing_touchdowns', cmp: 'passing_completions', ryds: 'rushing_yards', rtd: 'rushing_touchdowns', rectd: 'receiving_touchdowns', rec: 'receptions', recyds: 'receiving_yards', sk: 'sacks', dint: 'interceptions' };
const key = (n) => String(n).toLowerCase().replace(/[^a-z]/g, '');

// What the all-time career lists say about one player: { list name: value }.
async function leaderTotals(store, name) {
  const file = await store.file('history/leaders').catch(() => null);
  const out = {};
  for (const [list, raw] of Object.entries(file?.lists || {})) {
    for (const row of raw.split(';')) {
      const [, who, value] = row.split('|');
      if (key(who) === key(name)) out[list] = Number(value);
    }
  }
  return out;
}

// Players from before 1999 have no season lines here, only the places they sit on the all-time lists.
function leaderOnlyAnswer(q, player, board) {
  const said = q.said || '';
  const asked = statOf(said, player.pos);
  const label = (k) => k.replace(/_/g, ' ');
  const note = ['From the all-time career leader lists. I don’t have season-by-season lines before 1999.'];
  const own = asked && board[LIST_OF[asked.key]];
  const yr = q.scope?.kind === 'season' && /\b(19|20)\d\d\b/.test(said) ? q.scope.season : null;
  if (own && yr) return { headline: `I don’t have ${player.name}’s ${yr} season (season lines start in 1999). His career total was ${fmt(own)} ${asked.label}, per the all-time list.`, notes: note, plays: [] };
  if (own) return { headline: `${player.name} has ${fmt(own)} ${asked.label} in his career, per the all-time list.`, notes: note, plays: [] };
  if (asked) return { headline: `${player.name} isn’t on my all-time ${asked.label} list, and I don’t have his season lines from before 1999.`, notes: note, plays: [], empty: true };
  const rows = Object.entries(board).map(([k, v]) => [label(k), fmt(v)]);
  return { headline: `${player.name} is on ${rows.length} of my all-time career lists.`, table: { head: ['List', 'Career total'], rows }, notes: note, plays: [] };
}

const sumK = (rows, k) => rows.reduce((t, r) => t + ONE(r.s, k), 0);
const word0 = (sc, pick) => (sc.kind === 'season' ? `in ${sc.season}` : `in his career (${pick[0].season}-${pick.at(-1).season})`);
const ratio = (label, n, d, nl, dl, digits = 1, pct = false) => (d ? { label, text: pct ? `${(100 * n / d).toFixed(digits)}%` : (n / d).toFixed(digits === 1 ? 1 : digits), work: `${fmt(n)} ${nl} ÷ ${fmt(d)} ${dl}` } : null);
const RATES = {
  avg: (rows, g) => (g === 'QB' ? ratio('yards per attempt', sumK(rows, 'pyds'), sumK(rows, 'att'), 'yards', 'attempts') : g === 'WR' ? ratio('yards per catch', sumK(rows, 'recyds'), sumK(rows, 'rec'), 'yards', 'catches') : ratio('yards per carry', sumK(rows, 'ryds'), sumK(rows, 'car'), 'yards', 'carries')),
  ypa: (rows) => ratio('yards per attempt', sumK(rows, 'pyds'), sumK(rows, 'att'), 'yards', 'attempts'),
  compPct: (rows) => ratio('completion percentage', sumK(rows, 'cmp'), sumK(rows, 'att'), 'completions', 'attempts', 1, true),
  catchRate: (rows) => ratio('catch rate', sumK(rows, 'rec'), sumK(rows, 'tgt'), 'catches', 'targets', 1, true),
  rating: (rows) => {
    const [a, c, y, t, i] = ['att', 'cmp', 'pyds', 'ptd', 'int'].map((k) => sumK(rows, k));
    if (!a) return null;
    const cl = (x) => Math.max(0, Math.min(2.375, x));
    return { label: 'passer rating', text: (((cl((c / a - 0.3) * 5) + cl((y / a - 3) * 0.25) + cl((t / a) * 20) + cl(2.375 - (i / a) * 25)) / 6) * 100).toFixed(1), work: `${fmt(c)} of ${fmt(a)}, ${fmt(y)} yards, ${t} TD, ${i} INT` };
  },
};

// Returns an answer, or null when this isn't something the old lines can answer (the normal engine then takes it).
export async function histAnswer(q, { store, meta, player, firstSeason }) {
  if (!player || (q.filters && Object.keys(q.filters).length) || q.compare || ['bio', 'team', 'smart', 'custom', 'leader'].includes(q.intent)) return null;
  let sc = q.scope || { kind: 'season' };
  // "Peyton Manning stats" for someone who has retired means his career, not a season he didn't play.
  if (sc.kind === 'season' && !/\b(19|20)\d\d\b|\b(this|last) (season|year)\b/.test(q.said || '') && sc.season >= firstSeason && (player.hist || (player.last && player.last < sc.season))) sc = { kind: 'career' };
  const older = sc.kind === 'season' && sc.season < firstSeason;
  const career = ['career', 'seasons'].includes(sc.kind) && (player.hist || player.exp > 0 || true);
  if (!(player.hist || older || (career && sc.kind === 'career'))) return null;
  if (player.hist && sc.kind === 'game') return null;
  const said = q.said || '';
  const board = await leaderTotals(store, player.name);
  if (player.leaderOnly) return leaderOnlyAnswer(q, player, board);
  const rows = await lines(store, meta, player);
  if (!rows.length) return { headline: `I have no 1999-or-later stats for ${player.name}.`, notes: ['Before 1999 only league leaders and career leaders are in my data.'], plays: [], empty: true };
  const group1 = group(player.pos);
  const rate = RATES[q.metric];
  if (q.metric && !rate && !['yards', 'tds', 'rec', 'sacks', 'ints', 'tackles', 'targets', 'count', null].includes(q.metric)) return null;
  const asked = rate ? null : statOf(said, player.pos);
  const pick = sc.kind === 'season' ? rows.filter((r) => r.season === sc.season) : sc.kind === 'seasons' ? rows.filter((r) => r.season >= sc.from) : rows;
  if (!pick.length && sc.kind === 'season' && rows[0].season > sc.season) return { headline: `${player.name} wasn’t in the NFL in ${sc.season}; his first season in my data is ${rows[0].season}.`, notes: [], plays: [], empty: true };
  if (!pick.length && sc.kind === 'season' && rows.at(-1).season < sc.season) return { headline: `${player.name} didn’t play in ${sc.season}; his last season was ${rows.at(-1).season}.`, notes: [], plays: [], empty: true };
  if (!pick.length) return { headline: `${player.name} has no regular-season line ${sc.kind === 'season' ? `for ${sc.season}` : 'in that stretch'} in my data (I have 1999 onward).`, notes: [], plays: [], empty: true };
  const span = sc.kind === 'season' ? `in ${sc.season}` : `${pick[0].season}-${pick.at(-1).season}`;
  if (rate) {
    const r = rate(pick, group1);
    if (!r) return null;
    return { headline: `${player.name}’s ${r.label} ${word0(sc, pick)} is ${r.text}.`, line: r.work, plays: [], notes: ['Regular season only, 1999 onward.'] };
  }
  const keys = asked ? [asked.key] : SUMMARY[group1];
  const total = (k) => pick.reduce((t, r) => t + ONE(r.s, k), 0);
  const games = pick.reduce((t, r) => t + (r.s.games || 0), 0);
  const word = sc.kind === 'season' ? span : `in his career (${span}, regular season)`;
  const listed = asked && sc.kind === 'career' && board[LIST_OF[asked.key]];
  const headline = listed
    ? `${player.name} has ${fmt(listed)} ${asked.label} in his career, per the all-time list; ${fmt(total(asked.key))} of them since 1999.`
    : asked
    ? `${player.name} has ${fmt(total(asked.key))} ${asked.label} ${word}.`
    : `${player.name} ${word}: ${keys.map((k) => `${fmt(total(k))} ${NAME[k]}`).join(', ')} in ${fmt(games)} games.`;
  const cols = asked ? [asked.key, 'games'] : keys;
  const table = pick.length > 1 ? {
    head: ['Season', 'Team', ...cols.map((k) => (k === 'games' ? 'Games' : NAME[k] || k))],
    rows: pick.map((r) => [String(r.season), r.team, ...cols.map((k) => fmt(ONE(r.s, k)))]),
  } : null;
  return {
    headline, table, plays: [],
    notes: [`Regular season only. Seasons 1999-2009 come from nflverse season totals, 2010 on from game logs. Before 1999 I only have league leaders and career leaders, so a player who started earlier is missing those years.`],
  };
}
