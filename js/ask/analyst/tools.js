// The analysis tools the model may choose from. The model only names a tool and its settings; the code here does the
// work on real data and returns an answer in the app's usual shape, so every number is computed, never written by a model.
import { TEAMS } from '../../data/teams.js';
import { toCode } from '../../data/liveadapter.js';
import { teamName } from '../describe.js';
import { fetchInjuries } from '../facts/people.js';
import { playerValues, injuryImpact, MISS, REPLACEMENT } from './impact.js';
import { MORE_TOOLS, runMore, teamCode } from './more.js';
import { TRACKED_TOOLS, runTracked } from './tracked.js';
import { SHIFT_TOOLS, runShifts } from './shifts.js';
import { SITU_TOOLS, runSituation } from './situ.js';
import { ADV_TEAM_TOOLS, runAdvanced } from './advanced.js';
import { ADV_PLAYER_TOOLS, runPlayers } from './players.js';
import { runPlayerBuilder, runDefenderBuilder } from './pbuilder.js';
import { runIndex } from './builder.js';
import { runDrives, runDriveLong, DRIVE_TOOLS } from './drives.js';
import { runGameSplit, runGameRank, runGameMargin, runLeagueRecord, runPlayerGame, GAME_TOOLS } from './gamesplit.js';
import { runCount, runShare } from './counts.js';
import { runGameQ } from './gameq.js';
import { runPlayerQ } from './playerq.js';
import { runCompose } from './compose.js';
import { runRatio, runGamePoints, RATIO_TOOLS } from './ratio.js';
import { runBuilder, nameOf, metricKey, filterKeys } from './builder.js';

const BUILD_TOOLS = {
  custom_stat: 'Build a new stat: one measure under stacked conditions, ranked across the league. args: { team?, side, metric: epa|success|explosive|conversion|turnovers|sacks|ypp|ypa|ypc|comp|negative|stuff|adot|yac|pressure|passrate|firstdown|points|goforit|runrate, filters: comma list from first,second,third,fourth,q1-q4,firsthalf,secondhalf,leading,trailing,tied,close,leadbig,trailbig,upby_N,downby_N,upge_N,downge_N,within_N,redzone,goalline,fieldgoal,backed,inside_N,togo_N,short,long,shotgun,nohuddle,twomin,left,middle,right,edge,deep,shortpass,run,pass,afterbig,aftersack,afterincomplete,afterstop,firstdrive,drivestart,home,away,wins,losses,afterwin,afterloss,afterbye,shortrest,cold,wind,dome,grass,turf,hot,primetime,division,opp_nfcnorth,opp_afc,thursday,december,vsgood,vsbad; split?: "leading,trailing"; by?: game|quarter|down|half|month|distance; last?: N; other?: team; scope?: "live" }',
  custom_index: 'Invent a combined stat: 2-4 measures, each with its own conditions, averaged into one 0-100 score for all teams. args: { name?, side, team?, parts: "success@third+trailing,explosive@q4,turnovers" (metric@filters, same words as custom_stat) }',
  defender_leaders: 'Who leads in a defensive count under stacked conditions. args: { stat: sacks|pressures|tfl|ints|pd|ff|tackles, filters: "third,trailing" (same words as custom_stat), team?, last?: N games }',
  custom_player_stat: 'Build a new player stat: one player, or all backs/QBs/receivers, under stacked conditions. args: { player?, split?: "first,third" (compare one player in two situations), role: rusher|passer|receiver, metric: epa|success|explosive|ypp|ypa|ypc|comp|rating|negative|stuff|adot|yac|points|firstdown|turnovers|count|yardsum|tdsum, filters: "third,trailing" (same words as custom_stat), team? }',
};
const ALL = {
  injury_impact: 'Rank all 32 teams by how much their injured players hurt them right now, or explain one team. args: { team?: "DET", n?: 10, side?: "offense"|"defense" }',
  player_impact: 'How much one player matters to his team: usage, production, and what a replacement would cost. args: { player: "Jahmyr Gibbs" }',
  ...MORE_TOOLS, ...TRACKED_TOOLS, ...SHIFT_TOOLS, ...SITU_TOOLS, ...ADV_TEAM_TOOLS, ...ADV_PLAYER_TOOLS, ...BUILD_TOOLS, ...DRIVE_TOOLS, ...GAME_TOOLS, ...RATIO_TOOLS,
};
// The Worker reads at most 8 tools, so the model is offered these; the rest are reached by the rules in route.js.
// Everything the model may pick from, each description cut short so the Worker's prompt stays small.
const brief = (d) => { const i = d.indexOf(' args:'); const head = i < 0 ? d : d.slice(0, i); const tail = i < 0 ? '' : d.slice(i); return `${head.slice(0, 95)}${tail.slice(0, d.includes('filters:') || d.includes('parts:') ? 900 : 115)}`; };
export const TOOLS = Object.fromEntries(Object.entries(ALL).map(([k, v]) => [k, brief(v)]));

