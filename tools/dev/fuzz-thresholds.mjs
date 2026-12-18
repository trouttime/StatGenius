// Thresholds and streaks with conditions: "how many games has Gibbs had 100+ rushing yards at home", "Goff's longest streak with a
// touchdown pass on the road", "when was the last time the Lions scored 40 on the road", "games with 3+ sacks in primetime".
// Every question is built from real players and teams, and the right answer is worked out here from the raw game logs, scores and
// plays, separately from the app. Rules: the right subject; every stated condition in what the bot read (filters, scope); the
// threshold read as said; the answer states the right count / streak length / game; no crash or broken text.
//   DATA=/home/claude/nfl node tools/dev/fuzz-thresholds.mjs [count]     SHOW=10 for more examples, SAMPLE=1 for sample answers
import fs from 'node:fs/promises';
import path from 'node:path';
const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);
const { isRushPlay } = await import(`${ROOT}/engine/metrics.js`);
const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const store = makeStore(read);
const ask = makeAsk({ store, cfbStore: makeStore(read, 'data/cfb'), followed: () => 'DET', liveFor: async () => null, hometown: async () => null, injuries: async () => [], today: () => new Date('2026-12-17') });
if (process.env.LOG_Q) { const fs0 = await import('node:fs'); const orig = ask.ask; ask.ask = async (q, ...rest) => { fs0.appendFileSync(process.env.LOG_Q, `${q}\n`); return orig(q, ...rest); }; }
const meta = await read('data/meta/players.json');
const G = await read('data/meta/games.json');
const GAMES = G.rows.map((r) => Object.fromEntries(G.cols.map((c, i) => [c, r[i]]))).filter((g) => g.hs != null).sort((a, b) => a.date.localeCompare(b.date));
const BYID = new Map(GAMES.map((g) => [g.id, g]));
const season = Number((await read('data/meta/manifest.json')).latest.season);
const P = meta.rows.map((r) => Object.fromEntries(meta.cols.map((c, i) => [c, r[i]])));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const chance = (p) => Math.random() < p;
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const MONTHS = { 9: 'september', 10: 'october', 11: 'november', 12: 'december', 1: 'january' };

// One team's view of a game, and the previous result (across seasons) for "after a loss".
const prevOf = new Map();
for (const code of Object.keys(NICK)) {
  let last = null;
  for (const g of GAMES) { if (g.home !== code && g.away !== code) continue; prevOf.set(`${g.id}|${code}`, last); const us = g.home === code ? g.hs : g.as; const them = g.home === code ? g.as : g.hs; last = us > them ? 'W' : us < them ? 'L' : 'T'; }
}
const sideOf = (g, team) => { const home = g.home === team; const us = home ? g.hs : g.as; const them = home ? g.as : g.hs; return { g, team, home, us, them, opp: home ? g.away : g.home, result: us > them ? 'W' : us < them ? 'L' : 'T', prev: prevOf.get(`${g.id}|${team}`) }; };

