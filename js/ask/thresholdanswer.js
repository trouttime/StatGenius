// Counts the games that reach a mark, the longest and current streaks, and the last or first time, under every condition asked.
// Game conditions (home, opponent, month, primetime, wins...) pick the games; in-game conditions (4th quarter, 3rd down, red zone,
// when trailing) are counted from the plays. Players: their game logs (and plays). Teams: the scores (and plays).
import { teamGames } from './facts/games.js';
import { pick } from './facts/stats.js';
import { applyFilters } from '../engine/query.js';
import { isRushPlay } from '../engine/metrics.js';
import { theTeam, teamName, plural, scopePhrase, filtersPhrase } from './describe.js';
import { historyFor } from './history.js';

const GAME = new Set(['opponent', 'home', 'week', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'month', 'primetime', 'division', 'playoffs', 'round',
  'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'weekday', 'kickoff', 'result', 'team']);
const n0 = (s, k) => s[k] || 0;
const sumY = (l) => l.reduce((a, p) => a + (p.yards || 0), 0);
const rushes = (l, id) => l.filter((p) => isRushPlay(p) && p.playType !== 'kneel' && (!id || p.rusher?.id === id));
const catches = (l, id) => l.filter((p) => p.playType === 'pass' && p.complete && !p.interception && (!id || p.receiver?.id === id));
const throws = (l, id) => l.filter((p) => p.playType === 'pass' && (!id || p.passer?.id === id));
const scored = (p) => p.touchdown && !p.interception && !p.fumbleLost;

// Player stats: log(row stats) and, where it can be counted play by play, play(plays, id). one/none: how a single one is said.
const P = {
  pyds: { label: 'passing yards', log: (s) => n0(s, 'pyds'), play: (l, id) => sumY(catches(throws(l, id))) },
  ryds: { label: 'rushing yards', log: (s) => n0(s, 'ryds'), play: (l, id) => sumY(rushes(l, id)) },
  recyds: { label: 'receiving yards', log: (s) => n0(s, 'recyds'), play: (l, id) => sumY(catches(l, id)) },
  scrim: { label: 'scrimmage yards', log: (s) => n0(s, 'ryds') + n0(s, 'recyds'), play: (l, id) => sumY(rushes(l, id)) + sumY(catches(l, id)) },
  qbyds: { label: 'total yards (passing and rushing)', log: (s) => n0(s, 'pyds') + n0(s, 'ryds'), play: (l, id) => sumY(catches(throws(l, id))) + sumY(rushes(l, id)) },
  ptd: { label: 'touchdown passes', one: 'touchdown pass', log: (s) => n0(s, 'ptd'), play: (l, id) => throws(l, id).filter(scored).length },
  rtd: { label: 'rushing touchdowns', one: 'rushing touchdown', log: (s) => n0(s, 'rtd'), play: (l, id) => rushes(l, id).filter(scored).length },
  rectd: { label: 'receiving touchdowns', one: 'receiving touchdown', log: (s) => n0(s, 'rectd'), play: (l, id) => catches(l, id).filter(scored).length },
  td: { label: 'touchdowns', one: 'touchdown', log: (s) => n0(s, 'rtd') + n0(s, 'rectd'), play: (l, id) => [...rushes(l, id), ...catches(l, id)].filter(scored).length },
  rec: { label: 'catches', one: 'catch', log: (s) => n0(s, 'rec'), play: (l, id) => catches(l, id).length },
  tgt: { label: 'targets', one: 'target', log: (s) => n0(s, 'tgt'), play: (l, id) => l.filter((p) => p.playType === 'pass' && p.receiver?.id === id).length },
  car: { label: 'carries', one: 'carry', log: (s) => n0(s, 'car'), play: (l, id) => rushes(l, id).length },
  cmp: { label: 'completions', one: 'completion', log: (s) => n0(s, 'cmp'), play: (l, id) => catches(throws(l, id)).length },
  att: { label: 'pass attempts', one: 'pass attempt', log: (s) => n0(s, 'att'), play: (l, id) => throws(l, id).length },
  int: { label: 'interceptions thrown', one: 'interception', log: (s) => n0(s, 'int'), play: (l, id) => throws(l, id).filter((p) => p.interception).length },
  sacked: { label: 'sacks taken', one: 'sack', log: (s) => n0(s, 'sacked'), play: (l, id) => l.filter((p) => p.playType === 'sack' && p.passer?.id === id).length },
  fum: { label: 'fumbles', one: 'fumble', log: (s) => n0(s, 'fum') },
  sk: { label: 'sacks', one: 'sack', log: (s) => n0(s, 'sk') },
  tkl: { label: 'tackles', one: 'tackle', log: (s) => n0(s, 'solo') + n0(s, 'twa') + n0(s, 'ast') },
  tfl: { label: 'tackles for loss', one: 'tackle for loss', log: (s) => n0(s, 'tfl') },
  qbh: { label: 'QB hits', one: 'QB hit', log: (s) => n0(s, 'qbh') },
  dint: { label: 'interceptions', one: 'interception', log: (s) => n0(s, 'dint') },
  ff: { label: 'forced fumbles', one: 'forced fumble', log: (s) => n0(s, 'ff') },
  pd: { label: 'passes defended', one: 'pass defended', log: (s) => n0(s, 'pd') },
};
// Team stats: game(side) from the score, or plays(own plays, side) where side is the team's offense or defense.
const T = {
  pts: { label: 'points', one: 'point', game: (s) => s.us, verb: 'scored' },
  ptsAllowed: { label: 'points', one: 'point', game: (s) => s.them, allowed: true, verb: 'allowed' },
  sacks: { label: 'sacks', one: 'sack', side: 'defense', plays: (l) => l.filter((p) => p.playType === 'sack').length },
  sacked: { label: 'sacks', one: 'sack', verb: 'allowed', side: 'offense', plays: (l) => l.filter((p) => p.playType === 'sack').length },
  ryds: { label: 'rushing yards', side: 'offense', plays: (l) => sumY(rushes(l)) },
  pyds: { label: 'net passing yards', side: 'offense', plays: (l) => sumY(catches(l)) + sumY(l.filter((p) => p.playType === 'sack')) },
  yds: { label: 'total yards', side: 'offense', plays: (l) => sumY(rushes(l)) + sumY(catches(l)) + sumY(l.filter((p) => p.playType === 'sack')) },
  td: { label: 'offensive touchdowns', one: 'offensive touchdown', side: 'offense', plays: (l) => [...rushes(l), ...catches(l)].filter(scored).length },
  rtd: { label: 'rushing touchdowns', one: 'rushing touchdown', side: 'offense', plays: (l) => rushes(l).filter(scored).length },
  ptd: { label: 'passing touchdowns', one: 'passing touchdown', side: 'offense', plays: (l) => catches(l).filter(scored).length },
  takeaways: { label: 'takeaways', one: 'takeaway', side: 'defense', plays: (l) => l.filter((p) => p.interception || p.fumbleLost).length },
  giveaways: { label: 'turnovers', one: 'turnover', side: 'offense', plays: (l) => l.filter((p) => p.interception || p.fumbleLost).length },
  defInt: { label: 'interceptions', one: 'interception', side: 'defense', plays: (l) => l.filter((p) => p.interception).length },
  offInt: { label: 'interceptions thrown', one: 'interception', side: 'offense', plays: (l) => l.filter((p) => p.interception).length },
};
// "A 100-yard rusher": the most yards one player had in the game.
const top = (l, who) => { const m = new Map(); for (const p of l) { const w = who(p); if (w) m.set(w.id, (m.get(w.id) || 0) + (p.yards || 0)); } return [...m].sort((a, b) => b[1] - a[1])[0] || [null, 0]; };
for (const [k, kind, list, who] of [['topRush', 'rusher', rushes, (p) => p.rusher], ['topRec', 'receiver', catches, (p) => p.receiver], ['topPass', 'passer', catches, (p) => p.passer]]) {
  T[k] = { label: `yards by their top ${kind}`, side: 'offense', mark: (n) => `a ${n}-yard ${kind}`, plays: (l) => top(list(l), who)[1], who: (l) => top(list(l), who)[0] };
}

// Which stat the words mean, for this player (by position) or team.
export function statFor(sm, pos, team) {
  const w = sm.stat;
  const has = (re) => re.test(w);
  if (team) {
    if (has(/^top (rusher|receiver|passer)$/)) return { rusher: 'topRush', receiver: 'topRec', passer: 'topPass' }[w.slice(4)];
    if (has(/point/)) return sm.allowed && !sm.heldTo ? 'ptsAllowed' : 'pts';
    if (has(/sack/)) return sm.sacked || (sm.allowed && !/\bdefense\b/.test(sm.said)) ? 'sacked' : 'sacks';
    if (has(/takeaway/)) return 'takeaways';
    if (has(/turnover/)) return sm.allowed || /\b(forced|defense)\b/.test(sm.said) ? 'takeaways' : 'giveaways';
    if (has(/interception|pick/)) return sm.threw ? 'offInt' : 'defInt';
    const side = (k) => (sm.allowed ? `${k}Allowed` : k);
    if (has(/rushing (touchdown|td)/)) return side('rtd');
    if (has(/passing (touchdown|td)|touchdown pass|td pass/)) return side('ptd');
    if (has(/touchdown|\btds?\b/)) return side('td');
    if (has(/rushing|on the ground/)) return side('ryds');
    if (has(/passing|through the air/)) return side('pyds');
    if (has(/yard|yds/)) return side('yds');
    return null;
  }
  const def = !['QB', 'RB', 'FB', 'WR', 'TE'].includes(pos);
  if (has(/scrimmage|all purpose/)) return 'scrim';
  if (has(/total yards/)) return pos === 'QB' ? 'qbyds' : 'scrim';
  if (has(/passing (yards|yds)|yards passing/)) return 'pyds';
  if (has(/rushing (yards|yds)|yards rushing|on the ground/)) return 'ryds';
  if (has(/receiving (yards|yds)|yards receiving|through the air/)) return pos === 'QB' ? 'pyds' : 'recyds';
  if (has(/^(rushing )?yards?$|^yds$|^yards? rushing$/) && /\b(ran|run|rush\w*)\b/.test(sm.said) && pos !== 'QB') return 'ryds';
  if (has(/^(yards?|yds|net yards)$/)) return pos === 'QB' ? 'pyds' : ['WR', 'TE'].includes(pos) ? 'recyds' : 'ryds';
  if (has(/touchdown pass|td pass|passing (touchdown|td)/)) return 'ptd';
  if (has(/rushing (touchdown|td)/)) return 'rtd';
  if (has(/receiving (touchdown|td)|touchdown catch|td catch/)) return 'rectd';
  if (has(/touchdown|\btds?\b/)) return pos === 'QB' && !/\b(rush\w*|ran|run|scored)\b/.test(sm.said) ? 'ptd' : pos === 'QB' ? 'rtd' : 'td';
  if (has(/catch|reception/)) return 'rec';
  if (has(/target/)) return 'tgt';
  if (has(/carr|rushing attempts|rushes/)) return 'car';
  if (has(/completion/)) return 'cmp';
  if (has(/attempt/)) return pos === 'QB' ? 'att' : 'car';
  if (has(/tackles? for loss/)) return 'tfl';
  if (has(/qb hit|quarterback hit/)) return 'qbh';
  if (has(/forced fumble/)) return 'ff';
  if (has(/passes defended|pass breakup/)) return 'pd';
  if (has(/sack/)) return def ? 'sk' : 'sacked';
  if (has(/tackle/)) return 'tkl';
  if (has(/interception|pick/)) return def ? 'dint' : 'int';
  if (has(/fumble/)) return 'fum';
  return null;
}
for (const k of ['rtd', 'ptd', 'td', 'ryds', 'pyds', 'yds']) T[`${k}Allowed`] = { ...T[k], side: 'defense', allowed: true, verb: 'allowed', label: T[k].label.replace('offensive ', '') };

const passes = (v, n, cmp) => (cmp === 'ge' ? v >= n : cmp === 'gt' ? v > n : cmp === 'lt' ? v < n : cmp === 'le' ? v <= n : v === 0);
// "100+ rushing yards", "more than 99 rushing yards", "fewer than 17 points", "a touchdown", "no touchdowns".
function markText(sm, st) {
  const { n, cmp } = sm;
  if (st.mark && cmp === 'ge') return st.mark(n);
  const yards = /yard/.test(st.label);
  if (cmp === 'zero') return `no ${st.label}`;
  if (cmp === 'ge' && n === 1 && st.one) return `at least one ${st.one}`;
  if (cmp === 'ge') return `${n}+ ${st.label}`;
  if (cmp === 'gt') return `more than ${n} ${st.label}`;
  if (cmp === 'lt') return `${yards ? 'under' : 'fewer than'} ${n} ${st.label}`;
  return `${n} or fewer ${st.label}`;
}
const ROUND = { WC: 'wild card round', DIV: 'divisional round', CON: 'conference championship', SB: 'Super Bowl' };
// "Week 13 of 2026 vs the Falcons (2026-11-27)"
export function gameText(g, team) {
  const home = g.home === team;
  const opp = home ? g.away : g.home;
  const when = g.type && g.type !== 'REG' ? `the ${ROUND[g.type] || 'playoffs'} of the ${g.season} season` : `Week ${g.week} of ${g.season}`;
  return `${when} ${home ? 'vs' : 'at'} the ${teamName(opp)} (${g.date})`;
}

// Runs of games that reach the mark, oldest first.
function streaks(list) {
  let best = null; let cur = null;
  for (const x of list) {
    if (x.hit) { cur = cur ? { ...cur, n: cur.n + 1, end: x } : { n: 1, start: x, end: x }; if (!best || cur.n > best.n) best = cur; } else cur = null;
  }
  return { best, current: cur };
}

async function teamRows(q, env, sts, gameFilters, playFilters) {
  const st = sts[0];
  const { store, meta, season, team } = env;
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const hist = st.game && !Object.keys(playFilters).length ? await historyFor(q, store, meta, team) : null;
  if (hist) ctx.firstSeason = hist.first;
  const scope = q.explicitScope && q.scope ? q.scope : { kind: 'career' };
  const sides = teamGames(hist?.games || meta.games, team, { filters: gameFilters, scope }, ctx);
  const years = [...new Set(sides.map((s) => s.g.season))];
  const all = sts.some((x) => x.plays) ? (await Promise.all(years.map((y) => store.shard(`teams/${team}_${y}`).catch(() => [])))).flat() : [];
  const bySide = {};
  for (const side of ['offense', 'defense']) {
    const by = bySide[side] = new Map();
    for (const p of applyFilters(all.filter((x) => x[side] === team), playFilters, side)) (by.get(p.gameId) || by.set(p.gameId, []).get(p.gameId)).push(p);
  }
  const one = (x, s) => (x.game ? x.game(s) : x.plays(bySide[x.side].get(s.g.id) || []));
  // The top player's full name from the player list (the play-by-play has "J.Gibbs").
  const names = st.who ? new Map(meta.players.map((p) => [p.id, p.name])) : null;
  const who = (s) => { const id = st.who(bySide[st.side].get(s.g.id) || []); return id ? names.get(id) || id : null; };
  return { rows: sides.map((s) => ({ g: s.g, team, values: sts.map((x) => one(x, s)), who: st.who ? who(s) : null })), ctx, scope };
}

async function playerRows(q, env, sts, gameFilters, playFilters) {
  const { store, meta, season, player } = env;
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const scope = q.explicitScope && q.scope && q.scope.kind !== 'game' ? q.scope : { kind: 'career' };
  const { team: onlyFor, ...gf } = gameFilters;
  const log = (await store.file(`log/${player.id}`)) || [];
  let rows = pick(log, meta.games, { filters: gf, scope }, ctx).filter((r) => !onlyFor || r.team === onlyFor);
  if (!Object.keys(playFilters).length) return { rows: rows.map((r) => ({ g: r.g, team: r.team, values: sts.map((x) => x.log(r.stats)) })), ctx, scope };
  const plays = applyFilters(await store.shard(`players/${player.id}`).catch(() => []), playFilters, 'offense');
  const by = new Map();
  for (const p of plays) (by.get(p.gameId) || by.set(p.gameId, []).get(p.gameId)).push(p);
  rows = rows.map((r) => ({ g: r.g, team: r.team, values: sts.map((x) => x.play(by.get(r.g.id) || [], player.id)), plays: by.get(r.g.id) || [] }));
  return { rows, ctx, scope };
}

// The kind of game said as the noun: "home games", "division games", "road wins", "playoff games".
function nounFor(f) {
  const rest = { ...f };
  const adj = [];
  if (rest.home != null && !Array.isArray(rest.home)) { adj.push(rest.home ? 'home' : 'road'); delete rest.home; }
  if (rest.division) { adj.push('division'); delete rest.division; }
  if (rest.playoffs && !rest.round) { adj.push('playoff'); delete rest.playoffs; }
  if (rest.primetime && rest.weekday == null) { adj.push('primetime'); delete rest.primetime; }
  const base = rest.result === 'W' ? ['win', 'wins'] : rest.result === 'L' ? ['loss', 'losses'] : ['game', 'games'];
  delete rest.result;
  const pre = adj.length ? `${adj.join(' ')} ` : '';
  return [[pre + base[0], pre + base[1]], rest];
}

export async function thresholdAnswer(q, env) {
  const sm = q.smart;
  const isTeam = q.subject?.kind === 'team' || !env.player;
  const no = (headline, notes = []) => ({ headline, notes, plays: [], empty: true });
  if (env.college) return no('Counting games over a mark works for the NFL only so far.');
  if (env.meta.noData) return no('I need the game logs for that, and they aren’t loaded.');
  const key = statFor(sm, env.player?.pos, isTeam);
  const st = key && (isTeam ? T[key] : P[key]);
  const key2 = sm.also && statFor({ ...sm, ...sm.also }, env.player?.pos, isTeam);
  const st2 = key2 && (isTeam ? T[key2] : P[key2]);
  if (!st || (sm.also && !st2)) return no(`I can count games by ${isTeam ? 'points, points allowed, sacks, yards, touchdowns and turnovers' : 'yards, touchdowns, catches, targets, carries, completions, interceptions, sacks and tackles'}, but not by “${st ? sm.also.stat : sm.stat}”.`);
  const gameFilters = {}; const playFilters = {};
  for (const [k, v] of Object.entries(q.filters || {})) (GAME.has(k) ? gameFilters : playFilters)[k] = v;
  const inGame = Object.keys(playFilters).length > 0;
  if (inGame && [st, st2].some((x) => x && (isTeam ? !x.plays : !x.play))) {
    return no(`I can count ${[st, st2].find((x) => x && (isTeam ? !x.plays : !x.play)).label} per game under game conditions (home, opponent, month, primetime...), but not inside games (${filtersPhrase(playFilters)}).`,
      [isTeam ? 'Points by quarter or down aren’t in the play-by-play here.' : 'Defenders’ game logs aren’t split by down or score.']);
  }
  const sts = st2 ? [st, st2] : [st];
  const { rows, ctx, scope } = await (isTeam ? teamRows(q, env, sts, gameFilters, playFilters) : playerRows(q, env, sts, gameFilters, playFilters));
  const Name = isTeam ? theTeam(env.team) : env.player.name;
  const name = isTeam ? theTeam(env.team, false) : env.player.name;
  const he = isTeam ? 'they' : 'he';
  const his = isTeam ? 'their' : 'his';
  const has = isTeam ? 'have' : 'has';
  const did = st.verb || 'had';
  // In-game conditions go with the mark: "at least one touchdown in the 2nd half in 8 of his 63 games".
  const marks = [markText(sm, st), st2 && markText(sm.also, st2)].filter(Boolean);
  const mark = [(sm.also?.first ? marks.reverse() : marks).join(' and '), filtersPhrase(playFilters)].filter(Boolean).join(' ');
  const ing = { scored: 'scoring', allowed: 'allowing' }[did] || 'with';
  // "in 12 of their 40 home wins": the result and the kind of game are the noun, not a condition.
  const [noun, gameSaid] = nounFor(gameFilters);
  const { result: _r, ...said } = { ...gameFilters, ...playFilters };
  const cond = filtersPhrase(gameSaid);
  const firstLog = rows[0]?.g.season;
  const season0 = env.season;
  const career = scope.kind === 'career';
  const when = career ? (isTeam ? `since ${ctx.firstSeason}` : firstLog && env.player.rookie && env.player.rookie < firstLog ? `since ${firstLog}` : 'in his career') : scopePhrase(scope, ctx);
  const where = [cond, when].filter(Boolean).join(' ');
  // The last time, the current streak: "in his career" adds nothing there.
  // The game named in the answer already says the opponent.
  const { opponent: oneOpp, ...noOpp } = gameSaid;
  const whereNow = [typeof oneOpp === 'string' ? filtersPhrase(noOpp) : cond, career ? '' : when].filter(Boolean).join(' ');
  if (!rows.length) return no(`${Name} ${has} no ${noun[1]} ${where}.`);
  const list = rows.map((r) => ({ ...r, value: r.values[0], hit: passes(r.values[0], sm.n, sm.cmp) && (!st2 || passes(r.values[1], sm.also.n, sm.also.cmp)) }));
  const hits = list.filter((x) => x.hit);
  const show = (x) => gameText(x.g, x.team);
  const one = (s, v, bare) => `${v} ${v === 1 && s.one ? s.one : s.label}${s.verb === 'allowed' && !bare ? ' allowed' : ''}`;
  const val = (x) => (st.who ? `${x.who || 'nobody'}, ${x.value} yards` : (sm.also?.first ? [st2 && one(st2, x.values[1]), one(st, x.values[0])] : [one(st, x.values[0]), st2 && one(st2, x.values[1])]).filter(Boolean).join(' and '));
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const table = hits.length ? { head: ['Date', 'Game', ...sts.map((x) => cap(x.label)), ...(st.who ? ['Player'] : [])],
    rows: [...hits].reverse().slice(0, 10).map((x) => [x.g.date, `${x.g.home === x.team ? 'vs' : 'at'} ${x.g.home === x.team ? x.g.away : x.g.home}`, ...x.values.map(String), ...(st.who ? [x.who || '—'] : [])]) } : undefined;
  const notes = [];
  if (inGame) notes.push(`Counted from ${his} plays ${filtersPhrase(playFilters)} in each game.`);
  notes.push(isTeam ? 'Regular season and playoffs.' : 'Regular season and playoffs, games he played.');
  if (!isTeam && career && firstLog === ctx.firstSeason && env.player.rookie && env.player.rookie < firstLog) notes.push(`Game logs start in ${firstLog}.`);
  const { best, current } = streaks(list);
  const span = (r) => (r.n === 1 ? show(r.start) : `${show(r.start)} to ${show(r.end)}`);
  const pl = (k) => plural(k, noun[0], noun[1]);
  const poss = isTeam ? `${Name}’` : `${Name}’s`;
  let headline; let context = null;
  if (sm.mode === 'streak') {
    headline = best ? `${poss} longest streak of ${noun[1]} ${ing} ${mark} ${where} is ${best.n === 1 ? `1 ${noun[0]}, ${span(best)}` : `${best.n} in a row: ${span(best)}`}.`
      : `${Name} ${has} never ${did} ${mark} in a ${noun[0]} ${where} (0 of ${pl(list.length)}).`;
    // "Right now" only when the time span reaches today.
    const live = scope.kind === 'career' || scope.kind === 'seasons' || (scope.kind === 'season' && (scope.season || season0) === season0);
    context = !live ? null : current ? `Right now: ${pl(current.n)} in a row.` : best ? `${Name} ${isTeam ? 'aren’t' : 'isn’t'} on a streak right now.` : null;
    if (Object.keys(said).length || gameFilters.result) notes.push('Only games that match the conditions count, so games in between that don’t match don’t end a streak.');
  } else if (sm.mode === 'current') {
    const last = list.at(-1);
    headline = current?.n > 1 ? `${Name} ${has} ${did} ${mark} in ${current.n} ${noun[1]} in a row ${whereNow}, since ${show(current.start)}.`
      : current ? `${Name} ${did} ${mark} in ${his} last ${noun[0]} ${whereNow}, ${show(last)}, but not in the one before, so the streak is at 1.`
        : `${Name} ${isTeam ? 'aren’t' : 'isn’t'} on a streak: ${he} ${did} ${st2 || st.who ? val(last) : one(st, last.value, true)} in ${his} last ${noun[0]} ${whereNow}, ${show(last)}.`;
    context = best ? `Longest ${where}: ${best.n === 1 ? `1 ${noun[0]}` : `${best.n} in a row (${span(best)})`}.` : null;
    // "Has he scored in 5 straight games?"
    if (sm.check) headline = `${(current?.n || 0) >= sm.check ? 'Yes' : 'No'}: ${headline.replace(/^The /, 'the ')}`;
  } else if (sm.mode === 'last' || sm.mode === 'first') {
    const x = sm.mode === 'last' ? hits.at(-1) : hits[0];
    if (!x) headline = `${Name} ${has}n’t ${did} ${mark} in a ${noun[0]} ${where} (0 of ${pl(list.length)}).`;
    else {
      headline = `The ${sm.mode} time ${name} ${did} ${mark} ${sm.mode === 'last' ? whereNow : where} was ${show(x)}: ${val(x)}.`;
      const after = list.length - 1 - list.indexOf(x);
      if (sm.mode === 'last') context = after ? `${pl(after)} since then${Object.keys(said).length ? ' that match' : ''}.` : `That was ${his} most recent ${noun[0]}${cond ? ' that matches' : ''}.`;
      else context = `${plural(hits.length, 'time')} in all, the last ${show(hits.at(-1))}.`;
    }
  } else if (sm.mode === 'since') {
    const [prev, latest] = hits.slice(-2);
    headline = !latest ? (hits.length ? `${poss} only ${noun[0]} ${ing} ${mark} ${where} was ${show(hits[0])}.` : `${Name} ${has}n’t ${did} ${mark} in a ${noun[0]} ${where}.`)
      : `${Name} ${did} ${mark} ${whereNow} in ${show(latest)} (${val(latest)}), the first time since ${show(prev)} (${val(prev)}), ${pl(list.indexOf(latest) - list.indexOf(prev) - 1)} in between.`;
    // "Is it the first time since 2021?": yes when the time before was before that season.
    if (latest && sm.sinceYear) {
      headline = prev.g.season < sm.sinceYear ? `Yes: ${headline.replace(/^The /, 'the ')}`
        : `No: before ${show(latest)} (${val(latest)}), ${name} also ${did} ${mark} ${whereNow} in ${show(prev)} (${val(prev)}).`;
    }
  } else {
    headline = hits.length ? `${Name} ${has} ${did} ${mark} in ${hits.length} of ${his} ${pl(list.length)} ${where}.` : `${Name} ${has} never ${did} ${mark} in a ${noun[0]} ${where} (0 of ${pl(list.length)}).`;
    if (hits.length) context = `Most recent: ${show(hits.at(-1))}, ${val(hits.at(-1))}.`;
  }
  const counted = inGame ? hits.flatMap((x) => x.plays || []).slice(0, 300) : [];
  return { headline: headline.replace(/\s+/g, ' ').replace(/ ([.,:])/g, '$1'), line: `${hits.length} of ${pl(list.length)}`, context, table, notes, plays: counted,
    threshold: { mode: sm.mode, stat: key, hits: hits.length, games: list.length, longest: best?.n || 0, current: current?.n || 0 } };
}
