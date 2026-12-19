// Game logs (one player) and season totals (team totals, leaders and ranks).
import { teamGames, side, tally, played } from './games.js';
import { teamName, theTeam, plural, scopePhrase, filtersPhrase } from '../describe.js';
import { fmt, passerRating } from '../../engine/metrics.js';

const n = (s, k) => s[k] || 0;
const sum = (rows, k) => rows.reduce((a, r) => a + n(r, k), 0);
const max = (rows, k) => rows.reduce((a, r) => Math.max(a, n(r, k)), 0);
const each = (v, g) => (g ? fmt(v / g) : '—');
export const points = (s) => 6 * (n(s, 'rtd') + n(s, 'rectd') + n(s, 'sttd') + n(s, 'deftd')) + 3 * n(s, 'fgm') + n(s, 'xpm') + 2 * (n(s, 'two') + n(s, 'two_rec'));

// stat → { columns: [label, fn(rows)], sentence(rows) }
const LOGS = {
  turnovers: { cols: [['INT', (r) => sum(r, 'int')], ['Fum lost', (r) => sum(r, 'fuml')], ['Total', (r) => sum(r, 'int') + sum(r, 'fuml')]], say: (r) => `has ${plural(sum(r, 'int') + sum(r, 'fuml'), 'turnover')} (${sum(r, 'int')} interceptions, ${plural(sum(r, 'fuml'), 'fumble')} lost)` },
  fumbles: { cols: [['Fumbles', (r) => sum(r, 'fum')], ['Lost', (r) => sum(r, 'fuml')]], say: (r) => `has ${plural(sum(r, 'fum'), 'fumble')} (${sum(r, 'fuml')} lost)` },
  penalties: { cols: [['Penalties', (r) => sum(r, 'pen')], ['Yards', (r) => sum(r, 'penyds')]], say: (r) => `has ${plural(sum(r, 'pen'), 'penalty', 'penalties')}${sum(r, 'penyds') ? ` for ${sum(r, 'penyds')} yards` : ''}` },
  fg: { cols: [['FG', (r) => `${sum(r, 'fgm')}/${sum(r, 'fga')}`], ['Long', (r) => max(r, 'fglong') || '—'], ['XP', (r) => `${sum(r, 'xpm')}/${sum(r, 'xpa')}`]], say: (r) => `is ${sum(r, 'fgm')} of ${sum(r, 'fga')} on field goals, long of ${max(r, 'fglong') || '—'}` },
  xp: { cols: [['XP', (r) => `${sum(r, 'xpm')}/${sum(r, 'xpa')}`]], say: (r) => `is ${sum(r, 'xpm')} of ${sum(r, 'xpa')} on extra points` },
  punts: { cols: [['Punts', (r) => sum(r, 'punts')], ['Avg', (r) => each(sum(r, 'puntyds'), sum(r, 'punts'))], ['In 20', (r) => (r.some((x) => x.puntin20 != null) ? sum(r, 'puntin20') : '—')], ['Long', (r) => max(r, 'puntlong') || '—']], say: (r) => `has ${plural(sum(r, 'punts'), 'punt')}${sum(r, 'puntyds') ? `, averaging ${each(sum(r, 'puntyds'), sum(r, 'punts'))} yards` : ''}` },
  puntReturns: { cols: [['PR', (r) => sum(r, 'pr')], ['Yards', (r) => sum(r, 'pryds')]], say: (r) => `has ${plural(sum(r, 'pr'), 'punt return')} for ${sum(r, 'pryds')} yards` },
  kickReturns: { cols: [['KR', (r) => sum(r, 'kr')], ['Yards', (r) => sum(r, 'kryds')]], say: (r) => `has ${plural(sum(r, 'kr'), 'kickoff return')} for ${sum(r, 'kryds')} yards` },
  snaps: { cols: [['Off', (r) => sum(r, 'osn')], ['Def', (r) => sum(r, 'dsn')], ['ST', (r) => sum(r, 'ssn')]],
    say: (r) => { const k = sum(r, 'dsn') > sum(r, 'osn') ? 'dsn' : 'osn'; return `has played ${sum(r, k)} ${k === 'dsn' ? 'defensive' : 'offensive'} snaps (${each(sum(r, `${k}p`), r.length)}% on average)`; } },
  forced: { cols: [['Forced', (r) => sum(r, 'ff')]], say: (r) => `has forced ${plural(sum(r, 'ff'), 'fumble')}` },
  points: { cols: [['Points', (r) => r.reduce((a, s) => a + points(s), 0)]], say: (r) => `has scored ${r.reduce((a, s) => a + points(s), 0)} points` },
};
const pct1 = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');
const dropbacks = (r) => sum(r, 'att') + sum(r, 'sacked');
Object.assign(LOGS, {
  contact: { adv: true, cols: [['Before', (r) => sum(r, 'ybc')], ['After', (r) => sum(r, 'yac')], ['After/car', (r) => each(sum(r, 'yac'), sum(r, 'car'))], ['Broken tkl', (r) => sum(r, 'btk')]],
    say: (r) => `has ${sum(r, 'yac')} rushing yards after contact (${each(sum(r, 'yac'), sum(r, 'car'))} per carry) and ${sum(r, 'ybc')} before contact` },
  broken: { adv: true, cols: [['Rushing', (r) => sum(r, 'btk')], ['Receiving', (r) => sum(r, 'rbtk')]], say: (r) => `has broken ${sum(r, 'btk') + sum(r, 'rbtk')} tackles (${sum(r, 'btk')} rushing, ${sum(r, 'rbtk')} receiving)` },
  drops: { adv: true, cols: [['Drops', (r) => sum(r, 'drop')], ['By receivers', (r) => sum(r, 'pdrop')]],
    say: (r) => (sum(r, 'drop') || !sum(r, 'pdrop') ? `has dropped ${plural(sum(r, 'drop'), 'pass', 'passes')}` : `has had ${plural(sum(r, 'pdrop'), 'pass', 'passes')} dropped by receivers`) },
  pressured: { adv: true, cols: [['Pressured', (r) => sum(r, 'prs')], ['Rate', (r) => pct1(sum(r, 'prs'), dropbacks(r))], ['Hurried', (r) => sum(r, 'hur')], ['Hit', (r) => sum(r, 'hit')], ['Blitzed', (r) => sum(r, 'blz')]],
    say: (r) => `was pressured on ${sum(r, 'prs')} of ${dropbacks(r)} dropbacks (${pct1(sum(r, 'prs'), dropbacks(r))}), hurried ${sum(r, 'hur')} times and hit ${sum(r, 'hit')} times` },
  missed: { adv: true, cols: [['Missed', (r) => sum(r, 'mtk')], ['Tackles', (r) => sum(r, 'solo') + sum(r, 'twa') + sum(r, 'ast')]], say: (r) => `has missed ${plural(sum(r, 'mtk'), 'tackle')}` },
  coverage: { adv: true, cols: [['Targets', (r) => sum(r, 'dtgt')], ['Catches', (r) => sum(r, 'dcmp')], ['Yards', (r) => sum(r, 'dyds')], ['TD', (r) => sum(r, 'dtd')], ['Comp %', (r) => pct1(sum(r, 'dcmp'), sum(r, 'dtgt'))]],
    say: (r) => `has allowed ${sum(r, 'dcmp')} catches on ${plural(sum(r, 'dtgt'), 'target')} for ${sum(r, 'dyds')} yards and ${plural(sum(r, 'dtd'), 'touchdown')}` },
  dpressure: { adv: true, cols: [['Pressures', (r) => sum(r, 'dprs')], ['Hurries', (r) => sum(r, 'dhur')], ['Sacks', (r) => sum(r, 'sk')], ['QB hits', (r) => sum(r, 'qbh')]], say: (r) => `has ${plural(sum(r, 'dprs'), 'pressure')} (${sum(r, 'sk')} sacks, ${sum(r, 'qbh')} QB hits)` },
});
const tackles = (r) => sum(r, 'solo') + sum(r, 'twa') + sum(r, 'ast');
const DEF_COLS = [['TKL', tackles], ['Solo', (r) => sum(r, 'solo') + sum(r, 'twa')], ['SK', (r) => sum(r, 'sk')], ['TFL', (r) => sum(r, 'tfl')],
  ['QBH', (r) => sum(r, 'qbh')], ['INT', (r) => sum(r, 'dint')], ['PD', (r) => sum(r, 'pd')]];
