// Normalizes an ESPN game summary into the unified Play schema (spec section 4).
import { parsePlayText, teamCode } from '../parse/playtext.js';
import { parseCollegeText } from '../parse/playtext-cfb.js';
import { makeNameIndex } from '../parse/names.js';

const clockSec = (s = '0:00') => s.split(':').reduce((m, x) => m * 60 + Number(x), 0);
const SCRIMMAGE = new Set(['run', 'pass', 'sack', 'scramble', 'kneel', 'spike']);
export const isScrimmage = (p) => SCRIMMAGE.has(p.playType) && !p.noPlay && !p.twoPoint;

export function allDrives(summary) {
  const list = [...(summary.drives?.previous || [])];
  const cur = summary.drives?.current;
  if (cur?.plays?.length) {
    const i = list.findIndex((d) => d.id === cur.id);
    if (i >= 0) list[i] = cur; else list.push(cur);
  }
  return list;
}

function buildIndex(summary, rosters) {
  const index = makeNameIndex();
  for (const t of summary.boxscore?.players || []) {
    for (const cat of t.statistics) for (const a of cat.athletes) index.add(t.team.id, a.athlete, 2);
  }
  for (const [teamId, roster] of Object.entries(rosters)) {
    for (const g of roster?.athletes || []) {
      // Active groups outrank injured reserve and practice squad.
      for (const a of g.items || []) index.add(teamId, a, ['offense', 'defense', 'specialTeam'].includes(g.position) ? 1 : 0);
    }
  }
  return index;
}

function teamInfo(c) {
  return {
    id: String(c.team.id), abbr: c.team.abbreviation, location: c.team.location, name: c.team.name,
    color: c.team.color, score: Number(c.score ?? 0), record: c.record?.[0]?.summary || '',
    linescores: (c.linescores || []).map((l) => l.displayValue),
  };
}

