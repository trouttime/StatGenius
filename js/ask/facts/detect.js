// Spots questions that are answered from schedules, game logs, season totals, contracts or the injury report
// rather than from individual snaps.

// stat key → how people ask for it. Order matters: the specific ones come first.
const LOG_STATS = [
  ['contact', /\b(yards? (after|before) contact|(after|before) contact|yac per (carry|rush))\b/], ['broken', /\b(broken tackles?|forced missed tackles?|tackles? broken)\b/],
  ['drops', /\b(drops|dropped (passes|balls|catches)|drop rate|passes dropped)\b/], ['pressured', /\b(times pressured|pressured|pressure rate|blitzed|blitz rate|times hurried|hurried|knocked down)\b/],
  ['missed', /\bmissed tackles?\b/], ['coverage', /\bcoverage\b|\b(targets allowed|catches allowed|completions allowed|yards allowed in coverage|in coverage|allowed as a defender|passer rating allowed|as a defender)\b/],
  ['puntReturns', /\bpunt returns?( yards)?\b/], ['kickReturns', /\b(kick(off)? returns?|return yards)\b/],
  ['punts', /\bpunt\w*\b/], ['xp', /\bextra points?\b/], ['fg', /\b(field goals?|fgs?|kicking|kicker|longest kick)\b/],
  ['snaps', /\b(snaps?|playing time|snap count)\b/], ['penalties', /\b(penalt\w*|flags)\b/],
  ['takeaways', /\btakeaways\b/], ['turnovers', /\b(turnovers?|giveaways)\b/], ['fumbles', /\bfumbl\w*\b/],
  ['forced', /\bforced fumbles?\b/],
];
const DEFENSE_STATS = [
  ['dpressure', /\b(pressures?|hurries|hurried|rush(es|ing)? the (passer|qb|quarterback)|pass rush(ing)?)\b/],
  ['qbh', /\b(qb hits|pressures?)\b/], ['tfl', /\b(tackles for (a )?loss|tfls?)\b/], ['tackles', /\btackles?\b/],
  ['sacks', /\bsack\w*\b/], ['dint', /\b(interceptions?|picks?)\b/], ['pd', /\b(pass(es)? defen\w+|pass breakups?|pbus?)\b/],
];
const RANK_STATS = [
  ['pointsAllowed', /\b(points allowed|scoring defense)\b/], ['points', /\b(points|scoring)\b/],
  ['ypc', /\b(yards per carry|ypc)\b/], ['rating', /\b(passer rating|qb rating|rating)\b/],
  ['rushDefense', /\b(run defense|rush(ing)? defense)\b/], ['passDefense', /\bpass(ing)? defense\b/], ['yardsAllowed', /\b(total defense|yards allowed|defense)\b/],
  ['rushYards', /\b(rush\w*|running|run game|ground)\b/], ['passYards', /\b(pass\w*|throw\w*)\b(?!.*touchdown)/],
  ['recYards', /\breceiving\b/], ['rec', /\b(catches|receptions)\b/], ['targets', /\btargets\b/], ['tds', /\b(touchdowns?|tds?)\b/],
  ['yards', /\b(yards|offense)\b/],
];
const LEADER = /\b(who|whos|which)\b.*\b(most|leads?|leader|leading|top|best)\b|\b(league leaders?|leaders in|top \d+|team leader)\b|\b(tackles?|sacks?|interceptions?|rushing|passing|receiving|touchdown|yards) leaders?\b/;

const first = (list, t) => list.find(([, re]) => re.test(t))?.[0] || null;

