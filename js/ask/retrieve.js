// Finds the known-good phrasings closest to a question (BM25 over js/ask/examples.txt).
// They go to the remote rewriter as examples, so it rewrites toward wording the parser reads correctly.
const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'on', 'to', 'is', 'are', 'was', 'did', 'does', 'do', 'how', 'what', 'and', 'for', 'his', 'her', 'their', 'our', 'we', 'us']);
const tokens = (s) => String(s).toLowerCase().replace(/[^a-z0-9+ ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w));

export function makeRetriever(lines) {
  const docs = lines.map((text) => ({ text, toks: tokens(text) }));
  const df = new Map();
  for (const d of docs) for (const w of new Set(d.toks)) df.set(w, (df.get(w) || 0) + 1);
  const avg = docs.reduce((a, d) => a + d.toks.length, 0) / (docs.length || 1);
  const idf = (w) => Math.log(1 + (docs.length - (df.get(w) || 0) + 0.5) / ((df.get(w) || 0) + 0.5));
  return {
    size: docs.length,
    similar(question, k = 16) {
      const q = [...new Set(tokens(question))];
      if (!q.length) return [];
      const scored = [];
      for (const d of docs) {
        const tf = new Map();
        for (const w of d.toks) tf.set(w, (tf.get(w) || 0) + 1);
        let s = 0;
        for (const w of q) {
          const f = tf.get(w);
          if (f) s += idf(w) * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.toks.length / avg))));
        }
        if (s > 0) scored.push([s, d.text]);
      }
      return scored.sort((a, b) => b[0] - a[0]).slice(0, k).map((x) => x[1]);
    },
  };
}

let loaded = null;
export function examples(base = './js/ask/examples.txt') {
  loaded ||= fetch(base).then((r) => (r.ok ? r.text() : '')).then((t) => makeRetriever(t.split('\n').filter(Boolean))).catch(() => makeRetriever([]));
  return loaded;
}

// Fan-speak pairs ("how good was gibbs last night => Jahmyr Gibbs yards per carry in the last game").
// Matched on the messy side, sent whole, so the rewriter sees how slang maps to plain wording.
let pairs = null;
export function idioms(base = './js/ask/idioms.txt') {
  pairs ||= fetch(base).then((r) => (r.ok ? r.text() : '')).then((t) => {
    const lines = t.split('\n').filter((l) => l.includes(' => '));
    const r = makeRetriever(lines.map((l) => l.split(' => ')[0]));
    return { size: lines.length, similar: (q, k = 6) => r.similar(q, k).map((m) => lines.find((l) => l.startsWith(m + ' => '))).filter(Boolean) };
  }).catch(() => ({ size: 0, similar: () => [] }));
  return pairs;
}
