// "Last play" card: an ESPN-style field with whoever moved the ball, and the play in a box under it.
// A new play slides the player across the field; redraws of the same play just show where it ended.
import { el, card } from './dom.js';
import { situation } from '../engine/gamestats.js';
import { playMove, nextSnap, resultTags } from './playmodel.js';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attrs = {}, ...kids) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kids) if (k) n.append(k);
  return n;
};
const text = (s, attrs) => { const t = node('text', attrs); t.textContent = s; return t; };
const hex = (c, fallback) => (/^[0-9a-f]{6}$/i.test(c || '') ? `#${c}` : fallback);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let animated = null; // id of the play already shown moving

function field(game, mine) {
  const awayCol = hex(game.away.color, '#444'); const homeCol = hex(game.home.color, '#444');
  const svg = node('svg', { viewBox: '0 0 120 53.3', class: 'field', role: 'img', 'aria-label': 'Field' });
  svg.append(
    node('rect', { x: 0, y: 0, width: 120, height: 53.3, fill: '#003a6e' }),
    node('rect', { x: 0, y: 0, width: 10, height: 53.3, fill: awayCol, opacity: 0.7 }),
    node('rect', { x: 110, y: 0, width: 10, height: 53.3, fill: homeCol, opacity: 0.7 }));
  for (let i = 0; i <= 20; i += 1) {
    const x = 10 + i * 5;
    svg.append(node('line', { x1: x, x2: x, y1: 0, y2: 53.3, stroke: '#fff', 'stroke-opacity': i % 2 ? 0.14 : 0.4, 'stroke-width': i % 2 ? 0.2 : 0.35 }));
  }
  for (let i = 1; i <= 9; i += 1) {
    const n = 50 - Math.abs(50 - i * 10);
    for (const y of [9, 48]) svg.append(text(n, { x: 10 + i * 10, y, 'text-anchor': 'middle', fill: '#fff', 'fill-opacity': 0.35, 'font-size': 4.2, 'font-weight': 700 }));
  }
  const word = (t, x, rot) => text(t.abbr, { x, y: 26.6, transform: `rotate(${rot} ${x} 26.6)`, 'text-anchor': 'middle', 'dominant-baseline': 'middle', fill: '#fff', 'font-size': 6, 'font-weight': 800, 'fill-opacity': 0.9 });
  svg.append(word(game.away, 5, -90), word(game.home, 115, 90));
  return svg;
}

const teamColor = (game, id) => (id === game.home.id ? '#0076B6' : '#FFCB05'); // palette only: home honolulu, away maize

function marker(x, y, color, name) {
  const g = node('g', { transform: `translate(${x} ${y})` });
  g.append(node('circle', { r: 2.8, fill: color, stroke: '#fff', 'stroke-width': 0.8 }));
  if (name) {
    const w = name.length * 2.5 + 3;
    g.append(node('rect', { x: -w / 2, y: -9.2, width: w, height: 5.2, rx: 1.4, fill: '#000', 'fill-opacity': 0.75 }),
      text(name, { x: 0, y: -5.3, 'text-anchor': 'middle', fill: '#fff', 'font-size': 3.6, 'font-weight': 700 }));
  }
  return g;
}

const ease = (t) => 1 - (1 - t) ** 3;
function tween(ms, step) {
  if (reduced()) { step(1); return; }
  const t0 = performance.now();
  const tick = (now) => { const t = Math.min(1, (now - t0) / ms); step(ease(t)); if (t < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

// Draws the play onto the field. `go` runs the movement; without it the picture shows the end.
function paint(svg, game, p, mv, snap, go) {
  const Y = 26.6; const col = teamColor(game, mv.team || p.offense);
  if (snap) {
    svg.append(node('line', { x1: snap.los, x2: snap.los, y1: 0, y2: 53.3, stroke: '#4aa8de', 'stroke-width': 0.7 }));
    if (snap.first != null) svg.append(node('line', { x1: snap.first, x2: snap.first, y1: 0, y2: 53.3, stroke: '#FFCB05', 'stroke-width': 0.7 }));
  }
  const mover = ['carry', 'sack', 'catch'].includes(mv.kind);
  if (mv.kind === 'kick') {
    const trail = node('line', { x1: mv.x0, x2: mv.x1, y1: Y, y2: Y, stroke: '#fff', 'stroke-width': 0.6, 'stroke-dasharray': '1.6 1.2', 'stroke-opacity': 0.8 });
    const ball = marker(go ? mv.x0 : mv.x1, Y, '#FFCB05');
    svg.append(trail, ball);
    if (go) tween(1500, (t) => ball.setAttribute('transform', `translate(${mv.x0 + (mv.x1 - mv.x0) * t} ${Y - Math.sin(Math.PI * t) * 10})`));
    return;
  }
  if (mv.passer) {
    const back = mv.x0 + (mv.team === game.home.id ? 4 : -4);
    svg.append(marker(back, Y, col, mv.passer.name));
  }
  if (mover) {
    const trail = node('line', { x1: mv.x0, x2: go ? mv.x0 : mv.x1, y1: Y, y2: Y, stroke: col, 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-opacity': 0.85 });
    const m = marker(go ? mv.x0 : mv.x1, Y, col, mv.mover.name);
    svg.append(trail, m);
    if (go) tween(1400, (t) => { const x = mv.x0 + (mv.x1 - mv.x0) * t; trail.setAttribute('x2', x); m.setAttribute('transform', `translate(${x} ${Y})`); });
  } else if (mv.kind === 'incomplete' || mv.kind === 'pick') {
    svg.append(node('line', { x1: mv.x0, x2: mv.x0 + (mv.team === game.home.id ? -14 : 14), y1: Y, y2: Y, stroke: '#fff', 'stroke-width': 0.5, 'stroke-dasharray': '1.4 1.4', 'stroke-opacity': 0.7 }));
  }
}

export function lastPlay(game, mine) {
  const p = [...game.plays].reverse().find((x) => x.desc);
  if (!p) return null;
  const live = game.state === 'in';
  const sit = live ? situation(game) : null;
  const snap = nextSnap(game, sit);
  const mv = playMove(game, p);
  let svg = field(game, mine);
  const go = animated !== p.id && mv.kind !== 'none';
  animated = p.id;
  paint(svg, game, p, mv, snap, go);
  const replay = el('button', 'chip replay', '↻ Replay');
  replay.onclick = () => { const fresh = field(game, mine); paint(fresh, game, p, mv, snap, true); svg.replaceWith(fresh); svg = fresh; };
  const when = `${p.quarter > 4 ? 'OT' : `Q${p.quarter}`} ${p.clock}${p.downText ? ` · ${p.downText}` : ''}`;
  const tags = resultTags(p);
  return card(live ? 'Last play' : 'Final play',
    svg,
    el('div', 'playbox',
      el('div', 'playwhen', when),
      tags.length ? el('div', 'tags', tags.map((t) => el('span', /TOUCHDOWN/.test(t) ? 'tag td' : /INTERCEPT|Fumble/.test(t) ? 'tag bad' : 'tag', t))) : null,
      el('p', 'playdesc', p.desc),
      snap?.text ? el('div', 'upnext', el('b', null, 'Next snap '), snap.text) : null),
    mv.kind !== 'none' ? replay : null);
}
