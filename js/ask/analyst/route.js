// Plain-rules routing from a question to an analysis tool, so the common analyst questions work without the remote model.
// The model path (Worker) covers the rest. Returns [{ name, args }] or null.
import { parseBuild, parseIndex, parseDefender, metricOf } from './builder.js';
import { parseDrive, parseDriveLong } from './drives.js';
import { parseGameSplit, parseGameRank, parseGameMargin, parseLeagueRecord, parsePlayerGame } from './gamesplit.js';
import { parseCount, parseShare } from './counts.js';
import { parseRatio, parseGamePoints } from './ratio.js';
import { parseGameQ } from './gameq.js';
import { parsePlayerQ } from './playerq.js';
import { parseCompose } from './compose.js';
import { roleFor } from './pbuilder.js';
import { TEAMS } from '../../data/teams.js';
import { toCode } from '../../data/liveadapter.js';

const WHICHTEAM = /\bwhich teams?\b|\b(best|worst|top|bottom) (team|teams|offense|defense|offenses|defenses)\b|\bwho (leads|has) the (best|worst|most)\b.*\b(league|nfl)\b|\bin the (league|nfl)\b/;
const OURS = /\b(our|we|us|lions)\b/;
const EVAL = /\b(best|worst|better|ranked?|ranking|how good|how bad|elite|legit|struggl\w*|strong\w*|weak\w*|good at|bad at|top|bottom|stack up|compare|versus|vs)\b/;

// Teams named in the text, in the order they appear: "lions", "detroit", "DET".
// Team abbreviations that are also plain words ("first and ten", "he was", "no"): only the full name counts.
const WORDY = new Set(['ten', 'was', 'no', 'car', 'den', 'pit', 'ne', 'la']);
export function teamsIn(lc) {
  const hits = [];
  for (const t of TEAMS) {
    const keys = [t.name, t.city, `${t.city} ${t.name}`, t.abbr].map((k) => k.toLowerCase());
    for (const k of keys) { if (k === t.abbr.toLowerCase() && WORDY.has(k)) continue; const i = lc.search(new RegExp(`\\b${k}\\b`)); if (i >= 0) { hits.push([i, toCode(t.abbr)]); break; } }
  }
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map((h) => h[1]))];
}

const SITUATION = [[/\bthird downs?\b|\b3rd downs?\b/, 'third'], [/\bred ?zone\b/, 'redzone'], [/\bfourth quarter\b|\b4th quarter\b|\bclutch\b|\blate\b/, 'late'], [/\bclose games?\b/, 'close'], [/\btrailing\b|\bbehind\b|\bcome ?back\b/, 'trailing'], [/\bearly downs?\b/, 'early']];

// What the person is asking us to rank: [metric, side].
function measure(lc) {
  if (/\b(pass rush|sacks?)\b/.test(lc) && /\b(rush|best|worst|rank|good|bad|legit)\b/.test(lc)) return ['sacks', 'defense'];
  if (/\b(secondary|pass defen[sc]e|coverage|pass d)\b/.test(lc)) return ['pass', 'defense'];
  if (/\b(run defen[sc]e|stop the run|run d)\b/.test(lc)) return ['rush', 'defense'];
  if (/\b(turnovers?|takeaways?|ball ?hawk\w*)\b/.test(lc) && /\bdefen[sc]e\b|\bforce\b|\bcreate\b|\btakeaways?\b/.test(lc)) return ['turnovers', 'defense'];
  if (/\bdefen[sc]e\b/.test(lc)) return ['epa', 'defense'];
  if (/\b(passing offen[sc]e|pass offen[sc]e|passing game|air attack)\b/.test(lc)) return ['pass', 'offense'];
  if (/\b(rushing offen[sc]e|run game|running game|ground game|rushing attack)\b/.test(lc)) return ['rush', 'offense'];
  if (/\boffen[sc]e\b/.test(lc)) return ['epa', 'offense'];
  return null;
}

