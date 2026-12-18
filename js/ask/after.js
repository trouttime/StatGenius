// "Gibbs runs to the right after a Goff completion", "Lions on 1st down after a sack", "after a completed pass or an incomplete pass":
// conditions on the play before. Returns { filter } or { split: [{label, filter}, ...] } plus the player named in the clause, if any.
const OUTCOMES = [
  ['completed pass', /\b(complet(ed|e|ion)s?( pass(es)?)?|caught pass(es)?|catch(es)?)\b/, { type: 'passOnly', complete: true }],
  ['incomplete pass', /\b(incomplet(e|ion)s?( pass(es)?)?|drops?|dropped pass(es)?|missed pass(es)?)\b/, { type: 'passOnly', complete: false }],
  ['sack', /\bsack(s|ed)?\b/, { type: 'sack' }],
  ['first down', /\b(1st|first) downs?\b/, { firstDown: true }],
  ['big play', /\b(big plays?|explosive( plays?)?|chunk plays?)\b/, { explosive: true }],
  ['loss', /\b(negative plays?|plays? for (a )?loss|tackles? for (a )?loss|tfl|stuff(ed)?|loss of yards)\b/, { loss: true }],
  ['run', /\b(runs?|rush(es)?|carry|carries|handoffs?)\b/, { type: 'run' }],
  ['pass', /\b(pass(es)?|throws?|pass attempts?|dropbacks?)\b/, { type: 'pass' }],
];

// The "after …" clause is exactly: after + article + up to three words (a name) + an outcome, optionally "or/vs" + another outcome.
// Everything past it ("in road games", "when it is windy") belongs to the rest of the question.
const OUTCOME = "(?:(?:\\d+\\+? ?(?:yards?|yd) )?(?:completed pass(?:es)?|complet\\w*|incomplet\\w*(?: pass(?:es)?)?|caught pass(?:es)?|catch(?:es)?|drops?|dropped pass(?:es)?|missed pass(?:es)?|sacks?|sacked|(?:1st|first) downs?|big plays?|explosive(?: plays?)?|chunk plays?|tackles? for (?:a )?loss|tfl|negative plays?|stuff(?:ed)?(?: runs?)?|loss of yards|plays? for (?:a )?loss|runs?|rush(?:es)?|carry|carries|handoffs?|pass(?:es)?|throws?|pass attempts?|dropbacks?|gains?|plays?))";
const SPAN = new RegExp(`\\b((?<!(?:the|to|his) )right after|after|following|coming off(?: of)?|off of)\\s+(?:an? |the |his |their )?((?:(?!(?:after|following|halftime|half|in|on|when|while|at|vs|against|with)\\b)[a-z.'-]+ ){0,3}?)${OUTCOME}(?:\\s+(?:or|vs|versus|compared to|and)\\s+(?:an? |the |his |their )?(?:[a-z.'-]+ ){0,2}?${OUTCOME})?\\b`);
export function afterSpan(text) {
  const m = SPAN.exec(text);
  return m ? { index: m.index, text: m[0], end: m.index + m[0].length } : null;
}

export function readAfter(text, players) {
  const span = afterSpan(text);
  if (!span) return null;
  text = span.text;
  const m = text.match(/\b((?<!(?:the|to|his) )right after|after|following|coming off(?: of)?|off of|off)\b (an? |the |his |their )?(.+)$/);
  if (m) m[4] = m[3];
  if (!m || !/\b(complet|incomplet|sack|first down|1st down|big play|explosive|loss|negative|stuff|run|rush|carry|pass|throw|drop|catch|caught)/.test(m[4])) return null;
  let seg = m[4];
  // "After a loss / a win / the bye" is about the previous game, which the game filters already handle.
  if (/^(a |an |the )?(loss|losses|win|wins|defeat|victory|bye|short week|thanksgiving|blowout|road trip|overtime)\b/.test(seg)) return null;
  // Stop at words that start another part of the question ("... after a sack this season", "... after a sack vs the Bears").
  seg = seg.replace(/\b(this|last|in|on|during|since|vs|versus|against|today|tonight|so far)\b.*$/, (x) => (/^(or|vs|versus)\b/.test(x) ? x : '')).trim();
  const actor = players.find((p) => p.phrase && new RegExp(`\\b${p.phrase}\\b`).test(m[4]));
  const minYards = seg.match(/\b(\d+)\+? ?(yards?|yd)( gain| play| run| catch)?\b/);
  const hits = [];
  let rest = seg;
  for (const [label, re, f] of OUTCOMES) {
    if (re.test(rest)) { hits.push({ label, filter: { ...f } }); rest = rest.replace(re, ' '); }
  }
  // "Completed pass" also matches "pass": keep the more specific reading.
  const specific = hits.filter((h) => !(['run', 'pass'].includes(h.label) && hits.some((o) => o !== h && o.filter.type && o.filter.type.startsWith(h.label === 'pass' ? 'pass' : 'run') && o.label !== h.label)));
  const list = specific.length ? specific : hits;
  if (!list.length && !minYards) return null;
  const by = actor ? { by: actor.player.id } : {};
  if (minYards) { if (!list.length) list.push({ label: 'play', filter: {} }); for (const h of list) { h.filter.minYards = Number(minYards[1]); h.label = `${minYards[1]}+ yard ${h.label}`; } }
  const named = actor ? `${actor.player.name.split(' ').at(-1)} ` : '';
  const done = list.map((h) => ({ label: `After ${/^[aeiou]/.test(named || h.label) ? 'an' : 'a'} ${named}${h.label}`, filter: { ...h.filter, ...by, label: `after ${/^[aeiou]/.test(named || h.label) ? 'an' : 'a'} ${named}${h.label}` } }));
  const split = list.length >= 2 && /\b(or|vs|versus|compared?|and)\b/.test(seg);
  return { actor, ...(split ? { split: done } : { filter: done[0].filter, label: done[0].label }) };
}
