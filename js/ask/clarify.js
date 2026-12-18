// When the bot isn't sure, it asks, and every option is a changed query it can run, not just words.
//  - Nothing matched every condition: offer to drop one condition at a time (each option shows what it would give) or widen the time span.
//  - The name could be more than one player and the reading was a guess: offer the others.
import { filtersPhrase } from './describe.js';

const LABEL = (k, v) => filtersPhrase({ [k]: v }).trim() || k;

// "Tomlinson in 2006" means the one who played in 2006. Swap to an alternative whose career covers the season asked.
const start = (p) => p.rookie || p.dyear || (p.last ? p.last - 18 : 0);
const fits = (p, y) => !!p && (!p.last || p.last >= y) && start(p) <= y;
export function fitYear(q, players = []) {
  // Only a single past season pins down who is meant; "since 2024" just needs the career to overlap.
  const y = q.scope?.kind === 'season' ? q.scope.season : null;
  if (!y || q.subject?.kind !== 'player' || !players.length) return q;
  const rec = (id) => players.find((p) => p.id === id);
  if (fits(rec(q.subject.id), y)) return q;
  const me = rec(q.subject.id);
  const said = String(q.said || '').toLowerCase();
  const pool = players.filter((p) => p.lname && me?.lname && p.lname.toLowerCase() === me.lname.toLowerCase() && fits(p, y) && (!p.first || !said.includes(' ') || said.includes(p.first.toLowerCase()) || !said.includes((me.first || '').toLowerCase())));
  // The stat named must suit the new player: "Goff passing yards in 2008" can't become a 2008 linebacker named Goff.
  const DEF = /^(DE|DT|DL|LB|OLB|ILB|MLB|EDGE|NT|CB|S|SAF|FS|SS|DB)$/;
  const suits = (p) => (/\b(pass\w*|throw\w*|complet\w*|qb rating|passer)\b/.test(said) ? p.pos === 'QB'
    : /\b(rush\w*|carr\w+|ypc)\b/.test(said) ? /^(RB|FB|QB)$/.test(p.pos) : /\b(receiv\w*|catch\w*|targets?|recept\w*)\b/.test(said) ? /^(WR|TE|RB)$/.test(p.pos)
      : /\b(sacks?|tackles?|qb hits?)\b/.test(said) ? DEF.test(p.pos || '') : true);
  pool.splice(0, pool.length, ...pool.filter(suits));
  const better = pool.sort((a, b) => (b.vol || 0) - (a.vol || 0) || (b.hist ? 0 : 1) - (a.hist ? 0 : 1))[0];
  if (!better) return q;
  return { ...q, subject: { ...q.subject, id: better.id, name: better.name, team: better.team, pos: better.pos }, alternatives: [q.subject, ...(q.alternatives || [])], confidence: Math.min(q.confidence, 0.8) };
}

export async function addClarify(q, answer, run) {
  if (!answer || answer.clarify) return answer;
  const options = [];
  // A name that fits several players: if this reading found nothing, or was a guess, offer the others with what each would give.
  if (q.subject?.kind === 'player' && q.alternatives?.length && (answer.empty || q.confidence < 0.85)) {
    for (const s of q.alternatives.slice(0, 4)) {
      const next = { ...q, subject: s, alternatives: [q.subject, ...q.alternatives.filter((x) => x !== s)], confidence: 1 };
      const a = await run(next).catch(() => null);
      if (a && !a.empty) options.push({ label: s.name, detail: a.headline, query: next });
    }
    if (options.length) { answer.clarify = { question: `I read that as ${q.subject.name}. Did you mean someone else?`, options: options.slice(0, 3) }; return answer; }
  }
  // Weather never applies to dome games: say so instead of a bare "no plays".
  if (answer.empty && (q.filters?.tempMax != null || q.filters?.tempMin != null || q.filters?.windMin != null)) {
    answer.notes = ['Dome and closed-roof games have no temperature or wind, so they never count as cold, hot or windy. A dome team’s home games drop out of weather questions.', ...(answer.notes || [])];
  }
  if (answer.empty && ['stat', 'fact', 'custom', 'leader', 'teamboard'].includes(q.intent)) {
    const keys = Object.keys(q.filters || {}).filter((k) => !['playType'].includes(k) || Object.keys(q.filters).length === 1);
    for (const k of keys.slice(0, 6)) {
      const filters = { ...q.filters }; delete filters[k];
      const next = { ...q, filters };
      const a = await run(next).catch(() => null);
      if (a && !a.empty) options.push({ label: `Without “${LABEL(k, q.filters[k])}”`, detail: a.headline, query: next });
    }
    if (q.scope?.kind === 'game' || q.scope?.kind === 'season') {
      const next = { ...q, scope: { kind: 'career' } };
      const a = await run(next).catch(() => null);
      if (a && !a.empty) options.unshift({ label: 'All seasons instead', detail: a.headline, query: next });
    }
    if (options.length) answer.clarify = { question: 'Nothing matched all of that. Which part should I loosen?', options: options.slice(0, 4) };
  }
  return answer;
}
