import { teamAnswer } from './team/answer.js';
import { histAnswer } from './histstats.js';
import { smartAnswer } from './smart.js';
// The whole Ask pipeline: parse, apply follow-up context, pick the league, compute the answer.
import { SCHOOLS, removed } from '../data/schools.js';
import { makeEntities, normalize } from './entities.js';
import { parseQuestion, finalize, teamSubject } from './parser.js';
import { isFollowUp, isFollowUpText, merge } from './context.js';
import { playAnswer } from './playanswer.js';
import { factAnswer } from './facts/index.js';
import { customAnswer } from './custom/answer.js';
import { manageDefs, expandDefs } from './custom/defs.js';
import { bioAnswer, defenderAnswer, rosterBio } from './bio.js';
import { useTeamNames, schoolGrammar, teamName } from './describe.js';
import { gameAnswer } from './gamebook.js';
import { defenderSplit } from './defsplit.js';
import { addClarify, fitYear } from './clarify.js';
import { runTool } from './analyst/tools.js';
import { route as analystRoute } from './analyst/route.js';
import { smartRead, isWeak, isEvaluative, factsOf, DECLINE } from './plan.js';
import { analysisAnswer } from './analyze.js';
import { brainAnswer } from './brainanswer.js';
import { teamBoardAnswer } from './teamboard.js';
import { COLLEGE_TEAMS } from '../data/teams.js';
import { conferenceNamed, namedLeague } from './league.js';
import { isOutlookQuestion, oddsAnswer } from './odds.js';
import * as remoteLlm from './remote.js';
import { coachAnswer } from './coaches.js';
import { isOnside, onsideAnswer } from './onside.js';

const isCollege = (code) => COLLEGE_TEAMS.some((t) => t.abbr === code);

// The rules understood nothing useful, so a reword is worth trying. "Vague" is the case where
// the only answer left is the whole team's play count, which is rarely what a long question meant.
const vague = (q) => q.intent === 'stat' && q.subject?.kind === 'team' && !q.metric && !q.stat
  && !q.compare && !q.team && String(q.said || '').trim().split(/\s+/).length > 3;
// Questions about who wins a title or a whole season: no data can answer them, and the next-game odds would mislead.
const FUTURES = /\b(who (will|is going to|gonna|wins?)|will (they|the \w+|we|\w+) (win|make|get)|chances? (to|of)|odds (to|of|for))\b.*\b(super ?bowl|championship|title|division|conference|playoffs?|mvp|rookie of the year)\b/;
// Injury-impact questions go straight to the analyst tool, with or without the remote model.
const INJURY_IMPACT = /\binjur\w*\b.*\b(impact|rank\w*|hurt\w*|worst|affect\w*|situation|depleted|toll)\b|\b(most|worst|hardest) (hurt|hit|affected|banged up)\b|\bbanged up\b|\bhurt (most|worst) by injur\w*\b/;
const PRONOUN = /\b(he|him|his|she|her|they|them|their)\b/;
const stumped = (q) => (q.topic === 'none' && q.what === 'unknown') || q.confidence <= 0.2 || vague(q);

