// The on-device model can't run here (no WebGPU), so these check the part that matters:
// what we accept from it. A bad rewrite must be thrown away, not answered.
import { checkRewrite } from '../js/ask/llm.js';

const KNOWN = new Set(['hutchinson', 'aidan hutchinson', 'gibbs', 'jahmyr gibbs', 'goff', 'lions', 'packers', 'bears']);
const knows = (w) => KNOWN.has(String(w).toLowerCase());

const CASES = [
  // [question, what the model said, what we should use]
  ['hows our guy up front', 'Aidan Hutchinson sacks in the cold', 'Aidan Hutchinson sacks in the cold'],
  ['hows our guy up front', '  "Aidan Hutchinson sacks in the cold."  ', 'Aidan Hutchinson sacks in the cold'],
  ['whats the weather', 'NONE', null],
  ['whats the weather', 'none', null],
  ['anything', '', null],
  ['anything', null, null],
  // Invented people and teams are refused.
  ['who looked good', 'Patrick Mahomes yards this season', null],
  ['who looked good', 'Barry Sanders rushing yards', null],
  ['hows the team', 'Seahawks record this season', null],
  // Names the user themselves typed are fine even if we don't know them.
  ['how did Kalif Raymond do', 'Kalif Raymond catches this season', 'Kalif Raymond catches this season'],
  // Known names are fine.
  ['the rb sunday', 'Jahmyr Gibbs rushing yards in the last game', 'Jahmyr Gibbs rushing yards in the last game'],
  ['our qb', 'Goff passer rating this season', 'Goff passer rating this season'],
  // Rubbish shapes are refused.
  ['x', 'Here is what I think: {"player": "Gibbs"}', null],
  ['x', 'Line one\nLine two', null],
  ['x', 'Gibbs yards '.repeat(20), null],
  ['x', 'Lions record <script>alert(1)</script>', null],
  // An echo of the question tells us nothing new.
  ['gibbs yards', 'gibbs yards', null],
  ['Gibbs yards', 'Gibbs Yards', null],
  // A first word may be capitalised without being a name.
  ['did we win', 'Lions record this season', 'Lions record this season'],
  ['how many', 'How many touchdowns do the Lions have this season', 'How many touchdowns do the Lions have this season'],
];

export async function run() {
  const failures = [];
  for (const [question, said, want] of CASES) {
    const got = checkRewrite(question, said, knows);
    if (got !== want) failures.push(`"${question}" + model said ${JSON.stringify(said)}\n    expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  }
  return { count: CASES.length, failures };
}
