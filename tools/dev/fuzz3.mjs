// Tough questions: trends, made-up formulas, college, messy wording, team-vs-team history, why-with-conditions and
// kitchen-sink questions that stack a player, an opponent, a threshold and 3+ conditions. Each family has rules that must hold.
//   DATA=/home/claude/nfl node tools/dev/fuzz3.mjs [count] [family]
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
const unique = (p) => P.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase() && (vol.get(x.id) || 0) > 20).length === 1;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const NICK = { DET: 'lions', SF: '49ers', KC: 'chiefs', PHI: 'eagles', DAL: 'cowboys', GB: 'packers', CHI: 'bears', MIN: 'vikings', BUF: 'bills', BAL: 'ravens', CIN: 'bengals', LA: 'rams', SEA: 'seahawks', NYG: 'giants', NYJ: 'jets', MIA: 'dolphins', NE: 'patriots', PIT: 'steelers', CLE: 'browns', HOU: 'texans', IND: 'colts', JAX: 'jaguars', TEN: 'titans', DEN: 'broncos', LV: 'raiders', LAC: 'chargers', ARI: 'cardinals', ATL: 'falcons', CAR: 'panthers', NO: 'saints', TB: 'buccaneers', WAS: 'commanders' };
const DIV = { 'nfc north': ['DET', 'GB', 'CHI', 'MIN'], 'afc east': ['BUF', 'MIA', 'NE', 'NYJ'], 'nfc east': ['DAL', 'PHI', 'NYG', 'WAS'], 'afc west': ['KC', 'LV', 'LAC', 'DEN'] };
const players = { QB: [], RB: [], WR: [], TE: [] };
for (const p of P) if (players[p.pos] && (vol.get(p.id) || 0) > (p.pos === 'QB' ? 200 : 70)) players[p.pos].push(p);
const STAT = { QB: ['passing yards', 'completion percentage', 'touchdowns', 'yards per attempt'], RB: ['rushing yards', 'yards per carry', 'success rate', 'carries'], WR: ['receiving yards', 'catches', 'yards per target', 'targets'], TE: ['receiving yards', 'catches', 'yards per target'] };
const C = [
  { k: 'cold', say: ['in the cold', 'under 40 degrees'], ok: (f) => f.tempMax != null },
  { k: 'wind', say: ['in the wind', 'when it is windy'], ok: (f) => f.windMin != null },
  { k: 'prime', say: ['in primetime', 'in night games'], ok: (f) => f.primetime != null },
  { k: 'kick', say: ['in 1pm games', 'in 4pm games'], ok: (f) => f.kickoff != null },
  { k: 'venue', say: ['at home', 'on the road'], ok: (f) => f.home != null },
  { k: 'month', say: ['in december', 'in november'], ok: (f) => f.month != null },
  { k: 'down', say: ['on 3rd down', 'on 1st down', 'on 3rd and long', 'on 2nd and short'], ok: (f) => f.down != null },
  { k: 'zone', say: ['in the red zone', 'inside the 10'], ok: (f) => f.redZone != null || f.insideYd != null },
  { k: 'qtr', say: ['in the 4th quarter', 'in the second half', 'in the first half'], ok: (f) => f.quarter != null || f.half != null },
  { k: 'score', say: ['when trailing', 'when leading', 'in one-score games', 'when down by 7 or more'], ok: (f) => f.scoreState != null || f.trailBy != null || f.leadBy != null || f.closeGame != null },
  { k: 'form', say: ['from shotgun', 'under center'], ok: (f) => f.shotgun != null },
  { k: 'roof', say: ['indoors', 'outdoors'], ok: (f) => f.roof != null },
];
const conds = (n, skip = []) => { const out = []; for (const c of [...C].sort(() => Math.random() - 0.5)) { if (out.length >= n) break; if (!skip.includes(c.k)) out.push(c); } return out; };
const sayAll = (cs) => cs.map((c) => pick(c.say));
const nameOf = (p) => (unique(p) && Math.random() < 0.4 ? p.lname : p.name);
const playerQ = () => { const pos = pick(Object.keys(players)); const p = pick(players[pos]); return { p, pos, n: nameOf(p), stat: pick(STAT[pos]) }; };
const teamQ = () => { const code = pick(Object.keys(NICK)); return { code, n: NICK[code] }; };

// Messy: the way people type at a game.
const TYPO = { yards: 'yds', receiving: 'recieving', passing: 'pasing', rushing: 'rushin', touchdowns: 'tds', percentage: 'pct', quarter: 'qtr', against: 'vs', 'the ': '', december: 'dec', november: 'nov', primetime: 'prime time', 'red zone': 'redzone', 'when trailing': 'when theyre trailing', 'on the road': 'on road', 'at home': 'home games' };
function mess(q) {
  let t = q.toLowerCase();
  for (const [a, b] of Object.entries(TYPO)) if (Math.random() < 0.6) t = t.replace(new RegExp(`\\b${a.trim()}\\b${a.endsWith(' ') ? ' ' : ''}`, 'g'), b);
  if (Math.random() < 0.4) t = t.replace(/\b(how many|what is|what are)\b /, '');
  if (Math.random() < 0.3) t = `yo ${t}`;
  if (Math.random() < 0.3) t = `${t}??`;
  return t.replace(/\s+/g, ' ').trim();
}

