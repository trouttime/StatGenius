// Layered questions: a subject (team, player, or "which team"), a measure, and 1-4 planted conditions
// (weather, day, kickoff window, roof, surface, venue, opponent kind, season timing, down & distance, field zone, quarter,
// score, formation, direction, the play before). Every planted condition must show up in what the bot read.
//   DATA=/home/claude/nfl node tools/dev/fuzz2.mjs [count]
import fs from 'node:fs/promises';
import path from 'node:path';
const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);
const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const ask = makeAsk({ store: makeStore(read), cfbStore: makeStore(read, 'data/cfb'), followed: () => 'DET', liveFor: async () => null, hometown: async () => null, injuries: async () => [], today: () => new Date('2026-12-17') });
if (process.env.LOG_Q) { const fs0 = await import('node:fs'); const orig = ask.ask; ask.ask = async (q, ...rest) => { fs0.appendFileSync(process.env.LOG_Q, `${q}\n`); return orig(q, ...rest); }; }
const meta = await read('data/meta/players.json');
const season = (await read('data/meta/manifest.json')).latest.season;
const sf = await read(`data/season/${season}.json`);
const P = meta.rows.map((r) => Object.fromEntries(meta.cols.map((c, i) => [c, r[i]])));
const vol = new Map(); for (const [id, , , , s] of sf.players) vol.set(id, (s.att || 0) + (s.car || 0) + (s.tgt || 0));
const uniqueLast = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && (vol.get(x.id) || 0) > 20).length === 1;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const players = { QB: [], RB: [], WR: [], TE: [] };
for (const p of P) if (players[p.pos] && (vol.get(p.id) || 0) > (p.pos === 'QB' ? 200 : 60)) players[p.pos].push(p);

// Conditions: phrases, the filter key(s) they must produce, and which subjects they make sense for.
const C = [
  { k: 'cold', say: ['in the cold', 'under 40 degrees', 'in cold weather', 'when it is below 35 degrees'], ok: (f) => f.tempMax != null, game: true },
  { k: 'warm', say: ['over 80 degrees', 'in warm weather', 'when it is above 75 degrees'], ok: (f) => f.tempMin != null, game: true },
  { k: 'wind', say: ['in the wind', 'when it is windy', 'with wind over 15'], ok: (f) => f.windMin != null, game: true },
  { k: 'roof', say: ['indoors', 'in a dome', 'outdoors'], ok: (f) => f.roof != null, game: true },
  { k: 'surface', say: ['on grass', 'on turf'], ok: (f) => f.surface != null, game: true },
  { k: 'prime', say: ['in primetime', 'in night games', 'under the lights'], ok: (f) => f.primetime != null, game: true },
  { k: 'day', say: ['on thursdays', 'on monday night', 'on sundays'], ok: (f) => f.weekday != null || f.primetime != null, game: true },
  { k: 'kick', say: ['in 1pm games', 'in early games', 'in the late afternoon window', 'in 4pm games'], ok: (f) => f.kickoff != null, game: true },
  { k: 'venue', say: ['at home', 'on the road', 'in road games'], ok: (f) => f.home != null, game: true },
  { k: 'div', say: ['in division games', 'against division opponents'], ok: (f) => f.division != null, game: true },
  { k: 'month', say: ['in december', 'late in the season', 'early in the season', 'in november'], ok: (f) => f.month != null, game: true },
  { k: 'down', say: ['on 3rd down', 'on 1st down', 'on 2nd and long', 'on 3rd and short', 'on 3rd and long'], ok: (f) => f.down != null },
  { k: 'zone', say: ['in the red zone', 'inside the 10', 'in the red zone'], ok: (f) => f.redZone != null || f.insideYd != null },
  { k: 'qtr', say: ['in the 4th quarter', 'in the first half', 'in the second half', 'in the 2nd quarter'], ok: (f) => f.quarter != null || f.half != null },
  { k: 'score', say: ['when trailing', 'when leading', 'when the score is tied', 'when trailing by 7 or more', 'in one-score games'], ok: (f) => f.scoreState != null || f.trailBy != null || f.leadBy != null || f.closeGame != null },
  { k: 'form', say: ['from shotgun', 'under center', 'in no huddle'], ok: (f) => f.shotgun != null || f.noHuddle != null },
  { k: 'after', say: ['after a sack', 'after an incomplete pass', 'after a big play', 'after a first down'], ok: (f) => f.after != null },
];
const RUNDIR = { k: 'dir', say: ['to the left', 'up the middle', 'to the right', 'outside'], ok: (f, q) => f.runLocation != null || f.runGap != null || q.dir != null };
const TEAM_MEASURES = ['run the ball', 'rushing yards per carry', 'yards per play', 'success rate', 'passing yards per attempt', 'epa per play', 'completion percentage', 'big plays'];
const LEAGUE_Q = ['which team runs the ball best', 'which team has the best yards per play', 'what team is the best', 'who has the best run game', 'which offense is most efficient', 'which team passes best', 'which defense is best'];

