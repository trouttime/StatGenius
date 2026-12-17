// Deep panels for the followed team: run direction, target share, drive chart.
import { el, card, live, fold, chips, playList, table } from './dom.js';
import { runMap, rushers, receivers, teamStats } from '../engine/gamestats.js';
import { fmt, mmss } from '../engine/metrics.js';
import { isScrimmage } from '../data/schema.js';

const view = { back: null, gap: null };

export function directionMap(game, team, redraw) {
  const backs = rushers(game, team).sort((a, b) => b.car - a.car);
  if (!backs.length) return null;
  if (view.back && !backs.some((b) => b.id === view.back)) view.back = null;
  const map = runMap(game, team, view.back);
  const picker = chips([[null, 'All'], ...backs.map((b) => [b.id, b.name.split(' ').slice(1).join(' ') || b.name])], view.back,
    (v) => { view.back = v; view.gap = null; redraw(); });
  const cells = el('div', 'gaps', map.cells.map((c) => {
    const b = el('button', view.gap === c.label ? 'gap on' : 'gap', el('small', null, c.label),
      live(`gap-${view.back}-${c.label}`, c.carries, 'n'), el('small', null, c.carries ? fmt(c.avg) : '—'));
    b.onclick = () => { view.gap = view.gap === c.label ? null : c.label; redraw(); };
    return b;
  }));
  const picked = map.cells.find((c) => c.label === view.gap);
  const extra = [map.scrambles && `${map.scrambles} scrambles`, map.kneels && `${map.kneels} kneels`, map.unknown && `${map.unknown} with no direction`].filter(Boolean);
  return card('Run direction (carries, avg)', picker, cells,
    picked ? el('div', null, el('p', null, `${picked.label}: ${picked.carries} for ${picked.yards} yds${picked.success == null ? '' : `, ${fmt(picked.success, 0)}% successful`}`), playList(picked.plays)) : null,
    el('p', 'note', `${map.mapped} of ${map.total} carries mapped${extra.length ? ` (${extra.join(', ')} not shown)` : ''}.${game.league === 'cfb' ? ' The college feed has left, middle and right only, and sacks are not counted here.' : ''}`));
}

export function targetShare(game, team) {
  const list = receivers(game, team);
  if (!list.length) return null;
  const att = game.league === 'cfb'
    ? game.plays.filter((p) => p.offense === team && p.playType === 'pass' && !p.noPlay && !p.twoPoint).length
    : teamStats(game, team).passAtt;
  return card('Target share', table(['', 'TGT', 'SHARE', 'REC', 'YDS', 'DEEP'],
    list.map((r) => [r.name, live(`tgt-${r.id}`, r.tgt), `${fmt((100 * r.tgt) / att, 0)}%`, r.rec, r.yds, r.deep])),
    el('p', 'note', 'Deep = targets the feed marks “deep”. Air yards (aDOT) are not in the live feed.'));
}

export function driveChart(game) {
  const rows = game.drives.map((d, i) => {
    const t = d.team === game.home.id ? game.home : game.away;
    const snaps = d.plays.filter(isScrimmage);
    const yards = d.result ? d.yards : snaps.reduce((s, p) => s + p.yards, 0);
    const info = [`${d.result ? d.offensivePlays : snaps.length} plays`, `${yards} yds`, d.seconds != null ? mmss(d.seconds) : null].filter(Boolean).join(' · ');
    const tone = d.result === 'TD' ? 'td' : d.result === 'FG' ? 'fg' : '';
    return fold(`drive-${d.id || i}`, el('span', 'drive', el('b', null, t.abbr), el('span', `badge ${tone}`, d.label), el('span', 'muted', info)), playList(d.plays));
  });
  return rows.length ? card('Drives', rows) : null;
}
