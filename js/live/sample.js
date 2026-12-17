// Sample mode: replays a saved, finished game one play at a time, as if it were live.
import { allDrives } from '../data/schema.js';

export function sampleLength(full) {
  return allDrives(full).reduce((n, d) => n + d.plays.length, 0);
}

// Names come from the final box score; its stats are removed so nothing leaks from the future.
export function sampleRosters(full) {
  const rosters = {};
  for (const t of full.boxscore.players) {
    rosters[t.team.id] = { athletes: [{ position: 'offense', items: t.statistics.flatMap((c) => c.athletes.map((a) => a.athlete)) }] };
  }
  return rosters;
}

export function sliceSummary(full, count) {
  const total = sampleLength(full);
  if (count >= total) return full;
  let left = count;
  const drives = [];
  for (const d of allDrives(full)) {
    if (left <= 0) break;
    const plays = d.plays.slice(0, left);
    left -= plays.length;
    if (plays.length === d.plays.length) { drives.push({ ...d, plays }); continue; }
    drives.push({ id: d.id, team: d.team, plays, timeElapsed: { displayValue: elapsed(plays) } });
  }
  const shown = drives.flatMap((d) => d.plays);
  const last = shown.at(-1);
  const comp = full.header.competitions[0];
  const ids = new Set(shown.map((p) => p.id));
  const competitors = comp.competitors.map((c) => ({
    ...c, linescores: [], score: String((c.homeAway === 'home' ? last?.homeScore : last?.awayScore) ?? 0),
  }));
  const status = {
    period: last?.period?.number || 1, displayClock: last?.clock?.displayValue || '15:00',
    type: { state: 'in', completed: false, shortDetail: 'Replay' },
  };
  return {
    header: { ...full.header, competitions: [{ ...comp, competitors, status }] },
    gameInfo: full.gameInfo,
    drives: { previous: drives },
    winprobability: (full.winprobability || []).filter((w) => ids.has(w.playId)),
  };
}

// Possession time for a drive still in progress: from its first snap to its latest.
function elapsed(plays) {
  const at = (p) => (p.period.number - 1) * 900 + 900 - p.clock.displayValue.split(':').reduce((m, x) => m * 60 + Number(x), 0);
  const s = Math.max(0, at(plays.at(-1)) - at(plays[0]));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
