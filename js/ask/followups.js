// "Try next" chips: follow-ups the parser already understands in context, picked from what the question hasn't said yet.
const has = (f, ...keys) => keys.some((k) => k in f);

export function followUps(query, answer) {
  if (!query || answer?.empty || query.confidence < 0.75 || !query.subject) return [];
  const f = query.filters || {};
  const out = [];
  const player = query.subject.kind === 'player';
  if (query.intent === 'stat' && !query.compare && query.metric !== 'share') {
    if (!has(f, 'home')) out.push('and at home', 'and on the road');
    if (!has(f, 'redZone', 'goalToGo')) out.push('what about in the red zone');
    if (!has(f, 'down')) out.push('how about on 3rd down');
    if (!has(f, 'scoreState')) out.push('and when trailing');
    if (!has(f, 'opponent') && query.scope?.kind === 'season') out.push('and for the last 5 games');
    if (query.scope?.kind === 'season') out.push(player ? 'and for his career' : 'and for their career');
  } else if (query.intent === 'fact' && query.topic === 'record') {
    if (!has(f, 'home')) out.push('what about at home', 'and on the road');
    if (!has(f, 'division')) out.push('and against the division');
    if (!has(f, 'afterLoss')) out.push('and after a loss');
    if (query.scope?.kind === 'season') out.push('and since 2020');
  }
  // One of each kind first, so the chips differ from each other.
  const pick = [out.find((x) => /home|road/.test(x)), out.find((x) => /red zone|division|after a loss/.test(x)), out.find((x) => /down|trailing|career|last 5|since/.test(x))];
  return [...new Set(pick.filter(Boolean))].slice(0, 3);
}