const N = Number(process.argv[2] || 600);
const fails = new Map(); let total = 0;
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q) => { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: e.stack?.split('\n').slice(0, 2).join(' ') || e.message }; } };
const conds = (n, forPlayer) => { const pool = [...C].sort(() => Math.random() - 0.5); const out = []; for (const c of pool) { if (out.length >= n) break; if (out.some((o) => o.k === c.k || (['cold', 'warm'].includes(o.k) && ['cold', 'warm'].includes(c.k)))) continue; out.push(c); } return out; };
const sayAll = (cs) => cs.map((c) => pick(c.say));

for (let i = 0; i < N; i++) {
  const kind = Math.random();
  const n = 1 + Math.floor(Math.random() * 4);
  const cs = conds(n);
  const phrases = sayAll(cs);
  let q; let expect = {};
  if (kind < 0.35) {
    const code = pick(Object.keys(NICK)); const nick = NICK[code];
    const m = pick(TEAM_MEASURES);
    const runDir = /run/.test(m) && Math.random() < 0.4;
    if (runDir) { cs.push(RUNDIR); phrases.push(pick(RUNDIR.say)); }
    q = pick([`how well do the ${nick} ${m.startsWith('run') ? m : `do in ${m}`} ${phrases.join(' ')}`, `${nick} ${m} ${phrases.join(' ')}`, `how good are the ${nick} at ${m.replace('run the ball', 'running the ball')} ${phrases.join(' ')}`, `${phrases[0]} what is the ${nick} ${m} ${phrases.slice(1).join(' ')}`]);
    expect = { team: code };
  } else if (kind < 0.75) {
    const pos = pick(Object.keys(players)); const A = pick(players[pos]);
    const name = uniqueLast(A) && Math.random() < 0.5 ? A.lname.toLowerCase() : A.name;
    const m = { QB: ['completion percentage', 'passer rating', 'yards per attempt', 'epa per dropback', 'touchdowns'], RB: ['yards per carry', 'success rate', 'rushing yards', 'big runs'], WR: ['yards per target', 'catch rate', 'receiving yards', 'targets'], TE: ['yards per target', 'catches', 'receiving yards'] }[pos];
    const mm = pick(m);
    if (pos === 'RB' && Math.random() < 0.4) { cs.push(RUNDIR); phrases.push(pick(RUNDIR.say)); }
    q = pick([`${name} ${mm} ${phrases.join(' ')}`, `how does ${name} do ${phrases.join(' ')}`, `what is ${name}'s ${mm} ${phrases.join(' ')}`, `${phrases[0]}, ${name} ${mm} ${phrases.slice(1).join(' ')}`]);
    expect = { player: A.id };
  } else {
    q = `${pick(LEAGUE_Q)} ${phrases.join(' ')}`;
    expect = { league: true };
  }
  q = q.replace(/\s+/g, ' ').trim();
  total += 1;
  const r = await run(q);
  if (r.error) { fail('crash', q, r.error); continue; }
  const { query: qq, answer } = r;
  const f = { ...(qq.filters || {}) };
  // A breakdown or split can carry a condition as its columns.
  for (const v of qq.compare?.values || []) Object.assign(f, v.filters || {});
  if (expect.team && !(qq.subject?.kind === 'team' && qq.subject.id === expect.team)) fail('wrong team', q, `${qq.intent} subject=${qq.subject?.id || qq.subject?.name}`);
  if (expect.player && qq.subject?.id !== expect.player) fail('wrong player', q, `${qq.intent} subject=${qq.subject?.name}`);
  if (expect.league && !(qq.league || qq.intent === 'teamboard' || /lead|which|best/.test(answer.headline.toLowerCase()) && /\d+(st|nd|rd|th) of|leads|best/.test(answer.headline))) fail('league question not ranked across teams', q, `${qq.intent} ${answer.headline.slice(0, 90)}`);
  const missing = cs.filter((c) => !c.ok(f, qq)).map((c) => c.k);
  if (missing.length) fail(`condition dropped: ${missing.join('+')}`, q, `${qq.intent} read ${JSON.stringify(f).slice(0, 150)}`);
  if (/didn.t understand|i can.t (do|split)/i.test(answer.headline)) fail('refused', q, answer.headline.slice(0, 100));
}
let bad = 0; const lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { bad += list.length; lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 4))) lines.push(`    ${l}`); }
console.log(lines.join('\n'));
const failedQ = new Set([...fails.values()].flat().map((l) => l.split('  →  ')[0])).size;
console.log(`\n${total - failedQ}/${total} layered questions fully read (${(100 * (total - failedQ) / total).toFixed(1)}%)`);
