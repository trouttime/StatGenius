// Builds js/ask/examples.txt: real phrasings the rule parser reads correctly, used as few-shot
// examples for the remote rewriter. Source: tests/golden.json (question -> how the parser read it).
// Run: node tools/dev/make_examples.mjs
import { readFile, writeFile } from 'node:fs/promises';

const gold = JSON.parse(await readFile(new URL('../../tests/golden.json', import.meta.url)));
const norm = (s) => s.toLowerCase().replace(/[?!.,]+$/g, '').replace(/\s+/g, ' ').trim();
const seen = new Set();
const out = [];
for (const [q, v] of Object.entries(gold)) {
  if (v.bad || v.empty) continue;
  const n = norm(q);
  const words = n.split(' ').length;
  if (words < 3 || words > 14 || seen.has(n)) continue;
  if (/\b(thx|pls|yo|hey)\b|\?\?/.test(n)) continue; // chatter is what we rewrite FROM, not TO
  seen.add(n);
  out.push(n);
}
// Deterministic spread so the file stays small but covers every intent.
const keep = out.filter((_, i) => i % 2 === 0);
await writeFile(new URL('../../js/ask/examples.txt', import.meta.url), `${keep.join('\n')}\n`);
console.log(`${keep.length} examples from ${out.length} candidates`);
