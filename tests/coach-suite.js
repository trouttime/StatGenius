// Head coach pay questions: what is answered, and what is left for the rest of Ask.
import { coachAnswer } from '../js/ask/coaches.js';
import { COACHES } from '../js/data/coaches.js';

// [question, text the headline must contain, or null when it must be left alone]
const CASES = [
  ['how much does Dan Campbell make', 'Dan Campbell (Lions) makes a reported $11M'],
  ['Lions head coach salary', 'Dan Campbell'], ['what is our coach’s contract', 'Dan Campbell'],
  ['how much does MCDC get paid', 'Dan Campbell'], ['how much does coach Campbell make', 'Dan Campbell'],
  ['how much does the Packers coach make', 'Matt LaFleur'], ['Kevin O’Connell salary', '$13M'],
  ['highest paid head coach', 'share the top reported salary at $20M'], ['top 5 coach salaries', '$20M'],
  ['which NFL coach makes the most money', '$20M'], ['lowest paid coach', 'Dan Quinn'],
  ['average head coach salary', 'average is'], ['Campbell vs Ben Johnson salary', 'Ben Johnson is the highest paid of those'],
  ['highest paid coach in the NFC North', 'Matt LaFleur'], ['coach salaries in our division', 'NFC North'],
  ['Harbaugh coach salary', 'John Harbaugh'], ['how much does Todd Bowles make', 'don’t have a trusted salary figure'],
  ['who is the Lions head coach', 'Dan Campbell is the Lions head coach'],
  ['how much does the Lions offensive coordinator make', 'only have NFL head coaches'],
  ['Indiana head coach salary', 'not college coaches'],
  ['how much does Jack Campbell make', null], ['how much does Goff make', null], ['highest paid player on the lions', null],
  ['should the coach go for it on 4th down', null], ['Lions record under coach Campbell', null],
  ['how many yards does Gibbs have', null], ['Ben Johnson receiving yards', null],
];

export async function run() {
  const failures = [];
  const check = (q, want, got) => {
    if (want === null ? got !== null : !got?.headline.includes(want)) failures.push(`${q} → ${got?.headline ?? 'no answer'}`);
  };
  for (const [q, want] of CASES) check(q, want, coachAnswer(q, { followed: 'DET' }));
  const prev = ' lions head coach salary ';
  check('and the Packers?', 'Matt LaFleur', coachAnswer('and the Packers?', { followed: 'DET', prev }));
  check('what about Andy Reid', '$20M', coachAnswer('what about Andy Reid', { followed: 'DET', prev }));
  check('and the Lions record', null, coachAnswer('and the Lions record', { followed: 'DET', prev }));
  const teams = new Set(COACHES.map((c) => c.team));
  if (COACHES.length !== 32 || teams.size !== 32) failures.push('expected one head coach for each of the 32 teams');
  return { count: CASES.length + 4, failures };
}
