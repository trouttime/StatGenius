// "The Lions' record when Goff throws 2 interceptions", "do we win when Gibbs runs for 100": the team result in games where a player hit a mark.
import { side, tally } from './facts/games.js';
import { pick } from './facts/stats.js';
import { plural, scopePhrase, theTeam } from './describe.js';

const STATS = '(yards|touchdowns|tds|catches|receptions|sacks|tackles|interceptions|picks|carries|attempts|targets)';
export const RECORD_WHEN = new RegExp(`\\b(record|win|wins|won|lose|lost|losses|undefeated|unbeaten)\\b.*\\b(when|if|in games (where|in which|with))\\b.*?(over |more than |at least |above )?(\\d+)\\+? ?(or more )?(rushing |receiving |passing )?${STATS}\\b`);

// "the Lions record when Gibbs scores a touchdown", "do we win when Goff throws an interception": a single event, so a mark of 1.
const ONCE = /\b(record|win|wins|won|lose|lost|losses)\b.*\b(when|if)\b.*\b(scores?|scored|has|had|catch(es)?|caught|throws?|threw|gets?|got|records?|(runs?|ran|rush(es)?|scampers?) for)\b (an? |one |at least one |a )?(touchdown|td|interception|pick|sack)\b/;

export function readRecordWhen(t) {
  const once = t.match(ONCE);
  if (once && once[5]) return { n: 1, what: 'rushing touchdowns' };
  if (once && /^(throws?|threw)$/.test(once[3]) && once[8] !== 'interception') return { n: 1, what: 'passing touchdowns' };
  if (once) return { n: 1, what: once[8] === 'td' ? 'touchdowns' : once[8] === 'pick' ? 'interceptions' : `${once[8]}s` };
  const m = t.match(RECORD_WHEN);
  if (!m) return null;
  const strict = /over|more than|above/.test(m[4] || '') && /yards/.test(m[8]);
  const what = `${(m[7] || '').trim()} ${m[8] === 'picks' ? 'interceptions' : m[8]}`.trim();
  return { n: Number(m[5]) + (strict ? 1 : 0), what };
}

export async function recordWhenAnswer(q, env, counter, val) {
  const { store, meta, player, season } = env;
  const [key, label] = counter(q.smart.what, player.pos) || [];
  if (!key) return { headline: 'I can do this for yards, touchdowns, catches, sacks, tackles, carries, interceptions and targets.', notes: [], plays: [], empty: true };
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const scope = q.explicitScope && q.scope && q.scope.kind !== 'game' ? q.scope : { kind: 'career' };
  const log = await store.file(`log/${player.id}`);
  const rows = pick(log || [], meta.games, { ...q, scope, filters: {} }, ctx).filter((r) => r.g.hs != null && r.g.as != null);
  // "The Lions record when Goff…" names his team; "against the Lions" names the opponent.
  const named = typeof q.filters.opponent === 'string' && !/\b(vs|versus|against)\b/.test(q.smart.said) ? q.filters.opponent : null;
  const hit = rows.filter((r) => !named || r.team === named).filter((r) => val(r.stats, key) >= q.smart.n).map((r) => ({ ...side(r.g, r.team), v: val(r.stats, key) }));
  const where = scope.kind === 'career' ? `since ${ctx.firstSeason}` : scopePhrase(scope, ctx);
  if (!hit.length) return { headline: `${player.name} has no games with ${q.smart.n}+ ${label} ${where}.`, notes: [], plays: [], empty: true };
  const t = tally(hit);
  return {
    headline: `${named ? theTeam(named) : `${player.name}’s team`} ${named ? 'are' : 'is'} ${t.text} when ${player.name} has ${q.smart.n}+ ${label} ${where}.`,
    line: `${plural(hit.length, 'game')} of ${rows.length}`,
    table: { head: ['Date', 'Game', label, 'Result'], rows: [...hit].reverse().slice(0, 8).map((x) => [x.g.date, `${x.home ? 'vs' : 'at'} ${x.opp}`, String(x.v), `${x.result} ${x.us}-${x.them}`]) },
    notes: ['Counted from game logs (regular season and playoffs), with the result of the team he played for that day.'], plays: [],
  };
}
