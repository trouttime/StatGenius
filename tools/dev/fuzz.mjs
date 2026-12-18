// Generated questions about real players, checked against rules that must always hold, instead of a list of answers I wrote.
//   DATA=/home/claude/nfl node tools/dev/fuzz.mjs [count]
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
const season = JSON.parse(await fs.readFile(path.join(DATA, 'data/meta/manifest.json'))).latest.season;
const seasonFile = await read(`data/season/${season}.json`);
const cols = meta.cols; const P = meta.rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
const byId = new Map(P.map((p) => [p.id, p]));
// Active skill players with real volume this season, every team.
const vol = new Map();
for (const [id, , pos, , s] of seasonFile.players) vol.set(id, (s.att || 0) + (s.car || 0) + (s.tgt || 0));
const pool = (pos, n) => P.filter((p) => p.pos === pos && (vol.get(p.id) || 0) > (pos === 'QB' ? 150 : 40)).sort(() => Math.random() - 0.5).slice(0, n);
const groups = { QB: pool('QB', 14), RB: pool('RB', 18), WR: pool('WR', 18), TE: pool('TE', 10) };
const STAT = { QB: ['passing yards', 'touchdowns', 'completion percentage', 'stats'], RB: ['rushing yards', 'yards per carry', 'stats', 'carries'], WR: ['receiving yards', 'catches', 'targets', 'stats'], TE: ['receiving yards', 'catches', 'stats'] };
const SCOPES = ['', ' last game', ' last week', ' this season', ' last 3 games', ' in week 12', ' since 2024'];
const nameForms = (p) => [p.name, p.lname, p.name.toLowerCase(), p.lname.toLowerCase()];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const last = (p) => p.lname.toLowerCase().replace(/[^a-z]/g, '').slice(0, 5);
const unique = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && (vol.get(x.id) || 0) > 20).length === 1;
const said = (txt) => txt.toLowerCase().replace(/[^a-z]/g, '');

const N = Number(process.argv[2] || 600);
const TEAMS = [...new Set(P.filter((p) => p.last === season && p.team).map((p) => p.team))];
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LAR: 'rams', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const defenders = P.filter((p) => ['DE', 'DT', 'LB', 'OLB', 'CB', 'S', 'FS', 'SS'].includes(p.pos) && p.last === season && p.def && p.def[String(season)] && p.def[String(season)][0] > 25);
const fails = new Map(); let total = 0;
const fail = (kind, q, why) => { if (!fails.has(kind)) fails.set(kind, []); fails.get(kind).push(`${q}  →  ${why}`); };
async function run(q) { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: e.message }; } }

