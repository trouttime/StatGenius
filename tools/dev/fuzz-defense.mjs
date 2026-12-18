// Defenses under conditions: team defenses ("how do the Lions defend the run on 3rd and short in the cold") and individual
// defenders ("Hutchinson pressures on the road in the 4th quarter when leading") with 1-4 stacked conditions, said from the
// defense's side. Rules: the right subject, read as a defense, every planted condition in what the bot read, run/pass kept,
// and every play the answer counted really fits each condition from the DEFENSE's side (venue, score, down, quarter, zone).
//   DATA=/home/claude/nfl node tools/dev/fuzz-defense.mjs [count]      SHOW=10 for more examples per failure kind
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
const season = String((await read('data/meta/manifest.json')).latest.season);
const P = meta.rows.map((r) => Object.fromEntries(meta.cols.map((c, i) => [c, r[i]])));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const CITY = { DET: 'Detroit', GB: 'Green Bay', CHI: 'Chicago', MIN: 'Minnesota', PHI: 'Philly', DAL: 'Dallas', BUF: 'Buffalo', BAL: 'Baltimore', PIT: 'Pittsburgh', SEA: 'Seattle', DEN: 'Denver', CLE: 'Cleveland', HOU: 'Houston', MIA: 'Miami' };
const DEFPOS = new Set(['LB', 'DB', 'CB', 'DE', 'DT', 'DL', 'SAF', 'OLB', 'S', 'FS', 'ILB', 'NT', 'MLB']);
const RUSH = new Set(['DE', 'DT', 'DL', 'OLB', 'NT']);
// def[season] = [tackles, solo, sacks, ...]
const defenders = P.filter((p) => DEFPOS.has(p.pos) && p.def?.[season] && (p.def[season][0] >= 30 || p.def[season][2] >= 3));
const rushers = defenders.filter((p) => RUSH.has(p.pos) && p.def[season][2] >= 3);
const sameLast = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && (x.def?.[season] || (x.vol || 0) > 20)).length;
const nameOf = (p) => (sameLast(p) === 1 && Math.random() < 0.5 ? p.lname : Math.random() < 0.15 ? p.name.toLowerCase() : p.name);

// Each condition: phrases said from the defense's side, what the reading must contain, and (where it can be checked play by
// play) a test of a counted play from the defense's side. `side` marks the score words, which flip between offense and defense.
const C = [
  { k: 'cold', say: ['in the cold', 'under 40 degrees', 'in cold weather'], ok: (f) => f.tempMax != null, test: (p, f) => p.tempF != null && p.tempF <= f.tempMax },
  { k: 'wind', say: ['in the wind', 'when it is windy'], ok: (f) => f.windMin != null },
  { k: 'roof', say: ['indoors', 'in a dome', 'outdoors'], ok: (f) => f.roof != null },
  { k: 'prime', say: ['in primetime', 'in night games', 'under the lights'], ok: (f) => f.primetime != null || f.kickoff != null },
  { k: 'home', say: ['at home', 'at home', 'in home games'], ok: (f) => f.home === true, test: (p) => !p.isHome },
  { k: 'road', say: ['on the road', 'in road games', 'away from home'], ok: (f) => f.home === false, test: (p) => p.isHome },
  { k: 'div', say: ['in division games', 'against division opponents'], ok: (f) => f.division != null, test: (p) => p.division },
  { k: 'month', say: ['in december', 'in november', 'late in the season'], ok: (f) => f.month != null },
  { k: 'd3s', say: ['on 3rd and short', 'on third and short'], ok: (f) => f.down === 3 && f.toGoMax != null, test: (p) => p.down === 3 && p.toGo <= 3 },
  { k: 'd3l', say: ['on 3rd and long', 'on third and long'], ok: (f) => f.down === 3 && f.toGoMin != null, test: (p) => p.down === 3 && p.toGo >= 7 },
  { k: 'd3', say: ['on 3rd down', 'on third down', 'on 3rd downs'], ok: (f) => f.down === 3, test: (p) => p.down === 3 },
  { k: 'd1', say: ['on 1st down', 'on first down', 'on early downs'], ok: (f) => f.down != null, test: (p) => p.down === 1 || p.down === 2 },
  { k: 'zone', say: ['in the red zone', 'inside the 20', 'inside the 10'], ok: (f) => f.redZone != null || f.insideYd != null, test: (p) => p.yardline100 <= 20 },
  { k: 'q4', say: ['in the 4th quarter', 'in the fourth quarter', 'in the 4th'], ok: (f) => f.quarter === 4 || (Array.isArray(f.quarter) && f.quarter.includes(4)), test: (p) => p.quarter === 4 },
  { k: 'h1', say: ['in the first half', 'in the 1st half'], ok: (f) => f.half === 1 || (Array.isArray(f.quarter) && f.quarter.join() === '1,2'), test: (p) => p.quarter <= 2 },
  { k: 'h2', say: ['in the second half', 'after halftime'], ok: (f) => f.half === 2 || (Array.isArray(f.quarter) && f.quarter.join() === '3,4'), test: (p) => p.quarter >= 3 },
  { k: 'lead', say: ['when leading', 'when they are ahead', 'with a lead', 'when they are winning'], ok: (f) => f.scoreState === 'leading' || f.leadBy != null, test: (p) => p.scoreDiff < 0 },
  { k: 'trail', say: ['when trailing', 'when they are behind', 'when losing', 'when they are down'], ok: (f) => f.scoreState === 'trailing' || f.trailBy != null, test: (p) => p.scoreDiff > 0 },
  { k: 'up7', say: ['when up by 7 or more', 'when leading by 7 or more', 'when they lead by 7+'], ok: (f) => f.leadBy >= 7, test: (p) => p.scoreDiff <= -7 },
  { k: 'close', say: ['in one-score games', 'in close games', 'when it is a one score game'], ok: (f) => f.closeGame != null, test: (p) => Math.abs(p.scoreDiff) <= 8 },
  { k: 'tied', say: ['when the score is tied', 'in a tie game'], ok: (f) => f.scoreState === 'tied', test: (p) => p.scoreDiff === 0 },
  { k: 'gun', say: ['against shotgun', 'against the shotgun'], ok: (f) => f.shotgun != null, test: (p) => p.shotgun === true },
  { k: 'after', say: ['after a sack', 'after a big play', 'after a first down'], ok: (f) => f.after != null },
];
const CLASH = [['home', 'road'], ['lead', 'trail', 'up7', 'tied', 'close'], ['d3s', 'd3l', 'd3', 'd1'], ['q4', 'h1', 'h2'], ['zone']];
const clash = (a, b) => a === b || CLASH.some((g) => g.includes(a) && g.includes(b)) || (a === 'close' && b === 'up7');
const conds = (n) => { const out = []; for (const c of [...C].sort(() => Math.random() - 0.5)) { if (out.length >= n) break; if (out.some((o) => clash(o.k, c.k))) continue; out.push(c); } return out; };

