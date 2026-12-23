// The Tracked tab: stats the app works out by itself for your team, no question needed. Every card is an analysis tool run on
// real plays (see js/ask/analyst), and each one can be pinned to the Live page when it makes sense during a game.
import { el, card, table, fold } from '../live/dom.js';
import { teamByKey } from '../ask/livegame.js';
import { renderMine } from './mine.js';

// Suggestions you dismiss stay gone (they were never saved, so they don't go to the archive).
const DKEY = 'sg-dismissed-cards';
const dismissed = () => { try { return JSON.parse(localStorage.getItem(DKEY) || '[]'); } catch { return []; } };
const dismiss = (t) => { try { localStorage.setItem(DKEY, JSON.stringify([...new Set([...dismissed(), t])])); } catch { /* private mode */ } };
let stopMine = null;

// What to show, in order. `args.team` is filled with your followed team.
const CARDS = [
  { title: 'Real team rating (opponent and injury adjusted)', tool: 'power_rating', args: {} },
  { title: 'Pass rate over expected', tool: 'proe', args: {} },
  { title: 'Havoc rate', tool: 'havoc', args: {} },
  { title: 'Quarterback index', tool: 'qb_index', args: {} },
  { title: 'Receiving opportunity', tool: 'receiver_profile', args: {} },
  { title: 'Rushing index', tool: 'rb_profile', args: {} },
  { title: 'Matchup edge (this week\'s opponent)', tool: 'matchup', args: {} },
  { title: 'Injury impact', tool: 'injury_impact', args: {} },
  { title: 'Last game: what drove it', tool: 'why_analysis', args: { games: 1 } },
  { title: 'Where we run', tool: 'tracked_splits', args: { side: 'offense', dim: 'run' } },
  { title: 'Where we throw', tool: 'tracked_splits', args: { side: 'offense', dim: 'pass' } },
  { title: 'What stands out: offense', tool: 'standouts', args: { side: 'offense' } },
  { title: 'What stands out: defense', tool: 'standouts', args: { side: 'defense' } },
  { title: 'Who is getting the work', tool: 'usage_shift', args: { games: 3 } },
  { title: 'Play-calling habits', tool: 'tendencies', args: {} },
  { title: 'Red zone', tool: 'redzone_report', args: {} },
  { title: 'Fourth-down decisions', tool: 'fourth_down', args: {} },
  { title: 'Pass protection and pass rush', tool: 'pressure', args: {} },
  { title: 'Turnovers', tool: 'turnovers', args: {} },
  { title: 'Drive efficiency', tool: 'drives', args: {} },
  { title: 'Strengths and weaknesses', tool: 'team_profile', args: {} },
  { title: 'Who matters most', tool: 'player_rank', args: { n: 6 } },
  { title: 'Defense by down', tool: 'tracked_splits', args: { side: 'defense', dim: 'down' } },
  { title: 'Trend', tool: 'team_trend', args: {} },
];

export function renderTracked(root, { teamKey, onScreen }) {
  const team = teamByKey(teamKey()).code;
  if (root.dataset.team === team && root.childElementCount) return;
  root.dataset.team = team;
  const head = el('div', 'card', el('h2', null, `Tracked for ${teamByKey(teamKey()).name || team}`), el('p', 'muted', 'Your saved stats are first, then anything you removed. Below that are suggestions the app works out on its own; tap × to dismiss one.'));
  const mine = el('div', 'mine');
  const feed = el('div', 'trackedfeed');
  root.replaceChildren(head, mine, feed);
  if (stopMine) stopMine();
  stopMine = renderMine(mine, async (q) => { const { getAsk } = await import('../ask/instance.js'); const a = getAsk({ teamKey, onScreen }).ask; return q.analyst ? { answer: await a.analyze(q.name, { ...q.args, team }) } : a.rerun(q, { quiet: true }); });
  const gone = dismissed();
  const slots = CARDS.filter((c) => !gone.includes(c.title)).map((c) => { const body = el('div', null, el('p', 'muted', 'Working it out…')); const node = card(c.title, body); const x = el('button', 'tdel cardx', '×'); x.type = 'button'; x.setAttribute('aria-label', `Dismiss ${c.title}`); x.onclick = () => { dismiss(c.title); node.remove(); }; node.append(x); feed.append(node); return { c, body, node }; });
  (async () => {
    const { getAsk } = await import('../ask/instance.js');
    const ask = getAsk({ teamKey, onScreen }).ask;
    for (const s of slots) {
      try {
        const a = await ask.analyze(s.c.tool, { ...s.c.args, team });
        if (!a || a.empty) { s.node.remove(); continue; }
        const rows = [el('p', 'headline', a.headline)];
        if (a.line) rows.push(el('p', 'statline', a.line));
        for (const x of a.also || []) rows.push(el('p', 'statline', x.headline));
        if (a.table?.rows?.length) rows.push(fold(`tr-${s.c.title}`, 'Numbers', table(a.table.head, a.table.rows)));
        for (const n of (a.notes || []).slice(0, 1)) rows.push(el('p', 'note', n));
        s.body.replaceChildren(...rows);
      } catch { s.node.remove(); }
    }
  })();
}
