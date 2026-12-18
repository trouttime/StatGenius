// The regression lock. Records how the bot READS every question we've ever generated or saved (subject, conditions,
// time span, kind of question) and, after a change, lists every question whose reading changed.
// Numbers in answers change as data updates, so answers are only checked for turning empty or into a refusal.
//   node tools/dev/golden.mjs record           → writes tests/golden.json from tests/golden-questions.txt + tests/questions.json
//   node tools/dev/golden.mjs check            → compares; exit code 1 if any reading changed
//   node tools/dev/golden.mjs accept "<q>" ... → takes the new reading for those questions (intended improvements)
import fs from 'node:fs/promises';
import path from 'node:path';
const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);
const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const ask = makeAsk({ store: makeStore(read), cfbStore: makeStore(read, 'data/cfb'), followed: () => 'DET', liveFor: async () => null, hometown: async () => null, injuries: async () => [], today: () => new Date('2026-12-17') });
const here = (f) => new URL(`../../tests/${f}`, import.meta.url);

// What a reading is: everything that decides which numbers get computed, nothing about the numbers themselves.
function signature(q) {
  const f = q.filters || {};
  const clean = (v) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'label').sort()) : v);
  return JSON.stringify({
    i: q.intent, t: q.topic || null, s: q.smart?.kind || q.brain?.kind || q.game?.kind || q.board?.metric || null,
    who: q.subject?.id || null, vs: q.compare?.subject?.id || q.other?.id || q.withPlayer?.id || null,
    f: Object.fromEntries(Object.keys(f).sort().map((k) => [k, clean(f[k])])),
    split: q.compare?.values?.map((v) => Object.keys(v.filters || {}).sort().join('+')).join('|') || null,
    sc: q.scope ? [q.scope.kind, q.scope.n ?? q.scope.season ?? q.scope.from ?? null] : null,
    stat: q.stat || q.metric?.[0] || null, role: q.role || null,
  });
}
const bad = (a) => !a || /didn.t understand|i can.t (do|split)|that didn.t work/i.test(a.headline || '');

async function readAll(questions) {
  const out = {};
  for (const q of questions) {
    try { const r = await ask.ask(q); out[q] = { sig: signature(r.query), empty: !!r.answer.empty, bad: bad(r.answer) }; } catch (e) { out[q] = { sig: `CRASH ${e.message}`, empty: true, bad: true }; }
    ask.reset();
  }
  return out;
}
async function corpus() {
  const txt = await fs.readFile(here('golden-questions.txt'), 'utf8').catch(() => '');
  const saved = JSON.parse(await fs.readFile(here('questions.json'), 'utf8')).map((c) => c.q);
  return [...new Set([...saved, ...txt.split('\n').map((s) => s.trim()).filter(Boolean)])];
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === 'record') {
  const qs = await corpus();
  const res = await readAll(qs);
  await fs.writeFile(here('golden.json'), JSON.stringify(res));
  console.log(`recorded ${qs.length} readings`);
} else if (cmd === 'accept') {
  const gold = JSON.parse(await fs.readFile(here('golden.json'), 'utf8'));
  const res = await readAll(rest);
  Object.assign(gold, res);
  await fs.writeFile(here('golden.json'), JSON.stringify(gold));
  console.log(`accepted ${rest.length}`);
} else {
  const gold = JSON.parse(await fs.readFile(here('golden.json'), 'utf8'));
  const qs = Object.keys(gold);
  const now = await readAll(qs);
  const changed = qs.filter((q) => now[q].sig !== gold[q].sig);
  const worse = qs.filter((q) => (!gold[q].bad && now[q].bad) || (!gold[q].empty && now[q].empty));
  const show = Number(process.env.SHOW || 25);
  for (const q of changed.slice(0, show)) console.log(`CHANGED  ${q}\n   was ${gold[q].sig}\n   now ${now[q].sig}`);
  for (const q of worse.slice(0, show)) console.log(`WORSE    ${q}  (${now[q].bad ? 'refused/crashed' : 'now empty'})`);
  console.log(`\n${qs.length - changed.length}/${qs.length} readings unchanged; ${worse.length} answers got worse`);
  process.exitCode = changed.length || worse.length ? 1 : 0;
}
