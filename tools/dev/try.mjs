// Ask the engine questions straight from the command line, against built data.
//   DATA=/path/to/nfl node tools/dev/try.mjs questions.json
//   DATA=/path/to/nfl TEAM=DET node tools/dev/try.mjs questions.json
// questions.json is a plain array of strings. DATA is the folder holding data/ and data/cfb/.
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(new URL('../../js/', import.meta.url).pathname);
const DATA = process.env.DATA || '/home/claude/nfl';
const { makeStore } = await import(`${ROOT}/data/nflverse.js`);
const { makeAsk } = await import(`${ROOT}/ask/engine.js`);

const read = async (p) => JSON.parse(await fs.readFile(path.join(DATA, p.split('?')[0])));
const ask = makeAsk({
  store: makeStore(read),
  cfbStore: makeStore(read, 'data/cfb'),
  followed: () => process.env.TEAM || 'DET',
  liveFor: async () => null,
  hometown: async () => 'Novato, CA',
  injuries: async () => [],
  today: () => (process.env.TODAY ? new Date(process.env.TODAY) : new Date()),
});

for (const q of JSON.parse(await fs.readFile(process.argv[2]))) {
  try {
    const { query, answer, readAs } = await ask.ask(q);
    console.log('\nQ:', q);
    if (readAs) console.log('   read as:', readAs);
    console.log('  ', query.intent, query.topic || '', query.stat || '', query.subject?.name, query.role,
      JSON.stringify(query.filters), query.scope?.kind, query.scope?.season || '');
    console.log('  ', answer.headline);
    if (answer.line) console.log('  ', answer.line);
    if (answer.table) console.log('  ', (answer.table.head || []).join(' ') + ' || ' + answer.table.rows.slice(0, 4).map((r) => r.join(' ')).join(' | '));
  } catch (e) { console.log('\nQ:', q, 'ERR', e.stack); }
}
