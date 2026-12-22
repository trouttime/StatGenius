// Gathers the plays a question needs (saved history plus any current game) and computes the answer.
import { buildAnswer } from './answer.js';
import { linkPrevious, scopedPlays } from '../engine/query.js';
import { teamName } from './describe.js';

// A last meeting, holiday or playoff game can be years back, so those read every season.
const GAME_WIDE = ['opponent', 'holiday', 'playoffs', 'round', 'stadium', 'week', 'weekday', 'afterBye'];
const ROUNDS = { WC: 'the wild card round', DIV: 'the divisional round', CON: 'the conference championship', SB: 'the Super Bowl' };
const gameName = (p) => (ROUNDS[p.seasonType] ? `${ROUNDS[p.seasonType]} of the ${p.season} season` : `Week ${p.week} of ${p.season}`);

// "In the last meeting (Week 6 of 2026)", "over the last 3 meetings (2023 to 2026)": the games the last N found, named.
function lastLabel(q, plays, ctx) {
  const n = q.scope.n;
  const list = scopedPlays(plays, q, ctx);
  const games = [...new Map(list.map((p) => [p.gameId, p])).values()].sort((a, b) => a.season - b.season || a.week - b.week);
  if (!games.length) return null;
  const who = q.subject.kind === 'player' ? 'his' : 'their';
  const what = q.filters.opponent && !Array.isArray(q.filters.opponent) ? 'meeting' : 'game';
  if (n === 1) return `in ${what === 'meeting' ? 'the last meeting' : `${who} last game`} (${gameName(games[0])})`;
  const span = games[0].season === games.at(-1).season ? `${games[0].season}` : `${games[0].season} to ${games.at(-1).season}`;
  return `over the last ${games.length === n ? n : games.length} ${what}${games.length === 1 ? '' : 's'} (${span})`;
}

async function seasonsFor(q, season, meta) {
  const all = meta.manifest.seasons;
  const s = q.scope;
  const wanted = s.kind === 'career' ? all : s.kind === 'seasons' ? all.filter((y) => y >= s.from)
    : s.kind === 'lastN' ? (Object.keys(q.filters).some((k) => GAME_WIDE.includes(k)) ? all : [season - 1, season]) : [s.season || season, season, (s.season || season) - 1];
  const extra = q.compare?.by === 'baseline' ? [q.compare.scope.season] : [];
  return [...new Set([...wanted, ...extra])].filter((y) => all.includes(y));
}

async function playsFor(store, subject, q, season, meta) {
  if (meta.noData) return [];
  if (subject.kind === 'player') return store.shard(`players/${subject.id}`);
  const years = await seasonsFor(q, season, meta);
  return (await Promise.all(years.map((y) => store.shard(`teams/${subject.id}_${y}`)))).flat();
}

const teamOf = (subject, plays) => {
  if (subject.kind === 'team') return subject.id;
  return subject.team || plays.at(-1)?.offense;
};

const needsPrev = (q) => !!q.filters.after || !!q.compare?.values?.some((v) => v.filters.after);

// A player's own shard has only his plays; "after a Goff completion" needs the snap before, so read his teams' plays and link them.
async function withPrevious(store, q, plays) {
  if (q.subject.kind !== 'player') return linkPrevious(plays);
  const pairs = [...new Set(plays.map((p) => `${p.offense}_${p.season}`))];
  const team = (await Promise.all(pairs.map((k) => store.shard(`teams/${k}`).catch(() => [])))).flat();
  linkPrevious(team);
  const id = q.subject.id;
  return team.filter((p) => p.rusher?.id === id || p.passer?.id === id || p.receiver?.id === id);
}

