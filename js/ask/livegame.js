// Finds the game Ask should treat as "this game": in progress now, or finished in the last few days.
import { TEAMS, COLLEGE_TEAMS } from '../data/teams.js';
import { getSchedule, getSummary, getRoster, getJSON } from '../data/espn.js';
import { mergeCorePlays, fetchAll } from '../data/livemerge.js';
import { normalizeGame } from '../data/schema.js';
import { adaptLive, toCode, collegeId } from '../data/liveadapter.js';
import { defenders } from '../engine/gamestats.js';

const RECENT = 8 * 86400e3;

export function teamByKey(key) {
  const [league, id] = key.split(':');
  const t = (league === 'cfb' ? COLLEGE_TEAMS : TEAMS).find((x) => String(x.id) === id);
  return { league, id, code: toCode(t?.abbr || 'DET') };
}

function espnTeam(code) {
  const college = COLLEGE_TEAMS.find((t) => t.abbr === code);
  if (college) return { league: 'cfb', id: String(college.id) };
  const pro = TEAMS.find((t) => toCode(t.abbr) === code);
  return pro ? { league: 'nfl', id: String(pro.id) } : null;
}

function rosterPlayers(game, summaryRosters, season) {
  const out = [];
  for (const side of [game.home, game.away]) {
    for (const group of summaryRosters[side.id]?.athletes || []) {
      for (const a of group.items || []) {
        const name = a.displayName || a.fullName;
        if (!name) continue;
        const [first, ...rest] = name.split(' ');
        out.push({
          id: game.league === 'cfb' ? collegeId(a.id, name) : a.id, name, first: a.firstName || first, lname: a.lastName || rest.join(' '), pos: a.position?.abbreviation,
          team: toCode(side.abbr), jersey: Number(a.jersey) || null, last: season, vol: 0, teams: [], def: null,
          height: a.height, weight: a.weight, hometown: a.birthPlace ? [a.birthPlace.city, a.birthPlace.state].filter(Boolean).join(', ') : null,
          classYear: a.experience?.displayValue || null,
        });
      }
    }
  }
  return out;
}

// Anyone in the play-by-play but missing from the roster feed can still be asked about.
function addFromPlays(live, season) {
  const known = new Set(live.players.map((p) => p.id));
  const spots = [['rusher', 'RB'], ['passer', 'QB'], ['receiver', 'WR']];
  for (const play of live.plays) {
    for (const [key, pos] of spots) {
      const w = play[key];
      if (!w?.id || !w.name || known.has(w.id)) continue;
      known.add(w.id);
      const [first, ...rest] = w.name.replace(/^([A-Z])\./, '$1 ').split(' ').filter(Boolean);
      live.players.push({ id: w.id, name: w.name, first, lname: rest.join(' '), pos, team: play.offense, jersey: null, last: season, vol: 0, teams: [], def: null });
    }
  }
}

function adapt({ data, league, rosters }, meta) {
  const game = normalizeGame(data, { league, rosters });
  const live = adaptLive(game, meta);
  const byEspn = new Map((meta?.players || []).filter((p) => p.espn).map((p) => [p.espn, p.id]));
  live.defense = new Map();
  for (const side of [game.home.id, game.away.id]) {
    for (const d of defenders(game, side)) live.defense.set(league === 'cfb' ? `c${d.id}` : byEspn.get(d.id) || d.id, { ...d, plays: d.plays });
  }
  live.league = league;
  live.players = rosterPlayers(game, rosters, game.season);
  if (league === 'cfb' || !meta) addFromPlays(live, game.season);
  return live;
}

// onScreen: () => the game the Live tab is showing, or null. It covers sample mode too.
export function makeLiveFinder(onScreen = () => null) {
  const cache = new Map();

  async function fetchFor({ league, id }) {
    const events = await getSchedule(league, id);
    const now = Date.now();
    const event = events
      .filter((e) => {
        const state = e.competitions?.[0]?.status?.type?.state;
        return state === 'in' || (state === 'post' && now - new Date(e.date) < RECENT);
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date))[0];
    if (!event) return null;
    let data = await getSummary(league, event.id);
    // The summary runs about 20 s behind ESPN's play list: top it up so answers match the Live tab.
    if (data.header.competitions[0].status.type.state === 'in') {
      try { const core = await fetchAll(league, event.id, getJSON); data = mergeCorePlays(data, core.items, core.count).summary; } catch { /* the summary alone is still right, just older */ }
    }
    const rosters = {};
    await Promise.all(data.header.competitions[0].competitors.map(async (c) => {
      try { rosters[c.id] = await getRoster(league, c.id); } catch { /* names still come from the box score */ }
    }));
    return { data, league, rosters };
  }

  return async function liveFor(code, meta) {
    const team = espnTeam(code);
    if (!team) return null;
    const shown = onScreen();
    const competitors = shown?.data.header.competitions[0].competitors || [];
    const state = shown?.data.header.competitions[0].status.type.state;
    if (shown && shown.league === team.league && competitors.some((c) => String(c.id) === team.id) && (state === 'in' || shown.sample)) {
      return adapt(shown, meta);
    }
    const hit = cache.get(code);
    const age = hit ? Date.now() - hit.at : Infinity;
    if (age < (hit?.live ? 4_000 : 300_000)) return hit.raw ? adapt(hit.raw, meta) : null;
    const raw = await fetchFor(team);
    cache.set(code, { at: Date.now(), raw, live: raw?.data.header.competitions[0].status.type.state === 'in' });
    return raw ? adapt(raw, meta) : null;
  };
}