const defense = (say) => ({ cols: DEF_COLS, say });
Object.assign(LOGS, {
  tackles: defense((r) => `has ${plural(tackles(r), 'tackle')} (${sum(r, 'solo') + sum(r, 'twa')} solo)`),
  sacks: defense((r) => `has ${plural(sum(r, 'sk'), 'sack')}`),
  tfl: defense((r) => `has ${plural(sum(r, 'tfl'), 'tackle')} for loss`),
  qbh: defense((r) => `has ${plural(sum(r, 'qbh'), 'QB hit')}`),
  dint: defense((r) => `has ${plural(sum(r, 'dint'), 'interception')}`),
  pd: defense((r) => `has defended ${plural(sum(r, 'pd'), 'pass', 'passes')}`),
  defense: defense((r) => `has ${plural(tackles(r), 'tackle')} and ${plural(sum(r, 'sk'), 'sack')}`),
});

const short = ['game', 'season', 'seasons', 'lastN', 'career'];

// Narrow one player's game log to the question's time span and game conditions.
export function pick(log, games, q, ctx) {
  const byTeam = new Map();
  const rows = [];
  for (const [gameId, team, stats] of log) {
    if (!byTeam.has(team)) byTeam.set(team, new Set(teamGames(games, team, { filters: q.filters, scope: { kind: 'career' } }, ctx).map((x) => x.g.id)));
    const g = games.get(gameId);
    if (g && byTeam.get(team).has(gameId)) rows.push({ g, team, stats });
  }
  rows.sort((a, b) => String(a.g.date).localeCompare(String(b.g.date)));
  const s = q.scope;
  if (!short.includes(s.kind) || s.kind === 'career') return rows;
  if (s.kind === 'season') return rows.filter((r) => r.g.season === s.season);
  if (s.kind === 'seasons') return rows.filter((r) => r.g.season >= s.from);
  // "Last week" is the team's last game, even if this player sat it out.
  const team = log.length ? log[log.length - 1][1] : null;
  const window = team ? teamGames(games, team, { filters: q.filters, scope: s.kind === 'game' ? { kind: 'game' } : s }, ctx) : [];
  const ids = new Set(window.map((x) => x.g.id));
  const out = rows.filter((r) => ids.has(r.g.id));
  out.window = window;
  return out;
}