export async function playAnswer(q, { store, meta, season, firstSeason, live, failed, player, college }) {
  const needed = q.scope.kind === 'game' ? { ...q, scope: { kind: 'season', season } } : q;
  let plays = await playsFor(store, q.subject, needed, season, meta);
  if (needsPrev(q) && !meta.noData) {
    const ctxScope = needed.scope;
    // Only the seasons asked about, to keep the extra reads small.
    const keep = ctxScope.kind === 'season' ? plays.filter((p) => p.season === (ctxScope.season || season)) : ctxScope.kind === 'seasons' ? plays.filter((p) => p.season >= ctxScope.from) : plays;
    plays = await withPrevious(store, q, keep);
  }
  if (needsPrev(q) && live) linkPrevious(live.plays);
  const notes = [];
  if (failed) notes.push('Couldn’t reach the live feed, so this uses saved stats only.');
  if (college && (q.filters.runLocation || q.filters.passLocation || q.filters.runGap || q.dir)) {
    notes.push('College direction (left, middle, right) is recorded from 2025 on, and only for part of 2025. Gaps aren’t recorded.');
  }
  if (college && q.role === 'rusher') notes.push('Sacks aren’t counted as carries here, so official college rushing totals can differ.');
  const ctx = { season, firstSeason };

  // Add the game in progress (or just finished) when the weekly data does not have it yet.
  const team = teamOf(q.subject, plays);
  const hasLive = live && live.teams.includes(team);
  // While a game is on (or being replayed), the live feed is the only source for it.
  const fresh = hasLive && live.state === 'in';
  if (fresh) plays = plays.filter((p) => p.gameId !== live.gameId);
  if (hasLive && !plays.some((p) => p.gameId === live.gameId)) {
    const mine = q.subject.kind !== 'player' ? live.plays
      : live.plays.filter((p) => [p.rusher?.id, p.passer?.id, p.receiver?.id].includes(q.subject.id));
    plays = [...plays, ...mine];
  }

  const scope = { ...q.scope };
  if (scope.kind === 'game') {
    if (hasLive) {
      scope.gameId = live.gameId;
      ctx.gameLabel = live.state === 'in' ? 'today' : `in ${live.label}`;
      if (live.state !== 'in') notes.push(`No ${teamName(team)} game is on right now, so this is the last one.`);
    } else {
      // The team's last game, even if this player sat it out.
      const teamPlays = meta.noData ? [] : await store.shard(`teams/${team}_${season}`);
      const latest = (teamPlays.length ? teamPlays : [...plays]).sort((a, b) => a.season - b.season || a.week - b.week).at(-1);
      scope.gameId = latest?.gameId;
      if (latest) {
        ctx.gameLabel = `in Week ${latest.week} (${latest.away} at ${latest.home})`;
        notes.push(`No ${teamName(team)} game is on right now, so this is the last one.`);
      }
    }
  } else if (hasLive && live.state === 'in') notes.push('Includes the game in progress.');
  if (plays.some((p) => p.epaEstimated)) notes.push('EPA for the live game is estimated.');
  if (scope.kind === 'lastN' && !meta.noData && !college && q.compare?.by !== 'subject') ctx.lastLabel = lastLabel({ ...q, scope }, plays, ctx);
  if (scope.kind === 'career' && player && player.rookie >= firstSeason) ctx.careerLabel = 'in his career';
  if (scope.kind === 'career' && player && player.rookie < firstSeason) notes.push(`Play data starts in ${firstSeason}.`);

  const data = { plays, ctx, notes };
  if (q.compare?.by === 'subject') {
    const other = q.compare.subject;
    data.playsFor = { [q.subject.id]: plays, [other.id]: await playsFor(store, other, needed, season, meta) };
    for (const m of q.compare.more || []) data.playsFor[m.id] = await playsFor(store, m, needed, season, meta);
    if (hasLive) data.playsFor[other.id] = [...data.playsFor[other.id].filter((p) => !(fresh && p.gameId === live.gameId)),
      ...(fresh || !data.playsFor[other.id].some((p) => p.gameId === live.gameId) ? live.plays : [])];
  }
  if (q.metric === 'targetShare' && player) {
    const years = await seasonsFor(needed, season, meta);
    const codes = [...new Set(plays.map((p) => p.offense))];
    const lists = await Promise.all(years.flatMap((y) => codes.map((c) => store.shard(`teams/${c}_${y}`))));
    data.teamPlays = lists.flat().filter((p) => codes.includes(p.offense));
    if (hasLive) data.teamPlays.push(...live.plays.filter((p) => p.offense === team));
  }
  return buildAnswer({ ...q, scope }, data);
}
