// Robustness check: every test question, reworded the way people actually type, must be read the same way.
//   DATA=/home/claude/nfl node tools/dev/perturb.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);
const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const ask = makeAsk({ store: makeStore(read), cfbStore: makeStore(read, 'data/cfb'), followed: () => 'DET', liveFor: async () => null, hometown: async () => null, injuries: async () => [], today: () => new Date('2026-12-17') });
if (process.env.LOG_Q) { const fs0 = await import('node:fs'); const orig = ask.ask; ask.ask = async (q, ...rest) => { fs0.appendFileSync(process.env.LOG_Q, `${q}\n`); return orig(q, ...rest); }; }

const TYPO = { yards: 'yds', touchdowns: 'tds', receiving: 'recieving', passing: 'pasing', rushing: 'rushin', season: 'seasn', interceptions: 'intercptions', receptions: 'recs', receivers: 'recievers', quarter: 'quater', average: 'avg', 'right now': 'rn', tonight: 'tonite' };
const variants = (q) => {
  const out = [];
  out.push(`pls ${q}`, `can u tell me ${q}`, `${q}??`, q.toUpperCase(), `hey ${q} thx`, `give me ${q}`, `yo whats ${q.replace(/^(what is|whats|what's|what are) /, '')}`);
  let t = q.toLowerCase(); for (const [a, b] of Object.entries(TYPO)) t = t.replace(new RegExp(`\\b${a}\\b`), b);
  if (t !== q.toLowerCase()) out.push(t);
  return out;
};
const cases = JSON.parse(await fs.readFile(new URL('../../tests/questions.json', import.meta.url)));
let total = 0; const bad = [];
const sig = (x) => [x.intent, x.subject?.id, x.topic || '', x.smart?.kind || '', x.game?.kind || ''].join('|');
for (const c of cases) {
  let base; try { base = (await ask.ask(c.q)).query; } catch { continue; }
  for (const v of variants(c.q)) {
    total += 1;
    try { const got = (await ask.ask(v)).query; if (sig(got) !== sig(base)) bad.push(`${v}\n     base ${sig(base)}\n     got  ${sig(got)}`); } catch (e) { bad.push(`${v} ERR ${e.message}`); }
  }
}
console.log(bad.slice(0, Number(process.env.SHOW || 60)).join('\n'));
console.log(`\n${total - bad.length}/${total} rewordings read the same (${(100 * (total - bad.length) / total).toFixed(1)}%)`);
