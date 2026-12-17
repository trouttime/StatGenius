// Estimated expected points for live plays: EP after minus EP before, from the table built out of history.
export function expectedPoints(table, down, toGo, yl) {
  if (!table || !down || !yl || yl < 1 || yl > 99) return null;
  const d = table.distance.findIndex((max) => toGo <= max);
  const spot = Math.floor((yl - 1) / 5);
  return table.cells[`${down}-${d < 0 ? table.distance.length : d}-${spot}`] ?? table.fallback[`${down}-${spot}`] ?? null;
}

export function liveEpa(table, p, endTeamIsOffense) {
  const before = expectedPoints(table, p.down, p.toGo, p.yardline100);
  if (before == null) return null;
  if (p.touchdown && !p.interception && !p.fumbleLost) return 7 - before;
  if (p.playType === 'fg') return (p.fgGood ? 3 : 0) - before;
  const end = p.end;
  if (!end || end.down == null || end.down < 1) return null;
  const after = expectedPoints(table, end.down, end.distance, end.yardsToEndzone);
  if (after == null) return null;
  return (endTeamIsOffense ? after : -after) - before;
}