// Defender events are also stored by quarter (sk_q2 ...), so quarter and half questions can be answered for them.
const BY_QUARTER = { tackles: ['solo', 'twa', 'ast'], sacks: ['sk'], tfl: ['tfl'], qbh: ['qbh'], dint: ['dint'], pd: ['pd'], forced: ['ff'],
  defense: ['solo', 'twa', 'ast', 'sk', 'tfl', 'qbh', 'dint', 'pd'] };
const GAME_LEVEL = ['opponent', 'home', 'week', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'month', 'primetime', 'division', 'playoffs', 'round', 'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'result', 'team'];
const QUARTER_KEYS = ['sk', 'tfl', 'qbh', 'dint', 'pd', 'ff', 'solo', 'twa', 'ast'];

function inQuarters(stats, quarters) {
  const out = { ...stats };
  for (const k of QUARTER_KEYS) {
    out[k] = quarters.reduce((t, x) => t + (stats[`${k}_q${x}`] || 0), 0);
  }
  return out;
}

export function playerLogAnswer(q, player, log, games, ctx) {
  const stat = LOGS[q.stat] || LOGS.defense;
  const f = q.filters || {};
  const quarters = f.quarter ? [f.quarter] : f.half === 1 ? [1, 2] : f.half === 2 ? [3, 4] : null;
  const unsupported = Object.keys(f).filter((k) => !GAME_LEVEL.includes(k) && !(quarters && (k === 'quarter' || k === 'half') && BY_QUARTER[q.stat]));
  if (unsupported.length) {
    const what = quarters && !BY_QUARTER[q.stat] ? 'by quarter or half' : 'by that situation';
    return { headline: `I can’t split ${player.name}’s ${stat === LOGS.defense || BY_QUARTER[q.stat] ? 'defensive stats' : 'game-log stats'} ${what} yet.`, notes: ['Game-level splits (home, road, opponent, week, weather) and defender quarter/half splits work.'], plays: [], empty: true };
  }
  let rows = pick(log || [], games, { ...q, filters: Object.fromEntries(Object.entries(f).filter(([k]) => GAME_LEVEL.includes(k))) }, ctx);
  if (quarters) rows = rows.map((r) => ({ ...r, stats: inQuarters(r.stats, quarters) }));
  if (q.stat === 'snaps' && ctx.season < 2012) return { headline: 'Snap counts start in 2012.', notes: [], plays: [] };
  if (!rows.length && rows.window?.length) {
    const g = rows.window[rows.window.length - 1].g;
    const label = rows.window.length === 1 ? `the last game (Week ${g.week})` : `the last ${rows.window.length} games`;
    const askedYesNo = /^\s*(did|does|do|has|have|had|was|were)\b/.test(q.said || '');
    return { headline: `${askedYesNo ? 'No. ' : ''}${player.name} has no recorded stats in ${label}.`, notes: ['He may not have played, or nothing was credited to him.'], plays: [], noStats: true };
  }
  if (!rows.length) return { headline: `I have no games for ${player.name} ${filtersPhrase(q.filters)} ${scopePhrase(q.scope, ctx)}.`.replace(/\s+/g, ' '), notes: [], plays: [], empty: true };
  const stats = rows.map((r) => r.stats);
  if (stat.adv && stat.cols.every(([, f]) => !Number.parseFloat(String(f(stats)).replace(/[^\d.-]/g, '')))) {
    return { headline: `I have no ${q.stat === 'contact' ? 'contact' : 'advanced'} numbers for ${player.name} ${scopePhrase(q.scope, ctx)}.`.replace(/\s+/g, ' '), notes: ['These come from Pro Football Reference and start in 2018. Some positions aren’t covered.'], plays: [], empty: true };
  }
  const weekNote = q.scope.kind === 'lastN' && rows.length === 1 ? ` (Week ${rows[0].g.week})` : '';
  const when = [filtersPhrase(q.filters), q.scope.kind === 'game' ? `in Week ${rows[0].g.week} of ${rows[0].g.season}` : scopePhrase(q.scope, ctx) + weekNote].filter(Boolean).join(' ');
  // "Did he have a sack last week?" wants a yes or no first.
  const askedYesNo = /^\s*(did|does|do|has|have|had|was|were)\b/.test(q.said || '');
  const main = { sacks: 'sk', tfl: 'tfl', qbh: 'qbh', dint: 'dint', pd: 'pd', forced: 'ff', fumbles: 'fum', penalties: 'pen' }[q.stat];
  const lead = askedYesNo && main ? (sum(stats, main) > 0 ? 'Yes. ' : 'No. ') : '';
  const table = { head: ['', ...stat.cols.map(([h]) => h)], rows: [] };
  const seasons = [...new Set(rows.map((r) => r.g.season))];
  if (rows.length > 1 && seasons.length > 1) {
    for (const y of seasons.reverse()) table.rows.push([String(y), ...stat.cols.map(([, f]) => f(rows.filter((r) => r.g.season === y).map((r) => r.stats)))]);
  } else {
    for (const r of [...rows].reverse().slice(0, 8)) table.rows.push([`Wk ${r.g.week}`, ...stat.cols.map(([, f]) => f([r.stats]))]);
  }
  return {
    headline: `${lead}${player.name} ${stat.say(stats)} ${when}.`, line: plural(rows.length, 'game'), table,
    notes: [stat.adv ? 'From Pro Football Reference advanced stats (2018 on).' : 'From nflverse weekly totals.'], plays: [],
  };
}

// ---- Season totals: team values, leaders and ranks ----

const own = (col) => (rows) => sum(rows.map((r) => r.own), col);
const opp = (col) => (rows) => sum(rows.map((r) => r.opp), col);
const perGame = (f) => (rows) => f(rows) / rows.length;
// Official team yardage is net of sacks; player passing yards are not.
const netPass = (who) => (rows) => sum(rows.map((r) => r[who]), 'npyds');
const allYards = (who) => (rows) => sum(rows.map((r) => r[who]), 'tyds');
// name → [label, value(teamRows), lowerIsBetter]
const TEAM_STATS = {
  points: ['points per game', perGame((r) => r.reduce((a, x) => a + x.pf, 0))],
  pointsAllowed: ['points allowed per game', perGame((r) => r.reduce((a, x) => a + x.pa, 0)), true],
  rushYards: ['rushing yards per game', perGame(own('ryds'))],
  passYards: ['net passing yards per game', perGame(netPass('own'))],
  yards: ['total yards per game', perGame(allYards('own'))],
  rushDefense: ['rushing yards allowed per game', perGame(opp('ryds')), true],
  passDefense: ['net passing yards allowed per game', perGame(netPass('opp')), true],
  yardsAllowed: ['total yards allowed per game', perGame(allYards('opp')), true],
  tds: ['offensive touchdowns', (r) => own('ptd')(r) + own('rtd')(r)],
  ypc: ['yards per carry', (r) => own('ryds')(r) / own('car')(r)],
  sacks: ['sacks', own('sk')], dint: ['interceptions', own('dint')], tackles: ['tackles', (r) => own('solo')(r) + own('twa')(r) + own('ast')(r)],
  tfl: ['tackles for loss', own('tfl')], qbh: ['QB hits', own('qbh')], pd: ['passes defended', own('pd')], forced: ['forced fumbles', own('ff')],
  takeaways: ['takeaways', (r) => own('dint')(r) + opp('fuml')(r)],
  turnovers: ['turnovers', (r) => own('int')(r) + own('fuml')(r), true],
  fumbles: ['fumbles lost', own('fuml'), true], penalties: ['penalties', own('pen'), true],
  fg: ['field goals made', own('fgm')], punts: ['punts', own('punts'), true], rec: ['catches', own('rec')],
  puntReturns: ['punt return yards', own('pryds')], kickReturns: ['kickoff return yards', own('kryds')],
};

export function teamTable(season, games) {
  const byGame = new Map(season.teams.map(([g, team, , , stats]) => [`${g}|${team}`, stats]));
  const out = new Map();
  for (const [gameId, team, other, type, stats] of season.teams) {
    const g = games.get(gameId);
    if (!g || type !== 'REG' || !played(g)) continue;
    const s = side(g, team);
    (out.get(team) || out.set(team, []).get(team)).push({ g, own: stats, opp: byGame.get(`${gameId}|${other}`) || {}, pf: s.us, pa: s.them });
  }
  return out;
}

const show = (v) => (Number.isInteger(v) ? String(v) : fmt(v));
const ordinal = (k) => `${k}${['th', 'st', 'nd', 'rd'][k % 10 > 3 || (k % 100 > 10 && k % 100 < 14) ? 0 : k % 10]}`;

// pool: null for the NFL, or the set of school codes that college totals are ranked among.
export function teamStatAnswer(q, team, season, games, year, pool = null) {
  const def = TEAM_STATS[q.stat];
  if (!def) return { headline: 'I don’t have a team total for that.', notes: [], plays: [], empty: true };
  let [label, value, low] = def;
  // “sacks per game”: a season total divided by the games played, ranked on that.
  if (q.perGame && !/ per |rate|margin|%|average/.test(label)) { const total = value; value = (rows) => total(rows) / rows.length; label = `${label} per game`; }
  const all = [...teamTable(season, games)].map(([code, rows]) => ({ code, v: value(rows), games: rows.length })).filter((x) => Number.isFinite(x.v) && (!pool || pool.has(x.code)));
  all.sort((a, b) => (low ? a.v - b.v : b.v - a.v));
  const mine = all.find((x) => x.code === team);
  if (!mine) return { headline: `I have no ${year} totals for ${theTeam(team, false)}.`, notes: [], plays: [], empty: true };
  const place = all.filter((x) => (low ? x.v < mine.v : x.v > mine.v)).length + 1;
  const tied = all.filter((x) => x.v === mine.v).length > 1;
  const fewest = /\b(fewest|least)\b/.test(q.said);
  if (fewest !== !!low && q.league && q.leader) all.sort((a, b) => (fewest ? a.v - b.v : b.v - a.v));
  const best = `${teamName(all[0].code)} have the ${fewest ? 'fewest' : low ? 'fewest' : 'most'} ${label.replace(' per game', '')}`;
  const ranked = q.league && q.leader ? `The ${best}${label.includes('per game') ? ' per game' : ''} in ${year}: ${show(all[0].v)}.` : null;
  const top = all.slice(0, 5);
  if (!top.includes(mine)) top.push(mine);
  return {
    headline: ranked || `${theTeam(team)} have ${show(mine.v)} ${label} in ${year}, ${tied ? 'tied for ' : ''}${ordinal(place)} of ${all.length}.`,
    table: { head: ['Team', label.split(' ')[0]], rows: top.map((x) => [`${all.indexOf(x) + 1}. ${teamName(x.code)}`, show(x.v)]) },
    notes: [`Regular season. ${low ? 'Fewer ranks higher.' : 'More ranks higher.'}`, pool ? `Ranked among the ${pool.size} teams in ${pool.label}.` : null].filter(Boolean), plays: [],
  };
}

const qualifies = { rating: (s, weeks) => n(s, 'att') >= 14 * weeks, ypc: (s, weeks) => n(s, 'car') >= 6.25 * weeks };
const PLAYER_STATS = {
  rushYards: ['rushing yards', (s) => n(s, 'ryds')], passYards: ['passing yards', (s) => n(s, 'pyds')], recYards: ['receiving yards', (s) => n(s, 'recyds')],
  yards: ['rushing and receiving yards', (s) => n(s, 'ryds') + n(s, 'recyds')], rec: ['catches', (s) => n(s, 'rec')], targets: ['targets', (s) => n(s, 'tgt')],
  tds: ['touchdowns (rushing and receiving)', (s) => n(s, 'rtd') + n(s, 'rectd')], points: ['points', points],
  ypc: ['yards per carry', (s) => (n(s, 'car') ? n(s, 'ryds') / n(s, 'car') : 0)],
  rating: ['passer rating', (s) => passerRating({ att: n(s, 'att'), cmp: n(s, 'cmp'), yds: n(s, 'pyds'), td: n(s, 'ptd'), int: n(s, 'int') })],
  tackles: ['tackles', (s) => n(s, 'solo') + n(s, 'twa') + n(s, 'ast')], sacks: ['sacks', (s) => n(s, 'sk')], dint: ['interceptions', (s) => n(s, 'dint')],
  tfl: ['tackles for loss', (s) => n(s, 'tfl')], qbh: ['QB hits', (s) => n(s, 'qbh')], pd: ['passes defended', (s) => n(s, 'pd')], forced: ['forced fumbles', (s) => n(s, 'ff')],
  penalties: ['penalties', (s) => n(s, 'pen')], fumbles: ['fumbles', (s) => n(s, 'fum')], fg: ['field goals made', (s) => n(s, 'fgm')],
  punts: ['punts', (s) => n(s, 'punts')], puntReturns: ['punt return yards', (s) => n(s, 'pryds')], kickReturns: ['kickoff return yards', (s) => n(s, 'kryds')],
  snaps: null,
};
export const playerStatKey = (stat) => (PLAYER_STATS[stat] ? stat : null);

// "Lions penalties last 3 games": the team's own numbers for those games.
export function teamRecentAnswer(q, team, season, games) {
  const log = season.teams.filter((r) => r[1] === team && games.get(r[0])).map(([g, t, , , stats]) => [g, t, stats]);
  const answer = playerLogAnswer({ ...q, filters: {} }, { name: theTeam(team) }, log, games, { season: games.get(log[0]?.[0])?.season, firstSeason: 0 });
  answer.headline = answer.headline.replace(' has ', ' have ').replace(' is ', ' are ');
  return answer;
}

// team: a code to stay within one team, or null for the whole league. player: rank this one.
export function leadersAnswer(q, season, year, weeks, { team = null, player = null, pool = null }) {
  const def = PLAYER_STATS[q.stat];
  if (!def) return { headline: 'I don’t have a leaderboard for that.', notes: [], plays: [], empty: true };
  const [label, value] = def;
  const list = season.players
    .filter(([, , , t, s]) => (!team || t === team) && (!pool || pool.has(t)) && (!qualifies[q.stat] || qualifies[q.stat](s, weeks)))
    .map(([id, name, pos, t, s]) => ({ id, name, pos, t, v: value(s) }))
    .filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  if (!list.length) return { headline: `Nobody has ${label} recorded in ${year}.`, notes: [], plays: [], empty: true };
  const mine = player && list.find((x) => x.id === player.id);
  const league = pool ? pool.label : 'the NFL';
  const where = team ? `for ${theTeam(team, false)}` : `in ${league}`;
  let headline = `${list[0].name} leads ${team ? '' : `${league} `}with ${show(list[0].v)} ${label}${team ? ` for ${theTeam(team, false)}` : ''} in ${year}.`;
  // "Who is the punter" asks who he is; the count backs it up.
  const job = team && !player && /\b(punter|kicker)\b|\bwho (punts|kicks) for\b/.test(q.said || '') ? (q.stat === 'punts' ? 'punter' : 'kicker') : null;
  if (job) headline = `${list[0].name} is the ${job} for ${theTeam(team, false)}, with ${show(list[0].v)} ${label} in ${year}.`;
  if (player) {
    headline = mine ? `${player.name} has ${show(mine.v)} ${label} in ${year}, ${ordinal(list.filter((x) => x.v > mine.v).length + 1)} ${where}.`
      : `${player.name} doesn’t have enough to be ranked in ${label} for ${year}.`;
  }
  const top = list.slice(0, 8);
  if (mine && !top.includes(mine)) top.push(mine);
  return {
    headline, table: { head: ['Player', label.split(' ')[0]], rows: top.map((x) => [`${list.indexOf(x) + 1}. ${x.name}${team ? '' : ` (${teamName(x.t)})`}`, show(x.v)]) },
    notes: ['Regular season.', qualifies[q.stat] ? 'Only players with enough attempts to qualify.' : null].filter(Boolean), plays: [],
  };
}

export { tally };
