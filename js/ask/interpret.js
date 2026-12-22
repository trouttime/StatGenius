// "How I read that": chips you can tap to change the question and rerun it.
import { el } from '../live/dom.js';
import { filterLabel, teamName } from './describe.js';
import { inferRole } from './parser.js';

function choose(label, options, current, onPick) {
  const select = el('select', 'chip on', options.map(([value, text]) => {
    const o = el('option', null, text);
    o.value = value;
    return o;
  }));
  select.value = current;
  select.setAttribute('aria-label', label);
  select.onchange = () => onPick(select.value);
  return select;
}

function remove(text, onTap) {
  const b = el('button', 'chip', `${text} ✕`);
  b.onclick = onTap;
  return b;
}

export function interpretation(q, change) {
  if (q.intent === 'bio' || q.intent === 'define') return null;
  const out = [];
  const update = (patch) => change({ ...structuredClone(q), confidence: 1, ...patch });
  const subjects = [q.subject, ...(q.alternatives || [])];
  const nameOf = (s) => (s.kind === 'team' ? teamName(s.id) : s.name);
  if (subjects.length > 1) {
    out.push(choose('Who', subjects.map((s, i) => [String(i), nameOf(s)]), '0', (i) => {
      const subject = subjects[Number(i)];
      update({ subject, alternatives: subjects.filter((s) => s !== subject), role: inferRole({ ...q, subject }) });
    }));
  } else out.push(el('span', 'chip on', nameOf(q.subject)));

  if (q.intent !== 'lastTime') {
    const season = q.scope.season;
    const current = q.scope.kind === 'season' ? `season:${season}` : q.scope.kind;
    const options = [['game', 'This game'], ['lastN', `Last ${q.scope.n || 3} games`], ['career', 'Career']];
    const thisYear = new Date().getFullYear() - (new Date().getMonth() < 2 ? 1 : 0);
    for (const y of new Set([thisYear, thisYear - 1, season].filter(Boolean))) options.push([`season:${y}`, `${y} season`]);
    if (q.scope.kind === 'seasons') options.push(['seasons', `Since ${q.scope.from}`]);
    out.push(choose('When', options, current, (v) => {
      if (v === 'seasons') return;
      const [kind, y] = v.split(':');
      update({ scope: kind === 'season' ? { kind, season: Number(y) } : kind === 'lastN' ? { kind, n: q.scope.n || 3 } : { kind } });
    }));
  }
  for (const [k, v] of Object.entries(q.filters)) {
    if (k === 'playType') continue;
    out.push(remove(filterLabel(k, v), () => { const filters = { ...q.filters }; delete filters[k]; update({ filters }); }));
  }
  if (q.compare) {
    const text = q.compare.by === 'split' ? q.compare.values.map((v) => v.label).join(' vs ')
      : q.compare.by === 'subject' ? `vs ${[q.compare.subject, ...(q.compare.more || [])].map((x) => x.name).join(', ')}` : `vs ${q.compare.scope.season}`;
    out.push(remove(text, () => update({ compare: null })));
  }
  return el('div', 'chips read', out);
}
