// Answers build themselves: the headline arrives word by word with its numbers lit, table rows slide in,
// and number columns get a small bar so the biggest value is visible at a glance.
const NUM = /^[+\-−]?\$?\d[\d,]*(\.\d+)?(%|x|st|nd|rd|th)?[.,;:)]*$/;

export function animateAnswer(node) {
  if (!node || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return node;
  const h = node.querySelector('.headline');
  if (h && !h.dataset.split && h.childElementCount === 0) {
    const words = h.textContent.split(/(\s+)/);
    h.textContent = '';
    let i = 0;
    for (const w of words) {
      if (/^\s+$/.test(w)) { h.append(w); continue; }
      const s = document.createElement('span');
      s.className = `w${NUM.test(w) ? ' num' : ''}`;
      s.textContent = w;
      s.style.animationDelay = `${Math.min(i, 40) * 0.028}s`;
      h.append(s); i += 1;
    }
    h.dataset.split = '1';
  }
  for (const table of node.querySelectorAll('table')) {
    const rows = [...table.querySelectorAll('tbody tr')];
    rows.forEach((r, i) => { r.style.animationDelay = `${0.25 + i * 0.05}s`; });
    const cols = rows[0]?.children.length || 0;
    for (let c = 1; c < cols; c++) {
      if (rows.some((r) => /\d(st|nd|rd|th)\b/.test(r.children[c]?.textContent || ''))) continue; // ranks are not amounts
      const vals = rows.map((r) => parseFloat(String(r.children[c]?.textContent || '').replace(/[,+%]/g, '')));
      const ok = vals.filter(Number.isFinite);
      if (ok.length < 3 || ok.length < rows.length * 0.7) continue;
      const max = Math.max(...ok.map(Math.abs));
      if (!max) continue;
      rows.forEach((r, i) => {
        if (!Number.isFinite(vals[i]) || r.children[c].querySelector('.bar')) return;
        const b = document.createElement('span'); b.className = 'bar'; b.style.setProperty('--v', (Math.abs(vals[i]) / max).toFixed(3));
        r.children[c].append(b);
      });
      break; // one column of bars is enough to read
    }
  }
  return node;
}