// Conditions on the whole game: what is said, what the reading must hold, and which games pass.
const GC = {
  home: { say: ['at home', 'in home games', 'at home'], ok: (f) => f.home === true, test: (s) => s.home },
  road: { say: ['on the road', 'in road games', 'away from home'], ok: (f) => f.home === false, test: (s) => !s.home },
  prime: { say: ['in primetime', 'in night games', 'under the lights', 'in prime time'], ok: (f) => f.primetime === true, test: (s) => Number(s.g.time?.split(':')[0]) >= 19 },
  dec: { say: ['in december'], ok: (f) => f.month === 12, test: (s) => s.g.date.slice(5, 7) === '12' },
  nov: { say: ['in november'], ok: (f) => f.month === 11, test: (s) => s.g.date.slice(5, 7) === '11' },
  oct: { say: ['in october'], ok: (f) => f.month === 10, test: (s) => s.g.date.slice(5, 7) === '10' },
  post: { say: ['in the playoffs', 'in the postseason', 'in playoff games'], ok: (f) => f.playoffs === true, test: (s) => s.g.type !== 'REG', scope: 'career' },
  div: { say: ['in division games', 'against the division', 'in divisional games'], ok: (f) => f.division === true, test: (s) => !!s.g.div },
  grass: { say: ['on grass'], ok: (f) => f.surface === 'grass', test: (s) => /grass/.test(s.g.surface || '') },
  turf: { say: ['on turf'], ok: (f) => f.surface === 'turf', test: (s) => !/grass/.test(s.g.surface || '') },
  indoor: { say: ['indoors', 'in domes', 'in a dome'], ok: (f) => f.roof === 'indoor', test: (s) => ['dome', 'closed'].includes(s.g.roof) },
  outdoor: { say: ['outdoors', 'outside', 'in outdoor games'], ok: (f) => f.roof === 'outdoor', test: (s) => ['outdoors', 'open'].includes(s.g.roof) },
  afterLoss: { say: ['after a loss', 'coming off a loss', 'the week after a loss'], ok: (f) => f.afterLoss === true, test: (s) => s.prev === 'L' },
  wins: { say: ['in wins', 'in games they won', 'in victories'], ok: (f) => f.result === 'W', test: (s) => s.result === 'W' },
  losses: { say: ['in losses', 'in games they lost'], ok: (f) => f.result === 'L', test: (s) => s.result === 'L' },
  mnf: { say: ['on monday night', 'on monday night football'], ok: (f) => f.weekday === 1, test: (s) => new Date(`${s.g.date}T12:00:00Z`).getUTCDay() === 1 && Number(s.g.time?.split(':')[0]) >= 19 },
};
const GCLASH = [['home', 'road'], ['dec', 'nov', 'oct'], ['grass', 'turf'], ['indoor', 'outdoor'], ['wins', 'losses'], ['indoor', 'grass']];
// Time spans.
const SCOPES = {
  career: { say: [''], ok: (q) => !q.scope || ['career'].includes(q.scope.kind) || (q.scope.kind === 'seasons' && q.scope.from <= 2010), test: () => true },
  ever: { say: ['in his career', 'in his career', 'ever'], player: true, ok: (q) => !q.scope || q.scope.kind === 'career', test: () => true },
  season: { say: ['this season', 'this year'], ok: (q) => q.scope?.kind === 'season' && (q.scope.season || season) === season, test: (s) => s.g.season === season },
  last: { say: ['last season', 'last year'], ok: (q) => q.scope?.kind === 'season' && q.scope.season === season - 1, test: (s) => s.g.season === season - 1 },
  since: { say: ['since 2023'], ok: (q) => q.scope?.kind === 'seasons' && q.scope.from === 2023, test: (s) => s.g.season >= 2023 },
  year: { say: ['in 2024'], ok: (q) => q.scope?.kind === 'season' && q.scope.season === 2024, test: (s) => s.g.season === 2024 },
};
// Conditions inside the game (players only): counted from his plays.
const PC = {
  q4: { say: ['in the 4th quarter', 'in the fourth quarter'], ok: (f) => f.quarter === 4, test: (p) => p.quarter === 4 },
  h1: { say: ['in the first half'], ok: (f) => f.half === 1, test: (p) => p.quarter <= 2 },
  h2: { say: ['in the second half'], ok: (f) => f.half === 2, test: (p) => p.quarter === 3 || p.quarter === 4 },
  d3: { say: ['on 3rd down', 'on third down'], ok: (f) => f.down === 3, test: (p) => p.down === 3 },
  rz: { say: ['in the red zone'], ok: (f) => !!f.redZone, test: (p) => p.yardline100 <= 20 },
  trail: { say: ['when trailing', 'when behind'], ok: (f) => f.scoreState === 'trailing', test: (p) => p.scoreDiff < 0 },
  lead: { say: ['when leading', 'with a lead'], ok: (f) => f.scoreState === 'leading', test: (p) => p.scoreDiff > 0 },
};

