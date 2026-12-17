// Stats the user has named: "define bell cow score as touches plus first downs per game".
import { normalize } from '../entities.js';
import { parseExpression } from './parse.js';

const DEFINE = [
  /^\s*(?:define|new stat|create( a)?( new)? stat( called)?|make( a)?( new)? stat( called)?|let|call)\s+(?<name>.+?)\s+(?:as|to be|be|=|equal to|meaning)\s+(?<expr>.+)$/i,
  /^\s*(?<name>[a-z0-9 ]{3,40}?)\s*(?:=|\bmeans\b|\bis defined as\b)\s*(?<expr>.+)$/i,
];

// Returns { answer } when the message is about managing saved stats, otherwise null.
export function manageDefs(question, store) {
  const all = store.load();
  const done = (headline, extra = {}) => ({ headline, notes: [], plays: [], ...extra });
  if (/^\s*(list|show)?\s*(me )?(my|saved|custom) stats\s*\??$/i.test(question)) {
    const rows = Object.entries(all);
    return done(rows.length ? `You have ${rows.length} saved stat${rows.length === 1 ? '' : 's'}.` : 'No saved stats yet. Try “define grind score as touches plus first downs per game”.',
      rows.length ? { table: { head: ['Name', 'Formula'], rows } } : {});
  }
  const forget = question.match(/^\s*(?:forget|delete|remove)\s+(?:the )?(?:stat )?(.+?)\s*$/i);
  if (forget && all[normalize(forget[1])]) {
    delete all[normalize(forget[1])];
    store.save(all);
    return done(`Removed “${normalize(forget[1])}”.`);
  }
  for (const re of DEFINE) {
    const m = question.match(re);
    if (!m) continue;
    const name = normalize(m.groups.name);
    const expr = normalize(m.groups.expr.replace(/\//g, ' per ').replace(/(\s)-(\s)/g, ' minus '));
    const spec = parseExpression(expr);
    if (!spec || spec.error) return done(`I couldn’t build “${name}” from that. ${spec?.error || 'Use stats I know, joined by plus, minus or per.'}`, { empty: true });
    all[name] = expr;
    store.save(all);
    return done(`Saved “${name}”. Ask for it by name, like “Gibbs ${name}” or “who leads the team in ${name}”.`, { line: `${name} = ${expr}` });
  }
  return null;
}

// Swaps a saved name in the question for its formula. Returns { text, name } (name is null if none was used).
export function expandDefs(question, store) {
  const text = normalize(question);
  const hit = Object.keys(store.load()).sort((a, b) => b.length - a.length).find((name) => ` ${text} `.includes(` ${name} `));
  return hit ? { text: ` ${text} `.replace(` ${hit} `, ` ${store.load()[hit]} `).trim(), name: hit } : { text: question, name: null };
}

export function browserDefs(key = 'customStats') {
  return {
    load() { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; } },
    save(v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } },
  };
}
