// Renders the app icon: the 3D data football from js/fx3d.js with three orbit rings in the teams' colours.
//   node tools/dev/make_icon.mjs > icons/logo.svg   (then rsvg-convert to PNG)
import { SG3D } from '../../js/fx3d.js';
const S = 512; const cx = 256; const cy = 262;
const ball = SG3D.makeBall(300);
const st = { ax: -0.95, ay: 0.12, az: -0.52, scale: 150, cx, cy };
const proj = ball.pts.map((p) => { const r = SG3D.rotate(p, st.ax, st.ay, st.az); const f = 3.2 / (3.2 + r.z); return { x: cx + r.x * st.scale * f, y: cy + r.y * st.scale * f, z: r.z, f, p }; });
const out = [];
out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">`);
out.push(`<defs>
<radialGradient id="bg" cx="38%" cy="28%" r="90%"><stop offset="0" stop-color="#0d4a86"/><stop offset=".42" stop-color="#00274C"/><stop offset="1" stop-color="#00060f"/></radialGradient>
<radialGradient id="core" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#3db0ff" stop-opacity=".55"/><stop offset=".6" stop-color="#0076B6" stop-opacity=".12"/><stop offset="1" stop-color="#0076B6" stop-opacity="0"/></radialGradient>
<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset=".5" stop-color="#B0B7BC" stop-opacity=".12"/><stop offset="1" stop-color="#EEEDEB" stop-opacity=".45"/></linearGradient>
</defs>`);
out.push(`<rect width="${S}" height="${S}" fill="url(#bg)"/>`);
out.push(`<ellipse cx="${cx}" cy="${cy}" rx="230" ry="170" fill="url(#core)"/>`);
// Orbit rings: back halves first, then the ball, then front halves, so the rings pass around it.
const ring = (rx, ry, rot, color, w, half) => {
  const pts = [];
  for (let i = 0; i <= 90; i++) { const a = (half === 'back' ? Math.PI : 0) + (i / 90) * Math.PI; pts.push([Math.cos(a) * rx, Math.sin(a) * ry]); }
  const c = Math.cos(rot); const s = Math.sin(rot);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${(cx + x * c - y * s).toFixed(1)} ${(cy + x * s + y * c).toFixed(1)}`).join(' ');
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${half === 'back' ? 0.45 : 1}" filter="url(#glow)"/>`;
};
const rings = [[232, 70, -0.5, '#1a9bff', 6], [224, 62, 0.42, '#d1142f', 6], [226, 58, 1.05, '#FFCB05', 6]];
for (const r of rings) out.push(ring(...r, 'back'));
// Threads
for (const [i, j] of ball.edges) {
  const a = proj[i]; const b = proj[j];
  const depth = Math.max(0.1, (2 - (a.z + b.z) / 2) / 3);
  const lace = a.p.lace && b.p.lace;
  out.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${lace ? '#ffffff' : a.p.c}" stroke-opacity="${(lace ? 1 : 0.5 * depth).toFixed(2)}" stroke-width="${lace ? 4 : 1.6}" stroke-linecap="round"/>`);
}
// Nodes, far to near
for (const q of [...proj].sort((u, v) => v.z - u.z)) {
  const depth = Math.max(0.2, (1.6 - q.z) / 2.2);
  const r = (q.p.lace ? 4.2 : 3.1) * q.f;
  out.push(`<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${r.toFixed(2)}" fill="${q.p.c}" fill-opacity="${Math.min(1, depth).toFixed(2)}"${depth > 0.75 ? ' filter="url(#glow)"' : ''}/>`);
}
for (const r of rings) out.push(ring(...r, 'front'));
// A spark where the rings cross on top: the "genius" glint.
out.push(`<g transform="translate(390 118)" filter="url(#glow)"><path d="M0-34 C5-8 8-5 34 0 C8 5 5 8 0 34 C-5 8 -8 5 -34 0 C-8-5 -5-8 0-34Z" fill="#fff"/><circle r="6" fill="#FFCB05"/></g>`);
out.push(`<rect x="3" y="3" width="${S - 6}" height="${S - 6}" rx="110" fill="none" stroke="url(#rim)" stroke-width="6"/>`);
out.push('</svg>');
console.log(out.join('\n'));
