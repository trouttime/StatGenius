import { repair } from './repair.js';
// Finds players and teams in a normalized question, with typo tolerance.
import { TEAM_WORDS, NICKNAMES, STOPWORDS } from './lexicon.js';
import { SCHOOLS } from '../data/schools.js';
import { STADIUMS } from './filters.js';
import { COMMON } from './common.js';

// Words that only look like a surname after a typo: ordinary English the typo search must leave alone.
const PLAIN_WORD = /(est|ory|ing|ed|ly|tion|ness|ment|ful|less|ous|ive|able|ity)$|^(well|does|done|good|bad|best|when|what|where|with|they|them|their|game|games|week|home|road|dome|cold|warm|wind|rain|snow|turf|grass|night|team|teams|runs|down|left|right|over|under|after|still|much|most|more|less|than|then|been|have|play|plays|ball|yard|yards|time|year|years|last|next|first|third|fourth|early|late|lead|tied|hot|both|town|came|went|hosted|visit|visits|faced|opener|game|meeting|rematch|card|wild|round|bowl|super)$/;

// "Who has the best catch rate", "top 5 running backs in yards per carry": league leaderboards of a rate, said as the plain ratio it is.
const ASKS_LEADER = /^(who|whos|which|top|best|highest|lowest|leaders?)\b/;
function leaderRewrite(t) {
  if (!ASKS_LEADER.test(t)) return t;
  return t
    .replace(/\b(best |highest |top )?catch (rate|percentage)\b/g, 'highest receptions per target')
    .replace(/\b(best |highest |top )?(completion (rate|percentage)|comp pct)\b/g, 'highest completions per attempt')
    .replace(/^(?:top|best) (?:\d+ )?(?:running backs|rbs|receivers|wrs|wide receivers|tight ends|quarterbacks|qbs|rushers|backs) (?:in|by|for|at) /, 'who leads the nfl in ');
}

// "Leader rushers in the 49ers game right now", "rushing leaders today", "who has the most receiving yards in the game": said every way, they are
// one question: the leading rusher / receiver / passer of a game. Said once, plainly, so "leading" is never read as "while leading".
const GAME_WORDS = /\b(game|today|tonight|so far|live|last week|last night|yesterday)\b/;
const PAST = /\b(last|yesterday|previous|week \d+|sunday|monday|thursday|friday|saturday|night)\b/;
const LEADERISH = /\b(leaders?|leading|leads?|led|top|best|most|highest|who|whos|which)\b/;
const POS = [['rusher', /\b(rush(ing|ers?)?|runners?|running backs?|rbs?)\b/], ['receiver', /\b(receiv(ing|ers?)|wideouts?|wrs?|tight ends?)\b/], ['passer', /\b(passers?|passing|quarterbacks?|qbs?)\b/]];
function gameLeaderRewrite(t) {
  // "When leading", "leading by 7" and "most recent game" are conditions and a time, not a leader; "his last game" is one player's.
  const plain = t.replace(/\b((when|while|if) (they |he |we )?(are |were |is |was )?(leading|ahead|winning)|leading by \d+|with (a|the) lead|most recent)\b/g, ' ');
  if (/\b(his|her)\b/.test(t) || !GAME_WORDS.test(t) || !LEADERISH.test(plain) || /\b(per|average|rate|percentage|touchdowns?|tds?|carries|targets|catches|receptions|first downs?|explosive|since|career|season|ever)\b/.test(t)) return t;
  if (/^(how many|how much|what)\b/.test(t)) return t;
  const hit = POS.find(([, re]) => re.test(t));
  if (!hit) return t;
  const stripped = t.replace(/\b(leaders?|leading|leads?|led|top|best|most|highest|who is|who has|who|whos|which|is|has|the|in|of|for)\b/g, ' ').replace(/\b(rush(ing|ers?)?|runners?|running backs?|rbs?|receiv(ing|ers?)|wideouts?|wrs?|tight ends?|passers?|passing|quarterbacks?|qbs?|yards?)\b/g, ' ');
  return `${stripped.replace(/\s+/g, ' ').trim()} who is the leading ${hit[0]}${PAST.test(t) ? '' : ' in the game today'}`.replace(/^\s+/, '');
}

