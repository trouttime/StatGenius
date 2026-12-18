// Harder questions (round 2): stacked conditions in any order, negation, defenders, follow-ups, honest limits, two-player
// comparisons with conditions, college players, condition-first wording. Each family has rules that must hold.
//   DATA=/home/claude/nfl node tools/dev/fuzz4.mjs [count] [family]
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

const cmeta = await read('data/cfb/meta/players.json');
const CP = cmeta.rows.map((r) => Object.fromEntries(cmeta.cols.map((c, i) => [c, r[i]]))).filter((p) => (p.vol || 0) > 250 && ['QB', 'RB', 'WR'].includes(p.pos) && p.last >= season);
const cunique = (p) => CP.filter((x) => x.lname.toLowerCase() === p.lname.toLowerCase()).length === 1 && !P.some((x) => x.lname.toLowerCase() === p.lname.toLowerCase());
const DEFS = ['Aidan Hutchinson', 'Myles Garrett', 'T.J. Watt', 'Micah Parsons', 'Nik Bonitto', 'Fred Warner', 'Jack Campbell', 'Brian Branch', 'Kerby Joseph', 'Will Anderson', 'Trey Hendrickson', 'Danielle Hunter', 'Maxx Crosby', 'Josh Hines-Allen', 'Jalen Carter']
  .map((n) => P.find((p) => p.name === n)).filter(Boolean);
const NEG = [
  { say: 'not in primetime', ok: (n) => n.primetime != null }, { say: 'outside the red zone', ok: (n) => n.redZone != null },
  { say: 'excluding the 4th quarter', ok: (n) => n.quarter != null }, { say: 'except on 3rd down', ok: (n) => n.down != null },
  { say: 'not in the cold', ok: (n) => n.tempMax != null }, { say: 'other than division games', ok: (n) => n.division != null },
  { say: 'not when trailing', ok: (n) => n.scoreState != null },
];
const allF = (q) => { const f = { ...(q.filters || {}) }; for (const v of q.compare?.values || []) Object.assign(f, v.filters || {}); return f; };
const shuffle = (a) => [...a].sort(() => Math.random() - 0.5);
const sig4 = (q) => JSON.stringify([q.intent, q.subject?.id, q.compare?.subject?.id || q.other?.id || null, Object.keys(allF(q)).sort(), q.scope?.kind]);
const okEmpty = (a) => a.empty || /\b(wasn.t|didn.t|don.t have|hasn.t|no |can.t|isn.t|only)\b/i.test(a.headline || '');

const fails = new Map(); let total = 0;
const fail = (kind, q, why) => { (fails.get(kind) || fails.set(kind, []).get(kind)).push(`${q}  →  ${why}`); };
const run = async (q, keep = false) => { try { const r = await ask.ask(q); if (!keep) ask.reset(); return r; } catch (e) { ask.reset(); return { error: (e.stack || e.message).split('\n').slice(0, 2).join(' ') }; } };
const refused = (a) => /didn.t understand|i can.t (do|split)|that didn.t work/i.test(a.headline || '');
const subjOk = (r, p, n) => !((unique(p) || n.includes(' ')) && r.query.subject?.id !== p.id);

