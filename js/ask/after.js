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

export function readAfter(text, players) {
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
