// Head coach pay questions: one coach, a team's coach, a comparison, a division or the whole league.
// Answered from js/data/coaches.js, before the player parser, so "coach" never reads as a player.
import { COACHES, AS_OF } from '../data/coaches.js';
import { TEAM_WORDS, TEAM_NAMES } from './lexicon.js';
import { DIVISIONS } from './facts/games.js';

const clean = (s) => ` ${String(s).toLowerCase().replace(/[’']s\b/g, '').replace(/[’'.]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
const COACH_WORD = /\b(coach|coaches|coachs|hc|hcs)\b/;
const MONEY = /\b(salary|salaries|contracts?|paid|pay|pays|paycheck|earn|earns|earning|earnings|money)\b|\bhow much\b.*\b(make|makes|making)\b|\b(make|makes|making)\b.*\b(a year|per year|annually|most money|more money)\b|\bwhat (do|does)\b.*\bmake \b$/;
const WHO = /\bwho( is|s)?\b.*\b(head coach|hc)\b|\bwho coaches\b|\bwho is (the )?coach\b/;
const ASSISTANT = /\b(offensive|defensive|line|position|assistant|special teams|quarterbacks?|qb|receivers?|running backs?|strength) coach|\b(coordinators?|oc|dc)\b/;
const NICK = { mcdc: 'Dan Campbell', 'motor city dan': 'Dan Campbell' };

const money = (m) => `$${Number(m.toFixed(1))}M`;
const last = (c) => clean(c.name).trim().split(' ').at(-1);
const byPay = (list) => [...list].sort((a, b) => (b.apy ?? -1) - (a.apy ?? -1) || a.name.localeCompare(b.name));
const known = COACHES.filter((c) => c.apy != null);
// Ties share a place.
const place = (c) => 1 + known.filter((x) => x.apy > c.apy).length;
const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const tied = (c) => known.filter((x) => x.apy === c.apy).length > 1;
const notes = () => [`Reported estimates of average pay per year, as of ${AS_OF}. NFL teams don’t publish coaching contracts, and ${COACHES.length - known.length} of ${COACHES.length} head coaches have no trusted figure.`];
const reply = (headline, more = {}) => ({ headline, notes: notes(), plays: [], ...more });
const table = (list) => ({ head: ['Coach', 'Team', 'Per year'], rows: byPay(list).map((c) => [c.name, TEAM_NAMES[c.team], c.apy == null ? 'Not reported' : money(c.apy)]) });

// Full names first; a surname alone counts only when the question says "coach" ("Campbell" is also a Lions linebacker).
function namedCoaches(t) {
  let rest = t;
  const found = [];
  const take = (c, phrase) => {
    if (!found.includes(c)) found.push(c);
    rest = rest.replace(phrase, ' ');
  };
  for (const [nick, name] of Object.entries(NICK)) if (rest.includes(` ${nick} `)) take(COACHES.find((c) => c.name === name), ` ${nick} `);
  for (const c of COACHES) if (rest.includes(clean(c.name))) take(c, clean(c.name));
  // In a comparison with a coach named in full, a bare surname on the other side is a coach too.
  const compared = found.length > 0;
  for (const c of COACHES) {
    const bare = compared && new RegExp(`(^ | (vs|versus|than|and|compare) )${last(c)} `).test(rest);
    if (!found.includes(c) && (bare || (COACH_WORD.test(t) && rest.includes(` ${last(c)} `)))) found.push(c);
  }
  return found;
}

function namedTeams(t, followed) {
  const found = Object.entries(TEAM_WORDS).filter(([, words]) => words.split('|').some((w) => w !== 'boys' && t.includes(` ${w} `))).map(([code]) => code);
  if (!found.length && /\b(our|we|us)\b/.test(t) && TEAM_NAMES[followed]) found.push(followed);
  return found;
}

function one(c, t) {
  const team = TEAM_NAMES[c.team];
  if (WHO.test(t) && !MONEY.test(t)) return reply(`${c.name} is the ${team} head coach${c.apy == null ? '. His pay has no trusted public figure.' : `, at a reported ${money(c.apy)} a year.`}`);
  if (c.apy == null) return reply(`I don’t have a trusted salary figure for ${c.name}, the ${team} head coach.`, { context: c.deal, empty: false });
  return reply(`${c.name} (${team}) makes a reported ${money(c.apy)} a year, ${tied(c) ? 'tied for ' : ''}${nth(place(c))} among the ${known.length} head coaches with a known figure.`, { context: c.deal });
}

function several(list, label) {
  const paid = byPay(list).filter((c) => c.apy != null);
  const missing = list.length - paid.length;
  if (!paid.length) return reply(`I don’t have a trusted salary figure for ${list.map((c) => c.name).join(' or ')}.`, { table: table(list) });
  const top = paid.filter((c) => c.apy === paid[0].apy);
  let headline = `${top.map((c) => c.name).join(' and ')} ${top.length > 1 ? 'are tied as the highest paid' : 'is the highest paid'} ${label} at a reported ${money(paid[0].apy)} a year.`;
  if (missing) headline += ` ${missing === 1 ? 'One has' : `${missing} have`} no reported figure.`;
  return reply(headline, { table: table(list) });
}

function league(t) {
  const n = Math.min(Number(t.match(/\b(?:top|bottom) (\d+)\b/)?.[1]) || 10, known.length);
  if (/\b(average|avg|mean|median|typical)\b/.test(t)) {
    const sorted = byPay(known).map((c) => c.apy);
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const mid = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;
    return reply(`Among the ${known.length} head coaches with a reported figure, the average is ${money(avg)} a year and the median is ${money(mid)}.`, { context: 'The unreported deals are probably on the lower end, so the true league average is likely lower.' });
  }
  if (/\b(lowest|least|cheapest|worst|bottom|smallest)\b/.test(t)) {
    const low = byPay(known).slice(-n).reverse();
    return reply(`${low[0].name} (${TEAM_NAMES[low[0].team]}) has the lowest reported figure at ${money(low[0].apy)} a year. Coaches without a reported figure may make less.`,
      { table: { head: ['Coach', 'Team', 'Per year'], rows: low.map((c) => [c.name, TEAM_NAMES[c.team], money(c.apy)]) } });
  }
  const all = /\b(all|every|each|list)\b/.test(t);
  const top = byPay(known).filter((c) => c.apy === known.reduce((m, x) => Math.max(m, x.apy), 0));
  return reply(`${top.map((c) => c.name).join(', ')} ${top.length > 1 ? 'share the top' : 'has the top'} reported salary at ${money(top[0].apy)} a year.`,
    { table: table(all ? COACHES : byPay(known).slice(0, n)) });
}

// Returns an answer, or null when this isn't a head coach question. prev: the last coach question, for "and the Packers?".
export function coachAnswer(question, { followed, prev = null } = {}) {
  const t = clean(question);
  const followUp = prev && /^ (and|what about|how about) /.test(t);
  const coaches = namedCoaches(t);
  const teams = namedTeams(t, followed);
  const asksPay = MONEY.test(t);
  if (followUp) {
    // Only a bare "and the Packers?" / "what about Reid?" carries on; anything else is a new question.
    const extra = coaches.length ? coaches : COACHES.filter((c) => teams.includes(c.team) || t.includes(` ${last(c)} `));
    if (extra.length && t.trim().split(' ').length <= 6 && !/\b(record|yards?|points?|score|injur\w*|game|defense|offense)\b/.test(t)) return extra.length === 1 ? one(extra[0], prev) : several(extra, 'of those');
    return null;
  }
  const who = WHO.test(t);
  if (!(who || (asksPay && (COACH_WORD.test(t) || ASSISTANT.test(t) || coaches.length)))) return null;
  // Coaching decisions and records are other questions.
  if (/\b(fourth|4th|challenges?|timeouts?|go for it|record)\b/.test(t)) return null;
  if (ASSISTANT.test(t)) return reply('I only have NFL head coaches, not coordinators or assistants.', { empty: true });
  if (/\b(college|ncaa|michigan|indiana|hoosiers|wolverines|big ten|sec|acc|big 12)\b/.test(t) && !coaches.length) return reply('I only have pay for NFL head coaches, not college coaches.', { empty: true });

  if (coaches.length === 1 && !/\b(vs|versus|than|compared?)\b/.test(t)) return one(coaches[0], t);
  if (coaches.length) {
    const others = COACHES.filter((c) => teams.includes(c.team) && !coaches.includes(c));
    const list = [...coaches, ...others];
    return list.length === 1 ? one(list[0], t) : several(list, 'of those');
  }
  const division = Object.keys(DIVISIONS).find((d) => t.includes(` ${d.toLowerCase()} `))
    || (/\bdivision\b/.test(t) && Object.keys(DIVISIONS).find((d) => DIVISIONS[d].includes(teams[0] || followed)));
  if (division) return several(COACHES.filter((c) => DIVISIONS[division].includes(c.team)), `head coach in the ${division}`);
  const conf = t.match(/\b(afc|nfc)\b/)?.[1].toUpperCase();
  if (conf) return several(COACHES.filter((c) => Object.entries(DIVISIONS).some(([d, codes]) => d.startsWith(conf) && codes.includes(c.team))), `head coach in the ${conf}`);
  const picked = COACHES.filter((c) => teams.includes(c.team));
  if (picked.length === 1) return one(picked[0], t);
  if (picked.length) return several(picked, 'of those');
  // A college team is being followed and no NFL team or league was named: still answer about the NFL, which is all there is.
  return who ? null : league(t);
}
