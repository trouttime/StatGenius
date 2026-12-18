// Named games and opponents: "Gibbs vs the Packers on 3rd down", "the last time the Lions played Minnesota", "Goff in week 9 in
// the red zone", "St. Brown in the playoffs when trailing", "the Lions in the Thanksgiving game", "on Monday Night Football".
// Every question is built from a game that really happened (a player's game log or the schedule), so an empty answer is a bug.
// Rules: the right subject; every named game condition and stacked situation in what the bot read (filters, scope); every play
// the answer counted really is from that opponent / week / season / round / holiday / weekday, and fits each situation; a
// "last time" answer counts one game; a non-empty or honestly explained answer; no crash.
//   DATA=/home/claude/nfl node tools/dev/fuzz-games.mjs [count]      SHOW=10 for more examples, SAMPLE=1 for sample answers
import fs from 'node:fs/promises';
import path from 'node:path';
const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);
const { isHoliday } = await import(`${ROOT}/engine/query.js`);
const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const ask = makeAsk({ store: makeStore(read), cfbStore: makeStore(read, 'data/cfb'), followed: () => 'DET', liveFor: async () => null, hometown: async () => null, injuries: async () => [], today: () => new Date('2026-12-17') });
if (process.env.LOG_Q) { const fs0 = await import('node:fs'); const orig = ask.ask; ask.ask = async (q, ...rest) => { fs0.appendFileSync(process.env.LOG_Q, `${q}\n`); return orig(q, ...rest); }; }
const meta = await read('data/meta/players.json');
const G = (await read('data/meta/games.json'));
const GAMES = G.rows.map((r) => Object.fromEntries(G.cols.map((c, i) => [c, r[i]]))).filter((g) => g.hs != null && g.season >= 2015);
const BYID = new Map(GAMES.map((g) => [g.id, g]));
const season = Number((await read('data/meta/manifest.json')).latest.season);
const P = meta.rows.map((r) => Object.fromEntries(meta.cols.map((c, i) => [c, r[i]])));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const CITY = { DET: 'Detroit', GB: 'Green Bay', CHI: 'Chicago', MIN: 'Minnesota', PHI: 'Philadelphia', DAL: 'Dallas', BUF: 'Buffalo', BAL: 'Baltimore', PIT: 'Pittsburgh', SEA: 'Seattle', DEN: 'Denver', CLE: 'Cleveland', MIA: 'Miami', CIN: 'Cincinnati', ATL: 'Atlanta', ARI: 'Arizona', TB: 'Tampa Bay', NO: 'New Orleans', KC: 'Kansas City', IND: 'Indianapolis', TEN: 'Tennessee', JAX: 'Jacksonville', CAR: 'Carolina', SF: 'San Francisco', NE: 'New England' };
const ROUND = { WC: ['in the wild card round', 'in the wild card game'], DIV: ['in the divisional round', 'in the divisional game'], CON: ['in the conference championship', 'in the championship game'], SB: ['in the super bowl'] };
const oppName = (c) => (CITY[c] && Math.random() < 0.3 ? CITY[c] : `the ${NICK[c]}`);
const oppBare = (c) => NICK[c];
const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

// Active skill players with volume, and the games in their log.
const SKILL = P.filter((p) => ['QB', 'RB', 'WR', 'TE'].includes(p.pos) && p.last === season && (p.vol || 0) > (p.pos === 'QB' ? 250 : 120));
const sameLast = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && (x.last >= season - 1) && (x.vol || 0) > 20).length;
const nameOf = (p) => (sameLast(p) === 1 && Math.random() < 0.5 ? p.lname : Math.random() < 0.15 ? p.name.toLowerCase() : p.name);
const logs = new Map();
const logOf = async (id) => { if (!logs.has(id)) { try { logs.set(id, await read(`data/log/${id}.json`)); } catch { logs.set(id, []); } } return logs.get(id); };
const gameOf = (g, team) => ({ ...g, team, opp: g.home === team ? g.away : g.home, atHome: g.home === team, post: g.type !== 'REG' });
const weekday = (g) => new Date(`${g.date}T12:00:00Z`).getUTCDay();

