// Parser for college play descriptions. Direction is left/middle/right only; the feed has no gaps.
import { emptyParse } from './playtext.js';

const WHO = String.raw`#\d+ ([A-Z][A-Za-z']{0,3}\.[A-Za-z' .-]+?(?: (?:Jr\.|Sr\.|III|II|IV))?)`;
const rx = (s) => new RegExp(s.replaceAll('WHO', WHO));
const STOP = String.raw`(?= (?:rush|pass|sacked|scramble|caught|thrown|at |for |\(|return|kickoff|punt)|[,;)]|\. |$)`;

export function parseCollegeText(desc = '') {
  const p = emptyParse(desc);
  const text = desc.split('(Original Play:')[0].replace(/^\(\d{0,2}:\d\d\)\s*/, '').trim();
  p.noPlay = /\bNO PLAY\b/.test(text);
  p.touchdown = /\bTOUCHDOWN\b/.test(text) && !/nullified/i.test(text) && !p.noPlay;
  const to = text.match(/^Timeout (.+?), clock/);
  if (to) { p.timeoutBy = to[1]; return p; }
  for (const m of text.matchAll(/PENALTY ([A-Z&]{2,5})\s+(.+?) (?:\(.*?\) )?(\d+) yards? from/g)) {
    p.penalties.push({ team: m[1], player: null, type: m[2], yards: Number(m[3]), spot: null, accepted: true });
  }
  const body = text.split(/\s*PENALTY /)[0];
  const yards = () => {
    const y = body.match(/for (\d+) yards?( loss)?/) || body.match(/for loss of (\d+) yards?()/);
    if (!y) return 0;
    return y[2] || /for loss of/.test(y[0]) ? -Number(y[1]) : Number(y[1]);
  };
  const tackles = () => {
    const g = body.match(/\((#\d+ [^)]*)\)/);
    if (g) p.tacklers = g[1].split(/[;,]\s*/).map((s) => s.replace(/^#\d+ /, ''));
  };
  let m;
  if (/\bkickoff\b/.test(body)) { p.playType = 'kickoff'; return p; }
  if (/\bpunt\b/.test(body)) { p.playType = 'punt'; return p; }
  if ((m = body.match(/field goal attempt from (\d+) yards (NO GOOD|GOOD)/))) {
    p.playType = 'fg'; p.kickDistance = Number(m[1]); p.fgGood = m[2] === 'GOOD'; return p;
  }
  if ((m = body.match(rx('Kneel down by WHO' + STOP)))) { p.playType = 'kneel'; // ESPN charges college kneels to the team, not the player.
    p.yards = yards(); return p; }
  if ((m = body.match(rx('WHO sacked')))) { p.playType = 'sack'; p.passer = m[1]; p.yards = yards(); tackles(); p.sackers = p.tacklers; return p; }
  if ((m = body.match(rx('WHO pass (complete|incomplete|intercepted)')))) {
    p.playType = 'pass'; p.passer = m[1];
    p.complete = m[2] === 'complete'; p.interception = m[2] === 'intercepted' && !p.noPlay;
    const d = body.match(/pass (?:complete|incomplete) (short|deep)?\s*(left|middle|right)?\b/);
    p.passLength = d?.[1] || null; p.passLocation = d?.[2] || null;
    const t = body.match(rx(' to WHO' + STOP));
    if (t) p.receiver = t[1];
    const i = body.match(rx('intercepted by WHO' + STOP));
    if (i) p.interceptor = i[1];
    if (p.complete) { p.yards = yards(); tackles(); }
    return p;
  }
  if ((m = body.match(rx('WHO (rush|scramble)s?(?: (left|middle|right))?')))) {
    p.playType = m[2] === 'scramble' ? 'scramble' : 'run';
    p.rusher = m[1]; p.runLocation = m[3] || null; p.yards = yards(); tackles(); return p;
  }
  if (p.penalties.length) p.playType = 'penalty';
  return p;
}
