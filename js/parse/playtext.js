// Parser for NFL (ESPN/GSIS) play descriptions. Returns names as written; schema.js resolves them.
export const NAME = String.raw`(?:\d{1,2}-)?[A-Z][a-z']{0,3}\.\s?(?:(?:St\.|Van|Vander|De|Del|Le|Von) )?[A-Z][A-Za-z'-]*[a-z](?: (?:Jr\.|Sr\.|III|II|IV)(?![A-Za-z]))?`;
const re = (s, flags) => new RegExp(s.replaceAll('NAME', `(${NAME})`), flags);
const clean = (n) => (n ? n.replace(/^\d{1,2}-/, '') : null);

// GSIS writes a few team codes differently from ESPN.
const ALIAS = { ARZ: 'ARI', BLT: 'BAL', CLV: 'CLE', HST: 'HOU', LA: 'LAR', WAS: 'WSH', JAC: 'JAX' };
export const teamCode = (c) => ALIAS[c] || c;

const DIRECTIONS = {
  'left end': ['left', 'end'], 'left tackle': ['left', 'tackle'], 'left guard': ['left', 'guard'],
  'up the middle': ['middle', null], middle: ['middle', null],
  'right guard': ['right', 'guard'], 'right tackle': ['right', 'tackle'], 'right end': ['right', 'end'],
};
const DIR = '(left end|left tackle|left guard|up the middle|right guard|right tackle|right end)';

export function emptyParse(desc) {
  return {
    playType: 'other', rusher: null, passer: null, receiver: null, interceptor: null,
    runLocation: null, runGap: null, passLength: null, passLocation: null,
    yards: 0, complete: false, touchdown: false, interception: false, fumble: false, recoveredBy: null,
    noPlay: false, twoPoint: false, shotgun: /shotgun/i.test(desc), noHuddle: /no huddle/i.test(desc),
    penalties: [], tacklers: [], sackers: [], kickDistance: null, fgGood: null, timeoutBy: null,
  };
}

function parsePenalties(text) {
  const out = [];
  const rx = /(PENALTY|Penalty) on ([A-Z]{2,3})(?:-([^,]+))?, ([^,]+), (?:(\d+) yards?, enforced (?:at|between) ([A-Z]{2,3} \d+|\d+|[^.]+?)|(declined|offsetting))/g;
  for (const m of text.matchAll(rx)) {
    out.push({
      team: teamCode(m[2]), player: m[3] || null, type: m[4].trim(),
      yards: m[5] ? Number(m[5]) : 0, spot: m[6] || null,
      accepted: m[1] === 'PENALTY' && !!m[5],
    });
  }
  return out;
}