const fails = new Map(); let total = 0;
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q) => { try { const r = await ask.ask(q); ask.reset(); return r; } catch (e) { ask.reset(); return { error: (e.stack || e.message).split('\n').slice(0, 2).join(' ') }; } };
const allF = (q) => { const f = { ...(q.filters || {}) }; for (const v of q.compare?.values || []) Object.assign(f, v.filters || {}); return f; };
const refused = (a) => /didn.t understand|i can.t (do|split)|that didn.t work/i.test(a.headline || '');
const sig = (q) => JSON.stringify([q.intent, q.subject?.id, q.compare?.subject?.id || q.other?.id || null, Object.keys(allF(q)).sort(), q.scope?.kind, q.scope?.n ?? null]);

const N = Number(process.argv[2] || 1200);
const only = process.argv[3] || null;
const FAMS = ['trend', 'formula', 'college', 'messy', 'h2h', 'why', 'sink'];
const counts = Object.fromEntries(FAMS.map((f) => [f, [0, 0]]));
for (let i = 0; i < N; i++) {
  const fam = only || pick(['trend', 'trend', 'formula', 'formula', 'college', 'messy', 'messy', 'h2h', 'why', 'sink', 'sink']);
  let q; let check;
  if (fam === 'trend') {
    const { p, n, stat } = playerQ(); const T = teamQ(); const k = Math.floor(Math.random() * 3) + 2;
    const v = pick([
      [`${n} ${stat} last ${k} games`, (r) => r.query.scope?.kind === 'lastN' && r.query.scope.n === k],
      [`${n} ${stat} in his last ${k} games vs the rest of the season`, (r) => (r.query.scope?.kind === 'lastN' || r.query.compare || r.query.intent === 'brain')],
      [`${n} ${stat} month by month`, (r) => /month/.test(JSON.stringify(r.query.compare || {})) || /month/i.test(JSON.stringify(r.answer.table?.head || []))],
      [`${n} ${stat} first half of the season vs second half`, (r) => !!r.query.compare],
      [`is ${n} getting better`, (r) => ['brain', 'analysis'].includes(r.query.intent)],
      [`${T.n} points per game last ${k} games`, (r) => r.query.scope?.kind === 'lastN' && r.query.scope.n === k, T.code],
      [`${n} ${stat} since week 10`, (r) => JSON.stringify(r.query.filters || {}).includes('week') || r.query.scope?.kind === 'weeks' || /since week/i.test(r.answer.headline)],
    ]);
    q = v[0]; check = (r) => { if (!v[1](r)) return 'period not honoured'; if (v[2] ? r.query.subject?.id !== v[2] : (unique(p) || n.includes(' ')) && r.query.subject?.id !== p.id) return 'wrong subject'; return null; };
  } else if (fam === 'formula') {
    const { p, n } = playerQ(); const T = teamQ(); const cs = conds(1 + Math.floor(Math.random() * 2)); const ph = sayAll(cs).join(' ');
    const v = pick([
      [`${n} touchdowns per red zone trip ${ph}`, p], [`${n} catches per game ${ph}`, p], [`${n} yards per game ${ph}`, p],
      [`${T.n} explosive plays per game ${ph}`, T.code], [`${T.n} touchdowns per drive ${ph}`, T.code], [`${T.n} sacks allowed per dropback ${ph}`, T.code],
      [`${n} yards per touch ${ph}`, p], [`${T.n} third down conversion rate ${ph}`, T.code], [`${T.n} run rate ${ph}`, T.code],
    ]);
    q = v[0]; check = (r) => { const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); if (miss.length && !/red zone trip/.test(q)) return `dropped ${miss}`; const want = typeof v[1] === 'string' ? v[1] : v[1].id; if (typeof v[1] !== 'string' && !(unique(v[1]) || n.includes(' '))) return null; if (r.query.subject?.id !== want) return `wrong subject ${r.query.subject?.id || r.query.subject?.name}`; return null; };
  } else if (fam === 'college') {
    const school = pick([['indiana', 'IU'], ['michigan', 'MICH'], ['ohio state', 'OSU'], ['penn state', 'PSU'], ['oregon', 'ORE'], ['iowa', 'IOWA'], ['hoosiers', 'IU'], ['wolverines', 'MICH']]);
    const cs = conds(1 + Math.floor(Math.random() * 2), ['cold', 'wind', 'prime', 'kick', 'roof', 'form', 'month']); const ph = sayAll(cs).join(' ');
    q = pick([`${school[0]} rushing yards per carry ${ph}`, `how does ${school[0]} do ${ph}`, `${school[0]} passing yards ${ph}`, `${school[0]} success rate ${ph}`, `${school[0]} points per game`]);
    check = (r) => { if (r.query.sport !== 'cfb' && !/college/.test(JSON.stringify(r.query))) return `not college (${r.query.sport})`; if (r.query.subject?.kind === 'player') return `read as player ${r.query.subject.name}`; if (/one-score/.test(q) && r.query.smart?.kind === 'margin') return null; const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length && !/points per game/.test(q) ? `dropped ${miss}` : null; };
  } else if (fam === 'messy') {
    const { n, stat } = playerQ(); const cs = conds(2 + Math.floor(Math.random() * 2)); const clean = `${n} ${stat} ${sayAll(cs).join(' ')}`;
    q = mess(clean);
    const base = await run(clean);
    check = (r) => (base.error ? null : sig(r.query) !== sig(base.query) ? `reads differently from "${clean}"` : null);
  } else if (fam === 'h2h') {
    const T = teamQ(); let T2 = teamQ(); while (T2.code === T.code) T2 = teamQ();
    const div = pick(Object.keys(DIV)); const cs = conds(1, ['venue', 'down', 'zone', 'qtr', 'score', 'form']); const ph = sayAll(cs).join(' ');
    const v = pick([
      [`${T.n} vs ${T2.n} ${ph}`, (r) => r.query.filters?.opponent === T2.code || r.query.compare?.subject?.id === T2.code],
      [`${T.n} record against the ${T2.n} ${ph}`, (r) => r.query.filters?.opponent === T2.code],
      [`how do the ${T.n} do against the ${div} at home`, (r) => !!(r.query.filters?.division || r.query.filters?.opponents || r.query.filters?.opponent) && r.query.filters?.home === true],
      [`${T.n} rushing yards per carry against the ${T2.n} since 2020`, (r) => r.query.filters?.opponent === T2.code],
    ]);
    q = v[0]; check = (r) => { if (r.query.subject?.id !== T.code) return `wrong subject ${r.query.subject?.id}`; if (!v[1](r)) return `opponent/division lost ${JSON.stringify(r.query.filters)}`; const miss = /division|nfc|afc|since 2020/.test(q) ? [] : cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length ? `dropped ${miss}` : null; };
  } else if (fam === 'why') {
    const T = teamQ(); const { p, n } = playerQ(); const c = pick(C.filter((x) => ['venue', 'qtr', 'score', 'cold', 'prime', 'down'].includes(x.k))); const ph = pick(c.say);
    const v = pick([[`why are the ${T.n} worse ${ph}`, T.code], [`why are the ${T.n} better ${ph}`, T.code], [`what makes ${n} better ${ph}`, p.id], [`why does ${n} struggle ${ph}`, p.id], [`why do the ${T.n} run the ball better ${ph}`, T.code]]);
    q = v[0]; check = (r) => { if (!['brain', 'analysis'].includes(r.query.intent)) return `not reasoning (${r.query.intent})`; if (typeof v[1] === 'string' ? r.query.subject?.id !== v[1] && r.query.withTeam !== v[1] : (unique(p) || n.includes(' ')) && r.query.subject?.id !== v[1]) return `wrong subject ${r.query.subject?.id}`; if (!c.ok(allF(r.query)) && r.query.brain?.kind !== 'splitwhy') return `condition ${c.k} lost`; return null; };
  } else {
    const { p, n, stat } = playerQ(); const T2 = teamQ(); const cs = conds(3); const ph = sayAll(cs).join(' ');
    const v = pick([[`${n} ${stat} vs the ${T2.n} ${ph} since 2022`, true], [`how many games has ${n} had 100+ yards ${cs[0].say[0]} against division opponents`, false], [`${n} ${stat} ${ph} in december since 2023`, false]]);
    q = v[0]; check = (r) => { if ((unique(p) || n.includes(' ')) && r.query.subject?.id !== p.id) return `wrong subject ${r.query.subject?.name}`; if (v[1] && r.query.filters?.opponent !== T2.code) return 'opponent lost'; const used = /100\+/.test(q) ? [cs[0]] : cs; const miss = used.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length ? `dropped ${miss}` : null; };
  }
  q = q.replace(/\s+/g, ' ').trim();
  total += 1; counts[fam][0] += 1;
  const r = await run(q);
  if (r.error) { fail(`${fam}: crash`, q, r.error); continue; }
  if (refused(r.answer)) { fail(`${fam}: refused`, q, r.answer.headline.slice(0, 90)); continue; }
  const why = check(r);
  if (why) fail(`${fam}: ${why.split(' ')[0] === 'dropped' ? 'condition dropped' : why.replace(/ \(.*$| [A-Z0-9-]+$|".*$/, '')}`, q, `${why} | ${r.query.intent} ${JSON.stringify(allF(r.query)).slice(0, 120)}`);
  else counts[fam][1] += 1;
}
const lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 3))) lines.push(`    ${l.slice(0, 300)}`); }
console.log(lines.join('\n'));
console.log('\n' + FAMS.map((f) => `${f} ${counts[f][1]}/${counts[f][0]}`).join(' · '));
const ok = FAMS.reduce((a, f) => a + counts[f][1], 0);
console.log(`${ok}/${total} tough questions passed (${(100 * ok / total).toFixed(1)}%)`);
