// Stats Hayden and his dad want to watch during a game. Saved on this phone; evaluated by the Ask engine
// against the game on screen, so every number still comes from the play-by-play.
import { el, card } from './dom.js';

const KEY = 'film-room-tracked';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const write = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* private mode */ } };
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const listeners = new Set();
export const onTrackedChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const changed = () => listeners.forEach((fn) => fn());

// Whole-team numbers Ask answers from saved seasons have a play-by-play twin that works on one game.
const TEAM_TWIN = { third: { metric: 'convRate', filters: { down: 3 } }, fourth: { metric: 'convRate', filters: { down: 4 } },
  redzone: { metric: 'rzTdRate', filters: {} }, sacked: { metric: 'sacks', filters: {} } };
export const liveable = (query) => ['stat', 'custom'].includes(query?.intent)
  || (query?.intent === 'team' && query.team?.kind === 'value' && !!TEAM_TWIN[query.team.metric]);

// A saved stat is the parsed question with its scope pinned to "this game".
export function liveVersion(query) {
  const { alternatives, team, ...rest } = query;
  const twin = query.intent === 'team' ? TEAM_TWIN[team?.metric] : null;
  if (!twin) return { ...rest, ...(team ? { team } : {}), scope: { kind: 'game' }, alternatives: [] };
  const defense = team.side === 'defense';
  return { ...rest, intent: 'stat', role: defense ? 'defense' : 'offense', metric: twin.metric, filters: { ...rest.filters, ...twin.filters },
    words: { role: null, defense }, perGame: false, scope: { kind: 'game' }, alternatives: [] };
}
export const trackedList = () => read();
// Analysis stats (direction splits, what stands out) saved as { analyst: true, name, args }; run on this game's plays.
export const PRESETS = [
  { title: 'Our run direction (this game)', name: 'tracked_splits', args: { side: 'offense', dim: 'run', scope: 'live' } },
  { title: 'Our pass direction (this game)', name: 'tracked_splits', args: { side: 'offense', dim: 'pass', scope: 'live' } },
  { title: 'What’s different today vs our normal', name: 'why_analysis', args: { scope: 'live' } },
  { title: 'What stands out about our offense (this game)', name: 'standouts', args: { side: 'offense', scope: 'live' } },
  { title: 'What stands out about our defense (this game)', name: 'standouts', args: { side: 'defense', scope: 'live' } },
];
const analystId = (name, args) => `a${hash(JSON.stringify({ name, args }))}`;
export const isAnalystTracked = (name, args) => read().some((t) => t.id === analystId(name, args));
export function addAnalyst(title, name, args) {
  const id = analystId(name, args);
  if (!read().some((t) => t.id === id)) write([...read(), { id, title, query: { analyst: true, name, args } }]);
  changed();
}
export const trackedId = (query) => hash(JSON.stringify({ ...liveVersion(query), said: undefined, confidence: undefined }));
export const isTracked = (query) => read().some((t) => t.id === trackedId(query));
export function addTracked(title, query) {
  const id = trackedId(query);
  if (!read().some((t) => t.id === id)) write([...read(), { id, title, query: liveVersion(query) }]);
  changed();
}
// Removing a saved stat moves it to the archive (restorable); only stats that were saved ever land there.
const AKEY = 'film-room-tracked-archive';
const readA = () => { try { return JSON.parse(localStorage.getItem(AKEY) || '[]'); } catch { return []; } };
const writeA = (list) => { try { localStorage.setItem(AKEY, JSON.stringify(list.slice(-60))); } catch { /* private mode */ } };
export const archivedList = () => readA();
export function removeTracked(id) {
  const t = read().find((x) => x.id === id);
  if (t) writeA([...readA().filter((x) => x.id !== id), { ...t, archivedAt: Date.now() }]);
  write(read().filter((x) => x.id !== id)); changed();
}
export function restoreTracked(id) {
  const t = readA().find((x) => x.id === id);
  if (t) { const { archivedAt, ...rest } = t; if (!read().some((x) => x.id === id)) write([...read(), rest]); }
  writeA(readA().filter((x) => x.id !== id)); changed();
}
export function deleteArchived(id) { writeA(readA().filter((x) => x.id !== id)); changed(); }

// Only stats that can be worked out from this game's plays are accepted.
export const LIVE_NOTE = /doesn’t include the game in progress|only arrives after|isn’t built|removed to save space/;
export const canTrack = (result) => liveable(result.query) && !!result.query.subject;

const last = new Map(); // id → last headline, so the card doesn't flash empty on every redraw

// codes: the team codes playing in the game on screen. runQuery(query) → { answer }.
export function trackedCard(codes, runQuery) {
  const items = read().filter((t) => t.query.subject?.kind !== 'team' || codes.includes(t.query.subject.id));
  const body = el('div', 'tracked');
  const rows = new Map();
  for (const t of items) {
    const value = el('p', 'tvalue', last.get(t.id) || 'Working it out…');
    const del = el('button', 'tdel', '×');
    del.setAttribute('aria-label', `Stop tracking ${t.title}`);
    del.onclick = () => removeTracked(t.id);
    const row = el('div', 'trow', el('div', 'thead', el('span', 'ttitle', t.title), del), value);
    rows.set(t.id, value);
    body.append(row);
  }
  const presets = el('div', 'chips');
  for (const pr of PRESETS.filter((x) => !isAnalystTracked(x.name, x.args))) {
    const b = el('button', 'chip', `＋ ${pr.title}`); b.type = 'button';
    b.onclick = () => addAnalyst(pr.title, pr.name, pr.args);
    presets.append(b);
  }
  if (!items.length) {
    body.append(el('p', 'muted', 'Ask a stat question, then tap “Add to live game page” under the answer, or start with one of these. They show up here for every game.'), presets);
    return card('Tracked stats', body);
  }
  if (presets.childElementCount) body.append(presets);
  for (const t of items) {
    runQuery(t.query).then(({ answer }) => {
      const node = rows.get(t.id);
      if (!node.isConnected && !document.contains(node)) return;
      const text = [answer.headline || 'Nothing to show yet.', (t.query.name === 'standouts' || t.query.name === 'why_analysis') && answer.line && !answer.empty ? answer.line : ''].filter(Boolean).join(' ');
      if (last.has(t.id) && last.get(t.id) !== text) node.classList.add('pulse');
      last.set(t.id, text);
      node.textContent = text;
    }).catch(() => { rows.get(t.id).textContent = last.get(t.id) || 'Couldn’t work that out just now.'; });
  }
  return card('Tracked stats', body);
}