export function parsePlayText(desc = '') {
  const p = emptyParse(desc);
  // After a reversal only the final ruling counts.
  const parts = desc.split(/the play was REVERSED\./i);
  let text = parts[parts.length - 1].trim();
  p.noPlay = /- No Play\./i.test(text) || /\bNo Play\b\.?$/i.test(text);
  p.penalties = parsePenalties(text);
  p.twoPoint = /TWO-POINT CONVERSION ATTEMPT/i.test(text);
  p.touchdown = /\bTOUCHDOWN\b/.test(text) && !/TOUCHDOWN NULLIFIED/i.test(text) && !p.noPlay;

  const timeout = text.match(/^Timeout #\d by ([A-Z]{2,3})/);
  if (timeout) { p.timeoutBy = teamCode(timeout[1]); return p; }

  text = text
    .replace(/^\(\d{0,2}:\d\d(?: - \w+)?\)\s*/, '')
    .replace(/\((?:Shotgun|No Huddle|No Huddle, Shotgun|Punt formation|Field Goal formation|Run formation|Pass formation|Kick formation|Onside Kick formation)\)\s*/gi, '')
    .replace(/TWO-POINT CONVERSION ATTEMPT\.\s*/i, '')
    .trim();
  // The action is everything before the first penalty note.
  const body = text.split(/\s*(?:PENALTY|Penalty) on /)[0];

  const fumble = body.match(/FUMBLES/);
  if (fumble) {
    p.fumble = true;
    const rec = [...body.matchAll(/(?:RECOVERED by|recovered by) ([A-Z]{2,3})-/g)].pop();
    if (rec) p.recoveredBy = teamCode(rec[1]);
  }

  let m;
  const yards = () => {
    const y = body.match(/for (-?\d+) yards?|for (no gain)/);
    return y ? (y[2] ? 0 : Number(y[1])) : 0;
  };

  if ((m = body.match(re('NAME kicks', '')))) { p.playType = 'kickoff'; return finish(p, body); }
  if ((m = body.match(re('NAME punts (-?\\d+) yards?', '')))) { p.playType = 'punt'; p.kickDistance = Number(m[2]); return finish(p, body); }
  if (/punt is BLOCKED/i.test(body)) { p.playType = 'punt'; return finish(p, body); }
  if ((m = body.match(/(\d+) yard field goal is (GOOD|No Good|BLOCKED)/i))) {
    p.playType = 'fg'; p.kickDistance = Number(m[1]); p.fgGood = m[2].toUpperCase() === 'GOOD'; return p;
  }
  if ((m = body.match(re('NAME kneels', '')))) { p.playType = 'kneel'; p.rusher = clean(m[1]); p.yards = yards(); return p; }
  if ((m = body.match(re('NAME spiked', '')))) { p.playType = 'spike'; p.passer = clean(m[1]); return p; }

  // A later "pass" clause (e.g. a QB recovers his own fumble, then throws) is the real play.
  const passAt = body.search(re('(?:\\d{1,2}-)?[A-Z][a-z\']{0,3}\\.[A-Za-z\' .-]+? pass ', ''));
  if (p.fumble && passAt > 0 && /recovers at/i.test(body.slice(0, passAt))) {
    return Object.assign(parsePlayText(body.slice(passAt)), { fumble: true, shotgun: p.shotgun, noHuddle: p.noHuddle });
  }

  if ((m = body.match(re('NAME sacked', '')))) {
    p.playType = 'sack'; p.passer = clean(m[1]); p.yards = yards();
    const who = body.match(/sacked[^(]*?(?:\(([^)]*)\)|$)/);
    const split = body.match(re('sack split by NAME and NAME', ''));
    p.sackers = split ? [clean(split[1]), clean(split[2])] : (who?.[1] ? who[1].split(/[;,]\s*/).map(clean) : []);
    return finish(p, body);
  }
  if ((m = body.match(re('NAME scrambles(?: ' + DIR + ')?', '')))) {
    p.playType = 'scramble'; p.rusher = clean(m[1]); p.yards = yards();
    if (m[2]) [p.runLocation, p.runGap] = DIRECTIONS[m[2]];
    return finish(p, body);
  }
  if ((m = body.match(re('NAME pass\\b', '')))) {
    p.playType = 'pass'; p.passer = clean(m[1]);
    const rest = body.slice(m.index + m[0].length);
    const depth = rest.match(/^(?: incomplete)? (short|deep)\b/);
    if (depth) p.passLength = depth[1];
    const where = rest.match(/^(?: incomplete)?(?: short| deep)? (left|middle|right)\b/);
    if (where) p.passLocation = where[1];
    p.interception = /INTERCEPTED/.test(body) && !p.noPlay;
    p.complete = !/pass incomplete/.test(body) && !/INTERCEPTED/.test(body);
    const target = rest.match(re('(?:intended for|\\bto) NAME', ''));
    if (target) p.receiver = clean(target[1]);
    const pick = body.match(re('INTERCEPTED by NAME', ''));
    if (pick) p.interceptor = clean(pick[1]);
    p.yards = p.complete ? yards() : 0;
    return finish(p, body);
  }
  const run = body.match(re('NAME ' + DIR, '')) || body.match(re('^NAME (?:up to|to|ran ob|pushed ob)\\b', ''));
  if (run) {
    p.playType = 'run'; p.rusher = clean(run[1]); p.yards = yards();
    if (run[2] && DIRECTIONS[run[2]]) [p.runLocation, p.runGap] = DIRECTIONS[run[2]];
    return finish(p, body);
  }
  if (p.penalties.length) p.playType = 'penalty';
  else if (/extra point/i.test(body)) p.playType = 'xp';
  return p;
}

// Tacklers are the names in (parentheses) after the ball carrier is stopped. On incompletions they broke up the pass.
function finish(p, body) {
  if (p.noPlay || (p.playType === 'pass' && !p.complete && !p.interception)) return p;
  const names = re('^NAME$', '');
  for (const group of body.matchAll(/\(([^()]*)\)/g)) {
    const list = group[1].split(/[;,]\s*/).map((s) => s.trim());
    if (list.every((s) => names.test(s))) p.tacklers.push(...list.map(clean));
  }
  return p;
}
