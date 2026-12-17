// Turns play-text names ("J.Gibbs", "A.St. Brown", "Jo.Williams") into roster ids.
const SUFFIX = /\s+(jr\.?|sr\.?|ii|iii|iv|v)$/i;
const key = (s) => s.toLowerCase().replace(SUFFIX, '').replace(/[^a-z]/g, '');

export function makeNameIndex() {
  const byTeam = new Map();
  const index = {
    // Add players who actually appear in the game first; they win ties over the rest of the roster.
    add(teamId, a, priority = 0) {
      if (!a?.id || !a.displayName || Number(a.id) < 0) return;
      const list = byTeam.get(String(teamId)) || byTeam.set(String(teamId), []).get(String(teamId));
      if (list.some((p) => p.id === String(a.id))) return;
      const display = a.displayName.trim();
      const firstName = a.firstName || display.split(' ')[0];
      const lastName = a.lastName || display.slice(firstName.length).trim();
      list.push({ id: String(a.id), name: display, first: key(firstName), last: key(lastName), jersey: a.jersey, priority });
    },
    resolve(raw, teamId) {
      if (!raw) return null;
      const m = raw.match(/^([A-Za-z'-]+)\.\s?(.+)$/);
      const fallback = { id: `${teamId}:${raw}`, name: raw };
      if (!m) return fallback;
      const first = key(m[1]);
      const last = key(m[2]);
      const hits = (byTeam.get(String(teamId)) || [])
        .filter((p) => p.last === last && p.first.startsWith(first))
        .sort((a, b) => b.priority - a.priority);
      return hits.length ? { id: hits[0].id, name: hits[0].name } : fallback;
    },
  };
  return index;
}
