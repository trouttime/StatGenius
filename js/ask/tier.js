// Decides, in plain code, how much model a question needs. Most questions are one stat or one rewording and a small model
// is enough; the large one is kept for questions with several parts. This keeps the free daily allowance going much longer.
import { FILTER_WORDS } from './analyst/conditions.js';

const HARD = /\b(compare[ds]?|versus|vs\.?|why|how come|trend\w*|impact|matchups?|match up|stack up|exploit|game ?plan|injur\w*|without|replace\w*|strengths?|weakness\w*|stands? out|tendenc\w+|better than|worse than|compared (to|with))\b/;
const MULTI = /\b(and|also|plus|as well as|then|but)\b|[,;&]/;

// 'small' | 'big'. names = how many players the rules found in the question.
export function tierFor(question, { names = 0 } = {}) {
  const q = String(question || '').toLowerCase();
  const words = q.trim().split(/\s+/).filter(Boolean).length;
  const conds = FILTER_WORDS.filter(([, re]) => re.test(q)).length;
  let score = 0;
  if (words >= 14) score += 2; else if (words >= 9) score += 1;
  if (conds >= 3) score += 2; else if (conds === 2) score += 1;
  if (HARD.test(q)) score += 2;
  if (names >= 2) score += 3;
  if (MULTI.test(q) && words >= 8) score += 1;
  return score >= 3 ? 'big' : 'small';
}

// For the small model: only the few tools whose descriptions share words with the question, so the prompt stays short.
export function shortTools(question, tools, keep = 6) {
  const words = new Set(String(question || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
  const scored = Object.entries(tools || {}).map(([k, v]) => [k, v, [...words].filter((w) => `${k} ${v}`.toLowerCase().includes(w)).length]);
  return Object.fromEntries(scored.sort((a, b) => b[2] - a[2]).slice(0, keep).map(([k, v]) => [k, v]));
}