export function normalizeGame(summary, { league = 'nfl', rosters = {} } = {}) {
  const comp = summary.header.competitions[0];
  const home = teamInfo(comp.competitors.find((c) => c.homeAway === 'home'));
  const away = teamInfo(comp.competitors.find((c) => c.homeAway === 'away'));
  const other = (id) => (id === home.id ? away.id : home.id);
  const byAbbr = { [home.abbr]: home.id, [away.abbr]: away.id };
  const index = buildIndex(summary, rosters);
  const parse = league === 'cfb' ? parseCollegeText : parsePlayText;
  const venue = summary.gameInfo?.venue;
  const game = {
    league, id: String(summary.header.id), date: comp.date, season: summary.header.season?.year, week: summary.header.week,
    home, away, state: comp.status.type.state, detail: comp.status.type.shortDetail || comp.status.type.detail,
    period: comp.status.period, clock: comp.status.displayClock, venue: venue?.fullName || '', drives: [], plays: [],
  };
  let previousPenalty = null;
  for (const d of allDrives(summary)) {
    const driveTeam = String(d.team?.id ?? byAbbr[d.team?.abbreviation] ?? '');
    const drive = {
      id: d.id, team: driveTeam, result: d.result || null, label: d.displayResult || d.result || 'In progress',
      yards: d.yards ?? 0, offensivePlays: d.offensivePlays ?? 0, seconds: d.timeElapsed ? clockSec(d.timeElapsed.displayValue) : null, plays: [],
    };
    for (const raw of d.plays || []) {
      const desc = raw.text || '';
      const x = parse(desc);
      const startTeam = String(raw.start?.team?.id || driveTeam);
      const offense = x.playType === 'kickoff' ? driveTeam : startTeam;
      const defense = other(offense);
      const q = raw.period?.number || 1;
      const sec = clockSec(raw.clock?.displayValue);
      const yardline100 = raw.start?.yardsToEndzone ?? null;
      const who = (n, team) => index.resolve(n, team);
      const play = {
        ...x,
        src: 'live', league, gameId: game.id, season: game.season, week: game.week, date: game.date,
        id: raw.id, wallclock: raw.wallclock || null, offense, defense, home: home.id, away: away.id, typeId: raw.type?.id,
        quarter: q, clock: raw.clock?.displayValue || '', clockSec: sec, gameSecLeft: Math.max(0, 4 - q) * 900 + (q <= 4 ? sec : 0),
        down: raw.start?.down > 0 ? raw.start.down : null, toGo: raw.start?.distance ?? null, yardline100,
        scoreDiff: null, homeScore: raw.homeScore ?? 0, awayScore: raw.awayScore ?? 0,
        downText: raw.start?.downDistanceText || '', end: raw.end || null, epa: null, desc,
        rusher: who(x.rusher, offense), passer: who(x.passer, offense), receiver: who(x.receiver, offense),
        interceptor: who(x.interceptor, defense),
        tacklers: x.tacklers.map((n) => ({ ...who(n, x.playType === 'kickoff' ? other(offense) : defense), team: x.playType === 'kickoff' ? other(offense) : defense })),
        sackers: x.sackers.map((n) => ({ ...who(n, defense), team: defense })),
      };
      // Kick and punt coverage tackles belong to the kicking team.
      if (x.playType === 'punt') play.tacklers = x.tacklers.map((n) => ({ ...who(n, offense), team: offense }));
      for (const pen of play.penalties) pen.teamId = byAbbr[teamCode(pen.team)] || null;
      play.timeoutBy = x.timeoutBy && (byAbbr[x.timeoutBy] || [home, away].find((t) => t.location === x.timeoutBy)?.id || null);
      const challenge = desc.match(/(\w[\w .]*?) challenged .*\(Timeout #\d\.\)/);
      if (challenge) play.timeoutBy = [home, away].find((t) => challenge[1].endsWith(t.location) || challenge[1].endsWith(t.name))?.id || null;
      applyOffensiveSpot(play, byAbbr);
      // ESPN sometimes repeats a dead-ball penalty as its own entry; count it once.
      const sig = play.penalties.filter((n) => n.accepted).map((n) => `${n.team}|${n.type}|${n.yards}|${n.spot}`).join();
      play.duplicatePenalty = x.playType === 'penalty' && !!sig && sig === previousPenalty;
      previousPenalty = sig || (x.playType === 'other' ? previousPenalty : null);

      const off = offense === home.id ? play.homeScore : play.awayScore;
      const def = offense === home.id ? play.awayScore : play.homeScore;
      play.scoreDiff = off - def; // score after this play
      play.firstDown = isScrimmage(play) && !play.interception && !(play.fumble && play.recoveredBy)
        && play.down != null && (play.yards >= play.toGo || play.touchdown);
      play.fumbleLost = fumbleLoser(play, byAbbr, other);
      drive.plays.push(play);
      game.plays.push(play);
    }
    game.drives.push(drive);
  }
  // Finished games omit the period from the header.
  const last = game.plays[game.plays.length - 1];
  game.period ||= last?.quarter || 0;
  game.clock ||= last?.clock || '';
  return game;
}

// An offensive foul behind the end of the run or catch cuts the official gain back to the spot of the foul.
function applyOffensiveSpot(play, byAbbr) {
  if (play.noPlay || !isScrimmage(play) || play.yardline100 == null) return;
  for (const pen of play.penalties) {
    const m = pen.accepted && pen.teamId === play.offense && pen.spot?.match(/^([A-Z]{2,3}) (\d+)$/);
    if (!m) continue;
    const spot = byAbbr[teamCode(m[1])] === play.offense ? 100 - Number(m[2]) : Number(m[2]);
    play.yards = Math.min(play.yards, play.yardline100 - spot);
  }
}

// Returns the id of the team that lost a fumble on this play, or null.
function fumbleLoser(play, byAbbr, other) {
  if (play.noPlay || !play.fumble || !play.recoveredBy) return null;
  const got = byAbbr[play.recoveredBy];
  if (!got) return null;
  const held = play.playType === 'kickoff' || play.playType === 'punt'
    ? (play.playType === 'punt' ? other(play.offense) : play.offense)
    : play.offense;
  return got !== held ? held : null;
}
