// Faster live plays. ESPN's game summary (what the app polled) shows a new play about 20 seconds after ESPN's own
// play-by-play list does; both carry the same play objects. This reads the newest plays from the play-by-play list
// and slots the ones the summary doesn't have yet into its drives, so the rest of the app sees an ordinary summary.
const SPORT = { nfl: 'nfl', cfb: 'college-football' };
const idIn = (ref, key) => String(ref?.$ref || '').match(new RegExp(`/${key}/(\\d+)`))?.[1] || null;
const num = (v) => Number(v) || 0;

export const coreUrl = (league, eventId, query) =>
  `https://sports.core.api.espn.com/v2/sports/football/leagues/${SPORT[league]}/events/${eventId}/competitions/${eventId}/plays?${query}&_=${Date.now()}`;

// The play-by-play list's team links ("…/teams/24?…") become the { id } the summary uses.
const spot = (s) => (s ? { ...s, team: s.team ? { id: idIn(s.team, 'teams') || s.team.id } : undefined } : s);
export function toSummaryPlay(p) {
  const { $ref, drive, team, participants, probability, alternativeText, shortAlternativeText, priority, ...rest } = p;
  return { ...rest, priority: !!priority, start: spot(p.start), end: spot(p.end), teamParticipants: p.teamParticipants };
}

const allPlays = (drives) => [...new Set([...(drives.previous || []), ...(drives.current ? [drives.current] : [])])].flatMap((d) => d.plays || []);

// Returns a copy of the summary with any plays it is missing added, scores and clock brought up to date.
// `items` are play-by-play list items. `gap` is true when the list holds more plays than the summary plus these items (the coin toss is allowed for).
export function mergeCorePlays(summary, items, total = null) {
  // ESPN lists the drive in progress in both `previous` and `current`: keep one copy of each drive and point both at it.
  const copies = new Map();
  const copy = (d) => { if (!copies.has(d.id)) copies.set(d.id, { ...d, plays: [...(d.plays || [])] }); return copies.get(d.id); };
  const drives = { previous: (summary.drives?.previous || []).map(copy), current: summary.drives?.current ? copy(summary.drives.current) : null };
  const have = new Set(allPlays(drives).map((p) => p.id));
  // Plays with no drive (the coin toss) are not scrimmage plays; the summary already carries them.
  const fresh = items.filter((p) => !have.has(p.id) && idIn(p.drive, 'drives')).sort((a, b) => num(a.sequenceNumber) - num(b.sequenceNumber));
  if (!fresh.length) return { summary, added: 0, gap: total != null && have.size < total - 1 };
  for (const p of fresh) {
    const id = idIn(p.drive, 'drives');
    let d = copies.get(id);
    if (!d) {
      d = { id, description: '', team: { id: idIn(p.start?.team, 'teams') || p.start?.team?.id }, isScore: false, offensivePlays: 0, plays: [] };
      copies.set(id, d);
      drives.previous.push(d);
      drives.current = d;
    }
    d.plays.push(toSummaryPlay(p));
    if (p.scoringPlay) d.isScore = true;
  }
  const last = fresh.at(-1);
  const comp = summary.header.competitions[0];
  const competitors = comp.competitors.map((c) => ({ ...c, score: String(c.homeAway === 'home' ? last.homeScore : last.awayScore) }));
  const status = { ...comp.status, period: last.period?.number ?? comp.status.period, displayClock: last.clock?.displayValue ?? comp.status.displayClock };
  const header = { ...summary.header, competitions: [{ ...comp, competitors, status }, ...summary.header.competitions.slice(1)] };
  const out = { ...summary, drives, header };
  return { summary: out, added: fresh.length, gap: total != null && allPlays(drives).length < total - 1 };
}

// One fast poll. `last` is how many plays the list had last time, so only the page it ends on (and the next) is fetched:
// about 5 KB a play instead of the whole game. Falls back to the whole list the first time.
export async function fetchTail(league, eventId, last, getJSON, size = 8) {
  if (!last) return fetchAll(league, eventId, getJSON);
  const page = Math.ceil((last + 1) / size);
  const pages = [page, page + 1];
  if (page > 1 && last % size < 4) pages.unshift(page - 1);
  const got = await Promise.all(pages.map((n) => getJSON(coreUrl(league, eventId, `limit=${size}&page=${n}`))));
  const count = Math.max(...got.map((g) => g.count || 0));
  // More plays than these pages reach: take the whole list.
  if (count > (page + 1) * size) return fetchAll(league, eventId, getJSON);
  return { items: got.flatMap((g) => g.items || []), count };
}

export async function fetchAll(league, eventId, getJSON) {
  const all = await getJSON(coreUrl(league, eventId, 'limit=1000'));
  return { items: all.items || [], count: all.count || 0 };
}