// Stats: per-game value from a log row (players), a team game (teams), or plays. n: thresholds to pick from; nPlay: with a play condition.
const tdOf = (s) => (s.rtd || 0) + (s.rectd || 0);
const STATS = {
  QB: [
    { k: 'pyds', words: ['passing yards', 'passing yards', 'yards passing'], verb: 'thrown for', n: [250, 300, 350], nPlay: [100, 150], log: (s) => s.pyds || 0, play: (l, id) => l.filter((p) => p.passer?.id === id && p.playType === 'pass' && p.complete).reduce((a, p) => a + (p.yards || 0), 0), yards: 'passing' },
    { k: 'ptd', words: ['touchdown passes', 'td passes', 'passing touchdowns'], one: ['a touchdown pass', 'a td pass'], none: 'a touchdown pass', verb: 'thrown', n: [1, 2, 3, 4], nPlay: [1, 2], log: (s) => s.ptd || 0, play: (l, id) => l.filter((p) => p.passer?.id === id && p.playType === 'pass' && p.touchdown && !p.interception).length },
    { k: 'int', words: ['interceptions', 'picks'], one: ['an interception', 'a pick'], none: 'an interception', verb: 'thrown', n: [1, 2, 3], log: (s) => s.int || 0 },
  ],
  RB: [
    { k: 'ryds', words: ['rushing yards', 'yards rushing', 'rushing yards'], verb: 'run for', n: [75, 100, 120, 150], nPlay: [30, 40, 50], log: (s) => s.ryds || 0, play: (l, id) => l.filter((p) => p.rusher?.id === id && isRushPlay(p)).reduce((a, p) => a + (p.yards || 0), 0), yards: 'rushing' },
    { k: 'td', words: ['touchdowns', 'tds', 'touchdowns'], one: ['a touchdown', 'a td', 'a touchdown'], none: 'a touchdown', verb: 'scored', n: [1, 2, 3], nPlay: [1], log: tdOf, play: (l, id) => l.filter((p) => p.touchdown && !p.interception && !p.fumbleLost && ((p.rusher?.id === id && isRushPlay(p)) || (p.receiver?.id === id && p.playType === 'pass' && p.complete))).length },
    { k: 'car', words: ['carries', 'rushing attempts'], verb: 'had', n: [15, 20, 25], nPlay: [5, 8], log: (s) => s.car || 0, play: (l, id) => l.filter((p) => p.rusher?.id === id && isRushPlay(p)).length },
    { k: 'rec', words: ['catches', 'receptions'], one: ['a catch'], none: 'a catch', verb: 'had', n: [3, 5], log: (s) => s.rec || 0 },
  ],
  REC: [
    { k: 'recyds', words: ['receiving yards', 'yards receiving', 'receiving yards'], verb: 'had', n: [75, 100, 150], nPlay: [30, 40, 50], log: (s) => s.recyds || 0, play: (l, id) => l.filter((p) => p.receiver?.id === id && p.playType === 'pass' && p.complete).reduce((a, p) => a + (p.yards || 0), 0), yards: 'receiving' },
    { k: 'rec', words: ['catches', 'receptions'], one: ['a catch'], none: 'a catch', verb: 'had', n: [5, 6, 8, 10], nPlay: [2, 3], log: (s) => s.rec || 0, play: (l, id) => l.filter((p) => p.receiver?.id === id && p.playType === 'pass' && p.complete).length },
    { k: 'rectd', words: ['touchdowns', 'tds'], one: ['a touchdown', 'a td'], none: 'a touchdown', verb: 'scored', n: [1, 2], nPlay: [1], log: tdOf, play: (l, id) => l.filter((p) => p.touchdown && !p.interception && !p.fumbleLost && ((p.rusher?.id === id && isRushPlay(p)) || (p.receiver?.id === id && p.playType === 'pass' && p.complete))).length },
    { k: 'tgt', words: ['targets'], verb: 'had', n: [8, 10, 12], nPlay: [3, 4], log: (s) => s.tgt || 0, play: (l, id) => l.filter((p) => p.receiver?.id === id && p.playType === 'pass').length },
  ],
  DEF: [
    { k: 'sk', words: ['sacks'], one: ['a sack'], none: 'a sack', verb: 'had', n: [1, 2], log: (s) => s.sk || 0, half: true },
    { k: 'tkl', words: ['tackles'], verb: 'had', n: [6, 8, 10], log: (s) => (s.solo || 0) + (s.twa || 0) + (s.ast || 0) },
  ],
  TEAM: [
    { k: 'pts', words: ['points'], verb: 'scored', n: [20, 24, 30, 35, 40], lt: [10, 14, 17, 20], game: (s) => s.us },
    { k: 'allowed', words: ['points'], verb: 'allowed', n: [24, 30, 35], lt: [10, 14, 17], game: (s) => s.them },
    { k: 'sacks', words: ['sacks'], verb: 'had', n: [3, 4, 5, 6], plays: true },
  ],
};

