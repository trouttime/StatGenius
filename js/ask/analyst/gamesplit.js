// Game-level splits: the team's record and average margin in games where something happened
// ("when we win the turnover battle", "when we score first", "when we run 25+ times").
import { teamName } from '../describe.js';

const SCRIM = new Set(['run', 'pass', 'sack', 'scramble']);
const lost = (p) => !!(p.interception || p.fumbleLost);
const sec = (p) => p.gameSecLeft ?? 0;
// Per-game facts for one team, from its plays.
function facts(list, team) {
  const mine = list.filter((p) => p.offense === team); const theirs = list.filter((p) => p.defense === team);
  const view = (p) => (p.offense === team ? p.scoreDiff : -p.scoreDiff);
  const ordered = [...list].sort((a, b) => sec(b) - sec(a));
  const firstScore = ordered.find((p) => p.scoreDiff != null && p.scoreDiff !== 0);
  const half = ordered.find((p) => p.quarter === 3 && p.scoreDiff != null);
  const give = mine.filter(lost).length; const take = theirs.filter(lost).length;
  const third = mine.filter((p) => p.down === 3 && SCRIM.has(p.playType));
  const conv = third.filter((p) => p.firstDown || p.touchdown).length;
  const explosive = mine.filter((p) => (p.playType === 'pass' && p.complete && p.yards >= 20) || (p.playType === 'run' && p.yards >= 10)).length;
  return {
    give, take, runs: mine.filter((p) => p.playType === 'run').length, passes: mine.filter((p) => p.playType === 'pass' || p.playType === 'sack').length,
    scoredFirst: firstScore ? view(firstScore) > 0 : null, halfDiff: half ? view(half) : null, thirdRate: third.length >= 6 ? conv / third.length : null,
    sacksMade: theirs.filter((p) => p.playType === 'sack').length, explosive, sacksTaken: mine.filter((p) => p.playType === 'sack').length,
  };
}
export const GAME_CONDS = {
  turnover_win: ['win the turnover battle', (f) => f.take > f.give], turnover_lose: ['lose the turnover battle', (f) => f.take < f.give], no_turnovers: ['don’t turn it over', (f) => f.give === 0],
  score_first: ['score first', (f) => f.scoredFirst === true], opp_first: ['let the other team score first', (f) => f.scoredFirst === false],
  half_lead: ['lead at halftime', (f) => f.halfDiff != null && f.halfDiff > 0], half_trail: ['trail at halftime', (f) => f.halfDiff != null && f.halfDiff < 0],
  run25: ['run it 25+ times', (f) => f.runs >= 25], run_light: ['run it fewer than 20 times', (f) => f.runs < 20], pass40: ['throw 40+ times', (f) => f.passes >= 40],
  third50: ['convert half their third downs', (f) => f.thirdRate != null && f.thirdRate >= 0.5], third_low: ['convert fewer than a third of their third downs', (f) => f.thirdRate != null && f.thirdRate < 1 / 3],
  sacks4: ['get 4+ sacks', (f) => f.sacksMade >= 4], sacked4: ['allow 4+ sacks', (f) => f.sacksTaken >= 4], explosive5: ['have 5+ explosive plays', (f) => f.explosive >= 5],
};
export const GAME_TOOLS = {
  game_split: 'Record and average margin in games where something happened. args: { team?, cond: turnover_win|turnover_lose|no_turnovers|score_first|opp_first|half_lead|half_trail|run25|run_light|pass40|third50|third_low|sacks4|sacked4|explosive5 }',
};
const rec = (gs) => `${gs.filter((g) => g.m > 0).length}-${gs.filter((g) => g.m < 0).length}${gs.some((g) => g.m === 0) ? `-${gs.filter((g) => g.m === 0).length}` : ''}`;
const avg = (gs) => gs.reduce((a, g) => a + g.m, 0) / (gs.length || 1);
const sgn = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`;

export function runGameSplit(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const c = GAME_CONDS[args.cond];
  if (!c) return { headline: 'I can split games by turnovers, scoring first, halftime score, run/pass volume, third downs, sacks and explosive plays.', notes: [], plays: [], empty: true };
  const by = new Map(); const seen = new Set();
  for (const p of plays) {
    if (p.offense !== team && p.defense !== team) continue;
    const k = `${p.gameId}|${p.quarter}|${p.clockSec}|${p.offense}|${p.down}|${p.yardline100}|${p.playType}|${p.yards}`; if (seen.has(k)) continue; seen.add(k);
    if (!by.has(p.gameId)) by.set(p.gameId, []); by.get(p.gameId).push(p);
  }
  const games = [];
  for (const [id, list] of by) { const m = list.find((p) => p.margin?.[team] != null)?.margin[team]; if (m == null) continue; games.push({ id, week: list[0].week, m, f: facts(list, team) }); }
  const yes = games.filter((g) => c[1](g.f)); const no = games.filter((g) => !c[1](g.f) && !(g.f.scoredFirst == null && /first/.test(args.cond)));
  if (yes.length < 2) return { headline: `${teamName(team)} only have ${yes.length} game${yes.length === 1 ? '' : 's'} where they ${c[0]}, which is too few to say anything.`, notes: [], plays: [] };
  return { headline: `${teamName(team)} are ${rec(yes)} (${sgn(avg(yes))} points a game) in the ${yes.length} games where they ${c[0]}${no.length ? `, and ${rec(no)} (${sgn(avg(no))}) when they don’t` : ''}.`,
    line: 'Margin is final score difference from the team’s side.', table: { head: ['Games', 'Record', 'Avg margin', 'Count'], rows: [[`They ${c[0]}`, rec(yes), sgn(avg(yes)), yes.length], ...(no.length ? [['Otherwise', rec(no), sgn(avg(no)), no.length]] : [])] },
    notes: ['Built from this season’s completed regular-season games. Turnovers are interceptions and lost fumbles. Explosive plays are runs of 10+ and completions of 20+ yards. Third-down rates need at least 6 attempts.', 'These are patterns in a few games, not proof that one thing caused the other.'], plays: [] };
}

const WORDS = [
  ['turnover_win', /\bfewer turnovers than\b|\bmore (takeaways|takeaway) than\b|\b(win|won|winning|ahead in|edge in|come out ahead in) the (turnover|takeaway|giveaway) (battle|margin|game)\b|\bplus (in )?(the )?turnovers?\b|\bpositive turnover (margin|differential)\b|\bwhen we (force|create|get) more turnovers\b/],
  ['turnover_lose', /\bmore turnovers than\b|\bturn(ed)? it over more than\b|\bgive(away)? it away more than\b|\b(lose|lost|losing) the (turnover|takeaway|giveaway) (battle|margin|game)\b|\bnegative turnover (margin|differential)\b|\bminus (in )?(the )?turnovers?\b/],
  ['no_turnovers', /\bwithout (a |any )?turnovers?\b|\b(don.?t|do not|never|doesn.?t) turn (it|the ball) over\b|\bno turnovers?\b|\bturnover.?free\b|\bprotect the ball\b/],
  ['score_first', /\b(score|scores|scored|get|gets|got) (the )?first\b|\bscoring first\b|\bfirst to score\b|\bopen the scoring\b|\bget on the board first\b/],
  ['opp_first', /\b(they|opponents?|other team) (score|scores|scored) first\b|\bgive up the first score\b|\bfall behind early\b/],
  ['half_lead', /\b(lead|leading|ahead|up) (at|by|going into|heading into) (the )?(half|halftime|the break|the half)\b|\bhalftime lead\b/],
  ['half_trail', /\b(trail|trailing|behind|down) (at|going into|heading into) (the )?(half|halftime|the break)\b|\bhalftime (deficit)\b/],
  ['run25', /\b(run|rush|carry)( the ball| it)? (more than |over |at least )?(25|26|27|28|29|30|thirty|twenty.?five)\+?( times| carries)?\b|\b25\+? (carries|rushes|rushing attempts)\b/],
  ['run_light', /\b(run|rush)( the ball| it)? (fewer|less) than (20|twenty)\b|\bfewer than (20|twenty) (carries|rushes)\b/],
  ['pass40', /\b(throw|pass)( the ball| it)? (more than |over |at least )?(40|41|42|forty)\+?( times)?\b|\b40\+? (pass attempts|dropbacks|throws)\b/],
  ['third50', /\bconvert (half|50%|more than half|over 50%|at least half)( of)?( our| their)? third downs?\b|\bthird down (rate|conversion)( is)? (above|over) (50|half)\b|\bwin (the )?third downs?\b/],
  ['third_low', /\bstruggle on third downs?\b|\bconvert (fewer|less) than (a )?(third|1\/3|33%)( of)?( our| their)? third downs?\b|\blose (the )?third downs?\b/],
  ['sacks4', /\b(get|record|have|rack up|notch) (four|4|five|5|at least four|at least 4)\+? sacks?\b|\b4\+? sacks?\b/],
  ['sacked4', /\b(allow|give up|take|surrender) (four|4|five|5)\+? sacks?\b|\bget sacked (4|four|five|5)\+? times\b/],
  ['explosive5', /\b(five|5|six|6)\+? (explosive|big) plays?\b|\b(have|hit|get) (five|5)\+? explosives?\b/],
];
export function parseGameSplit(lc) {
  if (!/\b(record|undefeated|unbeaten|win|won|lose|lost|winning|losing|how often|are we|do we win|odds|chance|go \d+-\d+|margin|what happens|how do we (do|fare)|how are we|results?)\b/.test(lc)) return null;
  const cond = (WORDS.find(([, re]) => re.test(lc)) || [])[0];
  return cond ? { cond } : null;
}

// Best and worst games: by margin (biggest win, worst loss), offense EPA per play, or defense EPA per play allowed.
export function runGameRank(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const by = ['margin', 'epa', 'defepa'].includes(args.by) ? args.by : 'margin';
  const g = new Map();
  for (const p of plays) {
    if (p.offense !== team && p.defense !== team) continue;
    const e = g.get(p.gameId) || { week: p.week, opp: p.offense === team ? p.defense : p.offense, m: null, so: 0, no: 0, sd: 0, nd: 0 };
    if (e.m == null && p.margin?.[team] != null) e.m = p.margin[team];
    if (p.epa != null && SCRIM.has(p.playType)) { if (p.offense === team) { e.so += p.epa; e.no += 1; } else { e.sd += p.epa; e.nd += 1; } }
    g.set(p.gameId, e);
  }
  const rows = [...g.values()].filter((e) => e.m != null && e.no >= 20).map((e) => ({ ...e, epa: e.so / e.no, defepa: e.sd / Math.max(1, e.nd) }));
  if (rows.length < 3) return { headline: 'I don’t have enough finished games for that.', notes: [], plays: [], empty: true };
  const good = by === 'defepa' ? (a, b) => a.defepa - b.defepa : (a, b) => b[by === 'margin' ? 'm' : by] - a[by === 'margin' ? 'm' : by];
  if (args.only === 'loss' && rows.some((r) => r.m < 0)) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].m >= 0) rows.splice(i, 1); }
  if (args.only === 'win' && rows.some((r) => r.m > 0)) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].m <= 0) rows.splice(i, 1); }
  rows.sort(args.worst ? (a, b) => good(b, a) : good);
  const f = (r) => (by === 'margin' ? `${r.m > 0 ? 'W' : r.m < 0 ? 'L' : 'T'} by ${Math.abs(r.m)}` : `${r[by] >= 0 ? '+' : ''}${r[by].toFixed(2)} EPA per play`);
  const top = rows[0]; const label = by === 'margin' ? (args.worst ? 'worst result' : 'best result') : by === 'epa' ? (args.worst ? 'worst offensive game' : 'best offensive game') : (args.worst ? 'worst defensive game' : 'best defensive game');
  return { headline: `${teamName(team)}’s ${label} this season: Week ${top.week} against ${top.opp}, ${f(top)}.`, line: `Next: ${rows.slice(1, 3).map((r) => `Week ${r.week} vs ${r.opp} (${f(r)})`).join('; ')}.`,
    table: { head: ['Week', 'Opponent', 'Result', 'Offense EPA/play', 'Defense EPA/play allowed'], rows: rows.slice(0, 5).map((r) => [r.week, r.opp, `${r.m > 0 ? 'W' : r.m < 0 ? 'L' : 'T'} ${Math.abs(r.m)}`, `${r.epa >= 0 ? '+' : ''}${r.epa.toFixed(2)}`, `${r.defepa >= 0 ? '+' : ''}${r.defepa.toFixed(2)}`]) },
    notes: ['EPA per play counts runs, passes and sacks. Margin is the final score difference.'], plays: [] };
}
export function parseGameRank(lc) {
  if (!/\b(games?|loss(es)?|win(s)?|performances?|outings?|defeats?|blowouts?)\b/.test(lc)) return null;
  if (/\b(record|streak|when we|if we|odds|chance|how many|schedule|next|upcoming)\b/.test(lc)) return null;
  const worst = /\b(worst|lowest|ugliest|biggest loss|toughest|bad|terrible|awful)\b/.test(lc);
  const best = /\b(best|biggest win|greatest|top|most dominant|highest|dominant|great)\b/.test(lc);
  if (!worst && !best) return null;
  if (!/\b(game|games|loss|win|performance|outing|defeat|blowout)\b/.test(lc)) return null;
  const by = /\b(loss|win|defeat|blowout|result|score)\b/.test(lc) ? 'margin' : /\b(defen[sc]e|defensive)\b/.test(lc) ? 'defepa' : /\b(offen[sc]e|offensive|scoring)\b/.test(lc) ? 'epa' : 'margin';
  const only = /\b(loss(es)?|defeats?)\b/.test(lc) ? 'loss' : /\b(wins?|victor\w+)\b/.test(lc) ? 'win' : undefined;
  return { by, worst: worst && !best ? true : undefined, only };
}

// "How many games have we won by one score / by 10+ points": counts finished games by final margin.
export function runGameMargin(args, { teamCode, plays, followed }) {
  const team = teamCode(args.team) || followed; const g = new Map();
  for (const p of plays) { if (p.offense !== team && p.defense !== team) continue; if (!g.has(p.gameId) && p.margin?.[team] != null) g.set(p.gameId, { week: p.week, opp: p.offense === team ? p.defense : p.offense, m: p.margin[team] }); }
  const all = [...g.values()].sort((a, b) => a.week - b.week); if (all.length < 3) return { headline: 'I don’t have enough finished games for that.', notes: [], plays: [], empty: true };
  const lo = Number(args.min) || 1; const hi = args.max ? Number(args.max) : 999;
  const want = args.result === 'loss' ? (m) => m < 0 && -m >= lo && -m <= hi : args.result === 'win' ? (m) => m > 0 && m >= lo && m <= hi : (m) => Math.abs(m) >= lo && Math.abs(m) <= hi && m !== 0;
  const hit = all.filter((e) => want(e.m)); const word = args.result === 'loss' ? 'lost' : args.result === 'win' ? 'won' : 'played';
  const range = hi === 999 ? `${lo}+ points` : lo === 1 ? `${hi} points or fewer` : `${lo} to ${hi} points`;
  return { headline: `${teamName(team)} have ${word} ${hit.length} of ${all.length} games by ${args.label || range}.`, line: hit.length ? hit.map((e) => `Week ${e.week} vs ${e.opp} (${e.m > 0 ? 'W' : 'L'} ${Math.abs(e.m)})`).join('; ') + '.' : '',
    notes: ['Margin is the final score difference. One score means 8 points or fewer.'], plays: [] };
}
export function parseGameMargin(lc) {
  if (!/\bhow many (games|times)\b/.test(lc) || !/\b(won|win|lost|lose|played|decided)\b/.test(lc)) return null;
  const result = /\b(won|win)\b/.test(lc) ? 'win' : /\b(lost|lose)\b/.test(lc) ? 'loss' : undefined;
  if (/\bone.score\b|\bone possession\b|\bclose games?\b|\bby a (field goal|touchdown)\b/.test(lc)) return { result, min: 1, max: /\bfield goal\b/.test(lc) ? 3 : 8, label: /\bfield goal\b/.test(lc) ? 'a field goal or less (3 points or fewer)' : 'one score (8 points or fewer)' };
  const m = lc.match(/\bby (\d{1,2})( points?)?( or (more|less|fewer)|\+)?\b/); if (!m) return null;
  const n = Number(m[1]); const more = /more|\+/.test(m[3] || ''); const less = /less|fewer/.test(m[3] || '');
  return less ? { result, min: 1, max: n } : more ? { result, min: n } : { result, min: n, max: n };
}

// "Which team has the best record on the road / at home / in one-score games": every team's finished games, ranked by win rate.
export function runLeagueRecord(args, { plays, teams }) {
  const g = new Map();
  for (const p of plays) {
    if (p.margin == null || p.isHome == null) continue;
    for (const t of [p.offense, p.defense]) {
      if (!t || p.margin[t] == null) continue; const k = `${p.gameId}|${t}`;
      if (!g.has(k)) g.set(k, { team: t, m: p.margin[t], home: p.offense === t ? !!p.isHome : !p.isHome });
    }
  }
  const per = new Map();
  for (const e of g.values()) {
    if (args.venue === 'home' && !e.home) continue; if (args.venue === 'away' && e.home) continue; if (args.close && Math.abs(e.m) > 8) continue;
    const r = per.get(e.team) || { team: e.team, w: 0, l: 0, t: 0, pd: 0 }; if (e.m > 0) r.w += 1; else if (e.m < 0) r.l += 1; else r.t += 1; r.pd += e.m; per.set(e.team, r);
  }
  const rows = [...per.values()].filter((r) => r.w + r.l + r.t >= 3).map((r) => ({ ...r, pct: (r.w + r.t / 2) / (r.w + r.l + r.t) }));
  if (rows.length < 8) return { headline: 'I don’t have enough finished games for that.', notes: [], plays: [], empty: true };
  rows.sort((a, b) => (args.worst ? a.pct - b.pct || a.pd - b.pd : b.pct - a.pct || b.pd - a.pd));
  const where = args.venue === 'home' ? ' at home' : args.venue === 'away' ? ' on the road' : args.close ? ' in one-score games' : '';
  const f = (r) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`; const top = rows[0];
  return { headline: `${teamName(top.team)} have the ${args.worst ? 'worst' : 'best'} record${where}: ${f(top)}.`, line: `Next: ${rows.slice(1, 4).map((r) => `${teamName(r.team)} ${f(r)}`).join(', ')}.`,
    table: { head: ['#', 'Team', 'Record', 'Point diff'], rows: rows.slice(0, 8).map((r, i) => [i + 1, teamName(r.team), f(r), `${r.pd >= 0 ? '+' : ''}${r.pd}`]) }, notes: ['Ties in win rate are broken by point differential.'], plays: [] };
}
export function parseLeagueRecord(lc) {
  if (!/\bwhich teams? (has|have|is|are|got|owns)\b.*\b(best|worst|top|better)\b.*\b(record|win(ning)? (percentage|rate))\b/.test(lc) && !/\b(best|worst) (road|home) (record|team)\b/.test(lc)) return null;
  return { worst: /\bworst\b/.test(lc) || undefined, venue: /\b(road|away)\b/.test(lc) ? 'away' : /\bhome\b/.test(lc) ? 'home' : undefined, close: /\b(one.score|close)\b/.test(lc) || undefined };
}