// Team defense: phrase(nick, conditions) → { q, type } where type is 'run' | 'pass' | null.
const TEAM = [
  (t, c) => ({ q: `how do the ${t} defend the run ${c}`, type: 'run' }),
  (t, c) => ({ q: `${t} run defense ${c}`, type: 'run' }),
  (t, c) => ({ q: `how well do the ${t} stop the run ${c}`, type: 'run' }),
  (t, c) => ({ q: `yards per carry allowed by the ${t} ${c}`, type: 'run' }),
  (t, c) => ({ q: `how many yards per carry do the ${t} allow ${c}`, type: 'run' }),
  (t, c) => ({ q: `${t} pass defense ${c}`, type: 'pass' }),
  (t, c) => ({ q: `how do the ${t} defend the pass ${c}`, type: 'pass' }),
  (t, c) => ({ q: `completion percentage allowed by the ${t} ${c}`, type: 'pass' }),
  (t, c) => ({ q: `${t} defense ${c}`, type: null }),
  (t, c) => ({ q: `how good is the ${t} defense ${c}`, type: null }),
  (t, c) => ({ q: `what do the ${t} give up ${c}`, type: null }),
  (t, c) => ({ q: `${t} defense epa per play allowed ${c}`, type: null }),
  (t, c) => ({ q: `${t} defensive success rate ${c}`, type: null }),
  (t, c) => ({ q: `how many sacks do the ${t} get ${c}`, type: null, sacks: true }),
  (t, c) => ({ q: `${t} D ${c} how good`, type: null }),
];
const PLAYER = [
  (n, c) => ({ q: `${n} sacks ${c}`, stat: 'sack' }),
  (n, c) => ({ q: `how many sacks does ${n} have ${c}`, stat: 'sack' }),
  (n, c) => ({ q: `${n} pressures ${c}`, stat: 'hit' }),
  (n, c) => ({ q: `${n} qb hits ${c}`, stat: 'hit' }),
  (n, c) => ({ q: `how does ${n} rush the passer ${c}`, stat: 'sack' }),
  (n, c) => ({ q: `${n} tackles ${c}`, stat: 'tackle' }),
  (n, c) => ({ q: `how many tackles does ${n} have ${c}`, stat: 'tackle' }),
  (n, c) => ({ q: `how does ${n} do against the run ${c}`, stat: 'tackle', type: 'run' }),
  (n, c) => ({ q: `${n} tackles for loss ${c}`, stat: 'tackle' }),
  (n, c) => ({ q: `${n} stats ${c}`, stat: null }),
];

