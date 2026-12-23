// A tiny 3D engine for one shape: a football made of glowing data points and the threads between them.
// Used by the opening, the Ask "brain" and anywhere else that wants to spin it. Plain canvas, no libraries.
// Also loaded as a classic script by the opening, so it attaches to window as well as exporting.
(function (root) {
  const TEAM = ['#4aa8de', '#B0B7BC', '#FFCB05', '#E3E7EA', '#0076B6'];

  // Points over a prolate spheroid (long axis x), plus the lace stitches along the top.
  function makeBall(n = 260) {
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const th = golden * i;
      // A football: stretched on x, pinched toward the tips.
      const x0 = Math.cos(th) * r; const z0 = Math.sin(th) * r;
      const pinch = 0.74 * Math.pow(Math.max(0, 1 - x0 * x0), 0.62);
      pts.push({ x: x0 * 1.45, y: y * pinch, z: z0 * pinch, c: TEAM[i % 3], lace: false });
    }
    // Laces: a seam along the top and eight stitches across it.
    const edges = [];
    const seam0 = pts.length;
    for (let i = -6; i <= 6; i++) { pts.push({ x: i * 0.085, y: -0.745, z: 0, c: '#ffffff', lace: true }); if (i > -6) edges.push([pts.length - 2, pts.length - 1]); }
    for (let s = -3; s <= 3; s++) { pts.push({ x: s * 0.11, y: -0.735, z: -0.12, c: '#E3E7EA', lace: true }); pts.push({ x: s * 0.11, y: -0.735, z: 0.12, c: '#E3E7EA', lace: true }); edges.push([pts.length - 2, pts.length - 1]); }
    // Threads between near neighbours on the ball itself, found once.
    for (let i = 0; i < seam0; i++) {
      for (let j = i + 1; j < seam0; j++) {
        const a = pts[i]; const b = pts[j];
        const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
        if (d < 0.055) edges.push([i, j]);
      }
    }
    return { pts, edges };
  }

  function rotate(p, ax, ay, az) {
    let { x, y, z } = p;
    let c = Math.cos(ax); let s = Math.sin(ax); [y, z] = [y * c - z * s, y * s + z * c];
    c = Math.cos(ay); s = Math.sin(ay); [x, z] = [x * c + z * s, -x * s + z * c];
    c = Math.cos(az); s = Math.sin(az); [x, y] = [x * c - y * s, x * s + y * c];
    return { x, y, z };
  }

  // Draws the ball. state: { ax, ay, az, scale, cx, cy, glow (0-1), morph (0-1: scattered → ball), pulse (0-1) }
  function drawBall(ctx, ball, st, scatter) {
    const { pts, edges } = ball;
    const proj = pts.map((p, i) => {
      const m = st.morph ?? 1;
      const src = scatter ? scatter[i] : p;
      const q = m >= 1 ? p : { x: src.x + (p.x - src.x) * ease(m), y: src.y + (p.y - src.y) * ease(m), z: src.z + (p.z - src.z) * ease(m) };
      const r = rotate(q, st.ax, st.ay, st.az || 0);
      const depthZ = 3.2 + r.z;
      const f = depthZ > 0.25 ? 3.2 / depthZ : 0; // behind the camera: not drawn
      return { x: st.cx + r.x * st.scale * f, y: st.cy + r.y * st.scale * f, z: r.z, f, p };
    });
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const edgeAlpha = Math.max(0, ((st.morph ?? 1) - 0.55) / 0.45);
    const lowQ = (st.q ?? 1) < 1;
    if (edgeAlpha > 0) {
      ctx.lineWidth = Math.max(0.6, st.scale / 260);
      // Edges are batched into a handful of paths (colour x depth) instead of one stroke each.
      const buckets = new Map();
      for (let e = 0; e < edges.length; e += lowQ ? 2 : 1) {
        const [i, j] = edges[e]; const a = proj[i]; const b = proj[j];
        if (!a.f || !b.f) continue;
        const lace = a.p.lace && b.p.lace;
        const depth = Math.min(3, Math.max(0, Math.floor(((2 - (a.z + b.z) / 2) / 3) * 4)));
        const key = lace ? 'lace' : `${a.p.c}|${depth}`;
        let g = buckets.get(key); if (!g) { g = { lace, c: a.p.c, depth, segs: [] }; buckets.set(key, g); }
        g.segs.push(a.x, a.y, b.x, b.y);
      }
      for (const g of buckets.values()) {
        ctx.strokeStyle = g.lace ? `rgba(255,255,255,${0.9 * edgeAlpha})` : hexA(g.c, 0.28 * ((g.depth + 0.5) / 4) * edgeAlpha * (0.7 + (st.glow || 0) * 0.6));
        ctx.beginPath();
        for (let k = 0; k < g.segs.length; k += 4) { ctx.moveTo(g.segs[k], g.segs[k + 1]); ctx.lineTo(g.segs[k + 2], g.segs[k + 3]); }
        ctx.stroke();
      }
    }
    for (const q of proj.filter((x) => x.f > 0).sort((u, v) => v.z - u.z)) {
      const depth = Math.max(0.15, (1.6 - q.z) / 2.2);
      const size = (q.p.lace ? 2.4 : 1.7) * q.f * Math.max(1, st.scale / 120) * (1 + (st.pulse || 0) * 0.8);
      ctx.fillStyle = hexA(q.p.c, Math.min(1, depth * (q.p.lace ? 1.2 : 0.95)));
      ctx.beginPath(); ctx.arc(q.x, q.y, size, 0, Math.PI * 2); ctx.fill();
      if (st.glow && !lowQ && !q.p.lace && depth > 0.7) { ctx.fillStyle = hexA(q.p.c, 0.12 * st.glow); ctx.beginPath(); ctx.arc(q.x, q.y, size * 4, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
  function hexA(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  }
  function fit(canvas, cap = 2) {
    const dpr = Math.min(cap, window.devicePixelRatio || 1);
    const w = canvas.clientWidth; const h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // A spinning ball that lives in a canvas: idle slowly, think fast, pulse on an answer.
  function orb(canvas) {
    const ball = makeBall(150);
    let speed = 0.4; let target = 0.4; let pulse = 0; let t = 0; let raf = 0; let last = 0;
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    function frame(now) {
      const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
      speed += (target - speed) * 0.08; t += dt * speed; pulse = Math.max(0, pulse - dt * 1.6);
      const { ctx, w, h } = fit(canvas);
      ctx.clearRect(0, 0, w, h);
      drawBall(ctx, ball, { ax: -0.35 + Math.sin(t * 0.7) * 0.15, ay: t * 2.2, az: 0.25, scale: Math.min(w, h) * 0.3, cx: w / 2, cy: h / 2, glow: 0.4 + (target > 1 ? 0.6 : 0), pulse });
      if (!calm && !document.hidden) raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(frame); } });
    return { think() { target = 4.5; }, done() { target = 0.4; pulse = 1; }, stop() { cancelAnimationFrame(raf); } };
  }

  const api = { makeBall, drawBall, rotate, fit, orb, hexA, ease, TEAM };
  root.SG3D = api;
})(typeof window !== 'undefined' ? window : globalThis);
export const SG3D = (typeof window !== 'undefined' ? window : globalThis).SG3D;