// A player's best or worst single game, or the best single game by anyone on the team ("who had the most receiving yards in a game").
const ROLE_FIELD = { passer: 'passer', rusher: 'rusher', receiver: 'receiver' };
const ROLE_WORD = { passer: 'passing', rusher: 'rushing', receiver: 'receiving' };
export function runPlayerGame(args, { teamCode, plays, followed }) {
  const role = ROLE_FIELD[args.role] || 'rusher'; const f = role; const by = args.by === 'tds' ? 'tds' : args.by === 'epa' ? 'epa' : 'yards';
  const team = teamCode(args.team) || (args.player ? undefined : followed); const want = args.player ? String(args.player).toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).filter((w) => w.length > 2).pop() : null;
  const ini = args.player ? String(args.player).toLowerCase().replace(/[^a-z]/g, '')[0] : null; const g = new Map();
  for (const p of plays) {
    const who = p[f]; if (!who || (team && p.offense !== team)) continue; if (want && !String(who.name || '').toLowerCase().replace(/[^a-z ]/g, '').includes(want)) continue;
    if (ini && String(who.name || '').toLowerCase().replace(/[^a-z]/g, '')[0] !== ini) continue;
    if (role === 'rusher' ? !(p.playType === 'run' || p.playType === 'scramble') : p.playType !== 'pass') continue; if (role !== 'passer' && role === 'receiver' && !p.complete && by === 'yards') continue;
    const k = `${who.id}|${p.gameId}`; const e = g.get(k) || { name: who.name, team: p.offense, week: p.week, opp: p.defense, y: 0, td: 0, epa: 0, n: 0 };
    e.y += (role === 'passer' ? (p.complete ? p.yards || 0 : 0) : p.yards || 0); if (p.touchdown && !p.interception) e.td += 1; e.epa += p.epa || 0; e.n += 1; g.set(k, e);
  }
  const rows = [...g.values()].filter((e) => e.n >= (role === 'passer' ? 10 : 1)); if (!rows.length) return { headline: 'I couldn’t find that player’s games.', notes: [], plays: [], empty: true };
  const key = by === 'tds' ? 'td' : by === 'epa' ? 'epa' : 'y'; rows.sort((a, b) => (args.worst ? a[key] - b[key] : b[key] - a[key]) || b.y - a.y);
  const fmtv = (e) => (by === 'tds' ? `${e.td} touchdown${e.td === 1 ? '' : 's'}` : by === 'epa' ? `${e.epa >= 0 ? '+' : ''}${e.epa.toFixed(1)} EPA` : `${e.y} ${ROLE_WORD[role]} yards, ${e.td} TD`);
  const top = rows[0];
  return { headline: `${args.player ? `${top.name}’s` : `${teamName(top.team)}’s`} ${args.worst ? 'worst' : 'best'} ${ROLE_WORD[role]} game${args.player ? '' : ' by a player'}: ${args.player ? '' : `${top.name}, `}Week ${top.week} against ${top.opp}, ${fmtv(top)}.`,
    line: `Next: ${rows.slice(1, 4).map((e) => `${args.player ? '' : `${e.name} `}Week ${e.week} vs ${e.opp} (${fmtv(e)})`).join('; ')}.`,
    table: { head: ['Player', 'Week', 'Opponent', 'Yards', 'TD', 'EPA'], rows: rows.slice(0, 6).map((e) => [e.name, e.week, e.opp, e.y, e.td, `${e.epa >= 0 ? '+' : ''}${e.epa.toFixed(1)}`]) }, notes: ['Built from this season’s regular-season plays. Receiving counts completed catches.'], plays: [] };
}
export function parsePlayerGame(lc, { hasPlayer, playerPos } = {}) {
  const worst = /\b(worst|lowest|fewest)\b/.test(lc) || undefined;
  const wordRole = /\b(rushing|rush|carries)\b/.test(lc) ? 'rusher' : /\b(receiving|catches|receptions)\b/.test(lc) ? 'receiver' : /\b(passing|throwing)\b/.test(lc) ? 'passer' : undefined;
  const by = /\btouchdowns?\b|\btds\b/.test(lc) ? 'tds' : /\bepa\b/.test(lc) ? 'epa' : 'yards';
  const posRole = { QB: 'passer', RB: 'rusher', FB: 'rusher', WR: 'receiver', TE: 'receiver' }[playerPos];
  if (hasPlayer && /\b(best|worst|biggest|top|greatest) (single )?(game|performance|outing)\b|\bwhich game\b.*\b(most|best|fewest|worst)\b|\bbest (rushing|receiving|passing) game\b/.test(lc)) return { role: wordRole || posRole || 'rusher', by, worst };
  if (!hasPlayer && /\b(who|which player)\b.*\b(most|fewest)\b.*\b(rushing|receiving|passing) (yards|touchdowns)\b.*\b(single|one|a) game\b|\b(single|one)[- ]game\b.*\b(rushing|receiving|passing)\b/.test(lc) && wordRole) return { role: wordRole, by, worst };
  return null;
}
