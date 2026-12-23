import { CONFIG } from './config.js';
import { renderLive, openSettings, teamKey, onScreen, openTeam, goHome } from './live/tracker.js';
import { renderAsk } from './ask/view.js';
import { renderTracked } from './tracked/view.js';
import { favoritesBar } from './live/favs.js';

document.title = CONFIG.APP_NAME;
const title = document.querySelector('#title');

let askReady = false;
const tabs = [...document.querySelectorAll('[data-tab]')];
const pill = document.querySelector('nav .pill');
let current = null;
function show(name) {
  if (name === current) return;
  current = name;
  tabs.forEach((t, i) => {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    if (on) pill.style.transform = `translateX(${i * 100}%)`;
  });
  for (const v of document.querySelectorAll('.view')) {
    v.hidden = v.id !== name;
    if (!v.hidden) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); setTimeout(() => v.classList.remove('enter'), 700); }
  }
  if (name === 'ask' && !askReady) { askReady = true; renderAsk(document.querySelector('#ask'), { teamKey, onScreen }); }
  if (name === 'tracked') renderTracked(document.querySelector('#tracked'), { teamKey, onScreen });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
for (const t of tabs) t.onclick = () => show(t.dataset.tab);

renderLive(document.querySelector('#live'));
show('live');
document.querySelector('#favslot').replaceWith(favoritesBar({
  open: (key, eventId) => { openTeam(key, eventId); if (current === 'ask') show('live'); },
  home: () => { goHome(); show('live'); },
}));

// Five quick taps on the title open the hidden settings.
let taps = [];
title.addEventListener('click', () => {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 3000), now];
  if (taps.length >= 5) { taps = []; show('live'); openSettings(); }
});

// A ripple from wherever the finger lands.
document.addEventListener('pointerdown', (e) => {
  const t = e.target.closest('button, .chip, .fav');
  if (!t || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = t.getBoundingClientRect(); const size = Math.max(r.width, r.height);
  const dot = document.createElement('span');
  dot.className = 'ripple';
  Object.assign(dot.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
  t.append(dot);
  setTimeout(() => dot.remove(), 600);
}, { passive: true });

// Cards lean toward the finger and catch the light where it touches.
let tilted = null;
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
document.addEventListener('pointerdown', (e) => { const c = e.target.closest('main .card'); if (!c || calmMotion()) return; tilted = c; c.classList.add('tilt'); lean(e); }, { passive: true });
document.addEventListener('pointermove', (e) => { if (tilted) lean(e); }, { passive: true });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) document.addEventListener(ev, () => { if (!tilted) return; tilted.classList.remove('tilt'); tilted.style.transform = ''; tilted.style.setProperty('--shine', '.6'); tilted = null; }, { passive: true });
function lean(e) {
  const r = tilted.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5; const y = (e.clientY - r.top) / r.height - 0.5;
  tilted.style.transform = `rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) scale(.99)`;
  tilted.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(1)}%`); tilted.style.setProperty('--my', `${((y + 0.5) * 100).toFixed(1)}%`); tilted.style.setProperty('--shine', '1');
}

// The turf plane under everything drifts a little as the page scrolls: cheap parallax, one transform.
let sy = 0; let sRaf = 0;
addEventListener('scroll', () => { sy = scrollY; if (!sRaf) sRaf = requestAnimationFrame(() => { sRaf = 0; document.documentElement.style.setProperty('--sy', String(Math.min(sy, 1600))); }); }, { passive: true });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
