// Tiny DOM helpers. All text goes through textContent.
export function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  for (const k of kids.flat()) if (k != null && k !== false) n.append(k);
  return n;
}

// View state that must survive the 10-second re-render.
const seen = new Map();
const open = new Set();

// A value that pulses when it differs from the previous refresh.
export function live(key, text, cls = '') {
  const n = el('span', cls, String(text));
  if (seen.has(key) && seen.get(key) !== String(text)) n.classList.add('pulse');
  seen.set(key, String(text));
  return n;
}

export function fold(key, summary, ...body) {
  const d = el('details', null, el('summary', null, summary), ...body);
  d.open = open.has(key);
  d.addEventListener('toggle', () => (d.open ? open.add(key) : open.delete(key)));
  return d;
}

export const card = (title, ...body) => el('article', 'card', title ? el('h2', null, title) : null, ...body);

export function chips(options, current, onPick) {
  return el('div', 'chips', options.map(([value, label]) => {
    const b = el('button', value === current ? 'chip on' : 'chip', label);
    b.onclick = () => onPick(value);
    return b;
  }));
}

const ORD = ['', '1st', '2nd', '3rd', '4th'];
export const quarterName = (q) => (q > 4 ? (q > 5 ? `${q - 4}OT` : 'OT') : ORD[q] || '');

export function playList(plays) {
  return el('ol', 'plays', plays.map((p) => el('li', p.noPlay ? 'muted' : null,
    el('b', null, `Q${p.quarter} ${p.clock}${p.downText ? ` · ${p.downText}` : ''}`),
    el('div', null, p.desc))));
}

export function table(head, rows) {
  return el('table', null,
    el('thead', null, el('tr', null, head.map((h) => el('th', null, h)))),
    el('tbody', null, rows.map((r) => el('tr', null, r.map((c) => el('td', null, c))))));
}
