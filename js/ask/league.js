// Decides whether a question is about the NFL or college, whichever team is being followed.
import { normalize } from './entities.js';
import { TEAM_WORDS, TEAM_NAMES } from './lexicon.js';
import { SCHOOLS } from '../data/schools.js';

const has = (text, word) => !!word && ` ${text} `.includes(` ${word} `);
const NFL_ALL = new Set(Object.values(TEAM_WORDS).flatMap((w) => w.split('|')));
const NFL_NICKS = Object.values(TEAM_NAMES).map((n) => n.toLowerCase());
const CONFERENCES = ['sec', 'big ten', 'big 10', 'acc', 'big 12', 'power 4', 'power four', 'college'];
const schoolWords = SCHOOLS.flatMap((s) => [normalize(s.city), ...s.words.split('|')]).filter(Boolean);

// 'cfb', 'nfl', or null when the words don't settle it.
export function namedLeague(question) {
  let text = normalize(question);
  // "Nittany Lions" and "Golden Bears" must not count as the NFL teams.
  const school = schoolWords.filter((w) => !NFL_ALL.has(w) && has(text, w));
  for (const w of school) text = text.split(w).join(' ');
  const nfl = /\b(nfl|afc|nfc)\b/.test(text) || NFL_NICKS.some((n) => has(text, n));
  const college = school.length > 0 || CONFERENCES.some((c) => has(text, c));
  if (college !== nfl) return college ? 'cfb' : 'nfl';
  return null;
}

export const conferenceNamed = (text) => (/\bsec\b/.test(text) ? 'SEC' : /\bbig (ten|10)\b/.test(text) ? 'Big Ten'
  : /\bacc\b/.test(text) ? 'ACC' : /\bbig 12\b/.test(text) ? 'Big 12' : null);
