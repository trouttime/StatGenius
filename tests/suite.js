// Runs in Node (tests/node.js) and in the browser (tests/run.html).
import { parsePlayText } from '../js/parse/playtext.js';
import { parseCollegeText } from '../js/parse/playtext-cfb.js';
import { normalizeGame } from '../js/data/schema.js';
import { teamStats, receivers, rushers, runMap, timeoutsLeft } from '../js/engine/gamestats.js';
import { passerRating } from '../js/engine/metrics.js';
import { applyFilters } from '../js/engine/query.js';
import { sliceSummary, sampleRosters, sampleLength } from '../js/live/sample.js';
import { NFL, CFB } from './cases.js';

export async function runSuite(load) {
  let count = 0;
  const failures = [];
  const eq = (label, got, want) => {
    count += 1;
    if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`${label}\n    expected ${JSON.stringify(want)}\n    got      ${JSON.stringify(got)}`);
  };

  for (const [parse, cases] of [[parsePlayText, NFL], [parseCollegeText, CFB]]) {
    for (const [desc, want] of cases) {
      const got = parse(desc);
      const picked = Object.fromEntries(Object.keys(want).map((k) => [k, got[k] ?? null]));
      eq(desc.slice(0, 90), picked, want);
    }
  }

  const summary = await load('fixtures/summary_401873117.json');
  const game = normalizeGame(summary);
  for (const t of summary.boxscore.teams) {
    const id = t.team.id;
    const box = Object.fromEntries(t.statistics.map((s) => [s.name, s.displayValue]));
    const s = teamStats(game, id);
    const mine = {
      firstDowns: `${s.firstDowns}`, thirdDownEff: `${s.third.made}-${s.third.att}`, fourthDownEff: `${s.fourth.made}-${s.fourth.att}`,
      totalOffensivePlays: `${s.plays}`, totalYards: `${s.totalYards}`, yardsPerPlay: s.yardsPerPlay.toFixed(1), netPassingYards: `${s.passYards}`,
      completionAttempts: `${s.completions}/${s.passAtt}`, yardsPerPass: s.ypa.toFixed(1), sacksYardsLost: `${s.sacksAllowed}-${s.sackYards}`,
      rushingYards: `${s.rushYards}`, rushingAttempts: `${s.rushAtt}`, yardsPerRushAttempt: s.ypc.toFixed(1),
      redZoneAttempts: `${s.redZone.tds}-${s.redZone.trips}`, totalPenaltiesYards: `${s.penalties}-${s.penaltyYards}`, turnovers: `${s.turnovers}`,
      possessionTime: `${Math.floor(s.possession / 60)}:${String(s.possession % 60).padStart(2, '0')}`,
    };
    for (const [k, v] of Object.entries(mine)) eq(`box ${t.team.abbreviation} ${k}`, v, box[k]);
  }
  for (const t of summary.boxscore.players) {
    const cat = (n) => t.statistics.find((c) => c.name === n).athletes;
    const rush = rushers(game, t.team.id);
    for (const a of cat('rushing')) {
      const r = rush.find((x) => x.id === a.athlete.id);
      eq(`rushing ${a.athlete.displayName}`, [r?.car, r?.yds], [Number(a.stats[0]), Number(a.stats[1])]);
    }
    const rec = receivers(game, t.team.id);
    for (const a of cat('receiving')) {
      const r = rec.find((x) => x.id === a.athlete.id);
      eq(`receiving ${a.athlete.displayName}`, [r?.rec, r?.yds, r?.tgt], [Number(a.stats[0]), Number(a.stats[1]), Number(a.stats[5])]);
    }
    const map = runMap(game, t.team.id);
    eq(`run map total ${t.team.abbreviation}`, map.mapped + map.scrambles + map.kneels + map.unknown, rush.reduce((n, r) => n + r.car, 0));
  }

  const participants = await load('fixtures/participants_401873117.json');
  const wrong = [];
  for (const c of participants) {
    const p = game.plays.find((x) => x.id === c.id);
    if (!p || p.noPlay) continue;
    for (const [role, id] of Object.entries(c.who)) if (p[role]?.id !== id) wrong.push(`${role} on ${p.desc.slice(0, 60)}`);
  }
  eq('player ids match ESPN participants', wrong, []);
  eq('score', [game.home.score, game.away.score], [31, 24]);
  eq('timeouts left, DET and TEN', [timeoutsLeft(game, '8'), timeoutsLeft(game, '10')], [3, 1]);
  eq('Goff passer rating', Number(passerRating({ att: 33, cmp: 24, yds: 286, td: 2, int: 0 }).toFixed(1)), 119.0);

  // Score and venue words are said from the subject's side: a defense leads when the offense on the field trails.
  const snaps = [{ offense: 'GB', defense: 'DET', isHome: false, scoreDiff: -7 }, { offense: 'GB', defense: 'DET', isHome: true, scoreDiff: 3 }, { offense: 'GB', defense: 'DET', isHome: false, scoreDiff: 0 }];
  const idx = (list) => list.map((p) => snaps.indexOf(p));
  eq('defense leading = offense trailing', idx(applyFilters(snaps, { scoreState: 'leading' }, 'defense')), [0]);
  eq('defense up by 7+', idx(applyFilters(snaps, { leadBy: 7 }, 'defense')), [0]);
  eq('offense leading', idx(applyFilters(snaps, { scoreState: 'leading' }, 'offense')), [1]);
  eq('defense at home = offense away', idx(applyFilters(snaps, { home: true }, 'defense')), [0, 2]);
  eq('tied either side', idx(applyFilters(snaps, { scoreState: 'tied' }, 'defense')), [2]);

  // Every step of the sample replay must build, and the last one must equal the real final.
  const rosters = sampleRosters(summary);
  let problem = null;
  for (let n = 1; n <= sampleLength(summary); n++) {
    try { const g = normalizeGame(sliceSummary(summary, n), { rosters }); teamStats(g, '8'); } catch (e) { problem = `step ${n}: ${e.message}`; break; }
  }
  eq('sample replay builds at every step', problem, null);
  const nearEnd = normalizeGame(sliceSummary(summary, sampleLength(summary) - 1), { rosters });
  eq('replay yards near the end', [teamStats(nearEnd, '8').totalYards, teamStats(nearEnd, '10').totalYards], [388, 323]);

  return { count, failures };
}