// Named-game conditions. Each makes phrases from a real game and says what the reading must hold and what a counted play must be.
// side: who 'he' / 'they' is. Returns null when the game doesn't fit.
const NAMED = {
  opp: (g, w) => ({ say: pick([`vs ${oppName(g.opp)}`, `against ${oppName(g.opp)}`, `when ${w.subj} ${w.play} ${oppName(g.opp)}`, `facing ${oppName(g.opp)}`, `versus ${oppName(g.opp)}`]),
    ok: (f) => f.opponent === g.opp || (Array.isArray(f.opponent) && f.opponent.includes(g.opp)), test: (p, o) => o.oppOf(p) === g.opp }),
  oppSeason: (g, w) => (g.season !== season ? null : { say: pick([`against ${oppName(g.opp)} this season`, `vs ${oppName(g.opp)} this year`]),
    ok: (f, q) => f.opponent === g.opp && (q.scope?.kind === 'season' && (q.scope.season || season) === season), test: (p, o) => o.oppOf(p) === g.opp && p.season === season }),
  oppLast: (g, w) => ({ say: pick([`the last time ${w.subj} ${w.played} ${oppName(g.opp)}`, `in the last game against ${oppName(g.opp)}`, `last time ${w.subj} faced ${oppName(g.opp)}`, `in ${w.pos} most recent game vs ${oppName(g.opp)}`, `last time against ${oppName(g.opp)}`]),
    ok: (f, q) => f.opponent === g.opp && q.scope?.kind === 'lastN' && q.scope.n === 1, test: (p, o) => o.oppOf(p) === g.opp, games: 1 }),
  oppLastN: (g, w) => { const n = pick([2, 3]); return { say: pick([`in ${w.pos} last ${n} games against ${oppName(g.opp)}`, `over the last ${n} games vs ${oppName(g.opp)}`]),
    ok: (f, q) => f.opponent === g.opp && q.scope?.kind === 'lastN' && q.scope.n === n, test: (p, o) => o.oppOf(p) === g.opp, games: n }; },
  namedGame: (g) => (g.season !== season ? null : { say: pick([`in the ${oppBare(g.opp)} game`, `in the game against ${oppName(g.opp)}`]),
    ok: (f) => f.opponent === g.opp, test: (p, o) => o.oppOf(p) === g.opp }),
  atOpp: (g) => (g.atHome || g.post ? null : { say: pick([`at ${oppName(g.opp)}`, `on the road against ${oppName(g.opp)}`, `away at ${oppName(g.opp)}`]),
    ok: (f) => f.opponent === g.opp && f.home === false, test: (p, o) => o.oppOf(p) === g.opp && !p.isHome }),
  homeOpp: (g) => (!g.atHome || g.post ? null : { say: pick([`at home against ${oppName(g.opp)}`, `at home vs ${oppName(g.opp)}`, `against ${oppName(g.opp)} at home`]),
    ok: (f) => f.opponent === g.opp && f.home === true, test: (p, o) => o.oppOf(p) === g.opp && p.isHome }),
  week: (g) => (g.season !== season || g.post ? null : { say: pick([`in week ${g.week}`, `week ${g.week}`, `in week ${g.week} this season`]),
    ok: (f, q) => f.week === g.week && (!q.scope || q.scope.kind === 'season' && (q.scope.season || season) === season), test: (p) => p.week === g.week && p.season === season, games: 1 }),
  weekYear: (g) => (g.season === season || g.post ? null : { say: pick([`in week ${g.week} of ${g.season}`, `week ${g.week} ${g.season}`, `in ${g.season} week ${g.week}`]),
    ok: (f, q) => f.week === g.week && q.scope?.kind === 'season' && q.scope.season === g.season, test: (p) => p.week === g.week && p.season === g.season, games: 1 }),
  opener: (g) => (g.week !== 1 || g.season !== season ? null : { say: pick(['in the season opener', 'in week 1', 'in the opener', 'in the first game of the season']),
    ok: (f, q) => f.week === 1 && (!q.scope || q.scope.kind === 'season'), test: (p) => p.week === 1 && p.season === season, games: 1 }),
  playoffs: (g) => (!g.post ? null : { say: pick(['in the playoffs', 'in the postseason', 'in playoff games', 'in the playoffs']),
    ok: (f) => f.playoffs === true || !!f.round, test: (p) => p.seasonType !== 'REG' }),
  round: (g) => (!g.post ? null : { say: pick(ROUND[g.type]), ok: (f) => f.round === g.type || (Array.isArray(f.round) && f.round.includes(g.type)), test: (p) => p.seasonType === g.type }),
  thanksgiving: (g) => (!isHoliday(g.date, 'thanksgiving') ? null : { say: pick(['on thanksgiving', 'in the thanksgiving game', 'on thanksgiving day', 'in thanksgiving games']),
    ok: (f) => f.holiday === 'thanksgiving', test: (p) => isHoliday(p.date, 'thanksgiving') }),
  christmas: (g) => (!isHoliday(g.date, 'christmas') ? null : { say: pick(['on christmas', 'in the christmas game', 'on christmas day']),
    ok: (f) => f.holiday === 'christmas', test: (p) => isHoliday(p.date, 'christmas') }),
  mnf: (g) => (weekday(g) !== 1 || g.post ? null : { say: pick(['on monday night football', 'on monday night', 'on mnf', 'in monday night games']),
    ok: (f) => f.weekday === 1, test: (p) => p.weekday === 1 }),
  snf: (g) => (weekday(g) !== 0 || !(g.time >= '19:00') || g.post ? null : { say: pick(['on sunday night football', 'on sunday night', 'on snf', 'in sunday night games']),
    ok: (f) => f.weekday === 0 && (f.primetime || f.kickoff === 'night'), test: (p) => p.weekday === 0 && p.primetime }),
  oppYear: (g) => (g.season === season ? null : { say: pick([`against ${oppName(g.opp)} in ${g.season}`, `vs ${oppName(g.opp)} in ${g.season}`, `in ${g.season} against ${oppName(g.opp)}`]),
    ok: (f, q) => f.opponent === g.opp && q.scope?.kind === 'season' && q.scope.season === g.season, test: (p, o) => o.oppOf(p) === g.opp && p.season === g.season }),
  bothGames: (g) => (g.season !== season || g.post ? null : { say: pick([`in both games against ${oppName(g.opp)} this season`, `in the games against ${oppName(g.opp)} this year`]),
    ok: (f, q) => f.opponent === g.opp && q.scope?.kind === 'season' && (q.scope.season || season) === season, test: (p, o) => o.oppOf(p) === g.opp && p.season === season }),
  weekOpp: (g) => (g.season !== season || g.post ? null : { say: pick([`in week ${g.week} against ${oppName(g.opp)}`, `vs ${oppName(g.opp)} in week ${g.week}`]),
    ok: (f) => f.opponent === g.opp && f.week === g.week, test: (p, o) => o.oppOf(p) === g.opp && p.week === g.week && p.season === season, games: 1 }),
  hosted: (g, w) => (g.post ? null : g.atHome ? { say: pick([`when ${w.subj} hosted ${oppName(g.opp)}`, `when ${oppName(g.opp)} came to town`]), ok: (f) => f.opponent === g.opp && f.home === true, test: (p, o) => o.oppOf(p) === g.opp && p.isHome }
    : { say: pick([`when ${w.subj} visited ${oppName(g.opp)}`, `when ${w.subj} went to ${CITY[g.opp] || oppName(g.opp)}`]), ok: (f) => f.opponent === g.opp && f.home === false, test: (p, o) => o.oppOf(p) === g.opp && !p.isHome }),
  playoffOpp: (g) => (!g.post ? null : { say: pick([`in the playoffs against ${oppName(g.opp)}`, `vs ${oppName(g.opp)} in the postseason`, `in the playoff game against ${oppName(g.opp)}`]),
    ok: (f) => f.opponent === g.opp && (f.playoffs || f.round), test: (p, o) => o.oppOf(p) === g.opp && p.seasonType !== 'REG' }),
  roundOpp: (g) => (!g.post ? null : { say: `${pick(ROUND[g.type])} against ${oppName(g.opp)}`, ok: (f) => f.opponent === g.opp && f.round === g.type, test: (p, o) => o.oppOf(p) === g.opp && p.seasonType === g.type }),
  yearPlayoffs: (g) => (!g.post ? null : { say: pick([`in the ${g.season} playoffs`, `in the playoffs in ${g.season}`, `in the ${g.season} postseason`]),
    ok: (f, q) => (f.playoffs || f.round) && q.scope?.kind === 'season' && q.scope.season === g.season, test: (p) => p.seasonType !== 'REG' && p.season === g.season }),
  lastYearGame: (g) => (g.season !== season - 1 || g.post ? null : { say: pick([`in the ${oppBare(g.opp)} game last season`, `against ${oppName(g.opp)} last year`]),
    ok: (f, q) => f.opponent === g.opp && q.scope?.kind === 'season' && q.scope.season === season - 1, test: (p, o) => o.oppOf(p) === g.opp && p.season === season - 1 }),
  tnf: (g) => (weekday(g) !== 4 || g.post || isHoliday(g.date, 'thanksgiving') ? null : { say: pick(['on thursday night football', 'on thursday night', 'on tnf', 'in thursday night games']),
    ok: (f) => f.weekday === 4, test: (p) => p.weekday === 4 }),
};
const PAIRS = [['opp'], ['opp'], ['oppLast'], ['oppLast'], ['oppLastN'], ['oppSeason'], ['namedGame'], ['atOpp'], ['homeOpp'], ['week'], ['week'], ['weekYear'], ['opener'],
  ['playoffs'], ['round'], ['thanksgiving'], ['christmas'], ['mnf'], ['snf'], ['tnf'], ['opp', 'playoffs'], ['opp', 'thanksgiving'],
  ['oppYear'], ['oppYear'], ['bothGames'], ['weekOpp'], ['weekOpp'], ['hosted'], ['hosted'], ['playoffOpp'], ['roundOpp'], ['yearPlayoffs'], ['lastYearGame'], ['own']];