const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
const f2 = (x) => (Math.round(x * 100) / 100).toFixed(2);
const METHOD = 'Method: value = EPA per game from his plays and tackles, or snaps for linemen, scaled by how much he is on the field; impact = value over a replacement × chance he misses (Out/IR 100%, Doubtful 90%, Questionable 35%).';

// Season plays for all teams plus season totals, cached for the session.
async function base(env, meta, season) {
  const key = `${meta.manifest.built}:${season}`;
  if (base.key === key) return base.val;
  const teams = TEAMS.map((t) => toCode(t.abbr));
  const shards = await Promise.all(teams.map((t) => env.store.shard(`teams/${t}_${season}`).catch(() => [])));
  // Every game sits in both teams' shards: keep each play once, from the offense's own shard.
  const plays = shards.flatMap((sh, i) => sh.filter((p) => p.seasonType === 'REG' && p.offense === teams[i]));
  const totals = (await env.store.file(`season/${season}`).catch(() => null))?.players || [];
  const val = { teams, plays, values: playerValues(plays, totals) };
  base.key = key; base.val = val;
  return val;
}

const none = (headline) => ({ headline, notes: [], plays: [], empty: true });

export async function runTool(name, args, ctx) {
  const { env, meta, season } = ctx;
  if (meta.noData) return none('I need the season data for that, and it isn’t loaded.');
  const { teams, values, plays } = await base(env, meta, season);
  if (name === 'custom_index') return runIndex(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'defender_leaders') return runDefenderBuilder(args, { plays, teams, followed: env.followed(), teamCode: (x) => teamCode(x, teams) });
  if (name === 'versus') { const rs = []; for (const t of [args.a, args.b]) { const r = await runTool(args.inner.name, { ...args.inner.args, team: t }, ctx); if (!r || r.empty) return none('I couldn’t compare those two on that stat.'); rs.push(r); }
    return { headline: `${rs[0].headline}`, line: `${rs[1].headline}`, table: { head: ['Team', 'Result'], rows: rs.map((r, i) => [teamName([args.a, args.b][i]), r.headline]) }, notes: [...new Set([...(rs[0].notes || []), ...(rs[1].notes || [])])].slice(0, 2), plays: [] }; }
  if (name === 'compose') return runCompose(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'player_q') return runPlayerQ(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'game_q') return runGameQ(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'game_points') return runGamePoints(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'ratio_stat') return runRatio(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'share_stat') return runShare(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'count_stat') return runCount(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'player_game') return runPlayerGame(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'league_record') return runLeagueRecord(args, { plays, teams });
  if (name === 'game_margin') return runGameMargin(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'game_rank') return runGameRank(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'game_split') return runGameSplit(args, { teamCode: (x) => teamCode(x, teams), plays, followed: env.followed() });
  if (name === 'drive_long') return runDriveLong(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'drive_stat') return runDrives(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed() });
  if (name === 'custom_player_stat') return runPlayerBuilder(args, { plays, teams, meta, followed: env.followed(), teamCode: (x) => teamCode(x, teams) });
  if (BUILD_TOOLS[name]) {
    const live = args.scope === 'live' && env.liveFor ? await env.liveFor(env.followed(), meta).catch(() => null) : null;
    const out = runBuilder(args, { teamCode: (x) => teamCode(x, teams), plays, teams, followed: env.followed(), live });
    if (!out.empty && args.scope === 'live') out.trackSpec = { title: `${nameOf(null, args.side === 'defense' ? 'defense' : 'offense', metricKey(args.metric), filterKeys(args.filters))}, this game`, name, args: { ...args, team: null, scope: 'live' } };
    return out;
  }
  if (ADV_PLAYER_TOOLS[name]) return runPlayers(name, args, { teamCode: (x) => teamCode(x, teams), plays, meta }) || none('I don’t have that analysis yet.');
  if (ADV_TEAM_TOOLS[name]) {
    let injury = null; let liveOpp = null;
    if (name === 'power_rating') {
      try { injury = new Map(injuryImpact(await (env.injuries || fetchInjuries)(), meta.players, values, teams).map((r) => [r.team, r.total])); } catch { injury = null; }
    }
    if (name === 'matchup' && !args.opp && env.liveFor) {
      try { const g = await env.liveFor(teamCode(args.team, teams) || env.followed(), meta); liveOpp = g?.teams?.find((c) => c !== (teamCode(args.team, teams) || env.followed())) || null; } catch { liveOpp = null; }
    }
    return (await runAdvanced(name, args.team || name === 'power_rating' || name === 'havoc' ? args : { ...args, team: env.followed() }, { teamCode: (x) => teamCode(x, teams), plays, teams, injury, liveOpp })) || none('I don’t have that analysis yet.');
  }
  if (SITU_TOOLS[name]) return runSituation(name, args, { teamCode: (x) => teamCode(x, teams), plays, teams }) || none('I don’t have that analysis yet.');
  if (SHIFT_TOOLS[name]) return runShifts(name, args, { teamCode: (x) => teamCode(x, teams), plays, meta }) || none('I don’t have that analysis yet.');
  if (TRACKED_TOOLS[name]) {
    const live = args.scope === 'live' && env.liveFor ? await env.liveFor(env.followed(), meta).catch(() => null) : null;
    const out = runTracked(name, args, { teamCode: (x) => teamCode(x, teams), plays, live, followed: env.followed() }) || none('I don’t have that analysis yet.');
    if (!out.empty && (name !== 'why_analysis' || args.scope === 'live')) out.trackSpec = { title: `${teamName(teamCode(args.team, teams) || env.followed())} ${out.table?.head?.[0] ? out.table.head[0].toLowerCase() : 'stand-outs'}${args.side ? ` (${args.side})` : ''}, this game`, name, args: { ...args, team: null, scope: 'live' } };
    return out;
  }
  if (MORE_TOOLS[name]) return (await runMore(name, args, { teams, plays, values, meta, season })) || none('I don’t have that analysis yet.');
  if (name === 'injury_impact') {
    let list;
    try { list = await (env.injuries || fetchInjuries)(); } catch { return none('I couldn’t reach the injury report just now.'); }
    let rows = injuryImpact(list, meta.players, values, teams);
    const side = args.side === 'offense' || args.side === 'defense' ? args.side : null;
    if (side) {
      rows = rows.map((r) => { const items = r.items.filter((i) => values.get(meta.players.find((p) => p.name === i.name && p.team === r.team)?.id)?.side === side); return { ...r, items, total: items.reduce((a, b) => a + b.impact, 0) }; })
        .sort((a, b) => b.total - a.total).map((r, i) => ({ ...r, rank: i + 1 }));
    }
    const code = args.team && teams.includes(String(args.team).toUpperCase()) ? String(args.team).toUpperCase() : null;
    if (code) {
      const r = rows.find((x) => x.team === code);
      const worst = r.items.slice(0, 6);
      return {
        headline: `${teamName(code)} rank ${r.rank} of 32 for injury impact${side ? ` on ${side}` : ''}: about ${f1(r.total)} points per game lost.`,
        line: worst.length ? `Biggest losses: ${worst.slice(0, 3).map((i) => `${i.name} (${i.status}, ${f1(i.impact)})`).join('; ')}.` : 'No one important is listed.',
        table: { head: ['Player', 'Pos', 'Status', 'On field', 'Impact'], rows: worst.map((i) => [i.name, i.pos, i.status, `${Math.round(i.usage * 100)}%`, f2(i.impact)]) },
        notes: [METHOD, 'Injury list is live from ESPN; the model is mine, not the league’s.'], plays: [],
      };
    }
    const n = Math.min(Math.max(Number(args.n) || 10, 3), 32);
    const top = rows.slice(0, n);
    return {
      headline: `${teamName(top[0].team)} are hurt most by injuries right now: about ${f1(top[0].total)} points per game lost.`,
      line: `Ranking all 32 teams by the points per game their injured players normally add${side ? ` on ${side}` : ''}.`,
      table: { head: ['#', 'Team', 'Impact', 'Biggest losses'], rows: top.map((r) => [r.rank, teamName(r.team), f1(r.total), r.items.slice(0, 2).map((i) => `${i.name} (${i.status})`).join(', ') || '—']) },
      notes: [METHOD, 'Injury list is live from ESPN; the model is mine, not the league’s.'], plays: [],
    };
  }
  if (name === 'player_impact') {
    const p = meta.players.find((x) => x.id === args.playerId) || meta.players.filter((x) => x.last >= season && x.name.toLowerCase() === String(args.player || '').toLowerCase()).sort((a, b) => (b.vol || 0) - (a.vol || 0))[0];
    const v = p && values.get(p.id);
    if (!v) return none('I couldn’t value that player. Try a full name.');
    const rep = REPLACEMENT[v.pos] ?? REPLACEMENT.DEFAULT;
    return {
      headline: `${p.name} is worth about ${f1(v.value * (1 - rep))} points per game over a replacement ${v.pos}.`,
      line: `On the field for about ${Math.round(v.usage * 100)}% of his team’s snaps; he adds about ${f1(v.value)} points per game when he plays.`,
      notes: [METHOD], plays: [],
    };
  }
  return none('I don’t have that analysis yet.');
}

export const MISS_WEIGHTS = MISS;
