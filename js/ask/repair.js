// Broken English in, plain English out: filler and chat-speak removed, slang spelled out, and typos pulled to the nearest football word.
// It runs before anything reads the question, so every answer path benefits. Names are never touched (only words close to this list move).
const FILLER = /\b(pls|plz|please|hey|hi|yo|bro|dude|thx|thanks|lol|um+|uh+|like|just|kinda|basically|i (want|need|wanna|would like) (to )?(see|know|get)?|i wanna|i want|lemme (see|know)|let me (see|know)|can (you|u|ya)|could (you|u)|would (you|u)|(give|gimme|show|get|find|pull up|bring up|look up) (me|us)|tell (me|us) (?!about)|me the|do u know|do you know)\b/g;
const SLANG = [
  [/\b(yds|yrds|yrd|yd)\b/g, 'yards'], [/\b(tds|td's)\b/g, 'touchdowns'], [/\b(ints?)\b/g, 'interceptions'], [/\b(rec|recs)\b/g, 'receptions'],
  [/\b(rushes|rushs|rushin|rushing)\b/g, 'rushing'], [/\b(ppg)\b/g, 'points per game'], [/\bu\b/g, 'you'], [/\bur\b/g, 'your'], [/\bw\/?o\b/g, 'without'],
  [/\b(vs\.?|v\.?)\b/g, 'vs'], [/\b(qb1)\b/g, 'starting qb'], [/\b(how come|how bout|how about)\b/g, 'what about'],
  [/\b(midle|middel|mid|mddle)\b/g, 'middle'], [/\b(leadin|leadng|leding)\b/g, 'leading'], [/\b(rushr|rusha|rushar|runnr)\b/g, 'rusher'], [/\b(passin|rushin|runnin|receivin)\b/g, (m) => `${m.slice(0, -1)}g`],
  [/\b(recvr|recvrs|receivr|recievers?)\b/g, 'receiver'], [/\b(qbs?|qback)\b/g, (m) => (m === 'qbs' ? 'quarterbacks' : 'qb')],
  [/\b(seasn|seson|seasen|sesaon)\b/g, 'season'],
  // Short forms people type at a game: months, "in cold", "on road", "theyre".
  [/\bjan\b/g, 'january'], [/\bsept?\b/g, 'september'], [/\boct\b/g, 'october'], [/\bnov\b/g, 'november'], [/\bdec\b/g, 'december'],
  [/\bin (cold|wind|rain|snow|heat)\b/g, 'in the $1'], [/\bon road\b/g, 'on the road'], [/\b(theyre|they re|theyr)\b/g, 'they are'], [/\b(hes|he s)\b(?= (trailing|leading|down|up|playing))/g, 'he is'],
  [/\b(qtr|qrtr|qtrs)\b/g, 'quarter'], [/\bredzone\b/g, 'red zone'], [/\b(pct|perc)\b/g, 'percentage'], [/\b(att|atts)\b(?= )/g, 'attempt'],
  [/\b(gm|gms)\b/g, 'game'], [/\b(tn|2nite|tonite)\b/g, 'tonight'], [/\b(rn)\b/g, 'right now'],
];
const VOCAB = ['rushing', 'receiving', 'passing', 'yards', 'touchdowns', 'touchdown', 'interceptions', 'interception', 'quarterback', 'receiver', 'receivers', 'leader', 'leaders',
  'leading', 'carries', 'completions', 'completion', 'attempts', 'attempt', 'sacks', 'tackles', 'defense', 'offense', 'average', 'season', 'career', 'quarter', 'receptions',
  'targets', 'fumbles', 'penalties', 'turnovers', 'running', 'middle', 'direction', 'today', 'tonight', 'game', 'games', 'week', 'since', 'against', 'record', 'points',
  'scored', 'allowed', 'total', 'totals', 'percentage', 'success', 'explosive', 'redzone', 'third', 'fourth', 'down', 'downs', 'shotgun', 'longest', 'most', 'fewest', 'highest',
  'lowest', 'best', 'worst', 'compare', 'versus', 'between', 'before', 'during', 'inside', 'outside', 'deep', 'short', 'passer', 'rusher', 'tackle', 'kicker', 'punter',
  'field', 'goals', 'goal', 'punts', 'returns', 'first', 'second', 'half', 'overtime', 'playoffs', 'preseason', 'division', 'conference', 'standings', 'schedule', 'quarterbacks'];
const SET = new Set(VOCAB);

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

// `keep` holds words that are names in this session (players, teams) and so must never be "fixed".
export function repair(text, keep = null) {
  let t = ` ${text} `;
  for (const [re, to] of SLANG) t = t.replace(re, to);
  t = t.replace(FILLER, ' ');
  // "yo whats who leads...", "ok so top 5 rushers": the real question starts later.
  t = t.replace(/^\s*((yo|ok|okay|so|and|um|hmm|bruh|alright)\s+)+/, ' ').replace(/^\s*(what s|whats|what is|what are|wats)\s+(?=(who|whos|which|top|how|the top|best)\b)/, ' ');
  t = t.replace(/\b([a-z]{4,})\b/g, (w) => {
    if (SET.has(w) || keep?.has(w)) return w;
    const max = w.length >= 9 ? 2 : w.length >= 6 ? 1 : 0;
    if (!max) return w;
    let best = null; let bestD = max + 1;
    for (const v of VOCAB) {
      // A real word with an ending added or dropped (pass/passes, tackler/tackles) is not a typo.
      if (Math.abs(v.length - w.length) > max || v[0] !== w[0] && v[1] !== w[1] || v.startsWith(w) || w.startsWith(v)) continue;
      let p = 0; while (w[p] === v[p] && p < w.length) p += 1;
      if (p >= Math.min(w.length, v.length) - 2) continue;
      const dist = distance(w, v);
      if (dist < bestD) { best = v; bestD = dist; }
    }
    return best && bestD <= max ? best : w;
  });
  return t.replace(/\s+/g, ' ').trim();
}
