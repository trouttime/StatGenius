// The remote model can't be reached from here, so these check what surrounds it: retrieval, the request
// we send, what we accept back, the "who did it name" guard, and falling back when it fails.
import { readFile } from 'node:fs/promises';
import { makeRetriever } from '../js/ask/retrieve.js';
import { explained, rewrite } from '../js/ask/remote.js';
import { CONFIG } from '../js/config.js';

const query = (subject, filters = {}) => ({ subject, filters });
const gibbs = { kind: 'player', id: 'G', name: 'Jahmyr Gibbs', team: 'DET' };
const mahomes = { kind: 'player', id: 'M', name: 'Patrick Mahomes', team: 'KC' };
const found = (ids, codes) => ({ players: ids.map((id) => ({ player: { id } })), teams: codes.map((code) => ({ code })) });
const knows = () => true;

export async function run() {
  const failures = [];
  const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
  let count = 0;
  const t = (name, got, want) => { count += 1; check(name, got, want); };

  // Retrieval finds relevant phrasings from the real examples file.
  const lines = (await readFile(new URL('../js/ask/examples.txt', import.meta.url), 'utf8')).split('\n').filter(Boolean);
  const r = makeRetriever(lines);
  t('examples loaded', lines.length > 1000, true);
  const hits = r.similar('rushing yards on third down in the red zone', 8);
  t('retrieval returns results', hits.length, 8);
  t('retrieval is relevant', hits.filter((h) => /(3rd|third) down|red ?zone|rushing/.test(h)).length >= 6, true);
  t('empty question', r.similar('the of a', 5), []);

  // The guard: a reading may only name people the question pointed to, or the followed team.
  t('named player ok', explained(query(gibbs), found(['G'], []), 'DET'), true);
  t('followed-team player ok', explained(query(gibbs), found([], []), 'DET'), true);
  t('invented player refused', explained(query(mahomes), found(['G'], []), 'DET'), false);
  t('invented opponent refused', explained(query(gibbs, { opponent: 'GB' }), found(['G'], []), 'DET'), false);
  t('named opponent ok', explained(query(gibbs, { opponent: 'GB' }), found(['G'], ['GB']), 'DET'), true);
  t('invented team subject refused', explained(query({ kind: 'team', id: 'SEA' }), found([], []), 'DET'), false);
  t('unresolved name refused', explained({ ...query({ kind: 'team', id: 'DET' }), guessedSubject: true }, found([], []), 'DET', 'Patrick Mahomes passing yards'), false);
  t('no-name guess ok', explained({ ...query({ kind: 'team', id: 'DET' }), guessedSubject: true }, found([], []), 'DET', 'Who leads in rushing yards'), true);
  t('followed team subject ok', explained(query({ kind: 'team', id: 'DET' }), found([], []), 'DET'), true);

  // The request we send, and what comes back.
  CONFIG.ASK_URL = 'https://example.test/ask';
  let sent = null;
  const ok = (text) => async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ text }) }; };
  t('good rewrite', await rewrite('who has been balling out lately', knows, { fetch: ok('Lions leading receiver over the last 3 games'), shots: ['x'], followed: 'DET', history: ['a', 'b', 'c', 'd'] }), 'Lions leading receiver over the last 3 games');
  t('sends question, examples, last 3 history, team', [sent.url, sent.body.question, sent.body.examples, sent.body.history, sent.body.team], ['https://example.test/ask', 'who has been balling out lately', ['x'], ['b', 'c', 'd'], 'DET']);
  t('NONE is refused', await rewrite('whats the weather', knows, { fetch: ok('NONE'), shots: [] }), null);
  t('junk is refused', await rewrite('x', knows, { fetch: ok('Sure! Here you go:\nGibbs yards'), shots: [] }), null);
  t('invented capitalised name is refused', await rewrite('who looked good', (w) => w !== 'Mahomes', { fetch: ok('Patrick Mahomes yards this season'), shots: [] }), null);
  // A failing server falls back quietly, and the model is left alone for a minute.
  t('server error is a quiet null', await rewrite('gibbs yards', knows, { fetch: async () => ({ ok: false, status: 502 }), shots: [] }), null);
  let called = false;
  t('breaker skips the next call', await rewrite('gibbs yards in december', knows, { fetch: async () => { called = true; return { ok: true, json: async () => ({ text: 'x y z' }) }; }, shots: [] }), null);
  t('breaker did not call', called, false);
  CONFIG.ASK_URL = '';
  return { count, failures };
}

// The engine end to end (no stats files needed): a muddled question gets the remote model's reading,
// a clear one never calls it, and a reading naming someone invented is thrown away.
import { makeAsk } from '../js/ask/engine.js';
import * as realRemote from '../js/ask/remote.js';
import { toObjects } from '../js/data/nflverse.js';

export async function runEngine(load) {
  const players = toObjects(await load('fixtures/players_sample.json'));
  const meta = { noData: true, manifest: { latest: { season: 2026 }, seasons: [], built: 'test' }, players, games: new Map(), ep: null };
  const store = { meta: async () => meta, shard: async () => [] };
  const failures = [];
  let count = 0; let calls = 0;
  const make = (said) => makeAsk({ store, cfbStore: store, followed: () => 'DET', liveFor: async () => null, hometown: async () => null, today: () => new Date('2026-12-21'),
    remote: { ready: () => true, explained: realRemote.explained, specificity: realRemote.specificity, rewrite: async () => { calls += 1; return said; } } });
  const t = (name, got, want) => { count += 1; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };

  const muddled = 'ok but like who on our squad is actually cooking out there lately';
  let r = await make('Jahmyr Gibbs rushing yards this season').ask(muddled);
  t('muddled question uses remote reading', [calls, r.readAs, r.query.subject?.name], [1, 'Jahmyr Gibbs rushing yards this season', 'Jahmyr Gibbs']);
  calls = 0;
  r = await make('Jahmyr Gibbs rushing yards this season').ask('Jahmyr Gibbs rushing yards this season');
  t('clear question skips remote', [calls, r.readAs], [0, null]);
  calls = 0;
  r = await make('Patrick Mahomes passing yards this season').ask(muddled);
  t('invented name is thrown away', r.readAs, null);
  return { count, failures };
}
