// Contracts (from OverTheCap via nflverse) and the live injury report (from ESPN).
import { theTeam, teamName } from '../describe.js';
import { getJSON } from '../../data/espn.js';
import { TEAMS } from '../../data/teams.js';
import { toCode } from '../../data/liveadapter.js';

const money = (m) => (m == null ? '—' : m >= 1 ? `$${Number(m.toFixed(1))}M` : `$${Math.round(m * 1000)}K`);
// A zero cap hit or salary means the source hasn’t filled that year in.
const yearly = (m) => (m ? money(m) : '—');

export function salaryAnswer(player, team, contracts, players) {
  const note = 'Contract figures from OverTheCap (via nflverse); they can lag recent deals.';
  if (player) {
    const c = contracts?.[player.id];
    if (!c) return { headline: `I have no current contract for ${player.name}.`, notes: [note], plays: [], empty: true };
    return {
      headline: `${player.name}’s contract averages ${money(c.apy)} a year (${c.years} years, ${money(c.value)}, signed ${c.signed}).`,
      table: { head: null, rows: [['Average per year', money(c.apy)], ['Total value', money(c.value)], ['Guaranteed', money(c.gtd)],
        [`${c.season} salary cap hit`, yearly(c.cap)], [`${c.season} base salary`, yearly(c.base)]] },
      notes: [note], plays: [],
    };
  }
  const list = players.filter((p) => p.team === team && contracts?.[p.id]).map((p) => ({ p, c: contracts[p.id] })).sort((a, b) => b.c.apy - a.c.apy);
  if (!list.length) return { headline: `I have no contracts for ${theTeam(team, false)}.`, notes: [note], plays: [], empty: true };
  return {
    headline: `${list[0].p.name} is the highest paid of ${theTeam(team, false)} at ${money(list[0].c.apy)} a year.`,
    table: { head: ['Player', 'Per year', 'Cap hit'], rows: list.slice(0, 10).map((x) => [x.p.name, money(x.c.apy), yearly(x.c.cap)]) },
    notes: [note], plays: [],
  };
}

export async function fetchInjuries() {
  const data = await getJSON('https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries');
  const codes = new Map(TEAMS.map((t) => [String(t.id), toCode(t.abbr)]));
  return (data.injuries || []).flatMap((group) => (group.injuries || []).map((i) => ({
    team: codes.get(String(group.id)),
    espn: i.athlete?.id || i.athlete?.links?.[0]?.href?.match(/\/id\/(\d+)/)?.[1] || null,
    name: i.athlete?.displayName, status: i.status, part: i.details?.type || null, detail: i.details?.detail || null,
    back: i.details?.returnDate || null, note: i.shortComment || null, date: i.date?.slice(0, 10) || null,
  })));
}

const what = (i) => [i.part, i.detail && i.detail !== 'Not Specified' ? i.detail.toLowerCase() : null].filter(Boolean).join(' ').toLowerCase();

export function injuryAnswer(player, team, list) {
  const source = 'Live from ESPN’s injury report.';
  if (player) {
    const i = list.find((x) => (player.espn && x.espn === player.espn) || x.name === player.name);
    if (!i) return { headline: `${player.name} isn’t on the injury report right now.`, notes: [source], plays: [] };
    return { headline: `${player.name} is listed as ${i.status}${what(i) ? ` (${what(i)})` : ''}.`, context: i.note, notes: [`Updated ${i.date}. ${source}`], plays: [] };
  }
  const mine = list.filter((x) => x.team === team);
  if (!mine.length) return { headline: `No one is on the injury report for ${theTeam(team, false)}.`, notes: [source], plays: [] };
  const order = ['Out', 'Doubtful', 'Questionable', 'Injured Reserve'];
  mine.sort((a, b) => ((order.indexOf(a.status) + 9) % 9) - ((order.indexOf(b.status) + 9) % 9));
  return {
    headline: `${teamName(team)} injury report: ${mine.length} listed.`,
    table: { head: ['Player', 'Status', 'Injury'], rows: mine.map((i) => [i.name, i.status, what(i) || '—']) }, notes: [source], plays: [],
  };
}
