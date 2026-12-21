// Live tab controller: which team, which game, and when to refresh.
import { CONFIG } from '../config.js';
import { getSchedule, getSummary, getRoster, getJSON } from '../data/espn.js';
import { mergeCorePlays, fetchTail, fetchAll } from '../data/livemerge.js';
import { normalizeGame } from '../data/schema.js';
import { TEAMS, COLLEGE_TEAMS } from '../data/teams.js';
import { el } from './dom.js';
import { gameView } from './gameview.js';
import { noGameView, isDone } from './nogame.js';
import { makePoller, pullToRefresh } from './poller.js';
import { sliceSummary, sampleRosters, sampleLength } from './sample.js';
import { settingsPanel } from './settings.js';
import { onTrackedChange } from './tracked.js';
import { celebrate, classify } from './fx.js';
import { miniAsk } from '../ask/mini.js';

const store = {
  get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
const state = {
  team: store.get('team', CONFIG.HOME_TEAM), sample: new URLSearchParams(location.search).has('sample'),
  openId: null, events: null, eventsAt: 0, summary: null, updated: 0, error: '',
  rosters: new Map(), full: null, at: 1, speed: 3000, paused: false, delays: [], seenPlays: null, settings: false,
};
const split = () => { const [league, id] = state.team.split(':'); return { league, id }; };
let root; let body; let note; let poller; let followed; let home; let teamSelect; let mini; let lastSeen = null;
// Other screens (the Board tab, the favorites bar) redraw from the same game as the Live tab.
const watchers = new Set();
export const onLive = (fn) => { watchers.add(fn); if (lastGame) fn(lastGame); return () => watchers.delete(fn); };
let lastGame = null;

async function rostersFor(summary, league) {
  const out = {};
  await Promise.all(summary.header.competitions[0].competitors.map(async (c) => {
    const key = `${league}:${c.id}`;
    if (!state.rosters.has(key)) {
      try { state.rosters.set(key, await getRoster(league, c.id)); } catch { return; }
    }
    out[c.id] = state.rosters.get(key);
  }));
  return out;
}

// Today's game: kicked off within the last 8 hours, or kicks off within 18.
function todaysGame(events) {
  const now = Date.now();
  return events.find((e) => {
    const t = new Date(e.date).getTime();
    return e.competitions[0].status?.type?.state === 'in' || (t - now < 18 * 3600e3 && now - t < 8 * 3600e3);
  });
}

// Fetches what is needed, draws it, and returns how long to wait before doing it again.
async function refresh() {
  const team = state.team;
  if (state.sample) return refreshSample();
  const { league, id } = split();
  try {
    if (!state.events || Date.now() - state.eventsAt > CONFIG.REFRESH_GAMEDAY_MS) {
      const events = await getSchedule(league, id);
      if (team !== state.team) return 0;
      state.events = events; state.eventsAt = Date.now();
    }
    const event = state.openId ? { id: state.openId } : todaysGame(state.events);
    if (!event) { state.summary = null; draw(); return CONFIG.REFRESH_GAMEDAY_MS; }
    // The full summary is big and ESPN refreshes it slowly; between its refreshes the newest plays come from the lighter play-by-play list.
    const fresh = state.base && state.baseId === event.id && state.live && Date.now() - state.baseAt < CONFIG.SUMMARY_MS;
    if (!fresh) {
      state.base = await getSummary(league, event.id); state.baseAt = Date.now(); state.baseId = event.id;
      state.live = state.base.header.competitions[0].status.type.state === 'in';
      state.core = new Map(); state.coreCount = 0;
    }
    let summary = state.base;
    if (state.live && !state.sample) {
      try {
        let tail = await fetchTail(league, event.id, state.coreCount, getJSON);
        let merged = mergeCorePlays(state.base, [...state.core.values(), ...tail.items], tail.count);
        if (merged.gap) { tail = await fetchAll(league, event.id, getJSON); merged = mergeCorePlays(state.base, tail.items, tail.count); state.core = new Map(); }
        for (const p of tail.items) state.core.set(p.id, p);
        state.coreCount = Math.max(state.coreCount, tail.count);
        state.coreFails = 0;
        summary = merged.summary;
      } catch {
        // The play list is a bonus: without it, fall back to refreshing the whole summary every time.
        state.coreFails = (state.coreFails || 0) + 1;
        state.baseAt = 0;
      }
    }
    const rosters = await rostersFor(summary, league);
    if (team !== state.team || state.sample) return 0;
    const status = summary.header.competitions[0].status.type.state;
    if (status === 'pre' && !state.openId) {
      state.summary = null; draw();
      const until = new Date(event.date).getTime() - Date.now();
      return until < 10 * 60e3 ? CONFIG.REFRESH_LIVE_MS : Math.min(CONFIG.REFRESH_GAMEDAY_MS, until - 9 * 60e3);
    }
    state.summary = { data: summary, league, rosters };
    state.updated = Date.now(); state.error = '';
    draw();
    if (status === 'in') { measureDelay(); return state.coreFails > 2 || !state.live ? CONFIG.REFRESH_LIVE_MS : CONFIG.REFRESH_FAST_MS; }
    return null;
  } catch (err) {
    if (team === state.team) { state.error = err.message; draw(); }
    throw err;
  }
}

async function refreshSample() {
  if (!state.full) {
    const res = await fetch(CONFIG.SAMPLE_FIXTURE);
    if (!res.ok) throw new Error('Sample game file is missing');
    state.full = await res.json();
  }
  const total = sampleLength(state.full);
  state.summary = { data: sliceSummary(state.full, state.at), league: 'nfl', rosters: sampleRosters(state.full) };
  state.updated = Date.now(); state.error = '';
  draw();
  if (state.paused || state.at >= total) return null;
  state.at += 1;
  return state.speed;
}

// Seconds between a snap and the play showing up here. Shown in settings.
function measureDelay() {
  const plays = state.summary.data.drives?.current?.plays || state.summary.data.drives?.previous?.at(-1)?.plays || [];
  const last = plays.at(-1);
  if (!last?.wallclock) return;
  if (state.seenPlays && state.seenPlays !== last.id) {
    state.delays = [...state.delays, Math.round((Date.now() - new Date(last.wallclock)) / 1000)].slice(-10);
  }
  state.seenPlays = last.id;
}

// Tracked stats use the Ask engine, loaded only once something is tracked.
async function runTracked(query) {
  const { getAsk } = await import('../ask/instance.js');
  if (query.analyst) return { query, answer: await getAsk({ teamKey, onScreen }).ask.analyze(query.name, { ...query.args, team: query.args.team || undefined }) };
  return getAsk({ teamKey, onScreen }).ask.rerun(query, { quiet: true });
}

function draw() {
  drawNote();
  if (home) home.hidden = !state.openId;
  if (mini) mini.hidden = !state.summary || state.settings;
  if (state.settings) return;
  if (state.summary) {
    const { data, league, rosters } = state.summary;
    const game = normalizeGame(data, { league, rosters });
    const want = state.sample ? '8' : split().id;
    followed = [game.home.id, game.away.id].includes(want) ? want : game.home.id;
    body.replaceChildren(gameView(data, game, followed, draw, runTracked));
    // Something just happened in the game: show it off. Not on the first draw, and not on replays of old games.
    const newest = [...game.plays].reverse().find((x) => x.desc);
    if (newest && lastSeen && newest.id !== lastSeen.id && lastSeen.gameId === data.header.id) {
      const kind = classify(newest);
      const team = [game.home, game.away].find((t) => t.id === (kind?.team === 'defense' ? newest.defense : newest.offense));
      if (kind) celebrate(kind.kind, { color: team?.color, abbr: team?.abbr, text: kind.text });
    }
    if (newest) lastSeen = { id: newest.id, gameId: data.header.id };
    lastGame = { data, game, followed, runTracked, league };
    for (const fn of watchers) fn(lastGame);
  } else if (state.events) {
    lastGame = null; for (const fn of watchers) fn(null);
    body.replaceChildren(noGameView(state.events, split().id, (gameId) => { state.openId = gameId; state.events && poller.now(); }));
  } else {
    body.replaceChildren(el('p', 'muted', state.error || 'Loading…'));
  }
}

function drawNote() {
  const bits = [];
  if (state.sample) bits.push(`Sample replay ${state.full ? `${Math.min(state.at, sampleLength(state.full))}/${sampleLength(state.full)}` : ''}`);
  if (state.summary && state.updated && !state.sample) bits.push(`Updated ${Math.round((Date.now() - state.updated) / 1000)}s ago`);
  if (state.error) bits.push(`${state.error} · retrying`);
  note.textContent = bits.join(' · ');
}

function reset() {
  Object.assign(state, { openId: null, events: null, eventsAt: 0, summary: null, error: '', at: 1, seenPlays: null, delays: [] });
  draw();
  poller.now();
}

function picker() {
  const select = el('select', 'picker');
  const group = (label, league, teams) => {
    const g = el('optgroup', null, teams.map((t) => {
      const o = el('option', null, `${t.city} ${t.name}`);
      o.value = `${league}:${t.id}`;
      return o;
    }));
    g.label = label;
    return g;
  };
  const conferences = [...new Set(COLLEGE_TEAMS.map((t) => t.conf))];
  select.append(group('NFL', 'nfl', TEAMS), ...conferences.map((c) => group(c === 'Independent' ? c : `College: ${c}`, 'cfb', COLLEGE_TEAMS.filter((t) => t.conf === c))));
  select.value = state.team;
  teamSelect = select;
  select.setAttribute('aria-label', 'Team to follow');
  select.onchange = () => { state.team = select.value; store.set('team', state.team); state.sample = false; reset(); };
  return select;
}

export function openSettings() {
  state.settings = true;
  body.replaceChildren(settingsPanel(state, {
    close: () => { state.settings = false; draw(); poller.now(); },
    sample: (on) => { state.settings = false; state.sample = on; reset(); },
    change: () => openSettings(),
  }));
}

// Jump to a team's game (from the favorites bar). eventId is optional: without it, today's game.
export function openTeam(key, eventId = null) {
  if (key !== state.team) { state.team = key; store.set('team', key); if (teamSelect) teamSelect.value = key; }
  Object.assign(state, { sample: false, settings: false, openId: eventId, events: null, eventsAt: 0, summary: null, error: '', base: null, seenPlays: null, delays: [] });
  lastSeen = null;
  draw();
  poller.now();
}
// Back to the main feed: the followed team's game today.
export function goHome() { openTeam(state.team, null); }

// What Ask needs to know about the Live tab.
export const teamKey = () => (state.sample ? 'nfl:8' : state.team);
export const onScreen = () => (state.summary ? { ...state.summary, sample: state.sample } : null);

export function renderLive(container) {
  root = container;
  note = el('p', 'fresh');
  body = el('div', null);
  const back = el('button', 'chip refresh', el('span', 'spin', '↻'), el('span', 'lbl', 'Refresh'));
  const lbl = back.querySelector('.lbl');
  let manual = false; let startedAt = 0; let doneTimer = null;
  const showing = (cls, text) => { back.className = `chip refresh ${cls}`.trim(); lbl.textContent = text; };
  // Only taps and pulls show the spinner; the quiet 10-second polling does not.
  const busy = (on, ok) => {
    if (on) { if (manual) { clearTimeout(doneTimer); startedAt = Date.now(); showing('busy', 'Refreshing…'); } return; }
    if (!manual) return;
    manual = false;
    const wait = Math.max(0, 700 - (Date.now() - startedAt)); // long enough to be seen even when the answer is instant
    setTimeout(() => {
      showing(ok ? 'done' : 'failed', ok ? 'Updated' : 'Couldn’t refresh');
      doneTimer = setTimeout(() => showing('', 'Refresh'), 2000);
    }, wait);
  };
  const manualRefresh = () => { if (manual) return; manual = true; showing('busy', 'Refreshing…'); startedAt = Date.now(); state.eventsAt = 0; poller.now(); };
  back.onclick = manualRefresh; // stays on whatever game you're looking at
  home = el('button', 'chip', 'Today');
  home.title = 'Back to today’s game';
  home.hidden = true;
  home.onclick = () => { state.openId = null; state.summary = null; draw(); poller.now(); };
  mini = miniAsk({ teamKey, onScreen });
  mini.hidden = true;
  root.replaceChildren(el('div', 'toolbar', picker(), home, back), note, body, mini);
  poller = makePoller(refresh, { busy });
  pullToRefresh(manualRefresh);
  setInterval(drawNote, 1000);
  onTrackedChange(() => { if (state.summary && !state.settings) draw(); });
  draw();
  poller.now();
}
