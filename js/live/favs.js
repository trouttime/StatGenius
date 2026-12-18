// Favorite teams across the top: live score, clock, who has the ball and the down. Tap one to open that game.
import { el } from './dom.js';
import { TEAMS, COLLEGE_TEAMS } from '../data/teams.js';
import { getJSON } from '../data/espn.js';

const SPORT = { nfl: 'nfl', cfb: 'college-football' };
const KEY = 'favorites';
const DEFAULT = ['nfl:8', 'cfb:84', 'cfb:130', 'cfb:239']; // Lions, Hoosiers, Wolverines, Bears
// Lists saved before Michigan and Baylor were defaults get them once; after that, removing them sticks.
const ADDED_V2 = ['cfb:130', 'cfb:239'];
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (!Array.isArray(v)) return DEFAULT;
    if (!localStorage.getItem('favorites-v2')) { localStorage.setItem('favorites-v2', '1'); const up = [...v, ...ADDED_V2.filter((k) => !v.includes(k))]; localStorage.setItem(KEY, JSON.stringify(up)); return up; }
    return v;
  } catch { return DEFAULT; }
};
const write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } };
const teamOf = (key) => { const [league, id] = key.split(':'); const t = (league === 'cfb' ? COLLEGE_TEAMS : TEAMS).find((x) => String(x.id) === id); return t ? { ...t, league, key } : null; };
const QN = ['', '1st', '2nd', '3rd', '4th'];

async function boards(leagues) {
  const out = {};
  await Promise.all(leagues.map(async (lg) => {
    const q = lg === 'cfb' ? '?groups=80&limit=400' : '';
    try { out[lg] = (await getJSON(`https://site.api.espn.com/apis/site/v2/sports/football/${SPORT[lg]}/scoreboard${q}`)).events || []; } catch { out[lg] = null; }
  }));
  return out;
}

function chipFor(team, ev) {
  const b = el('button', 'fav');
  b.style.setProperty('--team', `#${team.color || '1aa3ff'}`);
  const comp = ev?.competitions?.[0];
  const st = comp?.status?.type?.state;
  const abbr = team.abbr;
  if (!comp || !st) { b.append(el('b', null, abbr)); return b; }
  const mineC = comp.competitors.find((c) => String(c.id) === String(team.id));
  if (mineC?.team?.color) b.style.setProperty('--team', `#${mineC.team.color}`);
  const [home, away] = ['home', 'away'].map((h) => comp.competitors.find((c) => c.homeAway === h));
  const mine = comp.competitors.find((c) => String(c.id) === String(team.id));
  const other = comp.competitors.find((c) => c !== mine);
  const sit = comp.situation;
  if (st === 'pre') {
    const when = new Date(ev.date);
    const day = when.toDateString() === new Date().toDateString() ? when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : when.toLocaleDateString([], { weekday: 'short' });
    b.append(el('b', null, abbr), el('span', 'fav-sub', `${mine.homeAway === 'home' ? 'vs' : '@'} ${other.team.abbreviation} · ${day}`));
  } else {
    const ball = (c) => (sit?.possession && String(sit.possession) === String(c.id) ? el('i', 'poss') : null);
    const line = el('span', 'fav-score', ball(away), `${away.team.abbreviation} ${away.score}`, el('em', null, '–'), `${home.score} ${home.team.abbreviation}`, ball(home));
    const clock = st === 'in' ? (comp.status.type.shortDetail?.match(/half/i) ? 'Half' : `${QN[comp.status.period] || 'OT'} ${comp.status.displayClock}`) : 'Final';
    b.append(line, el('span', 'fav-sub', clock, st === 'in' && sit?.shortDownDistanceText ? ` · ${sit.shortDownDistanceText}` : ''));
    if (st === 'in') b.classList.add('live');
    if (sit?.isRedZone) b.classList.add('rz');
  }
  return b;
}

export function favoritesBar({ open, home }) {
  const strip = el('div', 'favs');
  const homeBtn = el('button', 'iconbtn', '⌂');
  homeBtn.setAttribute('aria-label', 'Home: today’s game');
  homeBtn.onclick = home;
  const add = el('select', 'fav add');
  add.setAttribute('aria-label', 'Add a favorite team');
  const blank = el('option', null, '＋ Team'); blank.value = '';
  add.append(blank, ...[['NFL', 'nfl', TEAMS], ['College', 'cfb', COLLEGE_TEAMS]].map(([label, lg, list]) => {
    const g = el('optgroup'); g.label = label;
    for (const t of list) { const o = el('option', null, `${t.city} ${t.name}`); o.value = `${lg}:${t.id}`; g.append(o); }
    return g;
  }));
  add.onchange = () => { const v = add.value; add.value = ''; if (v && !read().includes(v)) { write([...read(), v]); draw(); tick(); } };
  let events = {};
  function draw() {
    const favs = read().map(teamOf).filter(Boolean);
    strip.replaceChildren(...favs.map((t) => {
      const ev = (events[t.league] || []).find((e) => e.competitions?.[0]?.competitors?.some((c) => String(c.id) === String(t.id)));
      const b = chipFor(t, ev);
      b.onclick = () => open(t.key, ev && ev.competitions[0].status.type.state !== 'pre' ? ev.id : null);
      // Hold to remove.
      let timer;
      b.addEventListener('pointerdown', () => { timer = setTimeout(() => { if (confirm(`Remove ${t.city} ${t.name} from favorites?`)) { write(read().filter((k) => k !== t.key)); draw(); } }, 650); });
      for (const ev2 of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev2, () => clearTimeout(timer));
      return b;
    }), add);
  }
  let wait = 0;
  async function tick() {
    if (!document.hidden) {
      events = await boards([...new Set(read().map((k) => k.split(':')[0]))]);
      draw();
    }
    const anyLive = Object.values(events).flat().some((e) => e?.competitions?.[0]?.status?.type?.state === 'in' && read().some((k) => e.competitions[0].competitors.some((c) => String(c.id) === k.split(':')[1])));
    clearTimeout(wait);
    wait = setTimeout(tick, anyLive ? 10_000 : 120_000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  draw(); tick();
  return el('div', 'favbar', strip, homeBtn);
}