// Situations from the offense's side, stacked on top.
const S = [
  { k: 'd3', say: ['on 3rd down', 'on third down'], ok: (f) => f.down === 3, test: (p) => p.down === 3 },
  { k: 'd3l', say: ['on 3rd and long'], ok: (f) => f.down === 3 && f.toGoMin != null, test: (p) => p.down === 3 && p.toGo >= 7 },
  { k: 'rz', say: ['in the red zone', 'inside the 20'], ok: (f) => f.redZone != null, test: (p) => p.yardline100 <= 20 },
  { k: 'q4', say: ['in the 4th quarter', 'in the fourth quarter', 'in the 4th'], ok: (f) => f.quarter === 4, test: (p) => p.quarter === 4 },
  { k: 'h1', say: ['in the first half', 'in the 1st half'], ok: (f) => f.half === 1, test: (p) => p.quarter <= 2 },
  { k: 'h2', say: ['in the second half', 'after halftime'], ok: (f) => f.half === 2, test: (p) => p.quarter >= 3 && p.quarter <= 4 },
  { k: 'lead', say: ['when leading', 'with a lead', 'when they were ahead'], ok: (f) => f.scoreState === 'leading', test: (p) => p.scoreDiff > 0 },
  { k: 'trail', say: ['when trailing', 'when behind', 'when they were losing'], ok: (f) => f.scoreState === 'trailing', test: (p) => p.scoreDiff < 0 },
  { k: 'd1', say: ['on 1st down', 'on first down'], ok: (f) => f.down === 1, test: (p) => p.down === 1 },
  { k: 'gun', say: ['out of the shotgun', 'in shotgun'], ok: (f) => f.shotgun === true, test: (p) => p.shotgun === true },
];
const SCLASH = [['d3', 'd3l', 'd1'], ['q4', 'h1', 'h2'], ['lead', 'trail']];
const sits = (n) => { const out = []; for (const c of [...S].sort(() => Math.random() - 0.5)) { if (out.length >= n) break; if (out.some((o) => o.k === c.k || SCLASH.some((g) => g.includes(o.k) && g.includes(c.k)))) continue; out.push(c); } return out; };

