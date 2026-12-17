import { CONFIG } from './config.js';
import { renderLive, openSettings, teamKey, onScreen } from './live/tracker.js';
import { renderAsk } from './ask/view.js';

document.title = CONFIG.APP_NAME;
const title = document.querySelector('#title');
title.textContent = CONFIG.APP_NAME;

let askReady = false;
const tabs = [...document.querySelectorAll('[data-tab]')];
function show(name) {
  for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== name;
  if (name === 'ask' && !askReady) { askReady = true; renderAsk(document.querySelector('#ask'), { teamKey, onScreen }); }
}
for (const t of tabs) t.onclick = () => show(t.dataset.tab);

show('live');
renderLive(document.querySelector('#live'));

// Five quick taps on the title open the hidden settings.
let taps = [];
title.addEventListener('click', () => {
  const now = Date.now();
  taps = [...taps.filter((t) => now - t < 3000), now];
  if (taps.length >= 5) { taps = []; show('live'); openSettings(); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
