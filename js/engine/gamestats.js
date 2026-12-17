// Single-game team stats, leaders and splits, computed from normalized plays.
import { isScrimmage } from '../data/schema.js';
import { sum, ratio, successRate, passerRating, isExplosive } from './metrics.js';

const isRush = (p) => ['run', 'scramble', 'kneel'].includes(p.playType);
const isAttempt = (p) => p.playType === 'pass' || p.playType === 'spike';
// Official third/fourth down conversions are earned by the play itself, not handed over by a penalty.
const eff = (list) => ({ made: list.filter((p) => p.firstDown).length, att: list.length });
// A defensive foul that leaves the offense with a fresh set of downs.
const penaltyFirst = (p) => !p.duplicatePenalty && p.end?.down === 1 && String(p.end?.team?.id) === p.offense
  && p.penalties.some((n) => n.accepted && n.teamId === p.defense);

export function teamStats(game, teamId) {
  const live = game.plays.filter((p) => !p.noPlay && !p.twoPoint);
  const plays = live.filter((p) => p.offense === teamId && isScrimmage(p));
  const rush = plays.filter(isRush);
  const att = plays.filter(isAttempt);
  const sacks = plays.filter((p) => p.playType === 'sack');
  const rushYds = sum(rush, (p) => p.yards);
  const grossPass = sum(att, (p) => p.yards);
  const sackYds = -sum(sacks, (p) => p.yards);
  const passYds = grossPass - sackYds;
  const total = rushYds + passYds;
  const count = rush.length + att.length + sacks.length;
  const flags = game.plays.filter((p) => !p.duplicatePenalty)
    .flatMap((p) => p.penalties.filter((n) => n.accepted && n.teamId === teamId));
  const drives = game.drives.filter((d) => d.team === teamId);
  const redZone = drives.filter((d) => d.plays.some((p) => p.offense === teamId && isScrimmage(p) && p.yardline100 <= 20));
  const ints = att.filter((p) => p.interception).length;
  const fumbles = game.plays.filter((p) => p.fumbleLost === teamId).length;
  return {
    points: teamId === game.home.id ? game.home.score : game.away.score,
    totalYards: total, plays: count, yardsPerPlay: ratio(total, count),
    rushYards: rushYds, rushAtt: rush.length, ypc: ratio(rushYds, rush.length),
    passYards: passYds, completions: att.filter((p) => p.complete).length, passAtt: att.length,
    ypa: ratio(passYds, att.length + sacks.length),
    firstDowns: plays.filter((p) => p.firstDown).length + game.plays.filter((p) => !p.twoPoint && p.offense === teamId && penaltyFirst(p)).length,
    third: eff(plays.filter((p) => p.down === 3)),
    fourth: eff(plays.filter((p) => p.down === 4)),
    redZone: { trips: redZone.length, tds: redZone.filter((d) => d.result === 'TD').length },
    turnovers: ints + fumbles,
    sacksAllowed: sacks.length, sackYards: sackYds,
    penalties: flags.length, penaltyYards: sum(flags, (n) => n.yards),
    possession: sum(drives, (d) => d.seconds || 0),
    successRate: successRate(plays.filter((p) => !['kneel', 'spike'].includes(p.playType))),
    explosive: plays.filter(isExplosive).length,
  };
}

function group(plays, pick) {
  const map = new Map();
  for (const p of plays) {
    const who = pick(p);
    if (!who) continue;
    if (!map.has(who.id)) map.set(who.id, { id: who.id, name: who.name, plays: [] });
    map.get(who.id).plays.push(p);
  }
  return [...map.values()];
}
const yds = (l) => sum(l, (p) => p.yards);
const tds = (l) => l.filter((p) => p.touchdown && !p.interception && !p.fumbleLost).length;
const teamPlays = (game, teamId) => game.plays.filter((p) => p.offense === teamId && isScrimmage(p));