// env: { store, cfbStore, followed: () => 'DET', liveFor: async (teamCode, meta) => adapted game | null,
//        hometown: async (espnId), injuries?: async (), today: () => Date, defs?: { load(), save() } }
export function makeAsk(env) {
  const cache = new Map();
  let entities = null;
  let last = null;
  let memory = {};
  const defs = env.defs || { load: () => memory, save: (v) => { memory = v; } };
  const llm = env.llm || null;
  const remote = env.remote || remoteLlm;
  const recent = [];
  let coachAsked = null; // the last coach question, while it is the latest thing asked

  // Without the built stats files, live questions still work.
  async function context(college = false) {
    const store = college ? env.cfbStore : env.store;
    let meta;
    try { meta = await store.meta(); } catch {
      const year = env.today().getFullYear() - (env.today().getMonth() < 2 ? 1 : 0);
      meta = { noData: true, manifest: { latest: { season: year }, seasons: [] }, players: [], games: new Map(), ep: null };
    }
    const season = meta.manifest.latest.season;
    if (college) {
      removed.clear();
      for (const conf of meta.manifest.dropped || []) removed.add(conf);
    }
    return { store, meta, season, firstSeason: meta.manifest.seasons[0] ?? season };
  }

  async function liveGame(team, meta) {
    try { return { live: await env.liveFor(team, meta.noData ? null : meta), failed: false }; } catch { return { live: null, failed: true }; }
  }

  // Saved players, plus anyone on the current game's rosters that the saved table doesn't have yet.
  function useEntities(college, meta, live) {
    useTeamNames(college ? meta.manifest.teamNames : null);
    const extra = college || meta.noData ? live?.players || [] : [];
    const key = `${college}:${meta.noData ? 'none' : meta.manifest.built}:${extra.length ? live.gameId : ''}`;
    if (!cache.has(key)) {
      const known = new Set(meta.players.map((p) => p.id));
      cache.set(key, makeEntities([...meta.players, ...extra.filter((p) => !known.has(p.id))], college ? meta.manifest.teamNames : null));
    }
    entities = cache.get(key);
  }

  // Read the question against one league's players and teams.
  async function read(question, sport, followed) {
    const college = sport === 'cfb';
    const { meta, season } = await context(college);
    // The followed team's live game only helps if it is in the league being asked about.
    const same = isCollege(followed) === college;
    const { live } = same ? await liveGame(followed, meta) : { live: null };
    useEntities(college, meta, live);
    const ctx = { entities, followed: same ? followed : college ? 'IU' : 'DET', season, hasLive: live?.state === 'in', liveIds: new Set(live?.plays.flatMap((p) => [p.rusher?.id, p.passer?.id, p.receiver?.id].filter(Boolean)) || []) };
    return { q: parseQuestion(question, ctx), ctx, meta };
  }

  async function parse(asked) {
    // Swap any saved stat names for their formulas before reading the question.
    const { text: question, name } = expandDefs(asked, defs);
    const followed = env.followed();
    const named = namedLeague(question);
    let sport = named || (isFollowUpText(question) && last?.sport) || (isCollege(followed) ? 'cfb' : 'nfl');
    let out = await read(question, sport, followed);
    // A college player asked about while following an NFL team (or the reverse): try the other league's names.
    // A surname that matches a current NFL player stays in the NFL ("Williams" is Jameson before a college Williams).
    const pro = sport === 'nfl' && out.q.subject?.kind === 'player' ? (out.meta.players || []).find((p) => p.id === out.q.subject.id) : null;
    const activePro = !!pro && !/\b(college|ncaa|cfb|university|freshman|sophomore|junior|senior)\b/i.test(question) && (pro.last >= out.ctx.season - 1 || pro.hist);
    const low = question.toLowerCase().replace(/[.']/g, '');
    const fullIn = (sub) => sub?.kind === 'player' && low.includes(String(sub.name).toLowerCase().replace(/[.']/g, '').replace(/ (jr|sr|ii|iii|iv)$/, ''));
    // Only the surname matched here ("Mason" in "Mason Heintschel"): the other league may have the whole name.
    const second0 = out.q.compare?.subject || out.q.other || (out.q.compare?.values || []).map((v) => v.subject).find(Boolean);
    // An offensive stat asked of a defender ("Joe Jackson rushing yards") fits a college back of the same name better.
    const offWord = !/\b(rush(es|ing)? the (passer|qb|quarterback)|pass rush\w*|against the (run|pass)|sacks?|tackles?|pressures?|qb hits?|interceptions?|picks?|coverage|defend\w*|pass breakups?)\b/.test(low)
      && /\b(rush\w*|carr(y|ies)|pass(ing|er)?|throw\w*|complet\w*|receiv\w*|catch\w*|targets?)\b/.test(low);
    const suits = (sub) => !offWord || /^(QB|RB|FB|WR|TE)$/.test(sub?.pos || '');
    const misfit = out.q.subject?.kind === 'player' && !suits(out.q.subject);
    const partial = out.q.subject?.kind === 'player' && ((!fullIn(out.q.subject) && !(second0 && fullIn(second0))) || misfit);
    const unsure = !out.q.subject || partial || (out.q.subject.kind === 'player' && out.q.confidence < 0.8 && !activePro);
    if (!named && unsure && out.q.topic !== 'none' && !['seasonRec', 'allTime'].includes(out.q.smart?.kind) && !/\b(us|our|we)\b/.test(question.toLowerCase())) {
      const other = sport === 'cfb' ? 'nfl' : 'cfb';
      try {
        const alt = await read(question, other, followed);
        const surIn = (sub) => sub?.kind === 'player' && new RegExp(`\\b${String(sub.name).toLowerCase().replace(/[.']/g, '').replace(/ (jr|sr|ii|iii|iv)$/, '').split(' ').at(-1)}\\b`).test(low);
        const better = partial ? (misfit && alt.q.subject?.kind === 'player' && suits(alt.q.subject) && (fullIn(alt.q.subject) || surIn(alt.q.subject))) || fullIn(alt.q.subject) || (surIn(alt.q.subject) && !surIn(out.q.subject)) : alt.q.subject?.kind === 'player' && (alt.q.confidence >= 0.8 || alt.q.alternatives.length) && (out.q.subject || question.toLowerCase().includes(alt.q.subject.name.split(' ').at(-1).toLowerCase()));
        if (better) { out = alt; sport = other; }
        else await read(question, sport, followed);
      } catch { /* the other league's files aren't there */ }
    }
    let { q } = out;
    const { ctx } = out;
    q.sport = sport;
    if (name && q.spec) q.spec.name = name;
    if (isFollowUp(q, last) && last.sport === sport) q = merge(q, last);
    if (!q.subject && q.intent !== 'bio') {
      q.subject = teamSubject(ctx.followed);
      q.guessedSubject = true;
      q.role = q.words.defense ? 'defense' : 'offense';
      // Nothing recognisable at all: answer with something useful and say so.
      if (!q.hasStatWords) {
        const lost = { intent: 'fact', topic: 'none', what: 'unknown', message: 'I didn’t understand that one. I answer questions about football stats, so try something like “did Aidan Hutchinson have a sack last week”, “Lions record when scoring first”, “Gibbs yards in the 4th quarter”, or “how are the Lions doing”.', scope: { kind: 'season', season: ctx.season }, filters: {}, hasStatWords: true };
        if (!/\b(lions?|detroit|team|offense|defense|us|we|our)\b/.test(String(question).toLowerCase()) && String(question).trim().split(/\s+/).length > 1) return finalize({ ...q, ...lost, confidence: 1 }, ctx);
        q.confidence = 0.2;
      }
      else if (q.intent !== 'fact') q.confidence = Math.min(q.confidence, 0.6);
    }
    return fitYear(finalize(q, ctx), out.meta?.players || []);
  }

  // College names need different grammar from NFL nicknames.
  async function run(q) {
    let out = await compute(q);
    // The game logs can trail the play-by-play by a week. A skill player with "no recorded stats" gets checked against the plays.
    if (out?.noStats && q.subject?.kind === 'player' && ['passer', 'rusher', 'receiver'].includes(q.role)) {
      const viaPlays = await compute({ ...q, intent: 'stat', topic: undefined, stat: undefined }).catch(() => null);
      if (viaPlays && !viaPlays.empty) out = viaPlays;
    }
    for (const k of ['headline', 'context']) if (out[k]) out[k] = schoolGrammar(out[k]);
    return out;
  }

  async function compute(q0) {
    let q = q0;
    const followed = env.followed();
    const subjectTeam = q.subject?.kind === 'team' ? q.subject.id : q.subject?.team;
    const college = q.sport ? q.sport === 'cfb' : isCollege(subjectTeam || followed);
    const { store, meta, season, firstSeason } = await context(college);
    const { live, failed } = await liveGame(subjectTeam || followed, meta);
    useEntities(college, meta, live);
    // A breakdown asked with no time words, while that team is playing, means this game.
    if (q.scopeDefault && live?.state === 'in' && live.teams.includes(subjectTeam)) q = { ...q, scope: { kind: 'game' } };
    const player = q.subject?.kind === 'player' ? entities.byId.get(q.subject.id) : null;
    // Honest limits: a season that hasn't been played, or measurements that aren't in the data.
    const said0 = String(q.said || '').toLowerCase();
    const future = said0.match(/\b(20[2-9]\d)\b/);
    if (future && Number(future[1]) > season && !/\b(since|from|through|until|contract|signed|draft\w*|free agen\w*|class)\b/.test(said0)) return { headline: `The ${future[1]} season hasn’t been played yet, so there are no stats for it. My latest is ${season}.`, notes: [], plays: [], empty: true };
    if (q.subject && /\b(in|during) (the )?(snow|rain|sleet|downpour|mud)\w*\b|\b(snow|rain)y? games?\b/.test(said0)) return { headline: 'I don’t have snow or rain in my data. I do have temperature and wind, so try “in the cold” (40° or colder) or “in the wind”.', notes: [], plays: [], empty: true };
    if (q.subject && /\b(40[ -]?(yard|yd)?[ -]?(dash|time)|forty|combine|bench press|vertical( jump)?|broad jump|wingspan|arm length|hand size|three[ -]cone|shuttle time)\b/.test(said0)) return { headline: 'I don’t have combine measurements, only game stats and bio details (height, weight, college, draft).', notes: [], plays: [], empty: true };

    if (q.intent === 'bio') {
      if (!player) return { headline: 'Which player do you mean?', notes: ['Try a full name, or “#87 on the Packers”.'], plays: [], empty: true };
      if (college || meta.noData) return rosterBio(player);
      const hometown = player.espn ? await env.hometown(player.espn) : null;
      return bioAnswer(player, q.bioField, { today: env.today(), hometown, season });
    }

    const conf = college && (conferenceNamed(q.said) || SCHOOLS.find((s) => s.abbr === (player?.team || subjectTeam))?.conf);
    if (q.intent !== 'bio' && removed.has(conf) && !(q.scope.kind === 'game' && live?.state === 'in')) {
      return { headline: `${conf} history was removed to save space. Live games still work.`, notes: [], plays: [], empty: true };
    }

    // Retired players, seasons before 2010 and careers that began before 2010 come from the older season lines.
    if (player && !college && !meta.noData && (q.intent === 'stat' || (q.intent === 'fact' && q.topic === 'log'))) {
      const old = await histAnswer(q, { store, meta, player, firstSeason });
      if (old) return old;
    }
    if (player?.leaderOnly) return { headline: `I only have ${player.name}’s career totals on the all-time lists, nothing game by game.`, notes: ['Season lines start in 1999.'], plays: [], empty: true };

    if (q.intent === 'smart') {
      const team = q.subject?.kind === 'team' ? q.subject.id : player?.team || followed;
      return smartAnswer(q, { store, meta, season, team, college, player, live });
    }

    if (q.intent === 'team') {
      const answer = await teamAnswer(q, { store, meta, season, college });
      if (live?.state === 'in' && q.subject && live.teams.includes(q.subject.id)) answer.notes = [...answer.notes, 'This doesn’t include the game in progress; those totals update overnight.'];
      return answer;
    }

    if (q.intent === 'custom') {
      return customAnswer(q, { store, meta, season, firstSeason, live, college });
    }

    const onNow = live?.state === 'in' && (!player || live.teams.includes(player.team));
    if (q.intent === 'teamboard') {
      if (meta.noData) return { headline: 'I need the season data for that, and it isn’t loaded.', notes: [], plays: [], empty: true };
      return teamBoardAnswer(q, { store, season, followed });
    }
    if (q.intent === 'brain') {
      if (meta.noData) return { headline: 'I need the play-by-play data for that, and it isn’t loaded.', notes: [], plays: [], empty: true };
      const subject = q.subject.kind === 'player' ? { ...q.subject, team: player?.team || q.subject.team, pos: player?.pos || q.subject.pos } : q.subject;
      const fill = (x) => { if (!x || x.kind !== 'player') return x; const rec = meta.players.find((p) => p.id === x.id); return { ...x, team: rec?.team || x.team, pos: rec?.pos || x.pos }; };
      return brainAnswer({ ...q, subject: fill(subject), other: fill(q.other), withPlayer: fill(q.withPlayer) }, { store, meta, season, live });
    }
    if (q.intent === 'analysis') {
      if (meta.noData && !live) return { headline: 'I need the season data for that, and it isn’t loaded.', notes: [], plays: [], empty: true };
      const subject = q.subject.kind === 'player' ? { ...q.subject, team: player?.team || q.subject.team, pos: player?.pos || q.subject.pos } : q.subject;
      return analysisAnswer({ ...q, subject }, { store, meta, season, live, playsForTeam: (t, s = season) => store.shard(`teams/${t}_${s}`).catch(() => []) });
    }
    if (q.intent === 'game') {
      const team = subjectTeam || player?.team || followed;
      let plays = []; let info = null;
      if (live && live.teams.includes(team)) {
        plays = live.plays;
        info = { live: live.state === 'in', teams: live.scores.map((x) => x.code), scores: live.scores, period: live.period, clock: live.clock, defense: live.defense, ids: live.ids };
      } else if (!meta.noData) {
        const own = await store.shard(`teams/${team}_${season}`).catch(() => []);
        const latest = [...own].sort((a, b) => a.week - b.week).at(-1);
        if (latest) {
          const other = latest.offense === team ? latest.defense : latest.offense;
          const theirs = await store.shard(`teams/${other}_${season}`).catch(() => []);
          const seen = new Set();
          plays = [...own, ...theirs].filter((p) => p.gameId === latest.gameId && !seen.has(`${p.offense}|${p.quarter}|${p.clockSec}|${p.desc}`) && seen.add(`${p.offense}|${p.quarter}|${p.clockSec}|${p.desc}`));
          info = { live: false, teams: [latest.away, latest.home] };
        }
      }
      if (!info) return { headline: failed ? 'I couldn’t reach the live feed.' : 'I couldn’t find a current or recent game for that team.', notes: [], plays: [], empty: true };
      return gameAnswer(q, plays, info);
    }
    if (q.intent === 'fact' && q.topic === 'score') {
      if (!live) return { headline: failed ? 'I couldn’t reach the live feed.' : 'There’s no game in progress or finished in the last few days for that team.', notes: [], plays: [], empty: true };
      const [a, b] = live.scores;
      const win = a.score === b.score ? 'tied' : null;
      const status = live.state === 'in' ? `${['', '1st', '2nd', '3rd', '4th', 'OT'][live.period] || `Q${live.period}`} quarter, ${live.clock} left` : 'final';
      return { headline: `${teamName(a.code)} ${a.score}, ${teamName(b.code)} ${b.score}${win ? ' (tied)' : ''}: ${status}.`, line: live.label, notes: [], plays: [] };
    }
    // A defender in a situation (3rd down, when winning, after a big play): counted from each play's defenders.
    if (q.intent === 'fact' && q.topic === 'log' && player && !meta.noData && (q.role === 'defender' || /^(sacks|tackles|qbh|hits|ints?|interceptions|tfl|pd|ff|defense)/.test(q.stat || ''))) {
      const split = await defenderSplit(q, { store, meta, season, player }).catch(() => null);
      if (split) return split;
    }
    if (q.intent === 'fact') {
      // A defender's numbers for the current game come from the live play-by-play.
      if (q.topic === 'log' && player && q.scope.kind === 'game' && live && live.teams.includes(player.team)
        && ['tackles', 'sacks', 'dint', 'defense'].includes(q.stat)) {
        const row = live.defense.get(player.id) || { tackles: 0, sacks: 0, ints: 0 };
        return defenderAnswer(player, season, row, live.state === 'in' ? 'so far' : 'in the last game');
      }
      const info = { meta, season, player, team: q.subject.kind === 'team' ? q.subject.id : player?.team || followed, college };
      const other = q.topic === 'log' && !q.leader && q.compare?.by === 'subject' ? entities.byId.get(q.compare.subject.id) : null;
      if (other) {
        // "Who has more sacks, Hutchinson or Garrett": both answers, side by side.
        const [a, b] = await Promise.all([factAnswer(q, { ...env, store }, info),
          factAnswer({ ...q, subject: q.compare.subject }, { ...env, store }, { ...info, player: other, team: other.team })]);
        return { headline: `${a.headline} ${b.headline}`, notes: a.notes, plays: [], table: a.table, line: `${a.line || ''}`.trim() };
      }
      const answer = await factAnswer(q, { ...env, store }, info);
      if (onNow && ['log', 'rank', 'points', 'record'].includes(q.topic)) answer.notes = [...answer.notes, 'This doesn’t include the game in progress; those totals update overnight.'];
      return answer;
    }

    if (meta.noData && !live) {
      return { headline: failed ? 'I couldn’t reach the live feed.' : 'There’s no current or recent game to answer from.', notes: ['The stats files aren’t built yet.'], plays: [], empty: true };
    }
    const scoped = meta.noData ? { ...q, scope: { kind: 'game' }, compare: q.compare?.by === 'baseline' ? null : q.compare } : q;
    return playAnswer(scoped, { store, meta, season, firstSeason, live, failed, player, college });
  }

  return {
    parse,
    run,
    // Ask a new question; it is remembered for follow-ups.
    async ask(question) {
      const managed = manageDefs(question, defs);
      if (managed) return { query: { intent: 'define', confidence: 1, filters: {}, scope: { kind: 'season' }, alternatives: [] }, answer: managed };
      const coach = coachAnswer(question, { followed: env.followed(), prev: coachAsked });
      if (coach) {
        if (!/^\W*(and|what about|how about)\b/i.test(question)) coachAsked = ` ${question.toLowerCase()} `;
        return { query: { intent: 'define', confidence: 1, filters: {}, scope: { kind: 'season' }, alternatives: [] }, answer: coach };
      }
      coachAsked = null;
      // Onside kicks are NFL only and kept in their own file; the player parser has no stat for them.
      if (isOnside(question)) {
        const data = await env.store.file('meta/onside').catch(() => null);
        return { query: { intent: 'define', confidence: 1, filters: {}, scope: { kind: 'season' }, alternatives: [] }, answer: onsideAnswer(question, data, { followed: env.followed() }) };
      }
      if (FUTURES.test(question.toLowerCase())) return { query: { intent: 'define', confidence: 1, filters: {}, scope: { kind: 'season' }, alternatives: [] }, answer: { headline: 'I don’t predict titles or seasons, only the next game.', notes: ['Try “what are the Lions’ chances this week” for the betting market’s and ESPN’s numbers.'], plays: [], empty: true } };
      // Win-chance questions: the betting market and ESPN's FPI for the next game, when ESPN can be reached.
      if (isOutlookQuestion(question.toLowerCase())) {
        const answer = await oddsAnswer(question, env.followed()).catch(() => null);
        if (answer) return { query: { intent: 'define', confidence: 1, filters: {}, scope: { kind: 'season' }, alternatives: [] }, answer };
      }
      let query = await parse(question);
      const original = query;
      if (INJURY_IMPACT.test(question.toLowerCase()) && !isCollege(env.followed())) {
        const lc = question.toLowerCase();
        const team = /\b(our|we|us|lions)\b/.test(lc) ? env.followed() : query.subject?.kind === 'team' && !query.guessedSubject ? query.subject.id : null;
        const { meta, season } = await context(false);
        const answer = await runTool('injury_impact', { team, side: /\b(offens\w*)\b/.test(lc) ? 'offense' : /\b(defens\w*)\b/.test(lc) ? 'defense' : null }, { env, meta, season });
        if (!answer.empty && remote.ready()) answer.narrate = () => remote.narrate(question, factsOf(answer));
        return { query, answer, readAs: null };
      }
      if (!isCollege(env.followed())) {
        const pOk = query.subject?.kind === 'player' && !(/\b(we|our|us|the (lions|team))\b/i.test(question) && !query.subject.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && question.toLowerCase().includes(w.replace(/[^a-z]/g, ''))));
        const plan = analystRoute(question, { followed: env.followed(), subjectTeam: query.subject?.kind === 'team' && !query.guessedSubject ? query.subject.id : null, hasPlayer: pOk, playerName: pOk ? query.subject.name : null, playerPos: pOk ? query.subject.pos : null, moreNames: (query.compare?.more || []).map((x) => x.name), otherName: (query.compare?.subject || query.other)?.kind === 'player' ? (query.compare?.subject || query.other).name : null });
        if (plan) {
          const { meta, season } = await context(false);
          const answer = await runTool(plan[0].name, plan[0].args, { env, meta, season }).catch(() => null);
          if (answer && !answer.empty) {
            if (remote.ready()) answer.narrate = () => remote.narrate(question, factsOf(answer));
            recent.push(question); if (recent.length > 4) recent.shift();
            return { query, answer, readAs: null };
          }
        }
      }
      let readAs = null;
      const knows = (w) => !!entities?.knows(w, { team: env.followed(), season: query.scope?.season || new Date().getFullYear() });
      // When the rules came up empty or unsure: the remote model (smart, needs a connection) gets the first try,
      // then the optional on-device model. Either one only rewords; the parser and the data still do the work.
      let extra = { also: [], clarify: null };
      if (remote.ready() && isWeak(question, query, { stumped, specificity: remote.specificity, names: entities?.find(normalize(question), { entities, followed: env.followed() })?.players?.filter((p) => !p.typo).length || 0 })) {
        const got = await smartRead(question, query, { parse, run, entities, env, remote, knows, recent, stumped });
        if (got.decline) { recent.push(question); return { query, answer: { ...DECLINE }, readAs: null }; }
        if (got.tools?.length) {
          const { meta, season } = await context(false);
          const done = [];
          for (const tl of got.tools) done.push(await runTool(tl.name, tl.args, { env, meta, season }).catch(() => null));
          const [first, ...rest] = done.filter((x) => x && !x.empty);
          if (first) {
            if (rest.length) first.also = rest.map((x) => ({ said: '', headline: x.headline, line: x.line || '' }));
            if (remote.ready()) first.narrate = () => remote.narrate(question, factsOf(first));
            recent.push(question); if (recent.length > 4) recent.shift();
            return { query, answer: first, readAs: null };
          }
        }
        query = got.query; readAs = got.readAs; extra = got;
      }
      if (!readAs && stumped(query) && llm && !llm.ready()) await llm.wake?.();
      if (!readAs && stumped(query) && llm?.ready()) {
        const said = await llm.rewrite(question, knows);
        if (said) {
          const retry = await parse(said);
          if (!stumped(retry)) { query = retry; readAs = said; }
        }
      }
      // A pronoun with nothing earlier to point at ("how many yards did he have"): ask, don't guess.
      if (!readAs && !last && !recent.length && PRONOUN.test(question.toLowerCase()) && !entities?.find(normalize(question), { entities, followed: env.followed() })?.players?.length) {
        return { query, answer: { headline: 'Who do you mean? Name a player or team and I’ll look it up.', notes: ['After that, you can follow up with “he”, “and in the 2nd half”, “same for Montgomery”.'], plays: [], empty: true }, readAs: null };
      }
      recent.push(question); if (recent.length > 4) recent.shift();
      let answer = await run(query);
      // The model's reading must never make things worse: if it found nothing but the rules' own reading did, keep the rules'.
      if (readAs && answer.empty && !stumped(original)) {
        const first = await run(original).catch(() => null);
        if (first && !first.empty) { query = original; readAs = null; extra = { also: [], clarify: null }; answer = first; }
      }
      answer = await addClarify(query, answer, run);
      if (extra.clarify && !answer.clarify) answer.clarify = extra.clarify;
      if (extra.also.length) answer.also = extra.also;
      if (remote.ready() && !answer.empty && (answer.also || isEvaluative(question))) answer.narrate = () => remote.narrate(question, factsOf(answer));
      if (readAs) answer.notes = [`Read as “${readAs}”. Tap to edit if that’s not what you meant.`, ...(answer.notes || [])];
      if (query.topic !== 'none') last = query;
      return { query, answer, readAs };
    },
    async rerun(query, { quiet = false } = {}) {
      if (!quiet) last = query; // quiet reruns (tracked stats) must not change what "and last week?" refers to
      return { query, answer: quiet ? await run(query) : await addClarify(query, await run(query), run) };
    },
    // Run one analysis tool directly (used by tracked stats on the Live tab).
    async analyze(name, args) { const { meta, season } = await context(false); return runTool(name, args, { env, meta, season }); },
    reset() { last = null; coachAsked = null; recent.length = 0; },
    context,
  };
}