const N = Number(process.argv[2] || 400);
const fails = new Map(); let total = 0; const sample = [];
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q) => { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: e.stack?.split('\n').slice(0, 2).join(' ') || e.message }; } };

for (let i = 0; i < N; i++) {
  const n = 1 + Math.floor(Math.random() * 4);
  const cs = conds(n);
  const phrases = cs.map((c) => pick(c.say));
  const tail = phrases.join(Math.random() < 0.2 ? ', ' : ' ');
  const isTeam = Math.random() < 0.5;
  let q; let exp;
  if (isTeam) {
    const code = pick(Object.keys(NICK));
    const t = Math.random() < 0.15 && CITY[code] ? CITY[code] : NICK[code];
    exp = { ...pick(TEAM)(t, tail), team: code };
    q = exp.q;
  } else {
    const pass = Math.random() < 0.55;
    const A = pick(pass ? rushers : defenders);
    exp = { ...pick(pass ? PLAYER.slice(0, 5) : PLAYER.slice(5))(nameOf(A), tail), player: A };
    q = exp.q;
  }
  q = q.replace(/\s+/g, ' ').trim();
  total += 1;
  const r = await run(q);
  if (r.error) { fail('crash', q, r.error); continue; }
  const { query: qq, answer } = r;
  if (sample.length < 15 && Math.random() < 0.1) sample.push(`${q}\n    → ${answer.headline}`);
  const f = { ...(qq.filters || {}) };
  for (const v of qq.compare?.values || []) Object.assign(f, v.filters || {});
  const missing = cs.filter((c) => !c.ok(f, qq)).map((c) => c.k);
  if (missing.length) fail(`condition dropped: ${missing.join('+')}`, q, `${qq.intent} read ${JSON.stringify(f).slice(0, 140)}`);
  if (/didn.t understand|i can.t (do|split)/i.test(answer.headline || '')) fail('refused', q, answer.headline.slice(0, 100));
  if (!answer.headline) fail('no answer', q, qq.intent);
  if (exp.team) {
    if (!(qq.subject?.kind === 'team' && qq.subject.id === exp.team)) { fail('wrong team', q, `${qq.intent} subject=${qq.subject?.id || qq.subject?.name}`); continue; }
    if (qq.role !== 'defense' && qq.side !== 'defense' && !qq.words?.defense) fail('not read as defense', q, `${qq.intent} role=${qq.role} ${answer.headline.slice(0, 80)}`);
    if (exp.type && qq.intent === 'stat' && f.playType !== exp.type) fail(`${exp.type} dropped`, q, `${qq.intent} ${JSON.stringify(f).slice(0, 100)}`);
  } else {
    if (qq.subject?.id !== exp.player.id) { fail('wrong player', q, `${qq.intent} subject=${qq.subject?.name} wanted ${exp.player.name}`); continue; }
    const playLevel = cs.some((c) => !['cold', 'wind', 'roof', 'prime', 'home', 'road', 'div', 'month'].includes(c.k));
    if (playLevel && !/dropbacks|tackles?,|tackles? for loss on|snaps|^No opponent/.test(answer.headline)) fail('defender split not used', q, `${qq.intent} ${answer.headline.slice(0, 90)}`);
    if (exp.type === 'run' && /dropbacks|tackle/.test(answer.headline) && !/against the run/.test(answer.headline)) fail('run dropped', q, answer.headline.slice(0, 90));
  }
  // Every counted play must fit each checkable condition from the defense's side.
  const team = exp.team || null;
  const counted = answer.plays || [];
  for (const c of cs) {
    if (!c.test || !c.ok(f, qq)) continue;
    const bad = counted.filter((p) => (team && p.defense !== team) || !c.test(p, f));
    if (bad.length) { fail(`counted plays break ${c.k}`, q, `${bad.length}/${counted.length} e.g. ${bad[0].offense}@${bad[0].defense} q${bad[0].quarter} d${bad[0].down} sd${bad[0].scoreDiff} home=${bad[0].isHome}`); break; }
  }
  if (team && counted.some((p) => p.defense !== team)) fail('counted another team\'s plays', q, `${counted.length} plays`);
}
let lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 4))) lines.push(`    ${l}`); }
console.log(lines.join('\n'));
if (process.env.SAMPLE) console.log('\n# sample answers\n' + sample.join('\n'));
const failedQ = new Set([...fails.values()].flat().map((l) => l.split('  →  ')[0])).size;
console.log(`\n${total - failedQ}/${total} defense questions fully right (${(100 * (total - failedQ) / total).toFixed(1)}%)`);
