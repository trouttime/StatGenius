// Question text → query object. No AI: entities, a football lexicon and a few rules.
import { normalize } from './entities.js';
import { parseFilters, parseSplits, parseBreakdown } from './filters.js';
import { detectFact } from './facts/detect.js';
import { detectGame } from './gamebook.js';
import { readAfter, afterSpan } from './after.js';
import { detectAnalysis } from './analyze.js';
import { detectBrain } from './brain.js';
import { detectTeamBoard } from './teamboard.js';
import { parseExpression } from './custom/parse.js';
import { detectTeam } from './team/detect.js';
import { detectSmart, missingData } from './smart.js';
import { readThreshold, thresholdQuery } from './threshold.js';
import { conferenceNamed } from './league.js';
import { wantsShare, askedShare } from './share.js';
import { DIVISIONS } from './facts/games.js';

const BIO = [
  ['college', /\b(school|college|alma mater)\b/], ['age', /\b(how old|age|born|birthday)\b/],
  ['draft', /\b(what round|drafted|draft pick|draft|who drafted)\b/], ['height', /\b(how tall|height|how big)\b/],
  ['weight', /\b(weigh|weight)\b/], ['hometown', /\b(hometown|grew up|where is .* from|where .* from)\b/],
  ['experience', /\b(years in|years of|experience|how long .*(league|nfl))\b/], ['teams', /\b(what teams|played for|previous teams|other teams)\b/],
  ['about', /\b(tell me about|who is|who is #|whos #|what number|jersey)\b/],
];

const METRICS = [
  ['catchRate', /\bcatch (rate|percentage)\b/],
  ['rzTdRate', /\bred ?zone (td|touchdown|scoring) (rate|percentage|efficiency)\b/],
  ['convRate', /\b(conversion (rate|percentage)|convert(ed|s|ing)?|conversions?|(3rd|third|4th|fourth) down (rate|percentage|pct))\b/],
  ['targetShare', /\btarget share\b/], ['rating', /\b(passer rating|rating|qb rating)\b/], ['compPct', /\b(completion (percentage|rate|pct)|completion|comp percentage)\b/],
  ['ypa', /\b(yards per (attempt|pass)|ypa)\b/], ['avg', /\b(yards per (carry|rush|play)|ypc|average|avg)\b/],
  ['success', /\b(success( rate)?|successful|efficient|efficiency)\b/], ['epaPerPlay', /\bepa (per|a) (play|carry|rush|dropback)\b/], ['epa', /\bepa\b/],
  ['cpoe', /\bcpoe\b/], ['adot', /\b(adot|depth of target|air yards)\b/], ['yac', /\b(yac|after (the )?catch)\b/],
 
  ['long', /\blongest\b/], ['firstDowns', /\bhow many 1st downs\b/], ['sacks', /\bsack(s|ed)?\b/], ['ints', /\b(interceptions?|picks?|picked off)\b/],
  ['tackles', /\btackles?\b(?! for)/], ['targets', /\b(targets?|targeted)\b/], ['rec', /\b(catches|receptions)\b/],
  ['tds', /\b(touchdowns?|tds?)\b/], ['yards', /\b(yards|yardage)\b/], ['count', /\b(how many times|how often|number of times)\b/],
];

const roleWords = (t) => {
  if (/\b(catch(es)?|caught|targets?|targeted|receiv\w*|receptions?)\b/.test(t)) return 'receiver';
  if (/\b(rush\w*|carry|carries|carried|run|runs|ran|running|yards per carry|ypc|stuffed)\b/.test(t)) return 'rusher';
  if (/\b(pass(es|ing|er)?|throw\w*|thrown|completions?|rating|cpoe|qb|quarterback)\b/.test(t)) return 'passer';
  return null;
};

const posRole = (pos) => (pos === 'QB' ? 'passer' : ['WR', 'TE'].includes(pos) ? 'receiver' : ['RB', 'FB'].includes(pos) ? 'rusher'
  : ['T', 'G', 'C', 'OL', 'OT', 'OG', 'K', 'P', 'LS'].includes(pos) ? 'other' : 'defender');

export const playerSubject = (p) => ({ kind: 'player', id: p.id, name: p.name, pos: p.position || p.pos, team: p.team });
export const teamSubject = (code) => ({ kind: 'team', id: code, name: code });

// ctx: { entities, followed, season, liveIds, hasLive }
const OPP_BEFORE = /\b(vs|versus|against|at|play|plays|played|playing|face|faces|faced|facing|meet|meets|met|beat|beats|host|hosts|hosted|hosting|visit|visits|visited|visiting|went to|traveled to|travelled to|go to)( the)? $/;
// Where the game was: "when he visited Seattle", "at the Colts" is a road game; "when they hosted the Bears", "when the Bears came to town" a home game.
const ROAD_BEFORE = /\b(at|away at|on the road at|visit|visits|visited|visiting|went to|traveled to|travelled to|go to)( the)? $/;
const HOME_BEFORE = /\b(host|hosts|hosted|hosting|welcomed?)( the)? $/;

export function parseQuestion(question, ctx) {
  const text = normalize(question);
  const found = ctx.entities.find(text, ctx);
  // Names must not be read as football words ("Field", "Short"), so take them out first.
  let t = ` ${text} `;
  for (const p of found.players) t = t.replace(` ${p.phrase} `, ' ');
  t = t.trim();

  // Conditions on the play before ("after a Goff completion"): the player named there is part of the condition, not a second subject,
  // and its words ("pass", "completion") must not be read as what is being asked about.
  const after = readAfter(text, found.players);
  // Only the clause itself goes: "... after a sack this season" keeps "this season".
  const cutAfter = (s0) => { const sp = afterSpan(s0); return sp ? `${s0.slice(0, sp.index)} ${s0.slice(sp.end)}`.replace(/\s+/g, ' ').trim() : s0; };
  const tMain = after ? cutAfter(t) : t;
  const textMain = after ? cutAfter(text) : text;
  // The raw question too: the typo layer drops a leading "and", which is what marks "and Trey McBride?" as a follow-up.
  const followUp = /^(ok |okay )?(and|what about|how about|what if|now|same|compare that|compare it|also)\b/.test(text) || /^\W*(ok |okay )?(and|same for|also)\b/i.test(String(question).trim());
  const [first, second] = found.players;
  const ours = /\b(us|our|we|the team)\b/.test(t) || /\bon the team\b/.test(t);
  const runContext = roleWords(t) === 'rusher' || (!!first && ['RB', 'FB'].includes(first.player.pos) && !/\b(stadium|dome|indoors?|outdoors?|roof|weather|play(s|ing)? better)\b/.test(t));

  const q = {
    intent: 'stat', said: text, subject: null, role: null, filters: {}, scope: null, metric: null, compare: null,
    confidence: 1, alternatives: [], followUp, words: {},
  };

  // Subject and opponent. The team after "vs", "facing", "the last time they played", or before "game" is the opponent.
  const teams = [...found.teams];
  const strongOpp = (x) => OPP_BEFORE.test(text.slice(0, x.at));
  const isOpp = (x) => strongOpp(x) || (!teams.some(strongOpp) && !!x.word && /^ (game|came to town|come to town|came in|visited)\b/.test(text.slice(x.at + x.word.length)));
  if (first) {
    q.subject = playerSubject(first.player);
    q.alternatives = first.alternatives.map(playerSubject);
    // Two players compared play comparable positions: "Egbuka vs Fields" is the receiver Fields, not the quarterback.
    const group = (pos) => (pos === 'QB' ? 'QB' : ['RB', 'FB'].includes(pos) ? 'RB' : ['WR', 'TE'].includes(pos) ? 'REC' : 'DEF');
    if (second) {
      const fix = (one, other) => {
        if (group(one.player.pos) === group(other.player.pos)) return;
        const alt = (one.alternatives || []).find((p) => group(p.pos) === group(other.player.pos));
        if (alt && (one.ambiguous || !one.phrase.includes(' '))) { one.alternatives = [one.player, ...one.alternatives.filter((p) => p !== alt)]; one.player = alt; }
      };
      fix(second, first); fix(first, second);
      q.subject = playerSubject(first.player);
      q.alternatives = first.alternatives.map(playerSubject);
    }
    if (first.ambiguous) q.confidence = 0.5;
    if (first.typo) q.confidence = Math.min(q.confidence, 0.7);
    if (second) q.compare = { by: 'subject', subject: playerSubject(second.player), more: found.players.slice(2, 6).map((x) => playerSubject(x.player)) };
    // "When the Cardinals played the Rams, how did McBride do": his own team is named too; only the one after "played" is the opponent.
    const from = teams.findIndex(isOpp);
    const opp = teams.length > 1 && from >= 0 ? teams.slice(from) : teams; // "against the Packers and Bears": every team from the first opponent on
    const use = opp.length && opp.length < teams.length ? opp : teams;
    if (teams.length) q.filters.opponent = use.length > 1 ? use.map((x) => x.code) : use[0].code;
  } else if (teams.length) {
    const against = text.match(/\b(vs|versus|against|at)\b/);
    if (teams.length > 2) {
      // "the Lions against the Packers, Bears and Vikings": every team from the first opponent on.
      const afterVs = isOpp;
      const start = teams.indexOf(teams.find(afterVs) || teams[1]);
      q.subject = teamSubject(teams[start - 1]?.code || ctx.followed);
      q.filters.opponent = teams.slice(start).map((x) => x.code);
    } else if (teams.length > 1) {
      // The team named after "vs" or "against" is the opponent, wherever it falls in the sentence.
      const afterVs = isOpp;
      const other = teams.find(afterVs) || teams[1];
      q.subject = teamSubject(teams.find((x) => x !== other).code);
      q.filters.opponent = other.code;
    }
    else if (against && against.index < teams[0].at && (ours || followUp)) { q.filters.opponent = teams[0].code; q.subject = ours ? teamSubject(ctx.followed) : null; }
    else q.subject = teamSubject(teams[0].code);
  } else if (ours) q.subject = teamSubject(ctx.followed);

  // "At the Colts" is a road game there.
  const oppTeam = teams.find((x) => x.code === q.filters.opponent);
  if (oppTeam && ROAD_BEFORE.test(text.slice(0, oppTeam.at)) && !/\bat home\b/.test(text)) q.filters.home ??= false;
  if (oppTeam && (HOME_BEFORE.test(text.slice(0, oppTeam.at)) || (oppTeam.word && /^ (came|come|comes|coming) (to town|to visit|in)\b/.test(text.slice(oppTeam.at + oppTeam.word.length)))) && !/\bon the road\b/.test(text)) q.filters.home ??= true;

  // "against the NFC North" names four opponents at once.
  const divNamed = text.match(/\b(vs|versus|against)( the)? ((afc|nfc) (east|north|south|west))\b/);
  if (divNamed && !Array.isArray(q.filters.opponent)) {
    const members = DIVISIONS[divNamed[3].replace(/\b\w+/g, (w) => (w.length === 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))] || [];
    const list = members.filter((c) => c !== (q.subject?.kind === 'team' ? q.subject.id : ctx.followed));
    if (list.length) { q.filters.opponent = list; q.subject ||= teamSubject(ctx.followed); }
  }

  // Games that reach a mark: "how many games with 100+ yards at home", "longest streak with a TD", "last time they scored 40".
  const th = after?.filter ? null : readThreshold(tMain);
  if (th) return thresholdQuery(q, th, ctx, teamSubject);
  // One game as it is being played: last play, who scored, this drive, box score, conversions...
  const gameQ = after ? null : detectGame(t);
  if (gameQ) {
    q.subject ||= teamSubject(teams[0]?.code || ctx.followed);
    gameQ.named = !!teams.length || !!first; gameQ.td = /\b(touchdown|td)s?\b/.test(t);
    return { ...q, intent: 'game', game: gameQ, scope: { kind: 'game' }, words: { role: null, defense: false }, hasStatWords: true, compare: null, confidence: Math.max(q.confidence || 0, 0.9) };
  }

  // Things the data can't show are said plainly; streaks, "games with N+" and "who starts" have their own answers.
  const gap = missingData(t);
  if (gap) return { ...q, intent: 'fact', topic: 'none', what: gap.what, message: `I can’t do ${gap.what}. ${gap.note}`, scope: { kind: 'season', season: ctx.season }, filters: {}, hasStatWords: true };
  // "Which team runs the ball best in the cold on the road": rank every team under every condition.
  const board0 = detectTeamBoard(t, { first, teams: teams.length });
  const bf0 = board0 ? parseFilters(tMain, { season: ctx.season, runContext: board0.kind === 'run' }) : null;
  // Only with conditions to apply (or an "after" clause, or a run direction); plain team ranks and player leaderboards have their own answers.
  // "3rd down conversion rate", "goes for it on 4th down": the down is the stat itself, which the team ranks answer.
  const onlyDown = bf0 && Object.keys(bf0.filters).every((k) => ['down', 'toGoMin', 'toGoMax'].includes(k)) && /\b(conver\w*|go(es)? for it|went for it|fourth down attempts|4th down attempts)\b/.test(t);
  const board = board0 && !onlyDown && (Object.keys(bf0.filters).length || after?.filter || bf0.dir || bf0.gap) && !/^who (has|had) the most\b/.test(t) ? board0 : null;
  if (board) {
    const bf = bf0;
    const filters = { ...bf.filters, ...(after?.filter ? { after: after.filter } : {}) };
    if (bf.dir) filters.runLocation = bf.dir;
    if (bf.gap) filters.runGap = bf.gap;
    for (const k2 of ['explosive', 'touchdown', 'firstDown', 'success', 'sack', 'complete']) delete filters[k2];
    return { ...q, intent: 'teamboard', board, filters, league: true, subject: null, scope: { kind: 'season', season: ctx.season }, compare: null, hasStatWords: true, confidence: 0.9 };
  }
  // Reasoning questions: what changed, what makes him good, why they lost, find me something wild.
  let brain = after || detectGame(t) ? null : detectBrain(t, { two: !!second });
  // A broad "why are they good" with no condition named keeps the season-vs-league analysis.
  if (brain?.broad && !Object.keys(parseFilters(tMain, { season: ctx.season, runContext }).filters).some((k2) => k2 !== 'playType') && !/\b(when|while) (leading|trailing)\b/.test(t)) brain = null;
  if (brain && (teams.length || first || /\b(offense|defense|defence|we|us|our|they|them|lions?)\b/.test(t) || ['result', 'clutch', 'tendencies'].includes(brain.kind))) {
    const bf = parseFilters(tMain, { season: ctx.season, runContext });
    // "More run-heavy when leading" compares across the score, so the score is the question, not a filter. Otherwise it filters.
    if (brain.kind === 'tendencies' && /\b(more|less|heavier|lighter|heavy)\b/.test(t)) delete bf.filters.scoreState;
    // The thing being explained is not a filter: "why so many big plays" looks at all plays, not only big ones.
    for (const k2 of ['explosive', 'touchdown', 'firstDown', 'success', 'interception', 'sack', 'complete', 'fumble', 'turnover', 'isHome', 'home', 'away', 'roof', 'shotgun', 'half']) if (brain.kind === 'splitwhy' || ['explosive', 'touchdown', 'firstDown', 'success', 'interception', 'sack', 'complete', 'fumble', 'turnover'].includes(k2)) delete bf.filters[k2];
    if (/\b(run(ning)? game|ground game|rushing attack|run offense|run(ning)? the ball|run(s)? better|run(s)? worse)\b/.test(t)) bf.filters.playType = 'run';
    if (/\b(pass(ing)? game|passing attack|air attack)\b/.test(t)) bf.filters.playType = 'pass';
    const filters = brain.kind === 'tendencies' ? bf.filters : { ...bf.filters, ...(after?.filter ? { after: after.filter } : {}) };
    if (!['tendencies', 'splitwhy'].includes(brain.kind) && !filters.scoreState && /\b(when|while) (leading|trailing)\b/.test(t)) Object.assign(filters, { scoreState: /\bleading\b/.test(t) ? 'leading' : 'trailing' });
    // A why-question that names a condition ("better in night games", "worse on 3rd and long") compares that condition with the rest.
    const named = Object.keys(filters).filter((k2) => k2 !== 'playType');
    if (named.length && (brain.kind === 'why' || (['influencers', 'change'].includes(brain.kind) && !brain.lately && /^(why|how come|what makes)\b/.test(t)))) brain.kind = 'condwhy';
    if (brain.kind === 'why') brain.kind = 'influencers';
    const usePlayer = first && (!teams.length || brain.kind === 'withWithout' || brain.kind === 'versus');
    const out = { ...q, intent: 'brain', brain, filters, subject: usePlayer && brain.kind !== 'withWithout' ? playerSubject(first.player) : teamSubject(teams[0]?.code || (first ? first.player.team : ctx.followed)),
      scope: { kind: 'season', season: ctx.season }, compare: null, hasStatWords: true, confidence: 0.9 };
    if (brain.kind === 'versus' && second) out.other = playerSubject(second.player);
    if (brain.kind === 'withWithout' && first) { out.withPlayer = playerSubject(first.player); out.withTeam = teams[0]?.code || first.player.team; }
    return out;
  }
  // Open questions ("why is the offense sucking", "how good has Gibbs been"): measure and explain.
  const condWords = Object.keys(parseFilters(tMain, { season: ctx.season, runContext }).filters).length > 0;
  const an = after || condWords || detectGame(t) ? null : detectAnalysis(t);
  if (an && (teams.length || first || /\b(offense|defense|defence|we|us|our|they|them)\b/.test(t))) {
    return { ...q, intent: 'analysis', analysis: an, subject: first && !teams.length ? playerSubject(first.player) : teamSubject(teams[0]?.code || ctx.followed),
      scope: { kind: an.when === 'game' ? 'game' : 'season', season: ctx.season }, compare: null, hasStatWords: true, confidence: 0.9 };
  }

  const smart = detectSmart(tMain, { first, second: after?.actor === second ? null : second, text: textMain, teams: teams.length });
  if (smart) {
    const f = parseFilters(t, { season: ctx.season, runContext: false });
    const gameFilters = ['opponent', 'home', 'week', 'holiday', 'stadium', 'roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'month', 'primetime', 'division', 'playoffs', 'round', 'afterBye', 'afterLoss', 'afterWin', 'marginWin', 'marginLoss', 'weekday', 'result'];
    // Pair and target questions work play by play, so situations (3rd down, red zone, trailing) apply too.
    Object.assign(q.filters, Object.fromEntries(Object.entries(f.filters).filter(([k]) => smart.kind === 'pair' || gameFilters.includes(k))));
    if (['streak', 'starter', 'margin', 'overview', 'comeback', 'sackRate', 'franchise'].includes(smart.kind)) q.subject ||= teamSubject(teams[0]?.code || ctx.followed);
    return { ...q, intent: 'smart', smart, scope: f.scope || (smart.kind === 'pair' ? { kind: 'season', season: ctx.season } : f.scope), explicitScope: !!f.scope, words: { role: null, defense: false }, hasStatWords: true, compare: null };
  }

  // Whole-team numbers: conversions, red zone, ranks, stat sheets and side-by-sides.
  const team = after ? null : detectTeam(t, { players: !!first, teams: teams.length, season: ctx.season });
  if (team) return teamQuery(q, team, t, { ctx, teams, ours });

  if (/\b(odds|probability|chances?|predict(?!ab)\w*|forecast|projections?|projected|will (they|the \w+|\w+) (win|make|beat|lose))\b/.test(t) && !first) {
    return { ...q, intent: 'fact', topic: 'none', what: 'predictions', message: 'I can’t predict seasons, and I couldn’t reach ESPN’s odds right now. I can show records, streaks and past head-to-head results.', scope: { kind: 'season', season: ctx.season }, filters: {}, hasStatWords: true };
  }

  // A stat put together from other stats ("touchdowns per touch") comes before the ready-made ones.
  const spec = after ? null : parseExpression(t);
  if (spec && !isBuiltIn(spec, q, t)) return custom(q, spec, t, { ctx, first, teams, ours });

  // Biography questions need no filters.
  const fact = detectFact(tMain, { subject: q.subject, role: first ? posRole(first.player.pos) : null, twoPlayers: !!second });
  const bio = BIO.find(([, re]) => re.test(t));
  // A question like “where did Hutch go to school” is about the person, even though he’s a defender.
  const personal = !fact || fact.stat === 'defense' || (fact.topic === 'rank' && !fact.stat);
  if (bio && first && !second && personal && !/\b(yards|catches|carries|touchdowns|rating)\b/.test(t)) {
    return { ...q, intent: 'bio', bioField: bio[0], compare: null, filters: {} };
  }

  if (fact) {
    // The "after …" clause is a condition on the play before, not "big plays" or "sacks" as such.
    const f = parseFilters(tMain, { season: ctx.season, runContext: false });
    Object.assign(q.filters, f.filters);
    if (after?.filter) q.filters.after = after.filter;
    Object.assign(q, fact, { intent: 'fact', scope: f.scope, words: { role: roleWords(t), defense: false } });
    q.subject ||= ours || !teams.length ? null : teamSubject(teams[0].code);
    q.role = q.subject ? inferRole(q) : null;
    q.hasStatWords = true;
    return q;
  }

  const passingWords = /\b(pass(es|ing)?|throws?|targets?|receiv\w+|catch\w*)\b/.test(tMain);
  const split = after?.split ? { by: 'split', name: 'after', values: after.split.map((v) => ({ label: v.label, filters: { after: v.filter } })) }
    : parseBreakdown(tMain, { passing: passingWords, runContext }) || parseSplits(tMain, runContext);
  const f = parseFilters(tMain, { season: ctx.season, runContext });
  if (after?.filter) f.filters.after = after.filter;
  if (after?.actor && q.compare?.by === 'subject' && q.compare.subject.id === after.actor.player.id) q.compare = null;
  if (after) q.afterLabel = after.label || null;
  // "After a Goff completion, how does Gibbs run": the subject is the other player.
  if (after?.actor && first && after.actor === first && second) { q.subject = playerSubject(second.player); q.compare = null; }
  Object.assign(q.filters, f.filters);
  q.scope = f.scope;
  q.dir = f.dir;
  q.gap = f.gap;
  if (split) {
    q.compare = split;
    for (const v of split.values) for (const k of Object.keys(v.filters)) delete q.filters[k];
    if (split.name === 'breakdown' && !q.scope && !/\b(career|since|ever|all time|history|always)\b/.test(t)) { q.scope = { kind: 'season', season: ctx.season }; q.scopeDefault = true; }
    if (split.name === 'side' || split.name === 'breakdown') q.dir = null;
    if (split.name === 'gap' || split.name === 'breakdown') { q.dir = null; q.gap = null; }
  } else if (f.baseline) q.compare = { by: 'baseline', scope: f.baseline };

  const metric = METRICS.find(([, re]) => re.test(tMain));
  q.metric = metric?.[0] || null;
  q.shareWord = askedShare(t);
  q.words.role = roleWords(tMain);
  q.perGame = /\b(per|a|each) game\b/.test(t);
  q.words.defense = (teams.length > 0 && /\b(d|run d|pass d)\b/.test(t.replace(/\b(\d(st|nd|rd|th)|and) d\b/g, ' '))) || /\b(allow(ed|s|ing)?|defense|defence|defensive|defend(s|ed|ing)?|giv(e|es|ing|en) up|surrender\w*|against the (run|pass)|stop the (run|pass))\b/.test(t);

  // Leader questions.
  const positionLeader = /\b(leading|top|best|lead|number one|no 1|primary|main|go to) (\d+ )?(receiver|wideout|wr|rusher|runner|running back|rb|passer|quarterback|qb|target|scorer|tight end|te)s?\b/.test(t);
  const teamMost = /\b(most|highest|best|leads?|leading|top)\b/.test(t) && /\b(on the team|for the \w+|on (the )?(offense|defense)|on our team|among (the|our) \w+)\b/.test(t) && /\b(targets?|carries|touches|catches|receptions|touchdowns?|tds?|yards|explosive|big plays|first downs?)\b/.test(t);
  const leagueRate = !teams.length && !ours && /\b(rate|percentage|per (game|carry|catch|attempt|target|touch)|average|ratio)\b/.test(t);
  if (!leagueRate && (positionLeader || teamMost) || (!leagueRate && (/\b(who|whos|which (\w+ )?(player|receiver|back))\b/.test(t) && /\b(most|leads?|leading|leader|getting the ball|gets the ball|top|best)\b/.test(t) && !/\b(sacks?|tackles?|interceptions?|picks?)\b/.test(t)))) {
    q.intent = 'leader';
    if (!first) q.subject ||= teamSubject(ctx.followed);
    q.leaderStat = q.filters.explosive || /explosive|big plays|chunk/.test(t) ? 'explosive' : /target/.test(t) ? 'targets'
      : /carr(y|ies)/.test(t) ? 'carries' : /touchdown|tds?\b|scor/.test(t) ? 'tds' : /catch|caught|reception/.test(t) ? 'catches'
        : /yards|best (receiver|rusher|running back|back)\b/.test(t) ? 'yards' : /1st down/.test(t) ? 'firstDowns'
          : positionLeader ? 'yards' : 'touches';
    q.leaderWho = q.leaderStat === 'carries' || q.words.role === 'rusher' ? 'rusher'
      : ['targets', 'catches'].includes(q.leaderStat) || q.words.role === 'receiver' ? 'receiver' : null;
    if (q.leaderStat === 'explosive') delete q.filters.explosive;
    q.compare = null;
    if (/\b(receiver|wideout|wr|tight end|te)s?\b/.test(t)) q.leaderWho = 'receiver';
    if (/\bbest receiver\b/.test(t)) q.leaderWho = 'receiver';
    if (/\b(leading|top|best) (passer|quarterback|qb)\b/.test(t)) q.leaderWho = 'passer';
    if (/\bbest (rusher|running back|back)\b/.test(t)) q.leaderWho = 'rusher';
  }

  // "When was the last time Gibbs had 100 yards rushing?"
  const last = text.match(/\blast time\b.*?(\d+)\+? (yards|yard|touchdowns?|tds?|catches|receptions|carries|targets)/);
  if (last && first) {
    q.intent = 'lastTime';
    q.threshold = { stat: /yard/.test(last[2]) ? 'yards' : /t(ou|d)/.test(last[2]) ? 'tds' : /catch|recep/.test(last[2]) ? 'rec' : /carr/.test(last[2]) ? 'carries' : 'targets', min: Number(last[1]) };
    q.filters = {}; q.compare = null; q.scope = { kind: 'career' };
  }

  q.role = inferRole(q);
  q.hasStatWords = !!(q.metric || q.words.role || Object.keys(q.filters).length || q.dir || q.gap || q.compare || /\b(how|doing|stats?|numbers)\b/.test(t));
  return q;
}

function teamQuery(q, team, t, { ctx, teams, ours }) {
  const f = parseFilters(t.replace(/\b(1st|2nd|3rd|4th) (quarter|half|downs?)\b|\bred ?zone\b|\brecord (when|if).*$/g, ' '), { season: ctx.season, runContext: false });
  Object.assign(q.filters, f.filters);
  delete q.filters.playType;
  if (team.kind === 'h2h') q.filters.opponent = teams[1].code;
  if (team.versus) {
    if (teams.length < 2) team.versus = null;
    else {
      team.versus = q.filters.opponent || teams[1].code;
      delete q.filters.opponent;
    }
  }
  q.subject ||= ours || !teams.length ? null : teamSubject(teams[0].code);
  Object.assign(q, { intent: 'team', team, scope: f.scope, words: { role: null, defense: team.side === 'defense' }, hasStatWords: true, compare: null });
  return q;
}

// Things the ready-made answers already do better, with their play lists and baselines.
function isBuiltIn(spec, q, t) {
  if (spec.error || spec.perN) return false;
  if (/\bred ?zone (td|touchdown|scoring) (rate|percentage|efficiency)\b|\bepa (per|a) /.test(t)) return true;
  if (spec.then || spec.num.some((x) => x.k !== 1 || x.mul?.length) || spec.share || spec.pct || spec.pace || spec.by || spec.num.length > 1 || !spec.den || spec.den.length > 1) return false;
  const [n, d] = [spec.num[0].id, spec.den[0].id];
  if (n === 'yards' && ['car', 'att', 'plays'].includes(d)) return true;
  return d === 'games' && n === 'points' && q.subject?.kind !== 'player';
}

function custom(q, spec, t, { ctx, first, teams, ours }) {
  const f = parseFilters(spec.rest || '', { season: ctx.season, runContext: roleWords(t) === 'rusher' });
  Object.assign(q.filters, f.filters);
  // Breakdowns ("month by month", "first half of the season vs second") apply to made-up stats too.
  const split = parseBreakdown(t, { passing: false, runContext: false });
  if (split && split.title && ['month', 'half of the season', 'quarter', 'down', 'half'].includes(split.title)) {
    q.compare = split;
    for (const v of split.values) for (const k of Object.keys(v.filters)) delete q.filters[k];
  }
  const leaders = /\b(who|whos|which|what (player|team|back|receiver|qb)|leaders?|leads?|rank\w*|top \d+)\b/.test(t);
  Object.assign(q, { intent: 'custom', spec, scope: f.scope, saidScope: !!f.scope, dir: f.dir, gap: f.gap, mode: leaders ? 'leaders' : 'value',
    league: /\b(nfl|league|which team|what team)\b/.test(t) || !!conferenceNamed(t) || (leaders && !teams.length && !ours && !first), words: { role: roleWords(t), defense: false }, hasStatWords: true });
  // "Kelce's share of Chiefs yards" names his own team, not an opponent.
  if (spec.share && first && q.filters.opponent && !/\b(vs|versus|against|at)\b/.test(q.said)) delete q.filters.opponent;
  q.subject ||= ours || !teams.length ? null : teamSubject(teams[0].code);
  q.role = q.subject ? inferRole(q) : null;
  q.side = q.subject?.kind !== 'player' && /\b(allow\w*|give\w* up|given up|defense|defensive|opponents)\b/.test(t) ? 'defense' : 'offense';
  if (first && q.compare?.by === 'subject') { q.compare.subject.role = posRole(q.compare.subject.pos); for (const m of q.compare.more || []) m.role = posRole(m.pos); }
  return q;
}

export function inferRole(q) {
  if (!q.subject) return q.words.role;
  // "Sacks the Lions have given up" is about their offense; plain "Lions sacks" is about their defense.
  if (q.subject.kind === 'team' && q.metric === 'sacks') return /given|allowed/.test(q.said || '') ? 'offense' : 'defense';
  if (q.subject.kind === 'team') return q.words.defense ? 'defense' : 'offense';
  const byPos = posRole(q.subject.pos);
  if (byPos === 'defender') return 'defender';
  // "Goff sacks" and "Gibbs yards" keep the position's role unless the words say otherwise.
  return q.words.role || byPos;
}

// Turns leftover direction words into the filter that fits the role, then fills in default scope and metric.
export function finalize(q, ctx) {
  if (q.intent === 'custom') {
    if (q.dir) q.filters[q.role === 'passer' || q.role === 'receiver' ? 'passLocation' : 'runLocation'] = q.dir;
    if (q.gap) q.filters.runGap = q.gap;
    q.dir = null; q.gap = null;
    const career = (q.filters.opponent || q.filters.stadium || q.filters.holiday) && q.filters.week == null; // "week 3 vs the Bears" is this season's game
    q.scope ||= career ? { kind: 'career' } : ctx.hasLive && q.mode === 'value' ? { kind: 'game' } : { kind: 'season', season: ctx.season };
    return q;
  }
  if (q.intent === 'fact') {
    const career = (q.filters.opponent || q.filters.stadium || q.filters.holiday) && q.filters.week == null; // "week 3 vs the Bears" is this season's game
    q.scope ||= ctx.hasLive && q.topic === 'log' ? { kind: 'game' } : q.topic === 'result' || !career ? { kind: 'season', season: ctx.season } : { kind: 'career' };
    return q;
  }
  const passing = q.role === 'passer' || q.role === 'receiver';
  const place = (filters, dir, gap) => {
    if (dir) filters[passing ? 'passLocation' : 'runLocation'] = dir;
    if (gap && !passing) filters.runGap = gap;
    return filters;
  };
  place(q.filters, q.dir, q.gap);
  if (q.compare?.by === 'split') {
    q.compare.values = q.compare.values.map((v) => {
      const { dir, ...rest } = v.filters;
      return { label: v.label, filters: place(rest, dir, null) };
    });
  }
  if (q.role === 'offense' || q.role === 'defense') {
    // For a team, "run left" or "deep left" also says which kind of play.
    if (q.words.role === 'rusher' && !q.filters.playType) q.filters.playType = 'run';
    if (['passer', 'receiver'].includes(q.words.role) && !q.filters.playType) q.filters.playType = 'pass';
  }
  if (q.metric === 'rzTdRate') delete q.filters.redZone;
  if (!q.scope) {
    const conditional = q.compare?.by === 'split' && q.compare.name !== 'half' && q.compare.name !== 'score' && q.compare.name !== 'side'
      || ['roof', 'surface', 'tempMax', 'tempMin', 'windMin', 'primetime', 'month', 'opponent', 'division', 'afterBye', 'afterLoss', 'afterWin', 'result', 'marginWin', 'marginLoss', 'weekday'].some((k) => k in q.filters);
    // A week number names one game of this season, whatever else is said ("in week 3 against the Bears").
    q.scope = conditional && q.filters.week == null ? { kind: 'career' } : ctx.hasLive && q.intent === 'stat' ? { kind: 'game' } : { kind: 'season', season: ctx.season };
  }
  if (q.intent !== 'leader' && !q.compare && wantsShare(q)) q.metric = 'share';
  q.metric ||= q.compare?.by === 'split' ? { passer: 'rating', rusher: 'avg', receiver: 'ypa' }[q.role] || 'avg' : null;
  return q;
}
