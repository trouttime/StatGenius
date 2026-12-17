// Questions the app was unsure about or that were corrected, kept on this phone for later tuning.
const KEY = 'misses';

export function readMisses() {
  try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; }
}

export function logMiss({ question, was, now, why }) {
  const slim = (q) => q && ({ intent: q.intent, topic: q.topic, stat: q.stat, subject: q.subject?.name, role: q.role, filters: q.filters, scope: q.scope, metric: q.metric, compare: q.compare?.name || q.compare?.by || null });
  const entry = { at: new Date().toISOString(), why, question, was: slim(was), now: slim(now) };
  try { localStorage.setItem(KEY, JSON.stringify([...readMisses(), entry].slice(-200))); } catch { /* private mode */ }
}