for (let i = 0; i < N; i++) {
  const pos = pick(Object.keys(groups)); const list = groups[pos];
  const A = pick(list); let B = pick(list); while (B === A) B = pick(list);
  const s = pick(SCOPES); const stat = pick(STAT[pos]);
  const a = pick(nameForms(A)); const b = pick(nameForms(B));
  const family = Math.random();
  if (family < 0.18) {
    // Teams: the named team must be the subject, and the answer non-empty.
    const code = pick(TEAMS.filter((c) => NICK[c])); const nick = NICK[code];
    const q = pick([`${nick} rushing yards${s}`, `how are the ${nick} doing${s}`, `${nick} 3rd down conversion rate${s}`, `${nick} points per game${s}`, `why are the ${nick} good`, `what is the ${nick} biggest weakness`, `${nick} red zone touchdowns${s}`, `how predictable is the ${nick} offense`, `${nick} record${s}`]).trim();
    total += 1;
    const r = await run(q);
    if (r.error) { fail('crash', q, r.error); continue; }
    if (r.query.subject?.kind !== 'team' || r.query.subject.id !== code) fail('wrong team', q, `${r.query.intent} subject=${r.query.subject?.id || r.query.subject?.name}`);
    else if (r.answer.empty) fail('team answer empty', q, r.answer.headline.slice(0, 100));
    continue;
  }
  if (family < 0.3 && defenders.length) {
    const D = pick(defenders); const dn = pick([D.name, D.name.toLowerCase()]);
    const q = pick([`${dn} sacks${s}`, `${dn} tackles${s}`, `${dn} sacks on 3rd down`, `${dn} tackles in the 4th quarter`, `how many qb hits does ${dn} have${s}`, `${dn} interceptions${s}`]).trim();
    total += 1;
    const r = await run(q);
    if (r.error) { fail('crash', q, r.error); continue; }
    if (r.query.subject?.id !== D.id) fail('wrong defender', q, `${r.query.intent} subject=${r.query.subject?.name}`);
    else if (/can.t split/i.test(r.answer.headline)) fail('defender split refused', q, r.answer.headline.slice(0, 100));
    continue;
  }
  if (family < 0.4) {
    const q = pick([`what makes ${a} so good`, `when is ${a} at his best`, `find me something crazy about ${a}`, `why is ${a} struggling`, `does ${a} do better at home or on the road`, `${a} after a big play`]).trim();
    total += 1;
    const r = await run(q);
    if (r.error) { fail('crash', q, r.error); continue; }
    if (!(unique(A) || a.includes(' '))) continue;
    if (r.query.subject?.id !== A.id && r.query.withPlayer?.id !== A.id) fail('reasoning: wrong player', q, `${r.query.intent} subject=${r.query.subject?.name}`);
    else if (r.answer.empty && !/not enough/i.test(r.answer.headline)) fail('reasoning: empty', q, r.answer.headline.slice(0, 100));
    continue;
  }
  const two = Math.random() < 0.5;
  if (two) {
    const q = pick([`${a} vs ${b}${s}`, `${s.trim()} ${a} vs ${b} ${stat}`, `compare ${a} and ${b}${s}`, `${a} or ${b} ${stat}${s}`, `${a} versus ${b} ${stat}${s}`, `who was better${s} ${a} or ${b}`, `${a} ${stat} vs ${b} ${stat}${s}`, `${a} and ${b} ${stat}${s}`]).trim();
    total += 1;
    const r = await run(q);
    if (r.error) { fail('crash', q, r.error); continue; }
    const { query: qq, answer } = r;
    if (!(unique(A) || a.includes(' ')) || !(unique(B) || b.includes(' '))) continue;
    const ids = [qq.subject?.id, qq.compare?.subject?.id, qq.other?.id].filter(Boolean);
    if (!ids.includes(A.id) || !ids.includes(B.id)) { fail('two players not both read', q, `${qq.intent}/${qq.topic || ''} subject=${qq.subject?.name} other=${qq.compare?.subject?.name || qq.other?.name || '-'}`); continue; }
    const h = said(answer.headline + JSON.stringify(answer.table?.head || []));
    if (!h.includes(last(A)) || !h.includes(last(B))) fail('answer missing a player', q, answer.headline.slice(0, 120));
    if (/result|record/.test(qq.topic || '')) fail('read as game result', q, answer.headline.slice(0, 100));
  } else {
    const q = pick([`${a} ${stat}${s}`, `${s.trim()} ${a} ${stat}`, `how did ${a} do${s}`, `what did ${a} do${s}`, `${a} numbers${s}`, `give me ${a} ${stat}${s}`, `${a}'s ${stat}${s}`, `how many ${stat} does ${a} have${s}`]).trim();
    total += 1;
    const r = await run(q);
    if (r.error) { fail('crash', q, r.error); continue; }
    const { query: qq, answer } = r;
    if (!(unique(A) || a.includes(' '))) continue;
    if (qq.subject?.id !== A.id) { fail('wrong player', q, `${qq.intent} subject=${qq.subject?.name}`); continue; }
    // Consistency: the plainest wording with the same time span is the reference.
    const ref = await run(`${A.name} ${STAT[pos][0]}${s}`);
    if (!ref.error && !ref.answer.empty && answer.empty) fail('empty though plain wording works', q, `${answer.headline.slice(0, 90)}  | plain: ${ref.answer.headline.slice(0, 70)}`);
    if (!said(answer.headline).includes(last(A)) && !answer.empty) fail('answer not about the player', q, answer.headline.slice(0, 110));
  }
}
let bad = 0;
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { bad += list.length; console.log(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 6))) console.log('   ', l); }
console.log(`\n${total - bad}/${total} generated questions passed (${(100 * (total - bad) / total).toFixed(1)}%)`);