// Group questions (all backs, every quarterback, the whole league) are never about one player, even when a word looks like a name.
const GROUP = /\b(match ?ups?|matches up|stack up|power rank\w*|havoc|wopr|(running ?backs?|backs|rbs?|quarterbacks?|qbs?|receivers?|wideouts?|targets?) (get|are|have|is|rank)|(best|top|worst|most \w+|least \w+) (running ?backs?|backs|rbs?|quarterbacks?|qbs?|receivers?|wideouts?)|rank the (quarterbacks?|qbs?|backs|receivers?)|who gets the (targets|carries)|(reliable|top|main|go.?to|best|primary|favorite|underrated|overrated) (target|receiver|wideout|weapon)s?|who (does|do) \w+ (throw|look) to|schedule|opponents?.adjusted|account for (who|the (schedule|opponents?))|secretly|underrated|overrated)\b/;
const GROUPQ = /\b(which|who|top|best|worst|leaders?|rank\w*|all|every|most|least)\b.*\b(running ?backs|backs|rbs|receivers|wideouts|quarterbacks|qbs)\b/;
export function route(question, { followed, subjectTeam, hasPlayer, playerName, otherName, playerPos, moreNames } = {}) {
  const lc = String(question || '').toLowerCase();
  if (/\b(pressured|under pressure|against the blitz|vs the blitz|when blitzed|against pressure|man coverage|zone coverage|cover 2|cover 3|play.?action)\b/.test(lc)) return null;
  { const dm = lc.match(/\bhow (?:are|is) (?:we|our team|the lions|they)\b.*\b(?:doing|do|performing|looking)\b.*\bon (third|fourth|3rd|4th) down\b/); if (dm && !hasPlayer) return [{ name: 'custom_stat', args: { metric: 'conversion', filters: /^(3|third)/.test(dm[1]) ? 'third' : 'fourth', split: null, side: 'offense', scope: 'season', team: followed, league: false } }]; }
  { const po = lc.match(/^(?:so |hey )?how (?:often|much) do (?:we|they|the lions) (pass|throw|run)(?: the ball)?(?: overall| in general| usually| this (?:season|year))?\??$/); if (po && !hasPlayer) return [{ name: 'custom_stat', args: { metric: /run/.test(po[1]) ? 'runrate' : 'passrate', filters: '', split: null, side: 'offense', scope: 'season', team: followed, league: false } }]; }
  { const sit = /\bhow (often|much) do (we|they) (pass|throw|run)\b/.test(lc) && !hasPlayer && /\b(first|second|third|fourth|1st|2nd|3rd|4th|red ?zone|goal|quarter|half|trailing|leading|behind|ahead)\b/.test(lc) ? parseBuild(lc, { force: true }) : null; if (sit) return [{ name: 'custom_stat', args: { metric: sit.metric, filters: sit.filters, split: sit.split || null, side: sit.side || 'offense', scope: sit.scope || 'season', team: followed, league: false } }]; }
  const gs = parseGameSplit(lc);
  if (gs && !/\b(odds|salary|contract)\b/.test(lc)) { const nm = teamsIn(lc); return [{ name: 'game_split', args: { ...gs, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const gp = !hasPlayer ? parseGamePoints(lc) : null;
  if (gp) return [{ name: 'game_points', args: { ...gp, team: OURS.test(lc) || !teamsIn(lc).length ? followed : teamsIn(lc)[0] } }];
  const pq = parsePlayerQ(lc, { hasPlayer, playerPos });
  if (pq) return [{ name: 'player_q', args: { ...pq, player: hasPlayer ? playerName : undefined, team: pq.op === 'steady' ? followed : undefined } }];
  const pg = parsePlayerGame(lc, { hasPlayer, playerPos });
  if (pg) return [{ name: 'player_game', args: { ...pg, player: hasPlayer ? playerName : undefined, team: !hasPlayer && OURS.test(lc) ? followed : undefined } }];
  const lr = !hasPlayer ? parseLeagueRecord(lc) : null;
  if (lr) return [{ name: 'league_record', args: lr }];
  const gm = !hasPlayer ? parseGameMargin(lc) : null;
  if (gm) return [{ name: 'game_margin', args: { ...gm, team: OURS.test(lc) ? followed : teamsIn(lc).length === 1 ? teamsIn(lc)[0] : followed } }];
  // "Better running or passing?" compares efficiency (EPA per play) on run vs pass plays.
  if (!hasPlayer && !(teamsIn(lc) || []).some((t) => t !== followed) && !/\b(first|second|third|fourth|1st|2nd|3rd|4th|down|quarter|half|red ?zone|trailing|leading|behind|ahead|home|away|road|when|late|early|last \d+|since|week)\b/.test(lc) && /\b(running|rushing|run|ground)\b.{0,12}\b(or|vs\.?|versus|and)\b.{0,12}\b(passing|pass|throwing|air)\b|\b(passing|throwing|pass)\b.{0,12}\b(or|vs\.?|versus)\b.{0,12}\b(running|rushing|run)\b/.test(lc) && /\b(better|best|worse|efficien\w*|stronger|good|bad|more|how (is|are|do|does))\b/.test(lc)) return [{ name: 'custom_stat', args: { metric: 'epa', filters: '', split: 'run,pass', side: /\b(defen[sc]e|allow\w*)\b/.test(lc) ? 'defense' : 'offense', scope: 'season', team: followed, league: false } }];
  const cp = !hasPlayer && !(teamsIn(lc) || []).some((t) => t !== followed) ? parseCompose(lc) : null;
  if (cp) return [{ name: 'compose', args: { ...cp, team: followed } }];
  const gq0 = !hasPlayer && !(teamsIn(lc) || []).some((t) => t !== followed) ? parseGameQ(lc) : null; const gq = gq0 && (gq0.op === 'opp' || !WHICHTEAM.test(lc)) ? gq0 : null;
  if (gq) return [{ name: 'game_q', args: { ...gq, team: OURS.test(lc) || !teamsIn(lc).length ? followed : teamsIn(lc)[0] } }];
  const gr = !hasPlayer ? parseGameRank(lc) : null;
  if (gr && !/\b(odds|salary|contract)\b/.test(lc)) { const nm = teamsIn(lc); return [{ name: 'game_rank', args: { ...gr, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const rt = !hasPlayer ? parseRatio(lc) : null;
  if (rt) { const nm = teamsIn(lc); return [{ name: 'ratio_stat', args: { ...rt, league: WHICHTEAM.test(lc) && !OURS.test(lc) && nm.length === 0 ? true : undefined, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const sh = !hasPlayer ? parseShare(lc) : null;
  if (sh) { const nm = teamsIn(lc); return [{ name: 'share_stat', args: { ...sh, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const league0 = WHICHTEAM.test(lc) && !OURS.test(lc);
  const ct = !hasPlayer ? parseCount(lc, { league: league0 }) : null;
  if (ct && !/\b(odds|salary|contract)\b/.test(lc)) { const nm = teamsIn(lc); return [{ name: 'count_stat', args: { ...ct, league: league0 && !OURS.test(lc) && nm.length === 0 ? true : undefined, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const dl = !hasPlayer ? parseDriveLong(lc) : null;
  if (dl) return [{ name: 'drive_long', args: { ...dl, team: OURS.test(lc) ? followed : teamsIn(lc).length === 1 ? teamsIn(lc)[0] : followed } }];
  const dv = parseDrive(lc);
  if (dv && !/\b(odds|record|salary|contract)\b/.test(lc)) { const nm = teamsIn(lc); return [{ name: 'drive_stat', args: { ...dv, team: OURS.test(lc) ? followed : nm.length === 1 ? nm[0] : undefined } }]; }
  const pb = parseBuild(lc, { hasPlayer, force: WHICHTEAM.test(lc) });
  const pd = parseDefender(lc);
  // A leaderboard on a measure with no situation ("which receiver has the most yards after the catch per reception").
  const mo = !pb && !/\befficien/.test(lc) && /\b(who|which|top (\d+|three|five|ten)|best|worst|leaders?)\b/.test(lc) && (roleFor(lc) || /\b(on our team|for us|we have)\b/.test(lc)) ? metricOf(lc) : null;
  if (mo && ['epa', 'yac', 'adot', 'ypa', 'ypc', 'comp', 'rating', 'negative', 'stuff'].includes(mo)) {
    const role = roleFor(lc) || ({ yac: 'receiver', adot: 'receiver', ypa: 'passer', comp: 'passer', rating: 'passer', ypc: 'rusher', stuff: 'rusher', negative: 'rusher' }[mo]);
    return [{ name: 'custom_player_stat', args: { role, metric: mo, filters: '', worst: /\b(worst|lowest|least|fewest)\b/.test(lc) || undefined, team: OURS.test(lc) || /\bon our team\b/.test(lc) ? followed : undefined } }];
  }
  if (pd && !/\b(odds|record|salary|contract)\b/.test(lc) && (!hasPlayer || GROUPQ.test(lc) || /\b(who|which|most|leaders?|leads?)\b/.test(lc))) return [{ name: 'defender_leaders', args: { ...pd, team: OURS.test(lc) ? followed : undefined } }];
  // One named player on a stacked-condition stat ("Gibbs success rate on 3rd down when trailing"), or every back/QB/receiver.
  if (lc && pb && !/\b(odds|record|salary|contract)\b/.test(lc) && !(!hasPlayer && pb.metric === 'rating' && /\b(allowed|allows?|against us|opponents?|defen[sc]es?)\b/.test(lc)) && (GROUPQ.test(lc) || (pb.metric === 'rating' && !(!hasPlayer && /\b(allowed|allows?|against us|opponents?|defen[sc]es?)\b/.test(lc))) || (hasPlayer ? playerName : (roleFor(lc) || ['count', 'yardsum', 'tdsum'].includes(pb.metric))))) {
    const grp = GROUPQ.test(lc);
    const posRole = hasPlayer && !grp ? ({ QB: 'passer', WR: 'receiver', TE: 'receiver', RB: 'rusher', FB: 'rusher' }[playerPos] || null) : null;
    const role = (pb.metric === 'rating' || pb.metric === 'deeprate' ? 'passer' : null) || posRole || roleFor(lc) || (/\b(carries|rushing (attempts|yards|touchdowns)|rushes|rush attempts)\b/.test(lc) ? 'rusher' : null) || (/\b(receiving (yards|touchdowns)|receptions?)\b/.test(lc) ? 'receiver' : null) || (/\bpassing (yards|touchdowns)\b/.test(lc) ? 'passer' : null) || (/\b(sacks?|interceptions?|passer rating|attempts|dropbacks)\b/.test(lc) ? 'passer' : /\b(catch\w*|target\w*|receiv\w*|receptions?)\b/.test(lc) ? 'receiver' : 'rusher');
    return [{ name: 'custom_player_stat', args: { player: hasPlayer && !grp ? playerName : undefined, other: hasPlayer && !grp ? otherName || undefined : undefined, others: hasPlayer && !grp && moreNames?.length ? moreNames : undefined, last: pb.last, since: pb.since, role, metric: pb.metric, worst: pb.worst, filters: pb.filters, split: hasPlayer && !grp ? pb.split : undefined, team: (!hasPlayer || grp) && OURS.test(lc) ? followed : undefined } }];
  }
  if (!lc || (hasPlayer && !GROUP.test(lc))) return null;
  const isNfl = (c) => TEAMS.some((t) => toCode(t.abbr) === c);
  if (subjectTeam && !isNfl(subjectTeam)) return null; // a college team: the analyst tools are NFL only
  const mine = OURS.test(lc) ? followed : subjectTeam || null;
  const named = teamsIn(lc);
  const team = OURS.test(lc) ? followed : named.length === 1 ? named[0] : mine;
  const opp = named.find((c) => c !== team) || null;
  const you0 = OURS.test(lc) || named.length > 0;
  const ixp = parseIndex(lc);
  if (ixp && !hasPlayer) return [{ name: 'custom_index', args: { ...ixp, team: you0 ? team : undefined } }];
  // A new stat built from the question itself: one measure under stacked conditions.
  const built = parseBuild(lc, { force: WHICHTEAM.test(lc), hasTeam: named.length > 0 });
  if (built && !/\b(odds|record|salary|contract)\b/.test(lc)) return [{ name: 'custom_stat', args: { ...built, team: built.scope === 'live' ? undefined : (you0 ? team : undefined), other: you0 && opp ? opp : undefined, league: !you0 } }];
  // Advanced, combined stats.
  const you = OURS.test(lc) || named.length > 0;
  const ourTeam = you ? team : undefined;
  if (/\b(power rank\w*|power rating|true (team )?(rating|strength|talent)|real (team )?(rating|strength)|opponent.adjusted|(strength|quality|ease|toughness|difficulty) of (our |their |the )?(schedule|opponents?)|\bsos\b|adjusted for (injur\w*|schedule|opponents?)|account(ing)? for (who|the (schedule|opponents?)|opponents?)|who we (have )?played|schedule (inflat\w*|help\w*|hurt\w*|strength|difficulty)|(easy|soft|hard|tough) schedule|how hard (has|is|was) (our|their|the) schedule|(inflated|padded|boosted) (by|against) (the )?(schedule|weak|soft)|best team in the (league|nfl)|who.s the best team|(secretly|really|actually|truly) the best|(overrated|underrated) team|how strong are we really|how good are we really)\b/.test(lc)) return [{ name: 'power_rating', args: { team: ourTeam, n: 10 } }];
  if (/\b(match ?ups?|matches up|exploit|game ?plan|where can we (win|beat|attack|score)|(attack|target|go after|pick on|beat) (the )?(\w+ )?(defense|secondary|d line|front)|how do we (stack up|match up|fare) (with|against|vs)|weakness(es)? (in|of) (the )?\w+ defense|where (are|is) (the )?\w+ (weak|vulnerable|soft))\b/.test(lc) && (OURS.test(lc) || named.length)) return [{ name: 'matchup', args: { team: OURS.test(lc) || named.length > 1 ? (OURS.test(lc) ? followed : named[0]) : followed, opp: named.find((c) => c !== (OURS.test(lc) ? followed : named[0])) || undefined } }];
  if (team && /\b(pass(ing)? rate over expected|proe|pass.?happy|pass.?heavy|run.?heavy|run[- ]pass (balance|split|ratio|mix)|pass (more|less) than|run (more|less) than|too (much|many) (passing|passes|runs|running)|balanced|throw(ing)? too much|run(ning)? too much|abandon\w* the run)\b/.test(lc)) return [{ name: 'proe', args: { team } }];
  if (/\b(havoc|disrupt\w*|wreck\w*|tackles? for (a )?loss|tfls?|backfield (pressure|presence|disruption)|in the backfield|plays? behind the line)\b/.test(lc) && !/\b(running backs?|rbs?)\b.*\b(stopped|stuffed)\b/.test(lc)) return [{ name: 'havoc', args: { team: ourTeam } }];
  if (/\b(wopr|target share|air.?yards?|racr|receiving opportunity|target (hog|leader)s?|who gets the targets|(most|more) (reliable|trusted|targeted|used|valuable|underrated|overrated)? ?(target|receiver|wideout|pass ?catcher|weapon)s?|(reliable|top|main|go.?to|best|primary|favorite|number one|no\.? ?1|underrated|overrated|forgotten) (target|receiver|wideout|pass ?catcher|weapon)s?|who (is|are) (the |our |his |their )?(\w+ )?(receivers?|targets?|wideouts?|weapons?)|who (does|do) \w+ (throw|look) to|receiving (corps|group))\b/.test(lc)) return [{ name: 'receiver_profile', args: { team: ourTeam, n: 8 } }];
  if (/\b(stuff(ed)? rate|stuffed|stopped (at|behind) the (line|scrimmage)|explosive (runs?|rate)|efficient (back|runner|rb)s?|(best|top|worst|most \w+|least \w+) (running backs?|backs|rbs?)|rushing index|rb (index|rankings?|efficiency)|rank\w* (the )?(running backs?|backs|rbs?)|running backs? (get|are|rank|stopped)|which (running ?backs?|backs|rbs?))\b/.test(lc) && !/\b(odds|record|salary)\b/.test(lc)) return [{ name: 'rb_profile', args: { team: ourTeam, n: 8 } }];
  if (/\b(qb (index|rankings?|ratings?)|quarterback (index|rankings?)|cpoe|completion (percentage|%|rate) over expect\w*|accura\w+ (relative|compared|vs|versus|over|above|given|for) (to )?(expect\w*|the difficulty|difficulty)|(most|more|least|less) accurate (quarterbacks?|qbs?)|which (quarterbacks?|qbs?)|(best|top|worst) (quarterbacks?|qbs?)|rank\w* (the )?(quarterbacks?|qbs?)|how good is (our|the) (quarterback|qb))\b/.test(lc)) return [{ name: 'qb_index', args: { team: /\b(our|we|us)\b/.test(lc) || /\bhow good is the (quarterback|qb)\b/.test(lc) || named.length ? team : undefined, n: 10 } }];
  const live = /\b(right now|today|so far|this game|tonight|in.?game|currently|at the moment|this half)\b/.test(lc);
  const recent = /\b(lately|recent\w*|last (few|couple|\d+) games|last three|last 3|changed)\b/.test(lc);
  const sideOf = /\b(defen[sc]e|stop|secondary|pass rush|coverage|allow\w*|contain)\b/.test(lc) ? 'defense' : /\b(offen[sc]e|score|scoring|run game|rushing|passing|running|passes|moving the ball)\b/.test(lc) ? 'offense' : undefined;
  const scope = live ? 'live' : /\b(last game|last night|sunday|yesterday)\b/.test(lc) ? 'last' : 'season';
  if (team && live && /\b(different|changed|unusual|normal|compared|than usual|than normal|off today)\b/.test(lc)) return [{ name: 'why_analysis', args: { team, scope: 'live' } }];
  const dim = /\b(run(ning)?|rush(ing)?|carries|ground)\b/.test(lc) && /\b(left|right|middle|direction|side|way)\b/.test(lc) ? 'run'
    : /\b(pass(es|ing)?|throw\w*)\b/.test(lc) && /\b(left|right|middle)\b/.test(lc) ? 'pass' : /\b(deep|short)\b.*\b(pass\w*|throw\w*)\b|\b(pass\w*|throw\w*)\b.*\b(deep|short)\b/.test(lc) ? 'depth'
    : /\b(by|each|per) (down|quarter)\b/.test(lc) ? (/quarter/.test(lc) ? 'quarter' : 'down') : /\b(shotgun|under center)\b/.test(lc) ? 'formation' : null;
  if (team && dim && /\b(which|where|what|how|direction|side|way|best|worst|better|tendenc\w+|split\w*|breakdown|working)\b/.test(lc) && !/\b(odds|how many|how much|total)\b/.test(lc)) return [{ name: 'tracked_splits', args: { team, side: dim === 'run' || dim === 'pass' || dim === 'depth' ? (sideOf === 'defense' ? 'defense' : 'offense') : sideOf, dim, scope } }];
  if (team && /^\s*(why|how come|what (changed|happened|went wrong|is wrong|s wrong|.s wrong|.s going on|is going on|made)|what.s (different|going on|wrong))\b/.test(lc) && !/\b(odds|spread)\b/.test(lc)) {
    if (/\b(third|3rd|fourth|4th|red ?zone)\b/.test(lc) && sideOf) return [{ name: 'tracked_splits', args: { team, side: sideOf, dim: 'down', scope: 'season' } }];
    if (/\b(lose|lost|loss|beat us|blew|blow|collapse)\b/.test(lc)) return [{ name: 'why_analysis', args: { team, games: 1, opp: opp || undefined } }];
    if (recent || /\b(wrong|going on|different|struggl\w*|slump\w*)\b/.test(lc)) return [{ name: 'why_analysis', args: { team, games: 3 } }];
    return [{ name: 'standouts', args: { team, side: sideOf, scope: live ? 'live' : 'season' } }];
  }
  if (team && /\b(stands? out|what are we (doing )?(well|best|worst)|what.s working|isn.t working|not working|tendenc\w+|anything (weird|odd|unusual|interesting)|surprising|notice\w*|trends?|our patterns?|what should i know)\b/.test(lc) && !/\b(salary|contract|draft)\b/.test(lc)) return [{ name: 'standouts', args: { team, side: sideOf, scope: live ? 'live' : recent ? 'last' : scope, games: recent ? 3 : 1 } }];
  if (team && !(hasPlayer)) {
    const sit = (name) => [{ name, args: { team } }];
    if (/\b(red ?zone|inside the 20|goal line)\b/.test(lc) && /\b(report|how (are|do|is)|how.s|struggl\w*|trouble|problem|efficien\w*|finish\w*|punch|trend\w*|lately)\b/.test(lc) && !/\b(best|worst|rank\w*|top)\b/.test(lc)) return sit('redzone_report');
    if ((/\b(fourth|4th) down\b/.test(lc) && /\b(decisions?|aggressive|conservative|coach|punt\w*|bold|should|analytics|too (cautious|safe)|go for it|going for it|how often)\b/.test(lc)) || /\bhow often (do|are) (we|they) (go|going) for it\b/.test(lc)) return sit('fourth_down');
    if (/\b(pass protection|o.?line|offensive line|protect\w*|sacks? (we|us)|sacks taken|getting sacked|pressure)\b/.test(lc) && !/\b(rush)\b/.test(lc)) return sit('pressure');
    if (/\b(turnover (margin|battle|trend|report)|giveaways?|takeaways?|ball security|take care of the ball)\b/.test(lc)) return sit('turnovers');
    if (/\b(three.and.outs?|3.and.outs?|drive efficiency|stall\w*|sustain\w* drives?|drives? (look|going))\b/.test(lc)) return sit('drives');
  }
  if (team && /\b(carries|touches|targets?|snaps?|workload|usage|work)\b/.test(lc) && /\b(lately|recent\w*|trending|more|less|fewer|getting|share|changed|rising|falling)\b/.test(lc)) return [{ name: 'usage_shift', args: { team, games: 3 } }];
  if (team && /\b(tendenc\w+|pass(ing)? rate|run(ning)? rate|how (often|much) do (we|they) (pass|throw|run|go for it)|play.?calling|shotgun)\b/.test(lc) && !hasPlayer && !(/\b(first|second|third|fourth|1st|2nd|3rd|4th|red ?zone|goal|quarter|half|trailing|leading|behind|ahead)\b/.test(lc) && /\bhow (often|much) do (we|they) (pass|throw|run)\b/.test(lc) && parseBuild(lc, { force: true }))) return [{ name: 'tendencies', args: { team } }];
  if (/\b(strengths?|weakness(es)?|(what|where) (are|is) (we|our|they|the \w+) (good|bad|strong|weak)\w* (at|in)?|biggest (problem|issue|hole|weakness))\b/.test(lc) && team) return [{ name: 'team_profile', args: { team } }];
  if (named.length >= 2 && !hasPlayer && /\b(compare\w*|better|versus|vs\.?|stack up|or the|than)\b/.test(lc) && !/\b(odds|spread|bet|win chance|chance to win|will win|all.time|history|ever|since|head.to.head|h2h)\b/.test(lc)) {
    const vb = parseBuild(lc, { force: true }); if (vb && vb.metric && (vb.filters || /\b(third|fourth|first|second|red ?zone)\b/.test(lc))) return [{ name: 'versus', args: { a: named[0], b: named[1], inner: { name: 'custom_stat', args: { metric: vb.metric, filters: vb.filters, split: vb.split || null, side: vb.side || 'offense', scope: vb.scope || 'season', league: false } } } }]; }
  if (named.length >= 2 && /\b(compare|better|stronger|versus|vs|stack up|who wins|who.s (better|stronger))\b/.test(lc) && !/\b(odds|spread|bet|win chance|chance to win|will win|all.time|history|ever|since|head.to.head|h2h|record|streak|yards?|touchdowns?|tds?|sacks?|points?|score|wins?|losses|interceptions?|attempts?|carries|completions?)\b/.test(lc)) return [{ name: 'team_compare', args: { team: named[0], other: named[1], side: /\bdefen[sc]e\b/.test(lc) ? 'defense' : /\boffen[sc]e\b/.test(lc) ? 'offense' : undefined } }];
  if (team && /\b(getting (better|worse)|trending|improv\w+|declin\w+|slump\w*|on a (roll|streak)|hot|cold|regress\w*|trajectory|been playing)\b/.test(lc) && /\b(offen[sc]e|defen[sc]e|team|we|us|our|they|lately|recently|late|now)\b/.test(lc)) return [{ name: 'team_trend', args: { team } }];
  if (/\b(most valuable|mvp|most important|matters? (the )?most|key players?|biggest impact|best players?|who do we need|can.t lose|can.t afford to lose)\b/.test(lc)) {
    const pos = /\b(quarterbacks?|qbs?)\b/.test(lc) ? 'QB' : /\b(running backs?|rbs?|backs)\b/.test(lc) ? 'RB' : /\b(receivers?|wrs?)\b/.test(lc) ? 'WR' : /\btight ends?\b/.test(lc) ? 'TE' : /\b(corners?|cbs?|cornerbacks?)\b/.test(lc) ? 'CB' : null;
    const side = /\boffen[sc]\w*\b/.test(lc) ? 'offense' : /\bdefen[sc]\w*\b/.test(lc) ? 'defense' : null;
    return [{ name: 'player_rank', args: { team, pos, side } }];
  }
  const m = measure(lc);
  if (m && EVAL.test(lc)) {
    const situation = (SITUATION.find(([re]) => re.test(lc)) || [])[1];
    const [metric, side] = situation === 'third' ? ['conversion', m[1]] : situation === 'redzone' ? ['points', m[1]] : m;
    return [{ name: 'team_rank', args: { metric, side, situation: situation || undefined, team: team || undefined, n: 10 } }];
  }
  return null;
}