const QS = {
  QB: [(n, c) => `${n} passing yards ${c}`, (n, c) => `how did ${n} play ${c}`, (n, c) => `${n} stats ${c}`, (n, c) => `how many touchdown passes did ${n} throw ${c}`,
    (n, c) => `${n} completion percentage ${c}`, (n, c) => `${c} how did ${n} do`, (n, c) => `${n} passer rating ${c}`, (n, c) => `what did ${n} do ${c}`],
  RB: [(n, c) => `${n} rushing yards ${c}`, (n, c) => `${n} yards per carry ${c}`, (n, c) => `how did ${n} run ${c}`, (n, c) => `${n} carries ${c}`, (n, c) => `${n} stats ${c}`,
    (n, c) => `${c}, how did ${n} do`, (n, c) => `how many yards did ${n} have ${c}`],
  REC: [(n, c) => `${n} receiving yards ${c}`, (n, c) => `${n} catches ${c}`, (n, c) => `how many targets did ${n} get ${c}`, (n, c) => `${n} stats ${c}`, (n, c) => `${c} ${n} numbers`,
    (n, c) => `how did ${n} do ${c}`],
  TEAM: [(t, c) => `how did the ${t} offense do ${c}`, (t, c) => `${t} rushing yards ${c}`, (t, c) => `how do the ${t} run the ball ${c}`, (t, c) => `${t} passing ${c}`,
    (t, c) => `${t} yards per play ${c}`, (t, c) => `${c} how did the ${t} run the ball`, (t, c) => `${t} offense ${c}`],
};

