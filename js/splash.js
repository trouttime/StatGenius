// The opening. Warp-speed starfield in the three teams' colours → the points pull together into a spinning 3D football of data →
// laces flash, shockwave → the ball rushes the camera → white flash → chrome STATGENIUS with a glitch reveal → wipe into the app.
import { SG3D } from './fx3d.js';

const el = document.getElementById('splash');
const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
let seen = false;
try { seen = sessionStorage.getItem('splash') === '1'; sessionStorage.setItem('splash', '1'); } catch { /* private mode */ }

if (el && (seen || calm)) {
  if (seen) el.remove();
  else { el.classList.add('calm', 'word-in'); setTimeout(() => out(), 900); }
} else if (el) {
  // Wait for the display font so the word does not reflow mid-animation, but never more than half a second.
  Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 500))]).then(() => requestAnimationFrame(run));
}

function out() {
  if (!el.isConnected) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 750);
}

function run() {
  const canvas = document.createElement('canvas');
  canvas.className = 'sp-canvas';
  el.prepend(canvas);
  el.addEventListener('click', out);
  const ball = SG3D.makeBall(200);
  // Every point starts somewhere far out in space and flies in.
  const scatter = ball.pts.map(() => { const a = Math.random() * Math.PI * 2; const r = 6 + Math.random() * 10; return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7, z: -2 - Math.random() * 4 }; });
  const stars = Array.from({ length: 110 }, (_, i) => ({ x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random(), c: SG3D.TEAM[i % 3] }));
  const start = performance.now();
  let flashed = false; let worded = false; let q = 1; let slow = 0; let prev = 0;
  function frame(now) {
    const t = (now - start) / 1000;
    if (prev) { slow = now - prev > 26 ? slow + 1 : Math.max(0, slow - 1); if (slow >= 3) q = 0.5; } prev = now;
    const { ctx, w, h } = SG3D.fit(canvas, 1.5);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2; const cy = h * 0.42;
    // 1. warp stars (fade out as the ball forms)
    const warp = Math.max(0, 1 - Math.max(0, t - 0.7) / 0.6);
    if (warp > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const lines = [[], [], []];
      for (let i = 0; i < stars.length; i += q < 1 ? 2 : 1) {
        const s = stars[i];
        const z0 = s.z; s.z -= 0.022 * (1.5 + t * 2); if (s.z <= 0.02) { s.z = 1; s.x = (Math.random() - 0.5) * 2; s.y = (Math.random() - 0.5) * 2; }
        const p = (z) => [cx + (s.x / z) * w * 0.25, cy + (s.y / z) * h * 0.25];
        const [x1, y1] = p(z0); const [x2, y2] = p(s.z);
        lines[i % 3].push(x1, y1, x2, y2);
      }
      for (let c = 0; c < 3; c++) {
        ctx.strokeStyle = SG3D.hexA(SG3D.TEAM[c], 0.7 * warp); ctx.lineWidth = 1.6; ctx.beginPath();
        for (let k = 0; k < lines[c].length; k += 4) { ctx.moveTo(lines[c][k], lines[c][k + 1]); ctx.lineTo(lines[c][k + 2], lines[c][k + 3]); }
        ctx.stroke();
      }
      ctx.restore();
    }
    // 2. the ball forms, spins down, then rushes the camera
    const morph = Math.min(1, Math.max(0, (t - 0.45) / 1.0));
    const spin = t < 1.6 ? t * 9 - t * t * 2.2 : 1.6 * 9 - 1.6 * 1.6 * 2.2 + (t - 1.6) * 1.2;
    const rush = Math.max(0, t - 2.05);
    const scale = Math.min(w, h) * (0.27 + rush * rush * 6);
    // After the flash the ball comes back small above the name, turning slowly.
    if (t >= 2.45) SG3D.drawBall(ctx, ball, { ax: -0.4, ay: spin, az: 0.3, scale: Math.min(w, h) * 0.2 * SG3D.ease((t - 2.45) / 0.5), cx, cy: h * 0.33, glow: 1, morph: 1, q });
    if (t < 2.45) SG3D.drawBall(ctx, ball, { ax: -0.4, ay: spin, az: 0.3, scale, cx, cy, glow: Math.min(1, Math.max(0, t - 1.3) * 2), morph, q, pulse: t > 1.55 && t < 1.85 ? 1 - (t - 1.55) / 0.3 : 0 }, scatter);
    // 3. shockwave when the laces light
    if (t > 1.55 && t < 2.3) {
      const k = (t - 1.55) / 0.75;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [c, d] of [['#FFCB05', 0], ['#B0B7BC', 0.06], ['#4aa8de', 0.12]]) {
        const kk = Math.max(0, k - d);
        ctx.strokeStyle = SG3D.hexA(c, (1 - kk) * 0.9); ctx.lineWidth = 6 * (1 - kk) + 1;
        ctx.beginPath(); ctx.ellipse(cx, cy, Math.min(w, h) * (0.2 + kk * 0.9), Math.min(w, h) * (0.12 + kk * 0.55), 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    if (t > 2.3 && !flashed) { flashed = true; el.classList.add('flash'); }
    if (t > 2.38 && !worded) { worded = true; el.classList.add('word-in'); }
    if (t < 4.2 && el.isConnected) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setTimeout(out, 3700);
}
