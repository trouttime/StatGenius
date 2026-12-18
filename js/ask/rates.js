// "Sack rate": sacks taken per dropback (pass attempts + sacks), the way the league states it.
// Only the team's own offense is stored, so the defensive version isn't available and is said so.
import { theTeam, plural, scopePhrase, pct } from './describe.js';

export const SACK_RATE = /\bsack (rate|percentage|pct)\b|\bhow often (are|is|do|does) .*\b(sacked|get sacked)\b|\bpercent(age)? of (dropbacks|pass plays) .*sack/;

export async function sackRateAnswer(q, { store, team, season, meta }) {
  const scope = q.explicitScope && q.scope && ['season', 'seasons'].includes(q.scope.kind) ? q.scope : { kind: 'season', season };
  const years = scope.kind === 'season' ? [scope.season || season] : meta.manifest.seasons.filter((y) => y >= scope.from);
  const plays = (await Promise.all(years.map((y) => store.shard(`teams/${team}_${y}`).catch(() => [])))).flat().filter((p) => p.offense === team);
  const sacks = plays.filter((p) => p.playType === 'sack').length;
  const back = plays.filter((p) => p.playType === 'pass' || p.playType === 'sack').length;
  const label = theTeam(team);
  const when = scopePhrase(scope, { season, firstSeason: meta.manifest.seasons[0] });
  if (!back) return { headline: `I have no dropbacks for ${theTeam(team, false)} ${when}.`, notes: [], plays: [], empty: true };
  const defense = /\b(defense|defence|get|got|generate|record|bring down|opponents?)\b/.test(q.smart.said);
  return {
    headline: `${label} were sacked on ${pct((100 * sacks) / back)} of their dropbacks ${when} (${sacks} sacks in ${back} dropbacks).`,
    line: `${plural(sacks, 'sack')} · ${plural(back, 'dropback')}`,
    notes: [defense ? 'That is sacks taken. A defensive sack rate needs the other teams’ dropbacks, which aren’t stored, so ask “Lions sacks” for how many the defense has.' : 'Dropbacks are pass attempts plus sacks.'],
    plays: plays.filter((p) => p.playType === 'sack'),
  };
}
