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
    remote: { ready: () => true, explained: realRemote.explained, specificity: realRemote.specificity, plan: async () => { calls += 1; return { queries: [said], ask: null, none: false }; }, narrate: async () => null } });
  const t = (name, got, want) => { count += 1; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };

  const muddled = 'ok but like who on our squad is actually cooking out there lately';
  let r = await make('who leads the Lions in rushing yards this season').ask(muddled);
  t('muddled question uses remote reading', [calls, r.readAs, r.query.subject?.id], [1, 'who leads the Lions in rushing yards this season', 'DET']);
  t('a rewrite may not invent a player', (await make('Jahmyr Gibbs rushing yards this season').ask('how many yards did he have')).readAs, null);
  calls = 0;
  r = await make('Jahmyr Gibbs rushing yards this season').ask('Jahmyr Gibbs rushing yards this season');
  t('clear question skips remote', [calls, r.readAs], [0, null]);
  calls = 0;
  r = await make('Patrick Mahomes passing yards this season').ask(muddled);
  t('invented name is thrown away', r.readAs, null);
  return { count, failures };
}

// Plans from the remote model: compound questions, options, "not football", and the narration guard.
import { smartRead, isWeak, isEvaluative, factsOf } from '../js/ask/plan.js';

export async function runSmart() {
  const failures = [];
  let count = 0;
  CONFIG.ASK_URL = 'https://example.test/ask'; realRemote.resetBreaker();
  const t = (name, got, want) => { count += 1; if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
  const stumped = (q) => q.confidence <= 0.2;
  const parse = async (said) => (/nonsense/.test(said) ? { confidence: 0.1, filters: {}, scope: {} }
    : { confidence: 1, topic: 'x', metric: 'yards', filters: { a: 1 }, scope: { kind: 'season' }, subject: { kind: 'player', id: 'p1' }, said });
  const run = async (q) => ({ headline: `H:${q.said}`, line: 'L' });
  const entities = { find: () => ({ players: [{ player: { id: 'p1' } }], teams: [] }) };
  const weakQ = { confidence: 1, filters: {}, scope: {}, subject: { kind: 'team', id: 'DET' } };
  const dep = (plan) => ({ parse, run, entities, stumped, knows: () => true, recent: [], env: { followed: () => 'DET' },
    remote: { ...realRemote, plan: async () => plan } });
  const go = (plan, q = weakQ) => smartRead('gibbs and goff last game', q, dep(plan));

  let o = await go({ queries: ['gibbs yards', 'goff yards'], ask: null, none: false });
  t('compound: both parts answered', [o.readAs, o.also.map((x) => x.headline)], ['gibbs yards', ['H:goff yards']]);
  o = await go({ queries: ['gibbs yards', 'nonsense text'], ask: null, none: false });
  t('compound: unreadable part dropped', o.also.length, 0);
  o = await go({ queries: [], ask: { question: 'Which one?', options: ['aidan hutchinson sacks', 'xavier hutchinson yards'] }, none: false });
  t('ambiguous: two options', [o.clarify?.options.length, o.clarify?.options[0].detail, o.readAs], [2, 'H:aidan hutchinson sacks', 'aidan hutchinson sacks']);
  o = await go({ queries: ['x'], ask: null, none: true });
  t('not football: declined when rules guess', o.decline, true);
  o = await go({ queries: [], ask: null, none: true }, { ...weakQ, metric: 'yards', filters: { a: 1, b: 2 }, subject: { kind: 'player', id: 'p1' } });
  t('not football: kept when rules were specific', o.decline, false);
  o = await go(null);
  t('model unreachable: rules stand', [o.query === weakQ, o.readAs], [true, null]);
  o = await go({ queries: ['nonsense text'], ask: null, none: false });
  t('unreadable rewrite ignored', o.readAs, null);
  o = await go({ queries: ['gibbs yards'], ask: null, none: false }, { ...weakQ, metric: 'yards', stat: 's', filters: { a: 1, b: 2 }, subject: { kind: 'player', id: 'p1' } });
  t('rewrite no better than rules ignored', o.readAs, null);

  // Guards on the model's reading.
  const dd = dep({ queries: ['gibbs rushing yards leading'], ask: null, none: false });
  dd.parse = async (said) => ({ confidence: 1, topic: 'x', metric: 'yards', filters: { scoreState: 'lead' }, scope: { kind: 'season' }, subject: { kind: 'player', id: 'p1' }, said });
  o = await smartRead('who has been eating for us on the ground', weakQ, dd);
  t('invented game situation refused', o.readAs, null);
  const named = dep({ queries: ['gibbs rushing yards in the red zone'], ask: null, none: false });
  named.entities = { find: () => ({ players: [{ player: { id: 'p1', lname: 'Gibbs' } }, { player: { id: 'p2', lname: 'Montgomery' } }], teams: [] }) };
  o = await smartRead('who is better in the red zone gibbs or montgomery', weakQ, named);
  t('rewrite that drops a named player refused', o.readAs, null);
  t('two names and no comparison asks the model', isWeak('who is better gibbs or montgomery', { confidence: 1, filters: {}, scope: {}, metric: 'yards', stat: 's', subject: { kind: 'player' } }, { stumped, specificity: realRemote.specificity, names: 2 }), true);
  t('evaluative detected', [isEvaluative('how good was gibbs last night'), isEvaluative('is goff legit'), isEvaluative('gibbs rushing yards')], [true, true, false]);
  t('weak: evaluative asks the model', isWeak('how good is goff', { confidence: 1, filters: {}, scope: {}, metric: 'yards', stat: 's' }, { stumped, specificity: realRemote.specificity }), true);
  t('weak: precise question does not', isWeak('goff passing yards', { confidence: 1, filters: { a: 1, b: 2 }, scope: {}, metric: 'yards', stat: 's', subject: { kind: 'player' } }, { stumped, specificity: realRemote.specificity }), false);
  t('facts only from the answer', factsOf({ headline: 'H', line: 'L', notes: ['Read as x', 'n'], table: { rows: [['a', 1]] }, also: [{ headline: 'A', line: '' }] }), ['H', 'L', 'A', 'n', 'a 1']);

  t('numbers: copied ok', [realRemote.numbersOk('He ran for 133 yards on 26 carries.', ['Gibbs has 26 carries for 1,133 yards', 'x 133']), realRemote.numbersOk('That is 5.1 a carry.', ['5.10 avg'])], [true, true]);
  t('numbers: invented rejected', [realRemote.numbersOk('He had 140 yards.', ['133 yards']), realRemote.numbersOk('He is 2nd.', ['133 yards'])], [false, false]);
  const nf = (text) => ({ fetch: async () => ({ ok: true, json: async () => ({ text }) }) });
  const facts = ['Jahmyr Gibbs has 26 carries in his last game for 133 yards (5.1 avg).'];
  t('narrate: good sentence kept', await realRemote.narrate('how good was gibbs', facts, nf('Gibbs ran 26 times for 133 yards, 5.1 a carry.')), 'Gibbs ran 26 times for 133 yards, 5.1 a carry.');
  t('narrate: invented number dropped', await realRemote.narrate('how good was gibbs', facts, nf('Gibbs ran for 150 yards.')), null);
  t('narrate: invented name dropped', await realRemote.narrate('how good was gibbs', facts, nf('Gibbs outplayed Barkley with 133 yards.')), null);

  const pf = (j) => ({ fetch: async () => ({ ok: true, json: async () => j }) });
  let p = await realRemote.plan('whos cooking', () => true, { ...pf({ text: 'Lions leading rusher this season' }), shots: [], pairs: [] });
  t('plan: old Worker still works', [p?.queries, p?.none], [['Lions leading rusher this season'], false]);
  p = await realRemote.plan('whos cooking', () => true, { ...pf({ queries: ['a b c', 'Lions leading rusher this season', 'x', 'y'], none: false }), shots: [], pairs: [] });
  t('plan: at most 3 queries', p?.queries.length, 3);
  p = await realRemote.plan('whos cooking', (w) => w !== 'Mahomes' && w !== 'Patrick', { ...pf({ queries: ['Patrick Mahomes yards'] }), shots: [], pairs: [] });
  t('plan: unknown name dropped', p?.queries, []);
  CONFIG.ASK_URL = ''; realRemote.resetBreaker();
  return { count, failures };
}