// "Who is leading the NFL in rushing", "top 5 rushers in the league": the league leaderboard, said the way the leaderboard is asked for.
const LEAGUE_STAT = [[/^(rush(ers?|ing)|running backs?|rbs?)$/, 'rushing yards'], [/^(receiv(ers?|ing)|wrs?|wide receivers?|tight ends?)$/, 'receiving yards'], [/^(passers?|passing|quarterbacks?|qbs?)$/, 'passing yards'], [/^(sackers|pass rushers?)$/, 'sacks']];
function leagueRewrite(t) {
  let m = t.match(/^(?:who is|who s|whos|who) (?:currently )?(?:leading|leads?|the leader of|top in) (?:the )?(?:nfl|league)(?: in)? (?:the )?(.+?)(?: this season| so far| in 20\d\d)?$/);
  if (!m) m = t.match(/^top (?:\d+ )?(.+?) in the (?:nfl|league)$/);
  if (!m) return t;
  const stat = LEAGUE_STAT.find(([re]) => re.test(m[1]))?.[1] || m[1];
  return `who leads the nfl in ${stat}`;
}

const WORD_NAMES = [['downs', /^(1st|2nd|3rd|4th|first|second|third|fourth|early|late|on|all|both|those|these|the|of|\||money)$/]];

// Nicknames and first names fans actually use. Each becomes the full name before players are looked up.
const FAN_NAMES = [
  [/\bcmc\b/g, 'christian mccaffrey'], [/\b(arsb|sun god)\b/g, 'amon-ra st brown'], [/\bjamo\b/g, 'jameson williams'], [/\bmonty\b/g, 'david montgomery'],
  [/\bhutch\b/g, 'aidan hutchinson'], [/\bsauce\b(?! gardner)/g, 'sauce gardner'], [/\b(saquon)\b(?! barkley)/g, 'saquon barkley'], [/\btua\b(?! tagovailoa)/g, 'tua tagovailoa'],
  [/\bpuka\b(?! nacua)/g, 'puka nacua'], [/\bcj2k\b/g, 'chris johnson'], [/\bmegatron\b/g, 'calvin johnson'], [/\bjj\b(?! (watt|mccarthy))/g, 'justin jefferson'],
  [/\bjjettas\b/g, 'justin jefferson'], [/\bcee ?dee\b(?! lamb)/g, 'ceedee lamb'], [/\bja ?marr\b(?! chase)/g, 'ja marr chase'], [/\bpat ?mahomes\b/g, 'patrick mahomes'],
  [/\bjosh allen\b/g, 'josh allen'], [/\bjoe burrow\b|\bjoey b\b|\bjoe cool\b/g, 'joe burrow'], [/\blamar\b(?! jackson)/g, 'lamar jackson'], [/\bkelce\b/g, 'travis kelce'],
  [/\bderrick henry\b|\bking henry\b/g, 'derrick henry'], [/\bthe gronk\b|\bgronk\b/g, 'rob gronkowski'], [/\bsweetness\b/g, 'walter payton'], [/(?<!\b(in|on|during|under|of|for) )\bprime time\b(?! (games?|football|window|slot|kickoffs?|matchups?|tv))|\bneon deion\b/g, 'deion sanders'],
  [/\bt\.?j\.? watt\b/g, 'tj watt'], [/\bobj\b/g, 'odell beckham'], [/\bbijan\b(?! robinson)/g, 'bijan robinson'], [/\bjahmyr\b(?! gibbs)/g, 'jahmyr gibbs'], [/\bkittle\b/g, 'george kittle'],
];
// "When the Lions are losing", "while Detroit is up by 7": the score situation, not a game against that team.
function situationRewrite(t) {
  return t.replace(/\b(when|while|if) (the )?([a-z.'-]+( [a-z.'-]+)?) (are|is|were|was|re|s) (losing|trailing|behind|down)\b/g, 'when trailing')
    .replace(/\b(when|while|if) (the )?([a-z.'-]+( [a-z.'-]+)?) (are|is|were|was|re|s) (winning|leading|ahead|up)\b/g, 'when leading')
    .replace(/\bwhen trailing (by )?(\d+)/g, 'trailing by $2').replace(/\bwhen leading (by )?(\d+)/g, 'leading by $2');
}
// C.J. → cj, the way names are keyed.
function nicknames(t) { let out = t.replace(/\b([a-z])\. ?([a-z])\.(?=\s|$)/g, '$1$2'); for (const [re, to] of FAN_NAMES) out = out.replace(re, to); return out; }

