// Each question in questions.json must parse to the expected query. Uses a trimmed player table.
import { makeEntities } from '../js/ask/entities.js';
import { parseQuestion, finalize, teamSubject } from '../js/ask/parser.js';
import { isFollowUp, merge } from '../js/ask/context.js';
import { toObjects } from '../js/data/nflverse.js';

export async function runAskSuite(load) {
  const players = toObjects(await load('fixtures/players_sample.json'));
  const entities = makeEntities(players);
  const ctx = { entities, followed: 'DET', season: 2026, liveIds: new Set(), hasLive: false };
  const cases = await load('questions.json');
  const failures = [];
  let last = null;
  for (const c of cases) {
    let q = parseQuestion(c.q, ctx);
    if (c.follow && isFollowUp(q, last)) q = merge(q, last);
    if (!q.subject && q.intent !== 'bio') { q.subject = teamSubject('DET'); q.role = q.words.defense ? 'defense' : 'offense'; }
    q = finalize(q, ctx);
    last = q;
    const player = q.subject?.kind === 'player' ? entities.byId.get(q.subject.id) : null;
    const got = {
      intent: q.intent, topic: q.topic, stat: q.stat, player: player?.name, team: q.subject?.kind === 'team' ? q.subject.id : undefined, role: q.role,
      filters: q.filters, scope: q.scope?.kind, season: q.scope?.season, metric: q.metric, leaderStat: q.leaderStat, leaderWho: q.leaderWho, bio: q.bioField,
      compare: q.compare ? (q.compare.by === 'split' ? q.compare.name : q.compare.by) : null,
      teamStat: q.team?.metric, side: q.team?.side, kind: q.team?.kind,
      jersey: player ? [player.team, player.jersey] : undefined, position: player?.pos, smart: q.smart?.kind === 'threshold' ? `${q.smart.mode} ${q.smart.cmp} ${q.smart.n} ${q.smart.stat}` : undefined,
    };
    const sorted = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));
    const bad = Object.entries(c.expect).filter(([k, v]) => sorted(got[k]) !== sorted(v));
    if (bad.length) failures.push(`"${c.q}"\n    ${bad.map(([k, v]) => `${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(got[k])}`).join('\n    ')}`);
  }
  return { count: cases.length, failures };
}
