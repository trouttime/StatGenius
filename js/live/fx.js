// Big moments get a moment: touchdowns, turnovers, field goals, sacks and long gains flash across the screen when they happen live.
const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const text = (p) => String(p.desc || p.text || '');

// What kind of moment a play is, or null for an ordinary snap.
export function classify(p) {
  const d = text(p);
  if (/no good/i.test(d) && /field goal/i.test(d)) return { kind: 'miss', text: 'NO GOOD' };
  if ((p.interception || /intercepted/i.test(d)) && (p.touchdown || /touchdown/i.test(d))) return { kind: 'pick6', text: 'PICK SIX', team: 'defense' };
  if (p.touchdown || /\btouchdown\b/i.test(d) && !/nullified|no play/i.test(d)) return { kind: 'td', text: 'TOUCHDOWN' };
  if (p.interception || /\bintercepted\b/i.test(d)) return { kind: 'turnover', text: 'INTERCEPTION', team: 'defense' };
  if (p.fumbleLost) return { kind: 'turnover', text: 'FUMBLE', team: 'defense' };
  if (/field goal is good/i.test(d)) return { kind: 'fg', text: 'IT’S GOOD' };
  if (/\bsafety\b/i.test(d)) return { kind: 'turnover', text: 'SAFETY', team: 'defense' };
  if (p.playType === 'sack' || /\bsacked\b/i.test(d)) return { kind: 'sack', text: 'SACK', team: 'defense' };
  if ((p.yards || 0) >= 20 && !/penalty/i.test(d)) return { kind: 'big', text: `+${p.yards} YARDS` };
  if (p.down === 4 && !p.firstDown && /\b(pass|left|right|middle)\b/i.test(d) && !/punt|field goal/i.test(d)) return { kind: 'stop', text: 'TURNOVER ON DOWNS', team: 'defense' };
  return null;
}

let layer = null;
export function celebrate(kind, { color, abbr, text: words } = {}) {
  if (document.hidden) return;
  layer?.remove();
  const tint = color ? `#${String(color).replace('#', '')}` : '#4aa8de';
  layer = document.createElement('div');
  layer.className = `fx fx-${kind}${reduce() ? ' calm' : ''}`;
  layer.style.setProperty('--team', tint);
  layer.setAttribute('aria-live', 'polite');
  const word = document.createElement('div');
  word.className = 'fx-word';
  word.textContent = words || kind.toUpperCase();
  const who = document.createElement('div');
  who.className = 'fx-who';
  who.textContent = abbr || '';
  layer.append(Object.assign(document.createElement('div'), { className: 'fx-flash' }), Object.assign(document.createElement('div'), { className: 'fx-stripes' }), who, word);
  if (['td', 'pick6', 'fg'].includes(kind) && !reduce()) {
    for (let i = 0; i < 36; i++) {
      const bit = document.createElement('i');
      bit.style.setProperty('--x', `${Math.round(Math.random() * 100)}vw`);
      bit.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 40)}vw`);
      bit.style.setProperty('--d', `${(0.9 + Math.random() * 1.2).toFixed(2)}s`);
      bit.style.setProperty('--r', `${Math.round(Math.random() * 720)}deg`);
      bit.style.background = i % 3 ? tint : i % 2 ? '#fff' : '#FFCB05';
      layer.append(bit);
    }
  }
  if (kind === 'turnover' || kind === 'sack' || kind === 'stop') document.body.classList.add('shake');
  layer.onclick = () => layer?.remove();
  document.body.append(layer);
  navigator.vibrate?.(kind === 'td' ? [40, 60, 40] : 30);
  const gone = layer;
  setTimeout(() => { gone.remove(); document.body.classList.remove('shake'); }, kind === 'big' || kind === 'sack' ? 1600 : 2600);
}