// Active players with volume (and defenders with snaps), real teams.
const SKILL = P.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && p.last === season && (p.vol || 0) > (p.pos === 'QB' ? 250 : 150));
const DEFS = P.filter((p) => p.last === season && p.def && Object.values(p.def).some((v) => (v[1] || 0) >= 4 || (v[0] || 0) >= 60));
const sameLast = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && x.last >= season - 1 && ((x.vol || 0) > 20 || x.def)).length;
const nameOf = (p) => (sameLast(p) === 1 && chance(0.45) ? p.lname : chance(0.15) ? p.name.toLowerCase() : p.name);
const poss = (n) => (/s$/.test(n) ? `${n}'` : `${n}'s`);
const cache = new Map();
const once = async (k, f) => { if (!cache.has(k)) cache.set(k, await f()); return cache.get(k); };
const logOf = (id) => once(`log/${id}`, () => read(`data/log/${id}.json`).catch(() => []));
const playsOf = (id) => once(`p/${id}`, () => store.shard(`players/${id}`).catch(() => []));
const teamPlays = (t) => once(`t/${t}`, async () => (await Promise.all(Array.from({ length: season - 2009 }, (_, i) => store.shard(`teams/${t}_${2010 + i}`).catch(() => [])))).flat());

// Modes and the sentences for each. c = the conditions joined, n = name, th = threshold phrase.
const MODES = ['count', 'count', 'count', 'count', 'streak', 'streak', 'current', 'last', 'last', 'first'];
const PLAYER_Q = {
  count: [(n, th, c, st) => `how many games has ${n} had ${th} ${c}`, (n, th, c) => `${n} games with ${th} ${c}`, (n, th, c) => `how many times has ${n} had ${th} ${c}`,
    (n, th, c) => `${c}, how many games did ${n} have ${th}`, (n, th, c) => `number of games ${n} had ${th} ${c}`, (n, th, c) => `how many games with ${th} does ${n} have ${c}`,
    (n, th, c, st) => (st.verb !== 'had' ? `how many games has ${n} ${st.verb} ${th} ${c}` : `count ${n} games with ${th} ${c}`)],
  streak: [(n, th, c) => `${poss(n)} longest streak of games with ${th} ${c}`, (n, th, c) => `most consecutive games with ${th} for ${n} ${c}`,
    (n, th, c) => `what is ${poss(n)} longest streak with ${th} ${c}`, (n, th, c) => `${n} longest streak with ${th} ${c}`, (n, th, c) => `${c} ${poss(n)} most games in a row with ${th}`],
  current: [(n, th, c) => `how many games in a row has ${n} had ${th} ${c}`, (n, th, c) => `${n} current streak of games with ${th} ${c}`, (n, th, c) => `how many straight games has ${n} had ${th} ${c}`],
  last: [(n, th, c) => `when was the last time ${n} had ${th} ${c}`, (n, th, c) => `last time ${n} had ${th} ${c}`, (n, th, c) => `${c} when did ${n} last have ${th}`, (n, th, c) => `${poss(n)} last game with ${th} ${c}`],
  first: [(n, th, c) => `when was the first time ${n} had ${th} ${c}`, (n, th, c) => `${poss(n)} first game with ${th} ${c}`, (n, th, c) => `when did ${n} first have ${th} ${c}`],
};
const TEAM_Q = {
  count: [(t, v, c) => `how many games have the ${t} ${v} ${c}`, (t, v, c) => `how many times have the ${t} ${v} ${c}`, (t, v, c) => `${c}, how many games did the ${t} ${v}`, (t, v, c) => `number of games the ${t} ${v} ${c}`],
  streak: [(t, v, c) => `longest streak of the ${t} games where they ${v} ${c}`, (t, v, c) => `most consecutive games the ${t} ${v} ${c}`, (t, v, c) => `${t} longest streak of games they ${v} ${c}`],
  current: [(t, v, c) => `how many games in a row have the ${t} ${v} ${c}`, (t, v, c) => `how many straight games have the ${t} ${v} ${c}`],
  last: [(t, v, c) => `when was the last time the ${t} ${v} ${c}`, (t, v, c) => `last time the ${t} ${v} ${c}`, (t, v, c) => `${c} when did the ${t} last ${v.replace(/^(scored|allowed|had|held|gave)\b/, (w) => ({ scored: 'score', allowed: 'allow', had: 'have', held: 'hold', gave: 'give' })[w])}`],
  first: [(t, v, c) => `when was the first time the ${t} ${v} ${c}`],
};