export function passers(game, teamId) {
  return group(teamPlays(game, teamId).filter(isAttempt), (p) => p.passer).map((g) => {
    const line = { att: g.plays.length, cmp: g.plays.filter((p) => p.complete).length, yds: yds(g.plays.filter((p) => p.complete)),
      td: tds(g.plays), int: g.plays.filter((p) => p.interception).length };
    return { ...g, ...line, rating: passerRating(line) };
  }).sort((a, b) => b.att - a.att);
}

export function rushers(game, teamId) {
  return group(teamPlays(game, teamId).filter(isRush), (p) => p.rusher)
    .map((g) => ({ ...g, car: g.plays.length, yds: yds(g.plays), td: tds(g.plays), long: Math.max(...g.plays.map((p) => p.yards)), success: successRate(g.plays.filter((p) => p.playType !== 'kneel')) }))
    .sort((a, b) => b.yds - a.yds);
}

export function receivers(game, teamId) {
  return group(teamPlays(game, teamId).filter((p) => p.playType === 'pass'), (p) => p.receiver).map((g) => {
    const caught = g.plays.filter((p) => p.complete);
    return { ...g, tgt: g.plays.length, rec: caught.length, yds: yds(caught), td: tds(caught), deep: g.plays.filter((p) => p.passLength === 'deep').length };
  }).sort((a, b) => b.tgt - a.tgt || b.yds - a.yds);
}

export function defenders(game, teamId) {
  const map = new Map();
  const row = (w) => map.get(w.id) || map.set(w.id, { id: w.id, name: w.name, tackles: 0, sacks: 0, ints: 0, plays: [] }).get(w.id);
  for (const p of game.plays) {
    if (p.noPlay || p.twoPoint) continue;
    for (const t of p.tacklers) if (t.team === teamId) { row(t).tackles += 1; row(t).plays.push(p); }
    for (const s of p.sackers) if (s.team === teamId) row(s).sacks += 1 / p.sackers.length;
    if (p.interception && p.defense === teamId && p.interceptor) row(p.interceptor).ints += 1;
  }
  return [...map.values()].sort((a, b) => b.tackles - a.tackles || b.sacks - a.sacks);
}

export const GAPS = [['left', 'end', 'LE'], ['left', 'tackle', 'LT'], ['left', 'guard', 'LG'], ['middle', null, 'M'],
  ['right', 'guard', 'RG'], ['right', 'tackle', 'RT'], ['right', 'end', 'RE']];
export const SIDES = [['left', null, 'Left'], ['middle', null, 'Middle'], ['right', null, 'Right']];

// Designed runs by direction. Scrambles and kneels are counted separately so totals still reconcile.
export function runMap(game, teamId, rusherId = null) {
  const all = teamPlays(game, teamId).filter((p) => isRush(p) && (!rusherId || p.rusher?.id === rusherId));
  const designed = all.filter((p) => p.playType === 'run');
  const college = game.league === 'cfb';
  const cells = (college ? SIDES : GAPS).map(([loc, gap, label]) => {
    const list = designed.filter((p) => p.runLocation === loc && (college || p.runGap === gap));
    return { label, carries: list.length, yards: yds(list), avg: ratio(yds(list), list.length), success: successRate(list), plays: list };
  });
  const mapped = sum(cells, (c) => c.carries);
  return { cells, total: all.length, mapped, scrambles: all.filter((p) => p.playType === 'scramble').length,
    kneels: all.filter((p) => p.playType === 'kneel').length, unknown: designed.length - mapped };
}

export function timeoutsLeft(game, teamId) {
  const half = game.period <= 2 ? [1, 2] : game.period <= 4 ? [3, 4] : [game.period];
  const used = game.plays.filter((p) => p.timeoutBy === teamId && half.includes(p.quarter)).length;
  return Math.max(0, (game.period > 4 && game.league === 'nfl' ? 2 : 3) - used);
}

export function situation(game) {
  const last = [...game.plays].reverse().find((p) => p.end && p.end.down != null && p.end.team?.id && p.playType !== 'other' && !p.timeoutBy);
  if (!last || last.end.down <= 0) return null;
  return { possession: String(last.end.team.id), text: last.end.downDistanceText || '', yardsToEndzone: last.end.yardsToEndzone, distance: last.end.distance ?? null };
}