// t: normalized question with names removed. Returns { topic, stat?, league?, leader? } or null.
export function detectFact(t, { subject, role, twoPlayers = false }) {
  const player = subject?.kind === 'player';
  if (/\b(?<!one[ -]|1[ -]|two[ -]|2[ -]|three[ -])(score|scoreboard|who is winning|whos winning|who winning|who is leading the game|who is ahead|who is up|who won|are we winning)\b/.test(t) && !/\b(points?|touchdowns?|yards|scoring|first|last|average|per|most|best|season|career|since)\b/.test(t) && !/\b(when|while|with) the score\b|\bscore (is|was) (tied|close|even)\b/.test(t) && !player) return { topic: 'score', what: 'score' };
  if (/\b(fantasy|odds|betting|spread|over under|parlay|moneyline)\b/.test(t)) return { topic: 'none', what: 'fantasy or betting' };
  if (/\b(most|leads?|leaders?|who has|best|top)\b.*\b(yards after (the )?catch|after the catch|yac)\b/.test(t) && !player) return { topic: 'none', what: 'yards after the catch leaders', message: 'I can’t rank the league in yards after the catch. That needs every catch in the league, and I only hold the totals. I can give one player’s yards after the catch per completion, like “St. Brown yac”.' };
  if (/\b(injur\w*|hurt|healthy|questionable|doubtful|ruled out|injury report)\b|\bwhos out\b/.test(t)
    || (player && /\bis (playing|out|active)\b|\b(playing|play) (this week|sunday|tonight|today)\b/.test(t))) return { topic: 'injury' };
  if (/\b(salary|salaries|contracts?|paid|cap hit|highest paid|guaranteed money)\b|\b(how much|what)\b.*\b(make|makes|money|earn\w*)\b/.test(t)) return { topic: 'salary' };
  if (/\b(standings|division race|first place|in the division)\b.*/.test(t) && !/\bin division games\b/.test(t)) return { topic: 'standings' };
  if (/\b(next game|play next|playing next|who (do|does) .*play|when (do|does|is) .*(play|game)|schedule)\b/.test(t)) return { topic: 'next' };

  // "Who is the Indiana punter", "who punts for Indiana" and a bare "Indiana punter" all ask for the person. A kicking metric ("punting average") still asks for the number.
  if (/\b(who|whos)\b.*\b(punter|kicker)\b|\bwho (punts|kicks) for\b/.test(t) || (!player && /\b(punter|kicker)\b/.test(t) && !/\b(averag\w*|avg|yards?|percent\w*|pct|long\w*|rank\w*|per|in 20|inside|touchbacks?)\b/.test(t))) return { topic: 'log', stat: /punt/.test(t) ? 'punts' : 'fg', leader: true };
  if (/\bwhich team\b|\bwhat team\b/.test(t)) {
    const stat = first(DEFENSE_STATS, t) || first(LOG_STATS, t) || first(RANK_STATS, t);
    if (stat) return { topic: 'rank', league: true, leader: true, stat: stat === 'points' && /\b(allow\w*|give|gives|fewest)\b/.test(t) ? 'pointsAllowed' : stat };
  }
  const league = /\b(sec|big ten|big 10|big 12|acc)\b.*\b(leader|leads?|most)\b|\b(leader|leads?|most)\b.*\b(sec|big ten|big 10|big 12|acc)\b|\b(rank\w*|in the (nfl|league)|leads? the (nfl|league)|league leaders?|nfl leaders?)\b/.test(t);
  if (league) return { topic: 'rank', league: true, leader: LEADER.test(t), stat: first(DEFENSE_STATS, t) || first(LOG_STATS, t) || first(RANK_STATS, t) };

  if (/\b(leading|top|best|most) (tacklers?|sackers?|pass rushers?|interceptors?)\b|\b(tackle|sack|interception) leaders?\b/.test(t)) {
    return { topic: 'log', leader: true, stat: /sack|pass rusher/.test(t) ? 'sacks' : /intercept/.test(t) ? 'dint' : 'tackles' };
  }
  const logStat = first(LOG_STATS, t) || (role === 'defender' || (LEADER.test(t) && /\b(tackles?|sacks?|interceptions?|picks?)\b/.test(t))
    || /\b(on defense|defensive)\b/.test(t) ? first(DEFENSE_STATS, t) : null);
  if (logStat) return { topic: 'log', stat: logStat, leader: LEADER.test(t) };
  if (role === 'defender') return { topic: 'log', stat: 'defense' };

  // "Vaki vs Pacheco last game" compares two players; only a team after "vs" asks for a game result.
  // A player, a stat or a situation asks for numbers from that game, not its score: "Egbuka targets last time against the Steelers".
  const numbers = subject?.kind === 'player' || /\b(yards?|touchdowns?|tds?|catches|receptions?|carries|targets?|passing|rushing|receiving|stats?|numbers|rating|completions?|run|ran|running|throw|threw|passes|sacks?|interceptions?|ypc|per (carry|play|game)|epa|success|offense|red ?zone|quarter|half|downs?|leading|trailing|ahead|behind|shotgun)\b/.test(t.replace(/\bwhen did\b.*$/, ''));
  if (!numbers && !twoPlayers && !/\d/.test(t) && /\b(last (time|meeting|matchup|game)|last played)\b/.test(t) && !/\b(did|do|does|has|have|had)\b.*\b(yards|touchdowns?|catches|carries|sacks?|interceptions?|score[sd]?)\b/.test(t) && /\b(vs|versus|against|beat|play(ed)?|face[sd]?|meet|met)\b/.test(t)) return { topic: 'result' };
  if (/\b(did .*(win|lose|beat)|who won|final score|score of|what was the score|result)\b/.test(t)) return { topic: 'result' };
  if (/\bwhen did .* last (play|face|meet)\b/.test(t) && !/\b(have|had|get|got|score[sd]?|throw|threw|run|ran)\b/.test(t)) return { topic: 'result' };
  if (!numbers && /\b(most recent (game|meeting|matchup))\b|\bhow did .* (do|fare|play|go) (against|vs|versus)\b/.test(t)) return { topic: 'result' };
  if (/\b(history|series|head to head|h2h|all ?time)\b/.test(t) && !/\b(yards|touchdowns|catches|carries|rating)\b/.test(t)) return { topic: 'record' };
  if (/\b(record|wins|losses|how many games .*(won|lost))\b/.test(t)) return { topic: 'record' };
  if (/\b(points|ppg|scoring)\b/.test(t)) return { topic: 'points', allowed: /\b(allow\w*|give up|giving up|given up|defense|against them)\b/.test(t) };
  return null;
}
