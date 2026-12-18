// "Biggest comeback": the largest deficit a team faced at one of its own snaps in a game it went on to win.
// Only the team's offensive plays are seen, so the true low point (during the other team's drives) can be a bit deeper.
import { teamGames } from './facts/games.js';
import { theTeam, plural, scopePhrase } from './describe.js';

export const COMEBACK = /\b(comebacks?|come from behind|came back from|overcame|overcome a deficit|blown leads?|blew a lead|largest deficit|biggest deficit)\b/;

export async function comebackAnswer(q, { store, meta, team, season }) {
  const ctx = { season, firstSeason: meta.manifest.seasons[0] };
  const scope = q.explicitScope && q.scope && ['season', 'seasons', 'career'].includes(q.scope.kind) ? q.scope : { kind: 'season', season };
  const games = teamGames(meta.games, team, { filters: q.filters, scope }, ctx);
  if (!games.length) return { headline: `I have no finished games for ${theTeam(team, false)} ${scopePhrase(scope, ctx)}.`, notes: [], plays: [], empty: true };
  const years = [...new Set(games.map((x) => x.g.season))];
  const plays = (await Promise.all(years.map((y) => store.shard(`teams/${team}_${y}`).catch(() => [])))).flat();
  const worst = new Map();
  for (const p of plays) {
    if (p.offense !== team || p.scoreDiff == null) continue;
    worst.set(p.gameId, Math.min(worst.get(p.gameId) ?? 0, p.scoreDiff));
  }
  const label = theTeam(team);
  const blown = /\b(blown leads?|blew a lead)\b/.test(q.smart.said);
  const rows = games.filter((x) => (blown ? x.result === 'L' : x.result === 'W')).map((x) => ({ x, d: -(worst.get(x.g.id) ?? 0) }))
    .filter((r) => r.d > 0).sort((a, b) => b.d - a.d);
  const when = scopePhrase(scope, ctx);
  if (blown) return { headline: 'I can’t see leads during the other team’s drives, so I can’t say who blew one. Ask for the biggest comeback instead.', notes: [], plays: [], empty: true };
  if (!rows.length) return { headline: `${label} haven’t trailed in a win ${when}.`, notes: [], plays: [], empty: true };
  const show = ({ x, d }) => `${d} points down, then won ${x.us}-${x.them} ${x.home ? 'vs' : 'at'} ${x.opp} on ${x.g.date}`;
  return {
    headline: `${label}’ biggest comeback ${when}: ${show(rows[0])}.`,
    line: plural(rows.length, 'win') + ' after trailing',
    table: { head: ['Date', 'Game', 'Was down', 'Final'], rows: rows.slice(0, 6).map(({ x, d }) => [x.g.date, `${x.home ? 'vs' : 'at'} ${x.opp}`, d, `W ${x.us}-${x.them}`]) },
    notes: ['Measured at the team’s own snaps, so the true low point may be a little lower.'], plays: [],
  };
}