const N = Number(process.argv[2] || 1200);
const only = process.argv[3] || null;
const FAMS = ['stack', 'order', 'negate', 'defender', 'followup', 'honest', 'compare2', 'cfbplayer'];
const counts = Object.fromEntries(FAMS.map((f) => [f, [0, 0]]));
for (let i = 0; i < N; i++) {
  const fam = only || pick(['stack', 'stack', 'order', 'negate', 'negate', 'defender', 'followup', 'followup', 'honest', 'compare2', 'cfbplayer']);
  let q; let check; let pre = null;
  if (fam === 'stack') {
    const { p, n, stat } = playerQ(); const T2 = teamQ(); const cs = conds(3 + Math.floor(Math.random() * 2), ['score']); const parts = shuffle([...sayAll(cs), `against the ${T2.n}`]);
    q = Math.random() < 0.5 ? `${n} ${stat} ${parts.join(' ')} since 2021` : `${parts.slice(0, 2).join(' ')} what are ${n}'s ${stat} ${parts.slice(2).join(' ')} since 2021`;
    check = (r) => { if (!subjOk(r, p, n)) return `wrong subject ${r.query.subject?.name}`; if (allF(r.query).opponent !== T2.code) return 'opponent lost'; const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); if (miss.length) return `dropped ${miss}`; if (!['seasons', 'career'].includes(r.query.scope?.kind)) return `period lost (${r.query.scope?.kind})`; return null; };
  } else if (fam === 'order') {
    const { p, n, stat } = playerQ(); const cs = conds(2); const ph = sayAll(cs);
    const clean = `${n} ${stat} ${ph.join(' ')}`;
    q = pick([`${ph.join(' ')}, what are ${n}'s ${stat}`, `${ph[0]} how many ${stat} does ${n} have ${ph[1]}`, `${stat} for ${n} ${ph.join(' ')}`, `${ph.join(' and ')} — ${n} ${stat}`]);
    pre = clean;
    check = (r, base) => (base.error ? null : sig4(r.query) !== sig4(base.query) ? `reads differently from "${clean}"` : null);
  } else if (fam === 'negate') {
    const useTeam = Math.random() < 0.4; const { p, n, stat } = playerQ(); const T = teamQ(); const ng = pick(NEG); const extra = Math.random() < 0.5 ? conds(1, ['qtr', 'down', 'zone', 'score', 'prime', 'cold']) : [];
    q = useTeam ? `${T.n} yards per play ${ng.say} ${sayAll(extra).join(' ')}` : `${n} ${stat} ${ng.say} ${sayAll(extra).join(' ')}`;
    check = (r) => { const f = allF(r.query); if (!f.not || !ng.ok(f.not)) return `negation lost ${JSON.stringify(f).slice(0, 80)}`; if (ng.ok(Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'not')))) return 'negated condition also applied as positive'; const miss = extra.filter((c) => !c.ok(f)).map((c) => c.k); if (miss.length) return `dropped ${miss}`; if (useTeam ? r.query.subject?.id !== T.code : !subjOk(r, p, n)) return 'wrong subject'; return null; };
  } else if (fam === 'defender') {
    const d = pick(DEFS); const n = Math.random() < 0.5 ? d.name : d.lname; const cs = conds(1 + Math.floor(Math.random() * 2), ['form', 'zone']); const st = pick(['sacks', 'tackles', 'qb hits', 'pressures', 'tackles for loss']);
    q = pick([`${n} ${st} ${sayAll(cs).join(' ')}`, `how many ${st} does ${n} have ${sayAll(cs).join(' ')}`, `${n} ${st} ${sayAll(cs).join(' ')} since 2023`]);
    check = (r) => { if (r.query.subject?.id !== d.id && (n.includes(' ') || unique(d))) return `wrong subject ${r.query.subject?.name}`; const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length ? `dropped ${miss}` : null; };
  } else if (fam === 'followup') {
    const { p, n, stat, pos } = playerQ(); const [c1, c2] = conds(2, ['score']); const s1 = pick(c1.say); const s2 = pick(c2.say);
    let p2 = pick(players[pos]); while (p2.id === p.id) p2 = pick(players[pos]);
    const kind = pick(['addCond', 'swapPlayer', 'lastSeason']);
    pre = `${p.name} ${stat} ${s1}`;
    q = kind === 'addCond' ? pick([`what about ${s2}`, `and ${s2}?`, `how about ${s2}`]) : kind === 'swapPlayer' ? pick([`what about ${p2.name}`, `and ${p2.name}?`, `same for ${p2.name}`]) : pick(['and last season?', 'what about last year', 'how about in 2024']);
    check = (r) => { const f = allF(r.query); const want = kind === 'swapPlayer' ? p2.id : p.id; if (r.query.subject?.id !== want) return `wrong subject ${r.query.subject?.name}`; if (!c1.ok(f)) return `lost first condition ${c1.k}`; if (kind === 'addCond' && !c2.ok(f)) return `new condition ${c2.k} not added`; if (kind === 'lastSeason' && !['season', 'seasons'].includes(r.query.scope?.kind)) return 'season lost'; if (kind === 'lastSeason' && r.query.scope?.season === season) return 'still this season'; return null; };
  } else if (fam === 'honest') {
    const { p, n, stat } = playerQ(); const T = teamQ(); const young = pick(P.filter((x) => (x.rookie || 0) >= 2022 && (vol.get(x.id) || 0) > 150));
    q = pick([`${young.name} ${pick(STAT[young.pos] || ['yards'])} in 2015`, `${n} ${stat} in 2031`, `${n} 40 yard dash time`, `${T.n} record in the snow`, `${n} ${stat} in week 25`, `${n} ${stat} in the rain`, `${n} combine numbers`]);
    check = (r) => (okEmpty(r.answer) ? null : `gave a number: ${r.answer.headline.slice(0, 80)}`);
  } else if (fam === 'compare2') {
    const pos = pick(['QB', 'RB', 'WR']); const a = pick(players[pos].filter((x) => (vol.get(x.id) || 0) > 150)); let b = pick(players[pos]); while (b.id === a.id || b.lname === a.lname) b = pick(players[pos]);
    const cs = conds(1 + Math.floor(Math.random() * 2), ['score']); const stat = pick(STAT[pos]);
    q = pick([`${a.name} vs ${b.name} ${stat} ${sayAll(cs).join(' ')}`, `compare ${a.name} and ${b.name} ${stat} ${sayAll(cs).join(' ')} since 2023`, `who has more ${stat} ${sayAll(cs).join(' ')}, ${a.name} or ${b.name}`]);
    check = (r) => { const ids = [r.query.subject?.id, r.query.compare?.subject?.id, r.query.other?.id, ...(r.query.compare?.values || []).map((v) => v.subject?.id)]; if (!ids.includes(a.id) || !ids.includes(b.id)) return `lost a player ${JSON.stringify(ids)}`; const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length ? `dropped ${miss}` : null; };
  } else {
    const cp = pick(CP); const n = cunique(cp) && !/ (jr|sr|ii|iii|iv)\.?$/i.test(cp.lname) && Math.random() < 0.3 ? cp.lname : cp.name; const cs = conds(Math.floor(Math.random() * 2), ['cold', 'wind', 'prime', 'kick', 'roof', 'form', 'month', 'score']);
    const stat = { QB: 'passing yards', RB: 'rushing yards', WR: 'receiving yards' }[cp.pos];
    q = `${n} ${stat} ${sayAll(cs).join(' ')}`;
    check = (r) => { if (r.query.sport !== 'cfb') return `not college (${r.query.sport})`; if (r.query.subject?.id !== cp.id && n.includes(' ')) return `wrong subject ${r.query.subject?.name}`; const miss = cs.filter((c) => !c.ok(allF(r.query))).map((c) => c.k); return miss.length ? `dropped ${miss}` : null; };
  }
  q = q.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
  total += 1; counts[fam][0] += 1;
  let base = null;
  if (fam === 'order') base = await run(pre);
  if (fam === 'followup') { const r0 = await run(pre, true); if (r0.error) { fail(`${fam}: crash`, pre, r0.error); continue; } }
  const r = await run(q);
  if (r.error) { fail(`${fam}: crash`, q, r.error); continue; }
  if (fam !== 'honest' && refused(r.answer)) { fail(`${fam}: refused`, q, r.answer.headline.slice(0, 90)); continue; }
  const why = check(r, base);
  if (why) fail(`${fam}: ${why.split(' ')[0] === 'dropped' ? 'condition dropped' : why.replace(/ \(.*$| [A-Z0-9-]+$|".*$|:.*$| \{.*$| \[.*$/, '')}`, fam === 'followup' ? `${pre} ⇒ ${q}` : q, `${why} | ${r.query.intent} ${JSON.stringify(allF(r.query)).slice(0, 120)}`);
  else counts[fam][1] += 1;
}
const lines = [];
for (const [k, list] of [...fails.entries()].sort((x, y) => y[1].length - x[1].length)) { lines.push(`\n## ${k}: ${list.length}`); for (const l of list.slice(0, Number(process.env.SHOW || 3))) lines.push(`    ${l.slice(0, 300)}`); }
console.log(lines.join('\n'));
console.log('\n' + FAMS.map((f) => `${f} ${counts[f][1]}/${counts[f][0]}`).join(' · '));
const ok = FAMS.reduce((a, f) => a + counts[f][1], 0);
console.log(`${ok}/${total} harder questions passed (${(100 * ok / total).toFixed(1)}%)`);