// How fans say "the last game" or "the last few games": "this past Sunday", "the other night", "last couple games".
// A bare weekday only counts at the end ("was he good Sunday"), so "on Sunday afternoons" and "Sunday night" are left alone.
function timeSlang(t) {
  return t.replace(/\b(this past|last) (sunday|saturday)\b(?! (night|games?|afternoons?))/g, 'in the last game')
    .replace(/\b(the other (night|day)|a few days ago|earlier this week|the game yesterday)\b/g, 'in the last game')
    .replace(/\b(sunday|saturday)$/, 'in the last game')
    .replace(/\b(the )?last (couple|two) (of )?(games|weeks)\b/g, 'last 2 games')
    .replace(/\b(the )?(last|past) (few|several|handful of) (of )?(games|weeks)\b/g, 'last 3 games');
}

export const NAME_WORDS = new Set();
export function normalize(text) {
  return leaderRewrite(leagueRewrite(gameLeaderRewrite(timeSlang(normalizeRaw(situationRewrite(nicknames(repair(String(text).toLowerCase(), NAME_WORDS))))))));
}

function normalizeRaw(text) {
  return text.toLowerCase()
    .replace(/[’']s\b/g, '').replace(/[’']/g, '').replace(/%/g, ' percentage ')
    .replace(/\ball[- ]time\b/g, 'career').replace(/\bfirst\b/g, '1st').replace(/\bsecond\b/g, '2nd').replace(/\bthird\b/g, '3rd').replace(/\bfourth\b/g, '4th')
    .replace(/\b(epa|success rate) (per|a|on|for) (pass play|pass attempt|passing play|dropback)s?\b/g, 'pass $1 per play').replace(/\b(epa|success rate) (per|a|on|for) (run|rush|rushing) (play|attempt)s?\b/g, 'rush $1 per play')
    .replace(/\*|×/g, ' times ').replace(/(?<=[a-z]{3}) ?\/ ?(?=[a-z]{3})/g, ' per ')
    .replace(/\.(?!\d)/g, ' ').replace(/[^a-z0-9#+. ]/g, ' ').replace(/\s+/g, ' ').trim();
}

const nameKey = (s) => normalize(String(s || '').replace(/\./g, '').replace(/\s+(jr|sr|ii|iii|iv|v)$/i, ''));

// Edit distance with transpositions.
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// College school names come with the data; nicknames come from the school list.
function schoolWords(names) {
  const out = {};
  for (const [code, name] of Object.entries(names)) if (normalize(name)) out[code] = normalize(name);
  for (const s of SCHOOLS) {
    const words = [normalize(s.city), ...s.words.split('|')].filter(Boolean).join('|');
    out[s.abbr] = words;
  }
  return out;
}

export function makeEntities(players, collegeNames = null) {
  // College school names come with the data and take priority over NFL words.
  const teamWords = collegeNames ? schoolWords(collegeNames) : TEAM_WORDS;
  // Longest words first, so “michigan state” is never read as “michigan”.
  const teamList = Object.entries(teamWords).flatMap(([code, words]) => words.split('|').map((word) => ({ code, word })))
    .sort((x, y) => y.word.length - x.word.length);
  const maps = { full: new Map(), last: new Map(), first: new Map() };
  const push = (map, key, p) => { if (key) (map.get(key) || map.set(key, []).get(key)).push(p); };
  // Box-score team rows that slipped into college data as "players" ("TEAM", "Indiana") are not people.
  const person = (p) => !(String(p.id).startsWith('c-') && ((String(p.name).match(/[A-Za-z]{2,}/g) || []).length < 2 || /\bteam\b|^\W|recovered|marks\./i.test(p.name)));
  // Surnames of current, regular players are never "typos" ("Hunter" is not "punter"). Filled before any name is keyed.
  const newest = players.reduce((m, p) => Math.max(m, p.last || 0), 0);
  for (const p of players) if (person(p) && p.last >= newest - 1 && ((p.vol || 0) >= 100 || Object.keys(p.def || {}).length)) for (const w of String(p.lname || '').toLowerCase().replace(/[^a-z\s-]/g, '').split(/[\s-]+/)) if (w.length >= 4) NAME_WORDS.add(w);
  for (const p of players) {
    if (!person(p)) continue;
    push(maps.full, nameKey(p.name), p);
    push(maps.last, nameKey(p.lname), p);
    push(maps.first, nameKey(p.first), p);
  }

  // Defenders have no offensive volume; their tackles and sacks in the last two seasons play the same part.
  const defVol = (p, season) => { const d = p.def?.[season] || p.def?.[season - 1]; return d ? Math.min(((d[0] || 0) + (d[1] || 0)) * 6 + (d[2] || 0) * 40, 2000) / 4 : 0; };
  // ctx: { followed: 'DET', season, liveIds: Set }
  function rank(list, ctx) {
    // A stat word says which position is meant: "Wright rushing yards" is a running back, not the tight end.
        const score = (p) => (ctx.liveIds?.has(p.id) ? 1000 : 0) + (p.team === ctx.followed && p.last >= ctx.season ? 300 * Math.min(1, Math.max(p.vol || 0, defVol(p, ctx.season) * 4, 15) / 60) : 0)
      + (p.last >= ctx.season ? 300 : p.last >= ctx.season - 1 ? 150 : 0) + Math.min(p.vol || 0, 2000) / 4
      + (ctx.posHint && ctx.posHint.includes(p.pos) ? (ctx.weakHint ? 150 : 450) : 0) + (ctx.posHint?.includes('DE') ? defVol(p, ctx.season) : 0) + (ctx.rushHint ? Math.min(((p.def?.[ctx.season] || p.def?.[ctx.season - 1] || [])[2] || 0) * 20, 250) : 0);
    return list.map((p) => ({ p, s: score(p) })).sort((a, b) => b.s - a.s || b.p.last - a.p.last);
  }

  function find(text, ctx0) {
    // Defensive words first: "rush the passer" and "against the run" are about a defender, not a running back.
    const DEF = ['DE', 'DT', 'DL', 'LB', 'OLB', 'ILB', 'MLB', 'EDGE', 'NT', 'CB', 'S', 'SAF', 'FS', 'SS', 'DB'];
    // "after a sack" describes the play before, not what he does.
    const own = text.replace(/\b(after|following|off of|coming off) (an? |the )?(\S+ )?(sacks?|tackles? for (a )?loss)\b/g, ' ');
    const RUSHERS = ['DE', 'DT', 'DL', 'LB', 'OLB', 'ILB', 'MLB', 'EDGE', 'NT'];
    const rushHint = /\b(sacks?|pressures?|qb hits?|tfls?|tackles? for (a )?loss|rush(es|ing)? the (passer|qb|quarterback)|pass rush\w*)\b/.test(own);
    const posHint = rushHint || /\b(tackles?|against the (run|pass)|run defense|defend\w*)\b/.test(own) ? DEF
      : /\b(rush\w*|carr(y|ies)|ypc|running backs?|rbs?)\b/.test(text) ? ['RB', 'FB'] : /\b(pass(ing|er|es)?|complet\w*|throw\w*|qbs?|quarterbacks?|passer rating)\b/.test(text) ? ['QB']
      : /\b(receiv\w*|catch\w*|targets?|recept\w*)\b/.test(text) ? ['WR', 'TE', 'RB'] : /\b(interceptions?|picks?|pass breakups?)\b/.test(text) && !/\bthr(ew|own|ows)\b/.test(text) ? ['CB', 'S', 'FS', 'SS', 'DB', 'LB'] : null;
    // "Had an interception" is said of quarterbacks too, so it only leans toward a defensive back.
    const ctx = { ...ctx0, posHint, rushHint: rushHint ? RUSHERS : null, weakHint: posHint?.[0] === 'CB' && !posHint.includes('DE') };
    let rest = ` ${text} `;
    const found = { players: [], teams: [] };
    const take = (phrase) => { rest = rest.replace(` ${phrase} `, ' | '); };
    const add = (list, phrase, typo = false) => {
      const ranked = rank(list, ctx);
      const [top, second] = ranked;
      found.players.push({
        player: top.p, phrase, typo, at: text.indexOf(phrase),
        alternatives: ranked.slice(1, 4).map((r) => r.p),
        ambiguous: !!second && top.s - second.s < 25,
      });
      take(phrase);
    };

    // Stadium names are places, not people ("Ford Field" is not Jerome Ford).
    for (const [name] of STADIUMS) take(name);
    // …unless the word finishes a player's full name ("Jordan Battle").
    rest = rest.replace(/ (\S+) (field|stadium|arena|dome|battle)(?= )/g, (m, before, w) => (maps.full.has(`${before} ${w}`) ? m : ` ${before}`));

    // "#87 on the packers"
    const jersey = rest.match(/#(\d{1,2})\b/);
    if (jersey) {
      const teamHit = teamList.find((x) => new RegExp(`\\b${x.word}\\b`).test(rest));
      const team = teamHit ? teamHit.code : ctx.followed;
      const list = players.filter((p) => p.team === team && p.jersey === Number(jersey[1]) && p.last >= ctx.season);
      if (list.length) add(list, `#${jersey[1]}`);
      if (teamHit) for (const w of teamWords[team].split('|')) rest = rest.replace(` ${w} `, ' | ');
    }

    // A player worth guessing from part of a name: in this game, on the followed team, or a current regular.
    const relevant = (p) => !!ctx.liveIds?.has(p.id) || (p.last >= ctx.season - 1 && (p.team === ctx.followed || (p.vol || 0) >= 100 || defVol(p, ctx.season) >= 50));

    // A full name slightly off ("Jordan Loves"): the first name is exact and the surname is one edit away.
    // Without this the first name alone is read as someone else's surname (Johar Jordan).
    const nearFull = () => {
      const words = rest.trim().split(' ');
      for (let i = 0; i + 1 < words.length; i++) {
        const [first, last] = [words[i], words[i + 1]];
        if (first === '|' || last === '|' || STOPWORDS.has(first) || STOPWORDS.has(last) || last.length < 3 || !maps.first.has(first)) continue;
        const list = maps.first.get(first).filter((p) => {
          const key = nameKey(p.lname);
          return relevant(p) && key.length >= 3 && key[0] === last[0] && distance(last, key) <= 1;
        });
        if (list.length) add(list, `${first} ${last}`, true);
      }
    };

    // A lone word that is a minor player's surname but a well-known player's first name means the well-known one.
    const likelier = (word, list) => {
      if (list.some(relevant)) return list;
      const stars = (maps.first.get(word) || []).filter((p) => relevant(p) && p.last >= ctx.season && (p.vol || 0) >= 300);
      return stars.length ? stars : list;
    };

    const scan = (size, map) => {
      for (;;) {
        const words = rest.trim().split(' ');
        let hit = null;
        for (let i = 0; i + size <= words.length && !hit; i++) {
          const gram = words.slice(i, i + size);
          if (gram.includes('|') || (size === 1 && (STOPWORDS.has(gram[0]) || gram[0].length < 3))) continue;
          const phrase = gram.join(' ');
          if (map.has(phrase)) hit = phrase;
        }
        if (!hit) return;
        add(size === 1 && map === maps.last ? likelier(hit, map.get(hit)) : map.get(hit), hit);
      }
    };
    scan(3, maps.full);
    scan(2, maps.full);
    nearFull();
    // Nicknames after full names, so "Demetrius Knight" is never Montgomery's "Knight".
    for (const [nick, full] of Object.entries(NICKNAMES)) {
      // A nickname that is also an active player's surname is that player ("Knight" is Bam Knight now, not Montgomery).
      const owner = (maps.last.get(nick) || []).some((p) => p.last >= ctx.season && (p.vol || 0) >= 100 && nameKey(p.name) !== nameKey(full));
      if (rest.includes(` ${nick} `) && maps.full.has(nameKey(full)) && !owner) add(maps.full.get(nameKey(full)), nick);
    }
    scan(3, maps.last);
    scan(2, maps.last);

    // Two-word first names ("Amon-Ra") are distinctive enough to use alone.
    scan(2, maps.first);

    // Teams come after full names so "Washington" in a player's name is not taken as a team.
    for (const { code, word } of teamList) {
      if (found.teams.some((x) => x.code === code) || !rest.includes(` ${word} `)) continue;
      found.teams.push({ code, at: text.indexOf(word), word });
      take(word);
    }
    scan(1, maps.last);
    // Surnames that are also football words ("Downs"): a name unless a down word comes before ("on 3rd downs", "early downs").
    for (const [word, before] of WORD_NAMES) {
      const m = rest.match(new RegExp(`(\\S+)? ${word} `));
      if (!m || found.players.length > 1 || before.test(m[1] || '') || /\b(by|per|each|across) downs?\b/.test(text)) continue;
      const list = (maps.last.get(word) || []).filter((p) => p.last >= ctx.season - 1 && (p.vol || 0) >= 100);
      if (list.length) add(list, word);
    }

    // First names only when they clearly point at someone current.
    for (const w of rest.trim().split(' ')) {
      if (w === '|' || STOPWORDS.has(w) || w.length < 4 || !maps.first.has(w) || found.players.length) continue;
      const list = maps.first.get(w).filter((p) => p.team === ctx.followed && p.last >= ctx.season);
      if (list.length) add(list, w);
    }

    // Typos. Only when the question is about stats at all: "tell me a joke" is not about David Oke.
    const statTalk = /\b(how does|how do|how has|how have|how well|do when|does he|so good|so bad|struggl\w*|best|worst|crazy|interesting|niche|makes|why|clutch|splits?|trends?|surprise|compare[ds]?|comparison|vs|versus|since|better|worse|numbers?|production|performance|stat ?line|line|box ?score|how did|how is|how was|what did|doing|did he|week \d+|yards?|touchdowns?|tds?|sacks?|tackles?|pressures?|qb hits?|tfls?|hurries|pass rush\w*|defen\w*|catch\w*|carr\w+|pass\w*|rush\w*|receiv\w*|interceptions?|picks?|stats?|rating|record|season|career|games?|plays?|quarter|half|down|scor\w+|points?|fumbles?|targets?|completions?|attempts?|longest|average|per|how many|age|old|college|drafted|contract|salary|doing|playing|looking|performance|injur\w*|hurt|healthy|starter|starting|rank\w*|better|best|worst|vs|versus|against|touch\w*|snaps?|penalt\w+|bio|from|born|height|weight)\b/.test(text) || text.trim().split(' ').length <= 2;
    if (!found.players.length && statTalk) {
      for (const w of rest.trim().split(' ')) {
        if (w === '|' || STOPWORDS.has(w) || COMMON.has(w) || w.length < 4 || /\d/.test(w) || PLAIN_WORD.test(w)) continue;
        const max = w.length >= 7 ? 2 : 1;
        const close = [];
        for (const [last, list] of maps.last) {
          if (last[0] === w[0] && Math.abs(last.length - w.length) <= max && distance(w, last) <= max) close.push(...list.filter((p) => p.last >= ctx.season - 1));
        }
        if (close.length) { add(close, w, true); break; }
      }
    }
    // Off-topic questions shouldn't turn an ordinary word into a minor player ("capital of France").
    if (!statTalk) found.players = found.players.filter((x) => x.phrase.includes(' ') || x.phrase.startsWith('#') || x.player.team === ctx.followed || (x.player.last >= ctx.season && ((x.player.vol || 0) >= 300 || defVol(x.player, ctx.season) >= 150)));
    found.players = found.players.filter((x, i, all) => all.findIndex((y) => y.player.id === x.player.id) === i);
    found.players.sort((a, b) => a.at - b.at);
    found.teams.sort((a, b) => a.at - b.at);
    return found;
  }

  // Checks a name in a reworded question. With a team, only that team's current players pass,
  // so a reword can't quietly swap in some other team's star.
  const knows = (word, { team, season } = {}) => {
    const key = nameKey(normalize(word));
    if (!key) return false;
    if (teamList.some((t) => t.word === key) || NICKNAMES[key] !== undefined) return true;
    const hit = [maps.full, maps.last, maps.first].flatMap((m) => m.get(key) || []);
    return team ? hit.some((p) => p.team === team && p.last >= season - 1) : hit.length > 0;
  };

  return { find, knows, byId: new Map(players.map((p) => [p.id, p])) };
}