// The threshold said aloud. cmp: ge, gt (value > n), lt (value < n), le, zero.
function phrase(st, n, cmp) {
  const w = pick(st.words);
  if (cmp === 'zero') return { th: `no ${st.words[0]}`, alt: `without ${st.none}`, n: 0 };
  if (cmp === 'ge' && n === 1 && st.one) return { th: pick(st.one), n };
  if (cmp === 'ge') return { th: pick([`${n}+ ${w}`, `at least ${n} ${w}`, `${n} or more ${w}`, `${n}+ ${w}`]), n };
  if (cmp === 'gt') return { th: pick([`over ${n} ${w}`, `more than ${n} ${w}`]), n };
  if (cmp === 'lt') return { th: pick([`under ${n} ${w}`, `fewer than ${n} ${w}`, `less than ${n} ${w}`]), n };
  return { th: `${n} or fewer ${w}`, n };
}
const passes = (v, n, cmp) => (cmp === 'ge' ? v >= n : cmp === 'gt' ? v > n : cmp === 'lt' ? v < n : cmp === 'le' ? v <= n : v === 0);
const runsOf = (hits) => { let best = 0; let cur = 0; let bestEnd = -1; hits.forEach((h, i) => { cur = h ? cur + 1 : 0; if (cur > best) { best = cur; bestEnd = i; } }); return { best, bestEnd, current: cur }; };

const N = Number(process.argv[2] || 400);
const fails = new Map(); let total = 0; const sample = [];
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q) => { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: e.stack?.split('\n').slice(0, 2).join(' ') || e.message }; } };
const fmtGame = (s) => `${s.g.date}`;

