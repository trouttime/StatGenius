import { CONFIG, ENDPOINTS } from '../config.js';

export async function getJSON(url) {
  const target = CONFIG.USE_PROXY && CONFIG.PROXY_URL
    ? `${CONFIG.PROXY_URL}?url=${encodeURIComponent(url)}` : url;
  const res = await fetch(target, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`ESPN request failed (${res.status})`);
  return res.json();
}

// The college schedule call can come back empty unless the season and season type are named.
export async function getSchedule(league, teamId) {
  if (league === 'nfl') return (await getJSON(ENDPOINTS.schedule(league, teamId))).events || [];
  const now = new Date();
  const season = now.getMonth() < 2 ? now.getFullYear() - 1 : now.getFullYear();
  const lists = await Promise.all([2, 3].map((t) =>
    getJSON(ENDPOINTS.schedule(league, teamId, `?season=${season}&seasontype=${t}`))));
  return lists.flatMap((l) => l.events || []).sort((a, b) => new Date(a.date) - new Date(b.date));
}
export const getSummary = (league, eventId) => getJSON(ENDPOINTS.summary(league, eventId));
export const getRoster = (league, teamId) => getJSON(ENDPOINTS.roster(league, teamId));