const N = Number(process.argv[2] || 400);
const fails = new Map(); let total = 0; const sample = [];
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q) => { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: e.stack?.split('\n').slice(0, 2).join(' ') || e.message }; } };

let tries = 0;
while (total < N && tries < N * 20) {
  tries += 1;
  const names = pick(PAIRS);
  const isTeam = Math.random() < 0.3;
  let g; let player = null; let team;
  if (isTeam) {
    team = pick(Object.keys(NICK));
    const own = GAMES.filter((x) => x.home === team || x.away === team);
    g = gameOf(Math.random() < 0.6 ? pick(own.filter((x) => x.season === season)) : pick(own), team);
  } else {
    player = pick(SKILL);
    const log = (await logOf(player.id)).filter((r) => BYID.has(r[0]));
    if (!log.length) continue;
    const row = Math.random() < 0.6 && log.some((r) => r[0].startsWith(String(season))) ? pick(log.filter((r) => r[0].startsWith(String(season)))) : pick(log);
    team = row[1]; g = gameOf(BYID.get(row[0]), team);
  }
  const w = isTeam ? { subj: 'they', play: 'play', played: 'played', pos: 'their' } : { subj: 'he', play: 'plays', played: 'played', pos: 'his' };
  // "When the Lions played the Packers, how did Gibbs do": his own team is named too, and must not become the opponent.
  const own = names[0] === 'own';
  if (own && (isTeam || !NICK[team] || g.post)) continue;
  const named = own ? [{ say: '', ok: (f) => f.opponent === g.opp, test: (p, o) => o.oppOf(p) === g.opp }] : names.map((k) => NAMED[k](g, w));
  if (named.some((x) => !x)) continue;
  // opp + playoffs: only when this game was a playoff game against them, which it is (g.post checked by playoffs).
  const ss = sits(Math.floor(Math.random() * 3));
  const parts = [...named.map((x) => x.say), ...ss.map((s) => pick(s.say))].sort(() => Math.random() - 0.5);
  const tail = parts.join(Math.random() < 0.15 ? ', ' : ' ');
  let q;
  if (isTeam) q = pick(QS.TEAM)(Math.random() < 0.15 && CITY[team] ? CITY[team] : NICK[team], tail);
  else if (own) {
    const ss2 = ss.map((x) => pick(x.say)).join(' ');
    const lead = pick([`when the ${NICK[team]} played ${oppName(g.opp)}`, `the last time the ${NICK[team]} played ${oppName(g.opp)}`, `in the ${NICK[team]} game against ${oppName(g.opp)}`, `when the ${NICK[team]} faced ${oppName(g.opp)}`]);
    q = pick([`${lead} ${ss2}, how did ${nameOf(player)} do`, `how did ${nameOf(player)} do ${lead} ${ss2}`, `${nameOf(player)} stats ${ss2} ${lead}`]);
  } else q = pick(QS[player.pos === 'QB' ? 'QB' : player.pos === 'RB' ? 'RB' : 'REC'])(nameOf(player), tail);
  q = q.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  total += 1;
  const r = await run(q);
  if (r.error) { fail('crash', q, r.error); continue; }
  const { query: qq, answer } = r;
  if (sample.length < 20 && Math.random() < 0.08) sample.push(`${q}\n    → ${answer.headline}`);
  const f = { ...(qq.filters || {}) };
  for (const v of qq.compare?.values || []) Object.assign(f, v.filters || {});
  const missN = names.filter((k, i) => !named[i].ok(f, qq));
  const missS = ss.filter((s) => !s.ok(f)).map((s) => s.k);
  if (missN.length || missS.length) fail(`condition dropped: ${[...missN, ...missS].join('+')}`, q, `${qq.intent} read ${JSON.stringify(f).slice(0, 150)} scope=${JSON.stringify(qq.scope)}`);
  if (!answer.headline) { fail('no answer', q, qq.intent); continue; }
  if (/didn.t understand|not sure what/i.test(answer.headline)) fail('not understood', q, answer.headline.slice(0, 100));
  if (/\bNaN\b|undefined|null\b|\[object/.test(answer.headline + (answer.line || ''))) fail('broken text', q, answer.headline.slice(0, 120));
  if (isTeam) { if (!(qq.subject?.kind === 'team' && qq.subject.id === team)) { fail('wrong team', q, `${qq.intent} subject=${qq.subject?.id || qq.subject?.name} wanted ${team}`); continue; } }
  else if (qq.subject?.id !== player.id) { fail('wrong player', q, `${qq.intent} subject=${qq.subject?.name} wanted ${player.name}`); continue; }
  const counted = answer.plays || [];
  if (qq.intent === 'fact' && qq.topic === 'result') fail('game result instead of stats', q, answer.headline.slice(0, 90));
  // The game really happened and the subject played in it, so nothing counted means a wrong reading or a lost game.
  const plain = !/\b(no |none|didn.t|hasn.t|never|not |can.t|zero)\b/i.test(answer.headline);
  if (!counted.length && /\b0 (yards|carries|catches|targets|of 0|passes|plays)\b|: 0\b|\b0\.0 (yards|a carry)/.test(answer.headline) && plain) fail('empty answer', q, `${qq.intent} ${answer.headline.slice(0, 100)}`);
  // A player's plays are his offense's snaps (he may have changed teams since); a team's are its own snaps.
  const oppOf = (p) => (player ? p.defense : p.offense === team ? p.defense : p.offense);
  const o = { oppOf };
  const all = [...named, ...ss];
  for (const c of all) {
    if (!c.test || !c.ok(f, qq)) continue;
    const bad = counted.filter((p) => !c.test(p, o));
    if (bad.length) { fail(`counted plays break ${names.find((k, i) => named[i] === c) || c.k}`, q, `${bad.length}/${counted.length} e.g. ${bad[0].season} wk${bad[0].week} ${bad[0].offense}@${bad[0].defense} q${bad[0].quarter} d${bad[0].down}`); break; }
  }
  const nGames = new Set(counted.map((p) => p.gameId)).size;
  const want = named.find((x) => x.games)?.games;
  if (want && nGames > want && named.every((x, i) => x.ok(f, qq))) fail('too many games counted', q, `${nGames} games, wanted ≤ ${want}`);
}
const lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 4))) lines.push(`    ${l}`); }
console.log(lines.join('\n'));
if (process.env.SAMPLE) console.log('\n# sample answers\n' + sample.join('\n'));
const failedQ = new Set([...fails.values()].flat().map((l) => l.split('  →  ')[0])).size;
console.log(`\n${total - failedQ}/${total} named-game questions fully right (${(100 * (total - failedQ) / total).toFixed(1)}%)`);