let tries = 0;
while (total < N && tries < N * 30) {
  tries += 1;
  const mode = pick(MODES);
  const isTeam = chance(0.3);
  const isDef = !isTeam && chance(0.15);
  let player = null; let team = null; let st; let sides;
  if (isTeam) {
    team = pick(Object.keys(NICK)); st = pick(STATS.TEAM);
    sides = GAMES.filter((g) => (g.home === team || g.away === team) && g.season >= 2010).map((g) => sideOf(g, team));
  } else {
    player = pick(isDef ? DEFS : SKILL);
    if (!player) continue;
    st = pick(STATS[isDef ? 'DEF' : player.pos === 'QB' ? 'QB' : player.pos === 'RB' ? 'RB' : 'REC']);
    const log = await logOf(player.id);
    sides = log.filter((r) => BYID.has(r[0])).map((r) => ({ ...sideOf(BYID.get(r[0]), r[1]), stats: r[2] }));
    if (sides.length < 8) continue;
    if (mode === 'first' && !(player.rookie >= 2012)) continue;
  }
  // Conditions: a time span, 0-2 game conditions, and (players, stats that can be counted from plays) 0-1 play condition.
  const scopeK = pick(isTeam ? ['career', 'career', 'season', 'last', 'since', 'year'] : ['career', 'ever', 'season', 'last', 'since', 'career']);
  const gcs = [];
  for (const k of Object.keys(GC).sort(() => Math.random() - 0.5)) {
    if (gcs.length >= (chance(0.35) ? 0 : chance(0.6) ? 1 : 2)) break;
    if (gcs.some((o) => GCLASH.some((x) => x.includes(o) && x.includes(k)))) continue;
    if ((k === 'wins' || k === 'losses') && isTeam && st.k !== 'sacks') continue; // "scored 30 in wins" is fine but noisy; keep to sacks
    gcs.push(k);
  }
  if (gcs.includes('post') && scopeK !== 'career' && scopeK !== 'ever') continue;
  const pcK = !isTeam && st.play && chance(0.3) ? pick(Object.keys(PC)) : null;
  // Opponent: one he/they really played under the time span.
  let opp = null;
  if (chance(0.2)) { const pool = sides.filter((s) => SCOPES[scopeK].test(s)); if (pool.length) opp = pick(pool).opp; }
  // Which games count, then each one's value.
  let games = sides.filter((s) => SCOPES[scopeK].test(s) && gcs.every((k) => GC[k].test(s)) && (!opp || s.opp === opp));
  if (!games.length) continue;
  let values;
  if (isTeam && st.plays) {
    const tp = await teamPlays(team);
    const by = new Map(); for (const p of tp) if (p.defense === team && p.playType === 'sack') by.set(p.gameId, (by.get(p.gameId) || 0) + 1);
    values = games.map((s) => by.get(s.g.id) || 0);
  } else if (isTeam) values = games.map((s) => st.game(s));
  else if (pcK) {
    const pl = (await playsOf(player.id)).filter((p) => PC[pcK].test(p));
    const by = new Map(); for (const p of pl) { if (!by.has(p.gameId)) by.set(p.gameId, []); by.get(p.gameId).push(p); }
    values = games.map((s) => st.play(by.get(s.g.id) || [], player.id));
  } else values = games.map((s) => st.log(s.stats));
  // Threshold and comparison.
  let cmp = 'ge';
  if (isTeam && st.lt && chance(0.35)) cmp = chance(0.75) ? 'lt' : 'le';
  else if (!isTeam && st.none && chance(0.12) && mode !== 'first') cmp = 'zero';
  else if (!isTeam && st.yards && chance(0.2)) cmp = 'gt';
  let n = cmp === 'lt' || cmp === 'le' ? pick(st.lt) : pick(pcK ? st.nPlay : st.n);
  if (cmp === 'gt') n -= 1; // "over 99 yards"
  // Prefer thresholds with something to find; an empty answer is allowed sometimes.
  let hits = values.map((v) => passes(v, n, cmp));
  // Two marks at once (game logs only): "3+ td passes and no interceptions", "100+ rushing yards and a touchdown".
  let both = null;
  if (!isTeam && !pcK && cmp !== 'zero' && ['count', 'streak', 'last'].includes(mode) && chance(0.15)) {
    const pool = STATS[isDef ? 'DEF' : player.pos === 'QB' ? 'QB' : player.pos === 'RB' ? 'RB' : 'REC'].filter((x) => x.k !== st.k && !(['td', 'rectd'].includes(x.k) && ['td', 'rectd'].includes(st.k)));
    const st2 = pick(pool);
    const cmp2 = st2.none && chance(0.4) ? 'zero' : 'ge';
    const n2 = cmp2 === 'zero' ? 0 : pick(st2.n);
    const v2 = games.map((s) => st2.log(s.stats));
    both = { st2, cmp2, n2, ph: cmp2 === 'zero' ? `no ${st2.words[0]}` : phrase(st2, n2, 'ge').th };
    hits = hits.map((h, i) => h && passes(v2[i], n2, cmp2));
  }
  // "Has he had a touchdown in 3 straight games?": yes or no.
  const checkN = !isTeam && mode === 'current' && !both && cmp !== 'zero' && chance(0.3) ? pick([2, 3, 4, 5]) : null;
  if (!hits.some(Boolean) && chance(0.8)) continue;
  if ((mode === 'last' || mode === 'first') && !hits.some(Boolean)) continue;
  const ph = phrase(st, n, cmp);
  let th = both ? `${ph.th} and ${both.ph}` : ph.th;
  // Conditions said in a random order.
  const parts = [...gcs.map((k) => pick(GC[k].say)), ...(pcK ? [pick(PC[pcK].say)] : []), ...(opp ? [pick([`against the ${NICK[opp]}`, `vs the ${NICK[opp]}`, `versus the ${NICK[opp]}`])] : [])];
  const sp = pick(SCOPES[scopeK].say).replace(/\bhis\b/, isTeam ? 'their' : 'his');
  if (sp) parts.splice(Math.floor(Math.random() * (parts.length + 1)), 0, sp);
  const c = parts.join(chance(0.1) ? ', ' : ' ');
  let q;
  if (isTeam) {
    const t = NICK[team];
    let v;
    if (st.k === 'pts') v = cmp === 'ge' ? pick([`scored ${th}`, `put up ${th}`, `scored ${th}`]) : cmp === 'lt' ? pick([`scored ${th}`, `were held to ${th}`]) : `scored ${th}`;
    else if (st.k === 'allowed') v = cmp === 'ge' ? pick([`allowed ${th}`, `gave up ${th}`]) : cmp === 'lt' ? pick([`allowed ${th}`, `held opponents under ${n} points`, `held teams to ${th}`]) : pick([`allowed ${th}`, `held opponents to ${th}`]);
    else v = pick([`had ${th}`, `recorded ${th}`, `had ${th} on defense`]);
    q = pick(TEAM_Q[mode])(chance(0.1) ? t.toUpperCase()[0] + t.slice(1) : t, v, c);
  } else {
    if (cmp === 'zero') th = ph.alt;
    const tpl = checkN ? pick([(nm, t2, c2) => `has ${nm} had ${t2} in ${checkN} straight games ${c2}`, (nm, t2, c2) => `${c2} has ${nm} had ${t2} in ${checkN} games in a row`, (nm, t2, c2) => `did ${nm} have ${t2} in ${checkN} consecutive games ${c2}`]) : pick(PLAYER_Q[mode]);
    q = tpl(nameOf(player), th, c, st);
    if (cmp === 'zero') q = q.replace(/\bwith without\b/g, 'without').replace(/\b(has|have) (.+?) had without\b/, '$1 $2 gone without').replace(/\bhad without\b/, 'went without').replace(/\bhave without\b/, 'go without');
  }
  q = q.replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/^, /, '').trim();
  total += 1;
  const r = await run(q);
  if (r.error) { fail('crash', q, r.error); continue; }
  const { query: qq, answer } = r;
  const text = `${answer.headline || ''} ${answer.line || ''}`;
  if (sample.length < 25 && chance(0.1)) sample.push(`${q}\n    → ${answer.headline}${answer.notes?.length ? `  [${answer.notes.slice(0, 2).join(' | ')}]` : ''}`);
  if (!answer.headline) { fail('no answer', q, qq.intent); continue; }
  if (/\bNaN\b|undefined|null\b|\[object/.test(text)) fail('broken text', q, answer.headline.slice(0, 120));
  // Subject.
  if (isTeam) { if (!(qq.subject?.kind === 'team' && qq.subject.id === team)) { fail('wrong team', q, `${qq.intent} subject=${qq.subject?.id || qq.subject?.name} wanted ${team}`); continue; } }
  else if (qq.subject?.id !== player.id) { fail('wrong player', q, `${qq.intent} subject=${qq.subject?.name} wanted ${player.name}`); continue; }
  // Every condition read.
  const f = { ...(qq.filters || {}) };
  const miss = [...gcs.filter((k) => !GC[k].ok(f)), ...(pcK && !PC[pcK].ok(f) ? [pcK] : []), ...(opp && f.opponent !== opp ? ['opp'] : []), ...(!SCOPES[scopeK].ok(qq) ? [`scope:${scopeK}`] : [])];
  if (miss.length) { fail(`condition dropped: ${miss.join('+')}`, q, `${qq.intent}/${qq.smart?.kind || qq.topic || ''} read ${JSON.stringify(f).slice(0, 140)} scope=${JSON.stringify(qq.scope)}`); continue; }
  // The right number in the answer.
  const nHit = hits.filter(Boolean).length;
  const rr = runsOf(hits);
  const hitGames = games.filter((s, i) => hits[i]);
  const num = (x) => new RegExp(`(^|[^\\d.-])${x}(?!\\d|\\.\\d)`);
  const zeroOk = /\b(no|none|never|zero|0|hasn.t|haven.t|didn.t)\b/i;
  let ok = true; let want = '';
  if (mode === 'count') { want = `${nHit} games`; ok = nHit ? num(nHit).test(answer.headline) : zeroOk.test(answer.headline); }
  else if (mode === 'streak') { want = `streak ${rr.best}`; ok = rr.best ? num(rr.best).test(answer.headline) : zeroOk.test(answer.headline); }
  else if (checkN) { want = `${rr.current >= checkN ? 'Yes' : 'No'} (current ${rr.current} vs ${checkN})`; ok = answer.headline.startsWith(rr.current >= checkN ? 'Yes' : 'No') && (rr.current ? num(rr.current).test(answer.headline) : true); }
  else if (mode === 'current') { want = `current ${rr.current}`; ok = rr.current ? num(rr.current).test(answer.headline) : zeroOk.test(answer.headline) || /\bnot\b|isn.t|aren.t|ended|snapped/i.test(answer.headline); }
  else { const s = mode === 'last' ? hitGames.at(-1) : hitGames[0]; want = `${mode} ${fmtGame(s)} wk${s.g.week} ${s.g.season}`; ok = text.includes(s.g.date) || (new RegExp(`\\bweek ${s.g.week}\\b`, 'i').test(text) && text.includes(String(s.g.season))); }
  if (!ok) fail(`wrong ${mode === 'count' ? 'count' : checkN ? 'yes/no' : mode}${pcK ? ' (play condition)' : ''}${both ? ' (two marks)' : ''}`, q, `wanted ${want}; ${qq.intent}/${qq.smart?.kind || qq.topic || ''}: ${answer.headline.slice(0, 130)}`);
}
const lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 4))) lines.push(`    ${l}`); }
console.log(lines.join('\n'));
if (process.env.SAMPLE) console.log('\n# sample answers\n' + sample.join('\n'));
const failedQ = new Set([...fails.values()].flat().map((l) => l.split('  →  ')[0])).size;
console.log(`\n${total - failedQ}/${total} threshold and streak questions passed (${((100 * (total - failedQ)) / total).toFixed(1)}%)`);
